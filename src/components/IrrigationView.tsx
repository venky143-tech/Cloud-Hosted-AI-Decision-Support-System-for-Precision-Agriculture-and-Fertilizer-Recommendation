import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSun,
  Droplets,
  MapPin,
  RefreshCw,
  Sun,
  Wind,
} from 'lucide-react';
import { ASSETS, FARM_LOCATION_PRESETS, FieldProfile } from '../data/agriData';
import {
  LiveWeatherData,
  projectSoilMoistureFromWeather,
  WeatherDay,
} from '../utils/farmLogic';
import { ResilientImage } from './BrandMark';

interface IrrigationViewProps {
  field: FieldProfile;
  fields: FieldProfile[];
  onSelectField: (fieldId: string) => void;
  onRunIrrigationNow: () => void;
  onUpdateFieldCoords: (
    fieldId: string,
    coords: { latitude: number; longitude: number; locationLabel: string }
  ) => Promise<void>;
  weather: LiveWeatherData | null;
  weatherLoading: boolean;
  weatherError: string | null;
  onRefreshWeather: () => void;
}

function WeatherConditionIcon({
  condition,
  className = 'w-5 h-5',
}: {
  condition: WeatherDay['condition'];
  className?: string;
}) {
  if (condition === 'Clear') return <Sun className={`${className} text-amber-500`} />;
  if (condition === 'Partly Cloudy') return <CloudSun className={`${className} text-amber-500`} />;
  if (condition === 'Cloudy') return <Cloud className={`${className} text-slate-500`} />;
  if (condition === 'Storm') return <CloudLightning className={`${className} text-indigo-600`} />;
  return <CloudRain className={`${className} text-sky-600`} />;
}

export function IrrigationView({
  field,
  fields,
  onSelectField,
  onRunIrrigationNow,
  onUpdateFieldCoords,
  weather,
  weatherLoading,
  weatherError,
  onRefreshWeather,
}: IrrigationViewProps) {
  const [horizon, setHorizon] = useState<'7d' | '14d'>('7d');
  const [selectedStressIdx, setSelectedStressIdx] = useState<number>(6);
  const [scheduledSlot, setScheduledSlot] = useState<string | null>(null);
  const [editingCoords, setEditingCoords] = useState<boolean>(false);
  const [latInput, setLatInput] = useState<string>(String(field.latitude));
  const [lonInput, setLonInput] = useState<string>(String(field.longitude));
  const [labelInput, setLabelInput] = useState<string>(field.locationLabel);
  const [coordError, setCoordError] = useState<string | null>(null);
  const [savingCoords, setSavingCoords] = useState<boolean>(false);

  const projection = useMemo(() => {
    if (weather && weather.daily.length > 0) {
      return projectSoilMoistureFromWeather(field.soilMoisture, weather.daily, 20);
    }
    return {
      labels: ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Day 6', 'Day 7'],
      projectedNoIrrigation: [40, 38, 35, 32, 29, 25, 22],
      projectedWithIrrigation: [40, 46, 44, 41, 39, 36, 34],
      recommendedMm: 20,
      stressDays: [
        { day: 'Day 1', val: 40, state: 'Healthy' as const },
        { day: 'Day 2', val: 38, state: 'Healthy' as const },
        { day: 'Day 3', val: 35, state: 'Healthy' as const },
        { day: 'Day 4', val: 32, state: 'Healthy' as const },
        { day: 'Day 5', val: 29, state: 'Warning' as const },
        { day: 'Day 6', val: 25, state: 'Warning' as const },
        { day: 'Day 7', val: 18, state: 'Critical' as const },
      ],
    };
  }, [field.soilMoisture, weather]);

  const safeStressIdx = Math.min(selectedStressIdx, Math.max(0, projection.stressDays.length - 1));
  const selectedBar = projection.stressDays[safeStressIdx] ?? projection.stressDays[0];

  const handleOpenCoordEdit = () => {
    setLatInput(String(field.latitude));
    setLonInput(String(field.longitude));
    setLabelInput(field.locationLabel);
    setCoordError(null);
    setEditingCoords((prev) => !prev);
  };

  const handleSaveCoords = async (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(latInput);
    const lon = Number(lonInput);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      setCoordError('Enter valid coordinates: latitude (-90..90) and longitude (-180..180).');
      return;
    }
    setSavingCoords(true);
    setCoordError(null);
    try {
      await onUpdateFieldCoords(field.id, {
        latitude: lat,
        longitude: lon,
        locationLabel: labelInput.trim() || `${lat.toFixed(2)}, ${lon.toFixed(2)}`,
      });
      setEditingCoords(false);
    } catch (err: unknown) {
      setCoordError(err instanceof Error ? err.message : 'Unable to save coordinates.');
    } finally {
      setSavingCoords(false);
    }
  };

  const rainfallRisk = weather?.rainfallRisk;
  const riskBadgeClass =
    rainfallRisk?.level === 'High'
      ? 'bg-sky-100 border-sky-300 text-sky-900'
      : rainfallRisk?.level === 'Moderate'
      ? 'bg-amber-50 border-amber-300 text-amber-900'
      : 'bg-emerald-50 border-emerald-200 text-emerald-900';

  const maxChartVal = Math.max(
    60,
    ...projection.projectedNoIrrigation,
    ...projection.projectedWithIrrigation
  );

  return (
    <div className="space-y-4">
      {/* Dark Teal-Green Top Header matching Irrigation Decision Support Stitch export */}
      <div className="rounded-2xl bg-[#274E46] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5">
          <Droplets className="w-5 h-5 text-emerald-300" />
          <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight">
            Irrigation Decision Support
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <div className="inline-flex items-center gap-1.5 bg-white/10 rounded-lg px-3 py-1.5">
            <MapPin className="w-3.5 h-3.5 text-emerald-300" />
            <span className="font-mono tabular-nums">
              {field.latitude.toFixed(3)}, {field.longitude.toFixed(3)}
            </span>
          </div>

          <div className="inline-flex items-center gap-1.5 bg-white/10 rounded-lg px-3 py-1.5">
            <MapPin className="w-3.5 h-3.5 text-emerald-300" />
            <select
              aria-label="Select irrigation field"
              value={field.id}
              onChange={(e) => onSelectField(e.target.value)}
              className="bg-transparent font-semibold text-white focus:outline-none cursor-pointer"
            >
              {fields.map((f) => (
                <option key={f.id} value={f.id} className="text-slate-900">
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onRefreshWeather}
            disabled={weatherLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
            <span>{weatherLoading ? 'Updating...' : 'Refresh Weather'}</span>
          </button>

          <div className="inline-flex items-center rounded-lg border border-white/25 overflow-hidden">
            <button
              type="button"
              onClick={() => setHorizon('7d')}
              className={`px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                horizon === '7d' ? 'bg-white/20 text-white' : 'text-emerald-100 hover:bg-white/10'
              }`}
            >
              7 days · live
            </button>
            <button
              type="button"
              onClick={() => setHorizon('14d')}
              className={`px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                horizon === '14d' ? 'bg-white/20 text-white' : 'text-emerald-100 hover:bg-white/10'
              }`}
            >
              Outlook
            </button>
          </div>
        </div>
      </div>

      {/* Live Weather Error Notice if Open-Meteo unreachable */}
      {weatherError && (
        <div role="alert" className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-xs text-amber-900 flex items-center justify-between gap-3">
          <span>Live Open-Meteo weather error: {weatherError}</span>
          <button
            type="button"
            onClick={onRefreshWeather}
            className="font-semibold underline cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Main 2-Column Decision Support Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left Column: Field Overview + Coordinates Editor + Live Open-Meteo Weather */}
        <div className="lg:col-span-4 rounded-2xl bg-white border border-slate-200/90 p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-lg font-bold text-slate-900">Field Overview</h2>
              <button
                type="button"
                onClick={handleOpenCoordEdit}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
              >
                {editingCoords ? 'Cancel GPS' : 'Edit GPS'}
              </button>
            </div>

            {editingCoords && (
              <form
                onSubmit={handleSaveCoords}
                className="mb-3 rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5"
              >
                <select
                  aria-label="Choose location preset"
                  value=""
                  onChange={(e) => {
                    const preset = FARM_LOCATION_PRESETS.find((p) => p.label === e.target.value);
                    if (preset) {
                      setLatInput(String(preset.lat));
                      setLonInput(String(preset.lon));
                      setLabelInput(preset.label);
                    }
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  <option value="">Select preset farming region...</option>
                  {FARM_LOCATION_PRESETS.map((p) => (
                    <option key={p.label} value={p.label}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="irr-lat" className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Latitude
                    </label>
                    <input
                      id="irr-lat"
                      type="number"
                      step="0.0001"
                      value={latInput}
                      onChange={(e) => setLatInput(e.target.value)}
                      className="w-full px-2 py-1 rounded border border-slate-300 bg-white font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="irr-lon" className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                      Longitude
                    </label>
                    <input
                      id="irr-lon"
                      type="number"
                      step="0.0001"
                      value={lonInput}
                      onChange={(e) => setLonInput(e.target.value)}
                      className="w-full px-2 py-1 rounded border border-slate-300 bg-white font-mono text-xs"
                    />
                  </div>
                </div>
                <input
                  aria-label="Location label"
                  type="text"
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  placeholder="Region name"
                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs"
                />
                {coordError && <p className="text-[11px] text-rose-700">{coordError}</p>}
                <button
                  type="submit"
                  disabled={savingCoords}
                  className="w-full py-1.5 rounded-lg bg-[#167F39] hover:bg-[#11642D] text-white text-xs font-semibold cursor-pointer"
                >
                  {savingCoords ? 'Saving...' : 'Save Location & Fetch Weather'}
                </button>
              </form>
            )}

            <div className="relative h-40 rounded-xl overflow-hidden border border-slate-200">
              <ResilientImage
                src={ASSETS.fieldAerialMap}
                alt={`Aerial overview of ${field.name}`}
                fallbackTitle={field.name}
                className="w-full h-full object-cover"
              />
              <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
                <div className="w-8 h-8 rounded-full bg-[#245C9E] border-2 border-white shadow-md flex items-center justify-center text-white">
                  <MapPin className="w-4 h-4" />
                </div>
                <span className="mt-1 px-2 py-0.5 rounded bg-black/75 text-[10px] font-semibold text-white whitespace-nowrap">
                  {field.name} · {field.locationLabel}
                </span>
              </div>
            </div>
          </div>

          {/* Live Ambient Conditions + Rainfall Risk (Open-Meteo) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CloudSun className="w-4 h-4 text-[#245C9E]" />
                <h3 className="text-sm font-bold text-slate-800">Live Weather (Open-Meteo)</h3>
              </div>
              {weather && (
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {weather.current.temperatureC}°C · {weather.current.humidityPct}% RH
                </span>
              )}
            </div>

            {weather && (
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2">
                  <span className="block text-[10px] text-slate-500">Ambient Humidity</span>
                  <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {weather.current.humidityPct}%
                  </span>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2">
                  <span className="block text-[10px] text-slate-500">Wind Speed</span>
                  <span className="inline-flex items-center justify-center gap-0.5 font-mono text-xs font-bold text-slate-900 tabular-nums whitespace-nowrap">
                    <Wind className="w-3 h-3 text-slate-500 shrink-0" />
                    {weather.current.windSpeedKmh} km/h
                  </span>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2">
                  <span className="block text-[10px] text-slate-500">48h Rain</span>
                  <span className="font-mono text-sm font-bold text-sky-700 tabular-nums">
                    {weather.rainfallRisk.next48hRainMm} mm
                  </span>
                </div>
              </div>
            )}

            {/* 5-Day Live Weather Strip */}
            <div className="grid grid-cols-5 gap-1.5 text-center">
              {(weather?.daily.slice(0, 5) ?? []).map((day) => (
                <div
                  key={day.date}
                  className="rounded-xl bg-slate-50 border border-slate-200/80 py-2 px-1 flex flex-col items-center gap-1"
                >
                  <span className="text-[10px] font-semibold text-slate-500">
                    {day.dayLabel.split(',')[0]}
                  </span>
                  <WeatherConditionIcon condition={day.condition} className="w-4 h-4" />
                  <span className="font-mono text-xs font-bold text-slate-800 tabular-nums">
                    {Math.round(day.tempMax)}°C
                  </span>
                  <span className="font-mono text-[10px] text-sky-700 tabular-nums">
                    {day.precipProbPct}%
                  </span>
                </div>
              ))}
              {(!weather || weather.daily.length === 0) &&
                ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((d) => (
                  <div
                    key={d}
                    className="rounded-xl bg-slate-50 border border-slate-200/80 py-3 px-1 text-[10px] text-slate-400 animate-pulse"
                  >
                    {d}
                  </div>
                ))}
            </div>

            {rainfallRisk && (
              <div className={`rounded-xl border px-3 py-2.5 text-xs ${riskBadgeClass}`}>
                <p className="font-bold">
                  Rainfall Risk: {rainfallRisk.level} ({rainfallRisk.maxProbabilityPct}% chance)
                </p>
                <p className="mt-0.5 text-[11px] opacity-90 leading-relaxed">{rainfallRisk.advisory}</p>
              </div>
            )}
          </div>

          {/* Irrigation Schedule Recommendations */}
          <div className="pt-2 border-t border-slate-100">
            <h3 className="font-display text-base font-bold text-slate-900 mb-2">
              Irrigation Windows
            </h3>
            <div className="space-y-2 text-xs">
              {[
                `Tomorrow 06:00 AM – 09:00 AM (${projection.recommendedMm || 15} mm)`,
                `${projection.labels[2] || 'Day 3'} 05:30 PM – 08:00 PM`,
                `${projection.labels[4] || 'Day 5'} 06:00 AM – 08:30 AM`,
              ].map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setScheduledSlot(slot)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                    scheduledSlot === slot
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#1F7A3D] shrink-0" />
                    <span className="font-mono text-[11px] truncate">{slot}</span>
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-700 shrink-0 ml-2">
                    {scheduledSlot === slot ? 'Selected' : 'Select'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Soil Moisture Forecast Chart + Bottom Gauge & Water Stress Bars */}
        <div className="lg:col-span-8 flex flex-col gap-4">
          {/* Top: Soil Moisture Forecast Chart driven by live ET0 & rain */}
          <div className="rounded-2xl bg-white border border-slate-200/90 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Soil Moisture Forecast (ET₀ &amp; Rainfall Adjusted)
                </h2>
                <p className="text-xs text-slate-500">
                  Calculated from live {field.soilMoisture.toFixed(1)}% soil moisture and 7-day Open-Meteo evapotranspiration
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#E6F4EB] border border-emerald-200 text-xs font-semibold text-emerald-900">
                ↓ Target irrigation window
              </span>
            </div>

            <div className="relative w-full">
              <svg viewBox="0 0 700 220" className="w-full h-auto" role="img" aria-label="Soil Moisture Forecast Chart">
                <rect x="44" y="16" width="636" height="92" fill="#FEF9C3" fillOpacity="0.35" />
                <rect x="190" y="24" width="490" height="100" fill="#DCFCE7" fillOpacity="0.45" />
                <rect x="44" y="132" width="636" height="24" fill="#FDE68A" fillOpacity="0.65" />
                <rect x="44" y="156" width="636" height="26" fill="#FECACA" fillOpacity="0.7" />

                {[60, 50, 40, 30, 20, 10].map((tick) => {
                  const y = 20 + ((maxChartVal - tick) / maxChartVal) * 155;
                  return (
                    <g key={tick}>
                      <line x1="44" y1={y} x2="680" y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                      <text x="38" y={y + 3.5} textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
                        {tick}%
                      </text>
                    </g>
                  );
                })}

                <line x1="190" y1="16" x2="190" y2="182" stroke="#16A34A" strokeDasharray="4 4" strokeWidth="1.2" />

                {/* Projected No-Irrigation Curve (Solid Blue) */}
                <polyline
                  fill="none"
                  stroke="#1D5E96"
                  strokeWidth="2.5"
                  points={projection.projectedNoIrrigation
                    .map(
                      (val, i, arr) =>
                        `${58 + (i / Math.max(1, arr.length - 1)) * 600},${
                          20 + ((maxChartVal - val) / maxChartVal) * 155
                        }`
                    )
                    .join(' ')}
                />
                {projection.projectedNoIrrigation.map((val, i, arr) => (
                  <circle
                    key={`a-${i}`}
                    cx={58 + (i / Math.max(1, arr.length - 1)) * 600}
                    cy={20 + ((maxChartVal - val) / maxChartVal) * 155}
                    r="3.5"
                    fill="#1D5E96"
                  />
                ))}

                {/* Projected With-Irrigation Curve (Dashed Green) */}
                <polyline
                  fill="none"
                  stroke="#1E7D42"
                  strokeWidth="2.2"
                  strokeDasharray="5 4"
                  points={projection.projectedWithIrrigation
                    .map(
                      (val, i, arr) =>
                        `${58 + (i / Math.max(1, arr.length - 1)) * 600},${
                          20 + ((maxChartVal - val) / maxChartVal) * 155
                        }`
                    )
                    .join(' ')}
                />
                {projection.projectedWithIrrigation.map((val, i, arr) => (
                  <circle
                    key={`p-${i}`}
                    cx={58 + (i / Math.max(1, arr.length - 1)) * 600}
                    cy={20 + ((maxChartVal - val) / maxChartVal) * 155}
                    r="3"
                    fill="#1E7D42"
                  />
                ))}

                {projection.labels.map((day, idx, arr) => (
                  <text
                    key={`${day}-${idx}`}
                    x={58 + (idx / Math.max(1, arr.length - 1)) * 600}
                    y="204"
                    textAnchor="middle"
                    className={`text-[10.5px] font-medium ${
                      idx === 1 ? 'fill-emerald-700 font-semibold' : 'fill-slate-600'
                    }`}
                  >
                    {day}
                  </text>
                ))}
              </svg>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
              <div className="flex flex-wrap items-center gap-5">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                  <span className="w-4 h-0.5 bg-[#1D5E96]" /> Without Irrigation (Current: {field.soilMoisture.toFixed(1)}%)
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                  <span className="w-4 h-0.5 border-t-2 border-dashed border-[#1E7D42]" /> With +20 mm Irrigation
                </span>
              </div>

              <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
                <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" /> Threshold {field.moistureThreshold}%
                </span>
                <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" /> Critical 20%
                </span>
              </div>
            </div>
          </div>

          {/* Bottom Split: Semi-Circular Irrigation Gauge + Upcoming Water Stress Bar Chart */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1">
            <div className="rounded-2xl bg-white border border-slate-200/90 p-5 flex flex-col justify-between gap-4">
              <h3 className="font-display text-base font-bold text-slate-900">
                Irrigation Recommendation
              </h3>

              <div className="flex items-center gap-4">
                <div className="w-32 shrink-0 flex flex-col items-center">
                  <svg viewBox="0 0 120 72" className="w-full h-auto">
                    <path d="M 14 60 A 46 46 0 0 1 42 20" fill="none" stroke="#DC2626" strokeWidth="12" />
                    <path d="M 44 19 A 46 46 0 0 1 78 19" fill="none" stroke="#FACC15" strokeWidth="12" />
                    <path d="M 80 20 A 46 46 0 0 1 106 60" fill="none" stroke="#228B4E" strokeWidth="12" />
                    <line
                      x1="60"
                      y1="60"
                      x2={60 + Math.cos(Math.PI - (Math.min(30, projection.recommendedMm) / 30) * Math.PI) * 34}
                      y2={60 - Math.sin((Math.min(30, projection.recommendedMm) / 30) * Math.PI) * 34}
                      stroke="#1E293B"
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                    <circle cx="60" cy="60" r="5" fill="#1E293B" />
                  </svg>
                  <div className="w-full flex justify-between text-[11px] font-mono font-semibold text-slate-700 px-1 tabular-nums">
                    <span>0 mm</span>
                    <span>15 mm</span>
                    <span>30 mm</span>
                  </div>
                </div>

                <div className="space-y-1 text-xs text-slate-700">
                  <p className="font-semibold text-slate-900">
                    Recommended Dose: <span className="font-mono">{projection.recommendedMm} mm</span>
                  </p>
                  <p>
                    Auto-Irrigation:{' '}
                    <span className="font-semibold text-emerald-700">
                      {field.autoIrrigation ? `Active (< ${field.moistureThreshold}%)` : 'Paused'}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Pump is currently <span className="font-semibold">{field.pumpOn ? 'ON' : 'OFF'}</span>.
                  </p>
                </div>
              </div>

              <div
                className={`rounded-xl border p-3 flex items-start gap-2.5 ${
                  rainfallRisk?.level === 'High'
                    ? 'bg-sky-50 border-sky-200 text-sky-900'
                    : projection.recommendedMm >= 12
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-bold">
                    {rainfallRisk?.level === 'High'
                      ? 'Rain Hold Advisory'
                      : projection.recommendedMm >= 12
                      ? 'Water Depletion Alert'
                      : 'Soil Moisture Stable'}
                  </p>
                  <p className="text-[11px] mt-0.5 opacity-90">
                    {rainfallRisk?.advisory || 'Schedule irrigation during early morning hours to minimize evaporation.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onRunIrrigationNow}
                className="w-full py-2 px-4 rounded-lg bg-[#167F39] hover:bg-[#11642D] text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {scheduledSlot
                    ? `Run Selected Window`
                    : `Trigger ${projection.recommendedMm || 20} mm Irrigation Cycle`}
                </span>
              </button>
            </div>

            {/* Upcoming Water Stress Bars */}
            <div className="rounded-2xl bg-white border border-slate-200/90 p-5 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-slate-900">Upcoming Water Stress</h3>
                <div className="flex items-center gap-3 text-[11px] font-medium text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#2E8B57]" /> Healthy
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#FACC15]" /> Warning
                  </span>
                </div>
              </div>

              {selectedBar && (
                <div className="flex justify-end">
                  <div className="rounded-lg bg-[#1F2429] text-white px-3 py-1.5 text-[11px] shadow-md">
                    <p className="text-slate-300">Predicted Soil Moisture ({selectedBar.day})</p>
                    <p className="font-mono font-bold text-emerald-300 tabular-nums">
                      {selectedBar.val}% · {selectedBar.state}
                    </p>
                  </div>
                </div>
              )}

              <div className="flex items-end gap-2 h-36 pt-2 border-b border-slate-200">
                <div className="flex flex-col justify-between h-full text-[10px] font-mono text-slate-400 pr-1 pb-5">
                  <span>60%</span>
                  <span>45%</span>
                  <span>30%</span>
                  <span>15%</span>
                </div>

                <div className="flex-1 grid grid-cols-7 gap-2 items-end h-full">
                  {projection.stressDays.map((bar, idx) => {
                    const heightPct = Math.max(16, Math.min(100, Math.round((bar.val / 60) * 100)));
                    const barColor =
                      bar.state === 'Healthy'
                        ? 'bg-gradient-to-t from-[#9FD07C] to-[#2E8B57]'
                        : bar.state === 'Warning'
                        ? 'bg-gradient-to-t from-[#FDE68A] to-[#CA8A04]'
                        : 'bg-gradient-to-t from-[#FCA5A5] to-[#DC2626]';
                    const isSelected = safeStressIdx === idx;
                    return (
                      <button
                        key={`${bar.day}-${idx}`}
                        type="button"
                        onClick={() => setSelectedStressIdx(idx)}
                        className="h-full flex flex-col justify-end items-center gap-1.5 group cursor-pointer"
                      >
                        <div
                          style={{ height: `${heightPct}%` }}
                          className={`w-full rounded-t-sm transition-transform ${barColor} ${
                            isSelected ? 'ring-2 ring-slate-900 ring-offset-1' : 'group-hover:opacity-90'
                          }`}
                        />
                        <span className="text-[10px] font-medium text-slate-600">{bar.day}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-slate-700 pt-1">
                <Droplets className="w-3.5 h-3.5 text-[#1D5E96]" />
                <span>
                  Soil Moisture Outlook:{' '}
                  {selectedBar && selectedBar.val >= 30 ? 'stable' : 'depletion risk'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
