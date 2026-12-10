import React, { useState } from 'react';
import {
  Check,
  Cloud,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { FARM_LOCATION_PRESETS, FieldProfile } from '../data/agriData';
import { parseBulkSensorFile, SensorReadingRecord } from '../utils/farmLogic';

interface FieldDataManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  fields: FieldProfile[];
  selectedField: FieldProfile;
  readings: SensorReadingRecord[];
  isCloudSynced: boolean;
  onCreateField: (field: {
    name: string;
    crop: string;
    acres: number;
    soilType: string;
    latitude: number;
    longitude: number;
    locationLabel: string;
    moistureThreshold: number;
  }) => Promise<void>;
  onUpdateField: (
    fieldId: string,
    patch: {
      name: string;
      crop: string;
      acres: number;
      soilType: string;
      latitude: number;
      longitude: number;
      locationLabel: string;
      moistureThreshold: number;
    }
  ) => Promise<void>;
  onDeleteField: (fieldId: string) => Promise<void>;
  onUploadReadings: (fieldId: string, rows: Omit<SensorReadingRecord, 'id'>[]) => Promise<void>;
  onUpdateReading: (
    fieldId: string,
    readingId: string,
    patch: Partial<Omit<SensorReadingRecord, 'id' | 'fieldId'>>
  ) => Promise<void>;
  onDeleteReading: (fieldId: string, readingId: string) => Promise<void>;
  onSeedCloudFields?: () => Promise<void>;
}

export function FieldDataManagerModal({
  isOpen,
  onClose,
  fields,
  selectedField,
  readings,
  isCloudSynced,
  onCreateField,
  onUpdateField,
  onDeleteField,
  onUploadReadings,
  onUpdateReading,
  onDeleteReading,
  onSeedCloudFields,
}: FieldDataManagerModalProps) {
  const [tab, setTab] = useState<'fields' | 'upload' | 'readings'>('fields');
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [crop, setCrop] = useState('Wheat');
  const [acres, setAcres] = useState('20');
  const [soilType, setSoilType] = useState('Loamy');
  const [latitude, setLatitude] = useState('30.901');
  const [longitude, setLongitude] = useState('75.8573');
  const [locationLabel, setLocationLabel] = useState('Ludhiana, Punjab (IN)');
  const [moistureThreshold, setMoistureThreshold] = useState('38');

  const [uploadText, setUploadText] = useState(
    'moisture,ph,temperature,humidity,n,p,k\n47.2,6.7,26.4,62,120,49,100\n43.8,6.6,27.1,59,118,48,98\n35.4,6.5,28.0,55,114,47,96'
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [editingReadingId, setEditingReadingId] = useState<string | null>(null);
  const [editMoisture, setEditMoisture] = useState('');
  const [editPh, setEditPh] = useState('');
  const [editTemp, setEditTemp] = useState('');

  if (!isOpen) return null;

  const resetFieldForm = () => {
    setEditingFieldId(null);
    setName('');
    setCrop('Wheat');
    setAcres('20');
    setSoilType('Loamy');
    setLatitude('30.901');
    setLongitude('75.8573');
    setLocationLabel('Ludhiana, Punjab (IN)');
    setMoistureThreshold('38');
  };

  const startEditField = (f: FieldProfile) => {
    setEditingFieldId(f.id);
    setName(f.name);
    setCrop(f.crop);
    setAcres(String(f.acres));
    setSoilType(f.soilType);
    setLatitude(String(f.latitude));
    setLongitude(String(f.longitude));
    setLocationLabel(f.locationLabel);
    setMoistureThreshold(String(f.moistureThreshold));
    setErrorMsg(null);
    setStatusMsg(null);
  };

  const handleFieldSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    const parsedAcres = Number(acres);
    const parsedLat = Number(latitude);
    const parsedLon = Number(longitude);
    const parsedThresh = Number(moistureThreshold);

    if (!name.trim()) {
      setErrorMsg('Field name is required.');
      return;
    }
    if (!Number.isFinite(parsedAcres) || parsedAcres <= 0) {
      setErrorMsg('Acres must be a positive number.');
      return;
    }
    if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
      setErrorMsg('Latitude must be between -90 and 90.');
      return;
    }
    if (!Number.isFinite(parsedLon) || parsedLon < -180 || parsedLon > 180) {
      setErrorMsg('Longitude must be between -180 and 180.');
      return;
    }

    setBusy(true);
    try {
      const payload = {
        name: name.trim(),
        crop: crop.trim() || 'Wheat',
        acres: parsedAcres,
        soilType,
        latitude: parsedLat,
        longitude: parsedLon,
        locationLabel: locationLabel.trim() || `${parsedLat.toFixed(2)}, ${parsedLon.toFixed(2)}`,
        moistureThreshold: Number.isFinite(parsedThresh) ? Math.max(5, Math.min(90, parsedThresh)) : 38,
      };
      if (editingFieldId) {
        await onUpdateField(editingFieldId, payload);
        setStatusMsg(`Updated field "${payload.name}".`);
      } else {
        await onCreateField(payload);
        setStatusMsg(`Added field "${payload.name}".`);
      }
      resetFieldForm();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save field.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadText(reader.result);
        setErrorMsg(null);
        setStatusMsg(`Loaded ${file.name}. Click "Import Readings" to save.`);
      }
    };
    reader.readAsText(file);
  };

  const handleImportSubmit = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    const parsed = parseBulkSensorFile(uploadText, selectedField.id);
    if (parsed.readings.length === 0) {
      setErrorMsg(parsed.errors.join(' ') || 'No valid readings found.');
      return;
    }
    setBusy(true);
    try {
      await onUploadReadings(selectedField.id, parsed.readings);
      setStatusMsg(
        `Imported ${parsed.readings.length} readings to ${selectedField.name}${
          parsed.errors.length > 0 ? ` (${parsed.errors.length} skipped)` : ''
        }.`
      );
      setTab('readings');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const startEditReading = (r: SensorReadingRecord) => {
    setEditingReadingId(r.id);
    setEditMoisture(String(r.moisture));
    setEditPh(String(r.ph));
    setEditTemp(String(r.temperature));
  };

  const saveEditReading = async (r: SensorReadingRecord) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await onUpdateReading(r.fieldId, r.id, {
        moisture: Math.max(0, Math.min(100, Number(editMoisture) || r.moisture)),
        ph: Math.max(0, Math.min(14, Number(editPh) || r.ph)),
        temperature: Math.max(-20, Math.min(70, Number(editTemp) || r.temperature)),
      });
      setEditingReadingId(null);
      setStatusMsg('Sensor reading updated.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update reading.');
    } finally {
      setBusy(false);
    }
  };

  const fieldReadings = readings
    .filter((r) => r.fieldId === selectedField.id)
    .sort((a, b) => b.recordedAtMs - a.recordedAtMs);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Farm Data Manager"
    >
      <div className="w-full max-w-4xl max-h-[88vh] rounded-2xl bg-white border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Farm Data Manager
            </h2>
            <p className="text-xs text-slate-500">
              Upload CSV/JSON sensor logs, add or update farm fields &amp; GPS coordinates, or delete records ·{' '}
              <span className="font-semibold text-emerald-700">
                {isCloudSynced ? 'Synced with Firebase Firestore' : 'Local Preview Mode'}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Data Manager"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 pb-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100">
            <button
              type="button"
              onClick={() => setTab('fields')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                tab === 'fields' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Fields &amp; GPS ({fields.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('upload')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                tab === 'upload' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Upload CSV / JSON
            </button>
            <button
              type="button"
              onClick={() => setTab('readings')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                tab === 'readings' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sensor Readings ({fieldReadings.length})
            </button>
          </div>

          {isCloudSynced && fields.length === 0 && onSeedCloudFields && (
            <button
              type="button"
              onClick={() => onSeedCloudFields()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>Seed 3 Starter Fields to Cloud</span>
            </button>
          )}
        </div>

        {/* Status / Error Banner */}
        {(statusMsg || errorMsg) && (
          <div className="px-6 pt-3">
            {statusMsg && (
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-medium text-emerald-900">
                {statusMsg}
              </div>
            )}
            {errorMsg && (
              <div role="alert" className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs font-medium text-rose-900">
                {errorMsg}
              </div>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'fields' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Field Create / Edit Form */}
              <form onSubmit={handleFieldSubmit} className="lg:col-span-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    {editingFieldId ? 'Edit Field' : 'Add New Farm Field'}
                  </h3>
                  {editingFieldId && (
                    <button
                      type="button"
                      onClick={resetFieldForm}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <div>
                  <label htmlFor="dm-field-name" className="block text-xs font-semibold text-slate-700 mb-1">
                    Field Name
                  </label>
                  <input
                    id="dm-field-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. West Valley Block"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="dm-field-crop" className="block text-xs font-semibold text-slate-700 mb-1">
                      Crop
                    </label>
                    <input
                      id="dm-field-crop"
                      type="text"
                      value={crop}
                      onChange={(e) => setCrop(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="dm-field-acres" className="block text-xs font-semibold text-slate-700 mb-1">
                      Acres
                    </label>
                    <input
                      id="dm-field-acres"
                      type="number"
                      step="0.5"
                      value={acres}
                      onChange={(e) => setAcres(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-mono text-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="dm-field-soil" className="block text-xs font-semibold text-slate-700 mb-1">
                      Soil Type
                    </label>
                    <select
                      id="dm-field-soil"
                      value={soilType}
                      onChange={(e) => setSoilType(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900"
                    >
                      {['Loamy', 'Sandy', 'Black', 'Red', 'Clayey'].map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="dm-field-thresh" className="block text-xs font-semibold text-slate-700 mb-1">
                      Auto-Irrigate &lt; (%)
                    </label>
                    <input
                      id="dm-field-thresh"
                      type="number"
                      min={10}
                      max={85}
                      value={moistureThreshold}
                      onChange={(e) => setMoistureThreshold(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-mono text-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="dm-preset" className="block text-xs font-semibold text-slate-700 mb-1">
                    Quick Location Preset (for Open-Meteo Weather)
                  </label>
                  <select
                    id="dm-preset"
                    value=""
                    onChange={(e) => {
                      const found = FARM_LOCATION_PRESETS.find((p) => p.label === e.target.value);
                      if (found) {
                        setLatitude(String(found.lat));
                        setLongitude(String(found.lon));
                        setLocationLabel(found.label);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-700"
                  >
                    <option value="">Choose a farming region preset...</option>
                    {FARM_LOCATION_PRESETS.map((p) => (
                      <option key={p.label} value={p.label}>
                        {p.label} ({p.lat}, {p.lon})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="dm-lat" className="block text-xs font-semibold text-slate-700 mb-1">
                      Latitude
                    </label>
                    <input
                      id="dm-lat"
                      type="number"
                      step="0.0001"
                      value={latitude}
                      onChange={(e) => setLatitude(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-mono text-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="dm-lon" className="block text-xs font-semibold text-slate-700 mb-1">
                      Longitude
                    </label>
                    <input
                      id="dm-lon"
                      type="number"
                      step="0.0001"
                      value={longitude}
                      onChange={(e) => setLongitude(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-mono text-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="dm-loc-label" className="block text-xs font-semibold text-slate-700 mb-1">
                    Location Label
                  </label>
                  <input
                    id="dm-loc-label"
                    type="text"
                    value={locationLabel}
                    onChange={(e) => setLocationLabel(e.target.value)}
                    placeholder="City / Region"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-900"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#167F39] hover:bg-[#11642D] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{editingFieldId ? 'Update Field' : 'Create Field'}</span>
                </button>
              </form>

              {/* Existing Fields List */}
              <div className="lg:col-span-7 space-y-2.5">
                <h3 className="font-display text-sm font-bold text-slate-900">Managed Fields</h3>
                {fields.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center border border-dashed border-slate-200 rounded-xl">
                    No fields yet. Create your first field on the left.
                  </p>
                ) : (
                  fields.map((f) => (
                    <div
                      key={f.id}
                      className="rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3 bg-white"
                    >
                      <div className="min-w-0">
                        <p className="font-display text-sm font-bold text-slate-900">
                          {f.name} <span className="font-normal text-slate-500">· {f.crop}</span>
                        </p>
                        <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                          {f.acres} ac · {f.soilType} · GPS {f.latitude.toFixed(3)}, {f.longitude.toFixed(3)} ({f.locationLabel})
                        </p>
                        <p className="text-[11px] text-emerald-700 mt-0.5">
                          Auto-irrigate threshold &lt; {f.moistureThreshold}% · Moisture {f.soilMoisture.toFixed(1)}%
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditField(f)}
                          aria-label={`Edit ${f.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          disabled={fields.length <= 1 || busy}
                          onClick={async () => {
                            setBusy(true);
                            setErrorMsg(null);
                            try {
                              await onDeleteField(f.id);
                              setStatusMsg(`Deleted "${f.name}".`);
                            } catch (err: unknown) {
                              setErrorMsg(err instanceof Error ? err.message : 'Unable to delete field.');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          aria-label={`Delete ${f.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'upload' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Upload Sensor Telemetry to {selectedField.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Upload a CSV or JSON file (columns: moisture, ph, temperature, humidity, n, p, k, timestamp) or paste rows below.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Choose CSV / JSON File</span>
                  <input
                    type="file"
                    accept=".csv,.json,text/csv,application/json"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
              </div>

              <textarea
                aria-label="Sensor CSV or JSON payload"
                rows={8}
                value={uploadText}
                onChange={(e) => setUploadText(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-950 text-emerald-200 font-mono text-xs p-4 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleImportSubmit}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#167F39] hover:bg-[#11642D] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Import Readings</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'readings' && (
            <div className="space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Recent Ingested &amp; Uploaded Readings — {selectedField.name}
              </h3>

              {fieldReadings.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                  No custom or live-ingested sensor readings recorded for {selectedField.name} yet.
                  Push a reading from the IoT Sensors tab or import CSV/JSON data.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">Timestamp</th>
                        <th className="py-2.5 px-3 font-semibold">Source</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Moisture (%)</th>
                        <th className="py-2.5 px-3 font-semibold text-right">pH</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Temp (°C)</th>
                        <th className="py-2.5 px-3 font-semibold text-right">N-P-K</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {fieldReadings.slice(0, 30).map((r) => {
                        const isEditing = editingReadingId === r.id;
                        return (
                          <tr key={r.id} className="hover:bg-slate-50/80">
                            <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                              {new Date(r.recordedAtMs).toLocaleString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </td>
                            <td className="py-2.5 px-3 font-sans text-slate-600">{r.source}</td>
                            <td className="py-2.5 px-3 text-right">
                              {isEditing ? (
                                <input
                                  aria-label="Edit moisture"
                                  type="number"
                                  step="0.1"
                                  value={editMoisture}
                                  onChange={(e) => setEditMoisture(e.target.value)}
                                  className="w-16 px-1.5 py-0.5 border border-emerald-400 rounded text-right"
                                />
                              ) : (
                                `${r.moisture.toFixed(1)}%`
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {isEditing ? (
                                <input
                                  aria-label="Edit pH"
                                  type="number"
                                  step="0.1"
                                  value={editPh}
                                  onChange={(e) => setEditPh(e.target.value)}
                                  className="w-14 px-1.5 py-0.5 border border-emerald-400 rounded text-right"
                                />
                              ) : (
                                r.ph.toFixed(1)
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {isEditing ? (
                                <input
                                  aria-label="Edit temperature"
                                  type="number"
                                  step="0.1"
                                  value={editTemp}
                                  onChange={(e) => setEditTemp(e.target.value)}
                                  className="w-16 px-1.5 py-0.5 border border-emerald-400 rounded text-right"
                                />
                              ) : (
                                `${r.temperature.toFixed(1)}°`
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right text-slate-600">
                              {r.npkN}-{r.npkP}-{r.npkK}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              {isEditing ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => saveEditReading(r)}
                                    aria-label="Save reading edit"
                                    className="p-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingReadingId(null)}
                                    aria-label="Cancel reading edit"
                                    className="p-1 rounded bg-slate-200 text-slate-700 cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => startEditReading(r)}
                                    aria-label={`Edit reading ${r.id}`}
                                    className="p-1 rounded text-slate-600 hover:bg-slate-200 cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteReading(r.fieldId, r.id)}
                                    aria-label={`Delete reading ${r.id}`}
                                    className="p-1 rounded text-rose-600 hover:bg-rose-100 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
