import React, { useMemo, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  Check,
  CloudRain,
  Copy,
  Database,
  Droplets,
  FlaskConical,
  MapPin,
  Radio,
  Send,
  TrendingDown,
  TrendingUp,
  Wifi,
} from 'lucide-react';
import { FieldProfile } from '../data/agriData';
import { buildTrendSeriesFromReadings, SensorReadingRecord } from '../utils/farmLogic';

interface IoTSensorsViewProps {
  field: FieldProfile;
  fields: FieldProfile[];
  onSelectField: (fieldId: string) => void;
  readings: SensorReadingRecord[];
  sseConnected: boolean;
  onOpenDataManager: () => void;
}

interface TrendChartCardProps {
  title: string;
  subtitle: string;
  legendLabel: string;
  labels: string[];
  values: number[];
  yMin: number;
  yMax: number;
  yTicks: number[];
  unit: string;
}

function TrendChartCard({
  title,
  subtitle,
  legendLabel,
  labels,
  values,
  yMin,
  yMax,
  yTicks,
  unit,
}: TrendChartCardProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const w = 520;
  const h = 210;
  const padL = 36;
  const padR = 14;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const pts = values.map((v, i) => ({
    x: padL + (values.length === 1 ? plotW / 2 : (i / (values.length - 1)) * plotW),
    y: padT + plotH - ((Math.min(yMax, Math.max(yMin, v)) - yMin) / (yMax - yMin)) * plotH,
    val: v,
  }));

  const polylinePoints = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <div className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div>
          <h3 className="font-display text-base font-bold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        {hovered !== null && values[hovered] !== undefined && (
          <span className="font-mono text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-0.5 tabular-nums">
            {values[hovered].toFixed(1)} {unit}
          </span>
        )}
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto" role="img" aria-label={title}>
        {yTicks.map((tick) => {
          const y = padT + plotH - ((tick - yMin) / (yMax - yMin)) * plotH;
          return (
            <g key={tick}>
              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#F1F5F9" strokeWidth="1" />
              <line x1={padL - 4} y1={y} x2={padL} y2={y} stroke="#94A3B8" strokeWidth="1" />
              <text x={padL - 7} y={y + 3.5} textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
                {tick}
              </text>
            </g>
          );
        })}

        <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#CBD5E1" strokeWidth="1.2" />
        <line x1={padL} y1={padT + plotH} x2={w - padR} y2={padT + plotH} stroke="#CBD5E1" strokeWidth="1.2" />

        <polyline fill="none" stroke="#34B368" strokeWidth="2" points={polylinePoints} />

        {pts.map((p, idx) => (
          <g key={idx}>
            <circle
              cx={p.x}
              cy={p.y}
              r={hovered === idx ? 4.5 : 3}
              fill="#34B368"
              className="transition-all cursor-pointer"
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
            />
          </g>
        ))}

        {labels.map((lbl, idx) => {
          const x = padL + (labels.length === 1 ? plotW / 2 : (idx / (labels.length - 1)) * plotW);
          return (
            <text key={`${lbl}-${idx}`} x={x} y={h - 6} textAnchor="middle" className="fill-slate-500 text-[9.5px] font-mono">
              {lbl}
            </text>
          );
        })}
      </svg>

      <div className="mt-2 flex items-center justify-center gap-1.5 text-xs font-medium text-[#22A358]">
        <span className="inline-block w-3 h-0.5 bg-[#22A358]" />
        <span>{legendLabel}</span>
      </div>
    </div>
  );
}

export function IoTSensorsView({
  field,
  fields,
  onSelectField,
  readings,
  sseConnected,
  onOpenDataManager,
}: IoTSensorsViewProps) {
  const [timeframe, setTimeframe] = useState<'24h' | '7d' | '30d'>('24h');
  const [showIngestPanel, setShowIngestPanel] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  const [probeMoisture, setProbeMoisture] = useState<string>('31.0');
  const [probeTemp, setProbeTemp] = useState<string>('27.8');
  const [probePh, setProbePh] = useState<string>('6.6');
  const [probeHumidity, setProbeHumidity] = useState<string>('58.5');
  const [probeN, setProbeN] = useState<string>('118');
  const [probeP, setProbeP] = useState<string>('49');
  const [probeK, setProbeK] = useState<string>('101');
  const [ingestBusy, setIngestBusy] = useState<boolean>(false);
  const [ingestFeedback, setIngestFeedback] = useState<string | null>(null);
  const [ingestError, setIngestError] = useState<string | null>(null);

  const activeSeries = useMemo(() => {
    const fieldReadings = readings.filter((r) => r.fieldId === field.id);
    const live = buildTrendSeriesFromReadings(fieldReadings, timeframe);
    if (live) {
      return {
        labels: live.labels,
        moisture: live.moisture,
        ph: live.ph,
        microbial: live.microbial,
        humidity: live.humidity,
        isLive: true,
      };
    }
    return { ...field.iotSeries[timeframe], isLive: false };
  }, [field, readings, timeframe]);

  const subtitle = `${
    timeframe === '24h' ? 'Last 24 hours' : timeframe === '7d' ? 'Last 7 days' : 'Last 30 days'
  } · ${activeSeries.isLive ? 'Live sensor history' : 'Field baseline'}`;

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-app.run.app';
  const curlExample = `curl -X POST "${origin}/api/sensors/ingest" -H "Content-Type: application/json" -d '{"fieldId":"${field.id}","moisture":31.5,"temperature":27.4,"ph":6.6,"humidity":61,"npkN":120,"npkP":48,"npkK":102}'`;

  const handleCopyCurl = async () => {
    try {
      await navigator.clipboard.writeText(curlExample);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleSendProbeReading = async (e: React.FormEvent) => {
    e.preventDefault();
    setIngestBusy(true);
    setIngestError(null);
    setIngestFeedback(null);
    try {
      const res = await fetch('/api/sensors/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fieldId: field.id,
          moisture: Number(probeMoisture),
          temperature: Number(probeTemp),
          ph: Number(probePh),
          humidity: Number(probeHumidity),
          microbialActivity: field.microbialActivity,
          npkN: Number(probeN),
          npkP: Number(probeP),
          npkK: Number(probeK),
          source: 'iot-probe',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Sensor ingest rejected.');
      }
      setIngestFeedback(
        `Broadcasted live reading (${data.reading.moisture}% moisture, pH ${data.reading.ph}) over SSE to ${field.name}.`
      );
    } catch (err: unknown) {
      setIngestError(err instanceof Error ? err.message : 'Unable to send sensor payload.');
    } finally {
      setIngestBusy(false);
    }
  };

  const sensorCards = [
    {
      label: 'Soil Moisture',
      value: `${field.soilMoisture.toFixed(1)}%`,
      status: field.soilMoisture >= field.moistureThreshold ? 'Optimal' : 'Low Moisture',
      delta: field.deltas.moisture,
      up: field.deltas.moistureUp,
      neutral: false,
      icon: Droplets,
    },
    {
      label: 'pH Level',
      value: field.phLevel.toFixed(1),
      status: field.phLevel >= 6.0 && field.phLevel <= 7.5 ? 'Optimal' : 'Attention',
      delta: field.deltas.ph,
      up: field.deltas.phUp,
      neutral: false,
      icon: FlaskConical,
    },
    {
      label: 'Microbial Activity',
      value: `${field.microbialActivity.toFixed(1)}K CFU/ml`,
      status: 'Optimal',
      delta: field.deltas.microbial,
      up: field.deltas.microbialUp,
      neutral: false,
      icon: Activity,
    },
    {
      label: 'Humidity',
      value: `${field.humidity.toFixed(1)}%`,
      status: 'Optimal',
      delta: field.deltas.humidity,
      up: field.deltas.humidityUp,
      neutral: false,
      icon: CloudRain,
    },
    {
      label: 'Battery Level',
      value: `${field.batteryLevel.toFixed(1)}%`,
      status: field.batteryLevel >= 25 ? 'Optimal' : 'Low Battery',
      delta: '0.0%',
      up: true,
      neutral: true,
      icon: BatteryCharging,
    },
    {
      label: 'Signal Strength',
      value: `${field.signalStrength.toFixed(1)}%`,
      status: 'Optimal',
      delta: '0.0%',
      up: true,
      neutral: true,
      icon: Wifi,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header matching Smart_Agriculture_IoT_Dashboard__Enhanced_.jpg */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4 border-b border-slate-200/80">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#25B864]">
            AgriSense
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Smart Agriculture IoT Dashboard ·{' '}
            <span className={sseConnected ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
              {sseConnected ? 'Live SSE Stream Connected' : 'Connecting Stream...'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowIngestPanel((prev) => !prev)}
            className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              showIngestPanel
                ? 'bg-[#167F39] border-[#167F39] text-white'
                : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
            }`}
          >
            <Radio className="w-4 h-4" />
            <span>{showIngestPanel ? 'Hide Probe Ingest' : 'Connect Hardware Probe'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenDataManager}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Database className="w-4 h-4 text-emerald-700" />
            <span>Upload / Edit Data</span>
          </button>

          <div className="flex items-center gap-2.5 bg-white border border-slate-200 rounded-xl px-3.5 py-2 shadow-xs">
            <MapPin className="w-4 h-4 text-slate-600 shrink-0" />
            <div className="text-left">
              <select
                aria-label="Select farm field"
                value={field.id}
                onChange={(e) => onSelectField(e.target.value)}
                className="bg-transparent text-sm font-semibold text-slate-900 focus:outline-none cursor-pointer pr-4"
              >
                {fields.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} · {f.crop} · {f.acres} acres
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500">
                {field.crop} · {field.acres} acres · {field.locationLabel}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Hardware Probe Ingestion & Live Push Console */}
      {showIngestPanel && (
        <div className="rounded-2xl bg-white border border-emerald-200 p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                IoT Hardware Probe Ingestion (POST /api/sensors/ingest)
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Point ESP32, Arduino, or LoRaWAN webhooks to this endpoint to stream readings over SSE and trigger auto-irrigation when moisture drops below {field.moistureThreshold}%.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyCurl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied cURL' : 'Copy cURL'}</span>
            </button>
          </div>

          <pre className="rounded-xl bg-slate-950 text-emerald-200 text-[11px] font-mono p-3.5 overflow-x-auto">
            {curlExample}
          </pre>

          <form onSubmit={handleSendProbeReading} className="space-y-3 pt-1">
            <p className="text-xs font-semibold text-slate-700">
              Send Live Probe Reading to {field.name} (Field ID: <span className="font-mono">{field.id}</span>)
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
              <div>
                <label htmlFor="probe-moisture" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Moisture (%)
                </label>
                <input
                  id="probe-moisture"
                  type="number"
                  step="0.1"
                  value={probeMoisture}
                  onChange={(e) => setProbeMoisture(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs"
                />
              </div>
              <div>
                <label htmlFor="probe-temp" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Temp (°C)
                </label>
                <input
                  id="probe-temp"
                  type="number"
                  step="0.1"
                  value={probeTemp}
                  onChange={(e) => setProbeTemp(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs"
                />
              </div>
              <div>
                <label htmlFor="probe-ph" className="block text-[11px] font-medium text-slate-600 mb-1">
                  pH
                </label>
                <input
                  id="probe-ph"
                  type="number"
                  step="0.1"
                  value={probePh}
                  onChange={(e) => setProbePh(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs"
                />
              </div>
              <div>
                <label htmlFor="probe-humidity" className="block text-[11px] font-medium text-slate-600 mb-1">
                  Humidity (%)
                </label>
                <input
                  id="probe-humidity"
                  type="number"
                  step="0.1"
                  value={probeHumidity}
                  onChange={(e) => setProbeHumidity(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs"
                />
              </div>
              <div>
                <label htmlFor="probe-n" className="block text-[11px] font-medium text-slate-600 mb-1">
                  N (mg/kg)
                </label>
                <input
                  id="probe-n"
                  type="number"
                  value={probeN}
                  onChange={(e) => setProbeN(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs"
                />
              </div>
              <div>
                <label htmlFor="probe-p" className="block text-[11px] font-medium text-slate-600 mb-1">
                  P (mg/kg)
                </label>
                <input
                  id="probe-p"
                  type="number"
                  value={probeP}
                  onChange={(e) => setProbeP(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs"
                />
              </div>
              <div>
                <label htmlFor="probe-k" className="block text-[11px] font-medium text-slate-600 mb-1">
                  K (mg/kg)
                </label>
                <input
                  id="probe-k"
                  type="number"
                  value={probeK}
                  onChange={(e) => setProbeK(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs">
                {ingestFeedback && <span className="font-medium text-emerald-700">{ingestFeedback}</span>}
                {ingestError && <span role="alert" className="font-medium text-rose-700">{ingestError}</span>}
              </div>
              <button
                type="submit"
                disabled={ingestBusy}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#167F39] hover:bg-[#11642D] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{ingestBusy ? 'Pushing...' : 'Push Live Sensor Reading'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 6 KPI Sensor Cards (2 rows of 3) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {sensorCards.map((card) => {
          const Icon = card.icon;
          const isOptimal = card.status === 'Optimal';
          return (
            <div
              key={card.label}
              className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs flex flex-col justify-between gap-3"
            >
              <div className="flex items-start justify-between">
                <span className="text-sm font-medium text-slate-700">{card.label}</span>
                <div className="w-9 h-9 rounded-lg bg-[#E9F8EF] text-[#22A358] flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
              </div>

              <div className="font-mono text-[26px] font-bold text-slate-950 tabular-nums tracking-tight">
                {card.value}
              </div>

              <div className="flex items-center justify-between pt-1">
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold ${
                    isOptimal ? 'bg-[#22C55E] text-white' : 'bg-amber-500 text-white'
                  }`}
                >
                  {card.status}
                </span>

                <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-600 tabular-nums">
                  {card.neutral ? (
                    <span>—</span>
                  ) : card.up ? (
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5 text-rose-500" />
                  )}
                  <span>{card.delta}</span>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Timeframe Segmented Switcher */}
      <div className="flex justify-end">
        <div className="inline-flex items-center gap-1.5">
          {(
            [
              { id: '24h', label: '24 Hours' },
              { id: '7d', label: '7 Days' },
              { id: '30d', label: '30 Days' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTimeframe(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                timeframe === tab.id
                  ? 'bg-[#22C55E] border-[#22C55E] text-white shadow-xs'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 4 Trend Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <TrendChartCard
          title="Soil Moisture Trend"
          subtitle={subtitle}
          legendLabel="Soil Moisture (%)"
          labels={activeSeries.labels}
          values={activeSeries.moisture}
          yMin={0}
          yMax={80}
          yTicks={[0, 20, 40, 60, 80]}
          unit="%"
        />
        <TrendChartCard
          title="pH Level Trend"
          subtitle={subtitle}
          legendLabel="pH Level"
          labels={activeSeries.labels}
          values={activeSeries.ph}
          yMin={0}
          yMax={8}
          yTicks={[0, 2, 4, 6, 8]}
          unit="pH"
        />
        <TrendChartCard
          title="Microbial Activity Trend"
          subtitle={subtitle}
          legendLabel="Microbial Activity (K CFU/ml)"
          labels={activeSeries.labels}
          values={activeSeries.microbial}
          yMin={0}
          yMax={60}
          yTicks={[0, 15, 30, 45, 60]}
          unit="K"
        />
        <TrendChartCard
          title="Humidity Trend"
          subtitle={subtitle}
          legendLabel="Relative Humidity (%)"
          labels={activeSeries.labels}
          values={activeSeries.humidity}
          yMin={30}
          yMax={100}
          yTicks={[30, 50, 70, 90, 100]}
          unit="%"
        />
      </div>
    </div>
  );
}
