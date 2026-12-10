import React, { useMemo, useState } from 'react';
import {
  Activity,
  Check,
  Clock,
  Cloud,
  Database,
  Droplets,
  FlaskConical,
  Leaf,
  Play,
  Sprout,
  Thermometer,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { ActivityEvent, ASSETS, FieldProfile, UserProfile } from '../data/agriData';
import {
  buildTrendSeriesFromReadings,
  LiveWeatherData,
  SensorReadingRecord,
} from '../utils/farmLogic';
import { ResilientImage } from './BrandMark';

interface MonitoringViewProps {
  field: FieldProfile;
  fields: FieldProfile[];
  onSelectField: (fieldId: string) => void;
  user: UserProfile;
  pumpOn: boolean;
  autoIrrigation: boolean;
  onTogglePump: () => void;
  onToggleAutoIrrigation: () => void;
  onUpdateThreshold: (threshold: number) => void;
  onRunIrrigationNow: () => void;
  activities: ActivityEvent[];
  onDeleteActivity: (logId: string) => void;
  readings: SensorReadingRecord[];
  sseConnected: boolean;
  isCloudSynced: boolean;
  weather: LiveWeatherData | null;
  onOpenDataManager: () => void;
}

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? 0 : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function MonitoringView({
  field,
  fields,
  onSelectField,
  user,
  pumpOn,
  autoIrrigation,
  onTogglePump,
  onToggleAutoIrrigation,
  onUpdateThreshold,
  onRunIrrigationNow,
  activities,
  onDeleteActivity,
  readings,
  sseConnected,
  isCloudSynced,
  weather,
  onOpenDataManager,
}: MonitoringViewProps) {
  const [range, setRange] = useState<'1d' | '1w' | '1m'>('1d');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [showAllActivity, setShowAllActivity] = useState(false);

  const series = useMemo(() => {
    const tf = range === '1d' ? '24h' : range === '1w' ? '7d' : '30d';
    const fieldReadings = readings.filter((r) => r.fieldId === field.id);
    const live = buildTrendSeriesFromReadings(fieldReadings, tf);
    if (live) {
      return {
        labels: live.labels.slice(-11),
        moisture: live.moisture.slice(-11),
        ph: live.ph.slice(-11).map((v) => Number((v * 6.5).toFixed(1))),
        temp: live.temperature.slice(-11),
        isLive: true,
      };
    }
    return { ...field.monitoringTrends[range], isLive: false };
  }, [field, range, readings]);

  const chartGeometry = useMemo(() => {
    const w = 680;
    const h = 220;
    const padLeft = 40;
    const padRight = 18;
    const padTop = 18;
    const padBottom = 30;
    const plotW = w - padLeft - padRight;
    const plotH = h - padTop - padBottom;

    const toPoints = (vals: number[]) =>
      vals.map((v, i) => ({
        x: padLeft + (vals.length === 1 ? plotW / 2 : (i / (vals.length - 1)) * plotW),
        y: padTop + plotH - (Math.min(100, Math.max(0, v)) / 100) * plotH,
        val: v,
      }));

    const moisturePts = toPoints(series.moisture);
    const phPts = toPoints(series.ph);
    const tempPts = toPoints(series.temp);

    return {
      w,
      h,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotW,
      plotH,
      moisturePts,
      phPts,
      tempPts,
      moisturePath: buildSmoothPath(moisturePts),
      phPath: buildSmoothPath(phPts),
      tempPath: buildSmoothPath(tempPts),
    };
  }, [series]);

  const healthRadius = 46;
  const healthCircumference = 2 * Math.PI * healthRadius;
  const healthOffset = healthCircumference * (1 - field.soilHealthScore / 100);

  return (
    <div className="space-y-5">
      {/* Top Panoramic Banner matching AgroSense Smart Crop Monitoring System */}
      <div className="relative rounded-2xl overflow-hidden border border-emerald-900/10 bg-white shadow-sm">
        <div className="relative min-h-[112px] px-5 py-4 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <ResilientImage
            src={ASSETS.farmBanner}
            alt="Sunlit green agricultural fields on the horizon"
            fallbackTitle="Smart Crop Monitoring"
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div
            className="absolute inset-0 bg-gradient-to-r from-[#F4FAF5]/96 via-[#F4FAF5]/86 to-[#F4FAF5]/25"
            aria-hidden="true"
          />

          <div className="relative z-10 flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-700/10 border border-emerald-700/20 flex items-center justify-center text-emerald-700 shrink-0">
              <Sprout className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-xl sm:text-[23px] font-bold tracking-tight text-[#0A3A20] truncate">
                Smart Crop Monitoring System
              </h1>
              <p className="text-xs font-medium text-emerald-900/80 truncate">
                {field.locationLabel}
                {weather
                  ? ` · ${weather.current.temperatureC}°C ${weather.current.condition} · Humidity ${weather.current.humidityPct}%`
                  : ' · Healthy Soil · Smart Farming · Better Yield'}
              </p>
            </div>
          </div>

          <div className="relative z-10 flex flex-wrap xl:flex-nowrap items-center gap-2 shrink-0">
            <select
              aria-label="Select monitored field"
              value={field.id}
              onChange={(e) => onSelectField(e.target.value)}
              className="max-w-[185px] px-2.5 py-2 rounded-lg bg-white/95 border border-emerald-200 text-xs font-semibold text-emerald-950 shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer truncate"
            >
              {fields.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.crop})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onOpenDataManager}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-white/95 hover:bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs font-semibold shadow-sm transition-colors whitespace-nowrap cursor-pointer"
            >
              <Database className="w-3.5 h-3.5 text-emerald-700" />
              <span>Manage Data</span>
            </button>

            <div className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#167F39] text-white text-xs font-semibold shadow-sm whitespace-nowrap">
              <Wifi className="w-3.5 h-3.5" />
              <span>{sseConnected ? 'Live Stream' : 'Reconnecting'}</span>
            </div>

            {isCloudSynced && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-white/95 border border-emerald-200 text-emerald-900 text-xs font-semibold shadow-sm whitespace-nowrap">
                <Cloud className="w-3.5 h-3.5 text-emerald-700" />
                <span>Cloud Sync</span>
              </div>
            )}

            <div className="flex items-center gap-2 bg-white/95 px-2.5 py-1.5 rounded-lg border border-emerald-100 shadow-sm shrink-0">
              <ResilientImage
                src={user.avatarUrl}
                alt={user.name}
                className="w-6 h-6 rounded-full object-cover"
              />
              <span className="text-xs font-semibold text-slate-800 hidden sm:inline whitespace-nowrap">
                {user.name}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 4 Colorful Soft-Tinted KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-[#EEF9EF] border border-emerald-200/80 p-4 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-600/15 text-emerald-700 flex items-center justify-center shrink-0">
            <Thermometer className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-600">Soil Temperature</p>
            <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
              {field.soilTemp.toFixed(1)} °C
            </p>
            <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <Check className="w-3.5 h-3.5" />
              <span>Optimal Range</span>
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-[#EDF5FF] border border-sky-200/80 p-4 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-sky-600/15 text-sky-600 flex items-center justify-center shrink-0">
            <Droplets className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-600">Soil Moisture</p>
            <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
              {field.soilMoisture.toFixed(1)} %
            </p>
            <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-sky-700">
              <Check className="w-3.5 h-3.5" />
              <span>
                {field.soilMoisture >= field.moistureThreshold ? 'Good Level' : 'Below Threshold'}
              </span>
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-[#F2F0FF] border border-indigo-200/80 p-4 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-indigo-600/15 text-indigo-600 flex items-center justify-center shrink-0">
            <FlaskConical className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-600">pH Level</p>
            <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
              {field.phLevel.toFixed(1)}
            </p>
            <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <Check className="w-3.5 h-3.5" />
              <span>Balanced</span>
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-[#F0F9EC] border border-lime-200/90 p-4 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-lime-600/15 text-lime-700 flex items-center justify-center shrink-0">
            <Leaf className="w-6 h-6" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-slate-600 mb-1.5">NPK Values</p>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <span className="block text-[11px] font-semibold text-slate-500">N</span>
                <span className="font-mono text-lg font-bold text-slate-900 tabular-nums">{field.npk.n}</span>
                <span className="block text-[10px] text-slate-500">mg/kg</span>
              </div>
              <div>
                <span className="block text-[11px] font-semibold text-slate-500">P</span>
                <span className="font-mono text-lg font-bold text-slate-900 tabular-nums">{field.npk.p}</span>
                <span className="block text-[10px] text-slate-500">mg/kg</span>
              </div>
              <div>
                <span className="block text-[11px] font-semibold text-slate-500">K</span>
                <span className="font-mono text-lg font-bold text-slate-900 tabular-nums">{field.npk.k}</span>
                <span className="block text-[10px] text-slate-500">mg/kg</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Middle Row: Sensor Trends + Water Pump Control */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Sensor Trends Chart */}
        <div className="lg:col-span-8 rounded-2xl bg-white border border-slate-200/90 p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <Activity className="w-5 h-5 text-emerald-700" />
              <h2 className="font-display text-lg font-bold text-slate-900">Sensor Trends</h2>
              <span className="text-xs text-slate-500">
                · {series.isLive ? 'Live sensor history' : 'Field baseline'}
              </span>
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100">
              {(
                [
                  { id: '1d', label: '1 Day' },
                  { id: '1w', label: '1 Week' },
                  { id: '1m', label: '1 Month' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRange(tab.id)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    range === tab.id
                      ? 'bg-[#167F39] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5 text-xs font-medium text-slate-600 mb-2">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" /> Soil Moisture (%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB]" /> pH Index (×6.5)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#F59E0B]" /> Temperature (°C)
            </span>
          </div>

          <div className="relative w-full">
            <svg
              viewBox={`0 0 ${chartGeometry.w} ${chartGeometry.h}`}
              className="w-full h-auto overflow-visible"
              role="img"
              aria-label="Sensor trends chart for moisture, pH, and temperature"
            >
              <defs>
                <linearGradient id="moistureArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#16A34A" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#16A34A" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {[0, 25, 50, 75, 100].map((tick) => {
                const y =
                  chartGeometry.padTop +
                  chartGeometry.plotH -
                  (tick / 100) * chartGeometry.plotH;
                return (
                  <g key={tick}>
                    <line
                      x1={chartGeometry.padLeft}
                      y1={y}
                      x2={chartGeometry.w - chartGeometry.padRight}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeWidth="1"
                    />
                    <text
                      x={chartGeometry.padLeft - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-mono"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              {chartGeometry.moisturePts.length > 1 && (
                <path
                  d={`${chartGeometry.moisturePath} L ${
                    chartGeometry.moisturePts[chartGeometry.moisturePts.length - 1].x
                  } ${chartGeometry.padTop + chartGeometry.plotH} L ${chartGeometry.moisturePts[0].x} ${
                    chartGeometry.padTop + chartGeometry.plotH
                  } Z`}
                  fill="url(#moistureArea)"
                />
              )}

              <path d={chartGeometry.moisturePath} fill="none" stroke="#16A34A" strokeWidth="2.5" />
              <path d={chartGeometry.phPath} fill="none" stroke="#2563EB" strokeWidth="2.5" />
              <path d={chartGeometry.tempPath} fill="none" stroke="#F59E0B" strokeWidth="2.5" />

              {series.labels.map((lbl, idx) => {
                const ptM = chartGeometry.moisturePts[idx];
                const ptP = chartGeometry.phPts[idx];
                const ptT = chartGeometry.tempPts[idx];
                const isHovered = hoverIdx === idx;
                return (
                  <g key={`${lbl}-${idx}`}>
                    {isHovered && (
                      <line
                        x1={ptM.x}
                        y1={chartGeometry.padTop}
                        x2={ptM.x}
                        y2={chartGeometry.padTop + chartGeometry.plotH}
                        stroke="#94A3B8"
                        strokeDasharray="3 3"
                      />
                    )}
                    <circle cx={ptM.x} cy={ptM.y} r={isHovered ? 4.5 : 3} fill="#16A34A" />
                    <circle cx={ptP.x} cy={ptP.y} r={isHovered ? 4.5 : 3} fill="#2563EB" />
                    <circle cx={ptT.x} cy={ptT.y} r={isHovered ? 4.5 : 3} fill="#F59E0B" />
                    <text
                      x={ptM.x}
                      y={chartGeometry.h - 6}
                      textAnchor="middle"
                      className="fill-slate-500 text-[10px] font-mono"
                    >
                      {lbl}
                    </text>
                    <rect
                      x={ptM.x - 20}
                      y={chartGeometry.padTop}
                      width={40}
                      height={chartGeometry.plotH}
                      fill="transparent"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoverIdx(idx)}
                      onMouseLeave={() => setHoverIdx(null)}
                    />
                  </g>
                );
              })}
            </svg>

            {hoverIdx !== null && series.labels[hoverIdx] && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-1.5 text-xs font-mono tabular-nums text-slate-700">
                <span className="font-semibold text-slate-900">{series.labels[hoverIdx]}</span>
                <span>Moisture: {series.moisture[hoverIdx]}%</span>
                <span>pH: {(series.ph[hoverIdx] / 6.5).toFixed(1)}</span>
                <span>Temp: {series.temp[hoverIdx]}°C</span>
              </div>
            )}
          </div>
        </div>

        {/* Green Water Pump Control Panel */}
        <div className="lg:col-span-4 rounded-2xl bg-gradient-to-br from-[#0F6E31] to-[#0A4E22] text-white p-5 flex flex-col justify-between shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <Droplets className="w-5 h-5 text-emerald-200" />
              <h2 className="font-display text-lg font-bold">Water Pump Control</h2>
            </div>
            <Leaf className="w-5 h-5 text-emerald-300/70" />
          </div>

          <div className="space-y-4">
            {/* Main Pump ON/OFF Card */}
            <div className="rounded-xl bg-white/12 border border-white/15 px-4 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-sky-400/20 flex items-center justify-center text-sky-200">
                  <Droplets className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold">Pump</p>
                  <p className="text-xs text-emerald-100/80">
                    {pumpOn ? 'Active flow · 18 L/min' : 'Standby mode'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-label="Toggle water pump"
                aria-checked={pumpOn}
                onClick={onTogglePump}
                className={`relative inline-flex items-center h-9 w-20 rounded-full p-1 transition-colors cursor-pointer ${
                  pumpOn ? 'bg-[#1EA94C]' : 'bg-slate-600'
                }`}
              >
                <span
                  className={`text-xs font-bold tracking-wide px-2 transition-opacity ${
                    pumpOn ? 'text-white opacity-100' : 'opacity-0'
                  }`}
                >
                  ON
                </span>
                <span
                  className={`absolute top-1 w-7 h-7 rounded-full bg-white shadow transition-transform ${
                    pumpOn ? 'translate-x-11' : 'translate-x-0'
                  }`}
                />
                {!pumpOn && (
                  <span className="ml-auto pr-2 text-xs font-bold text-slate-200">OFF</span>
                )}
              </button>
            </div>

            {/* Auto Irrigation Toggle */}
            <div className="flex items-center justify-between px-1 py-1">
              <div className="flex items-center gap-2.5 text-sm font-medium text-emerald-50">
                <Clock className="w-4 h-4 text-emerald-200" />
                <span>Auto Irrigation</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-label="Toggle auto irrigation"
                aria-checked={autoIrrigation}
                onClick={onToggleAutoIrrigation}
                className={`relative inline-flex items-center h-7 w-16 rounded-full p-1 transition-colors cursor-pointer ${
                  autoIrrigation ? 'bg-[#1EA94C]' : 'bg-white/25'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    autoIrrigation ? 'translate-x-9' : 'translate-x-0'
                  }`}
                />
                <span className="ml-auto pr-1.5 text-[10px] font-bold uppercase">
                  {autoIrrigation ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>

            {/* Auto-Irrigation Threshold Control */}
            <div className="rounded-xl bg-black/15 px-3.5 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="pump-threshold" className="text-emerald-100">
                  Auto-Trigger Moisture &lt;
                </label>
                <span className="font-mono font-bold text-white tabular-nums">
                  {field.moistureThreshold}%
                </span>
              </div>
              <input
                id="pump-threshold"
                type="range"
                min={15}
                max={65}
                value={field.moistureThreshold}
                onChange={(e) => onUpdateThreshold(Number(e.target.value))}
                className="w-full accent-emerald-300 cursor-pointer"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={onRunIrrigationNow}
            className="mt-4 w-full py-2.5 px-4 rounded-xl border border-white/60 bg-white/10 hover:bg-white/20 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Run Now</span>
          </button>
        </div>
      </div>

      {/* Bottom Row: Soil Health Status + Recent Activity + Smart Farming Photo Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Soil Health Status Ring */}
        <div className="lg:col-span-4 rounded-2xl bg-white border border-slate-200/90 p-5 flex flex-col justify-between">
          <div className="flex items-center gap-2 mb-3">
            <Sprout className="w-5 h-5 text-emerald-700" />
            <h2 className="font-display text-base font-bold text-slate-900">Soil Health Status</h2>
          </div>

          <div className="flex items-center gap-5">
            <div className="relative w-28 h-28 shrink-0">
              <svg viewBox="0 0 112 112" className="w-full h-full -rotate-90">
                <circle
                  cx="56"
                  cy="56"
                  r={healthRadius}
                  fill="none"
                  stroke="#E5E7EB"
                  strokeWidth="12"
                />
                <circle
                  cx="56"
                  cy="56"
                  r={healthRadius}
                  fill="none"
                  stroke="#16A34A"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={healthCircumference}
                  strokeDashoffset={healthOffset}
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                  {field.soilHealthScore}%
                </span>
              </div>
            </div>

            <div>
              <p className="font-display text-xl font-bold text-[#16A34A]">
                {field.soilHealthScore >= 85 ? 'Excellent' : field.soilHealthScore >= 70 ? 'Good' : 'Needs Care'}
              </p>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Your soil in <span className="font-semibold text-slate-800">{field.name}</span> is monitored live.
              </p>
            </div>
          </div>
        </div>

        {/* Recent Activity Timeline */}
        <div className="lg:col-span-4 rounded-2xl bg-white border border-slate-200/90 p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-base font-bold text-slate-900">Recent Activity</h2>
            <button
              type="button"
              onClick={() => setShowAllActivity(true)}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
            >
              View All →
            </button>
          </div>

          <ul className="space-y-3">
            {activities.slice(0, 3).map((item) => (
              <li key={item.id} className="flex items-start gap-3 text-xs">
                <span className="mt-1 w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                <span className="font-mono text-slate-500 tabular-nums shrink-0">{item.time}</span>
                <span className="text-slate-800 font-medium">{item.message}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Smart Farming for a Greener Tomorrow Photo Card */}
        <div className="lg:col-span-4 relative rounded-2xl overflow-hidden min-h-[150px] border border-slate-200/90">
          <ResilientImage
            src={ASSETS.sproutSoil}
            alt="Fresh green seedling sprouting from dark fertile soil"
            fallbackTitle="Smart Farming for a Greener Tomorrow"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div
            className="absolute inset-0 bg-gradient-to-r from-black/25 via-black/45 to-black/75"
            aria-hidden="true"
          />
          <div className="relative z-10 h-full p-5 flex flex-col justify-center items-end text-right text-white">
            <p className="font-display text-lg font-bold leading-snug max-w-[180px]">
              Smart Farming
            </p>
            <p className="text-sm font-medium text-emerald-200">
              for a Greener Tomorrow
            </p>
          </div>
        </div>
      </div>

      {/* Activity Modal with Delete Capability */}
      {showAllActivity && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="All Field Activity"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-slate-900">Field Activity Log</h3>
              <button
                type="button"
                onClick={() => setShowAllActivity(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Close activity log"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {activities.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">No activity events recorded yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {activities.map((item) => (
                  <li key={item.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">{item.time}</span>
                      <span className="text-slate-800 truncate">{item.message}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteActivity(item.id)}
                      aria-label={`Delete activity ${item.message}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
