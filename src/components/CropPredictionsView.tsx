import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  CheckCircle2,
  ExternalLink,
  Globe,
  Info,
  Loader2,
  RefreshCw,
  Search,
} from 'lucide-react';
import { ASSETS, CROP_PREDICTION_DATASETS, FieldProfile } from '../data/agriData';
import { isSafeHttpUrl } from '../utils/farmLogic';
import { ResilientImage } from './BrandMark';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface MarketCitation {
  title: string;
  uri: string;
}

interface LiveMarketQuote {
  headlinePrice: string;
  trendDirection: string;
  weeklyChange: string;
  marketSummary: string;
  sellingTip: string;
  fetchedAt: string;
}

function buildSmoothAreaPath(points: { x: number; y: number }[], baseY: number) {
  if (points.length === 0) return { line: '', area: '' };
  let line = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? 0 : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    line += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  const area = `${line} L ${last.x.toFixed(1)} ${baseY.toFixed(1)} L ${points[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`;
  return { line, area };
}

export function CropPredictionsView({ field }: { field: FieldProfile }) {
  const [selectedCrop, setSelectedCrop] = useState<string>('Corn & Soybeans');
  const [season, setSeason] = useState<string>('2025-2026');
  const [subMode, setSubMode] = useState<'Forecasts' | 'Prices' | 'Yield' | 'Moisture' | 'Soil Index'>('Prices');
  const [activeMetricTab, setActiveMetricTab] = useState<number>(0);
  const [showDataOverlay, setShowDataOverlay] = useState<boolean>(true);
  const [bookmarked, setBookmarked] = useState<boolean>(false);
  const [hoverMonth, setHoverMonth] = useState<number | null>(null);

  const [marketLoading, setMarketLoading] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [liveMarket, setLiveMarket] = useState<LiveMarketQuote | null>(null);
  const [citations, setCitations] = useState<MarketCitation[]>([]);

  const dataset = CROP_PREDICTION_DATASETS[selectedCrop] ?? CROP_PREDICTION_DATASETS['Corn & Soybeans'];

  const handleFetchLiveMarket = async () => {
    setMarketLoading(true);
    setMarketError(null);
    try {
      const res = await fetch('/api/market/prices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          crop: selectedCrop,
          location: field.locationLabel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to fetch live market prices.');
      }
      setLiveMarket(data.market);
      setCitations(Array.isArray(data.citations) ? data.citations : []);
    } catch (err: unknown) {
      setMarketError(err instanceof Error ? err.message : 'Unable to fetch live market feed.');
    } finally {
      setMarketLoading(false);
    }
  };

  const adjustedMonthly = useMemo(() => {
    const modeOffset =
      subMode === 'Prices'
        ? 0
        : subMode === 'Yield'
        ? 4
        : subMode === 'Forecasts'
        ? -2
        : subMode === 'Moisture'
        ? -5
        : 2;
    const seasonOffset = season === '2026-2027' ? 3 : season === '2024-2025' ? -4 : 0;
    return dataset.monthlyIndex.map((v) => Math.min(98, Math.max(12, v + modeOffset + seasonOffset)));
  }, [dataset, subMode, season]);

  const chart = useMemo(() => {
    const w = 960;
    const h = 175;
    const padL = 42;
    const padR = 20;
    const padT = 26;
    const padB = 26;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const baseY = padT + plotH;

    const pts = adjustedMonthly.map((val, idx) => ({
      x: padL + (idx / (adjustedMonthly.length - 1)) * plotW,
      y: padT + plotH - (val / 100) * plotH,
      val,
    }));

    const { line, area } = buildSmoothAreaPath(pts, baseY);
    return { w, h, padL, padR, padT, padB, plotW, plotH, baseY, pts, line, area };
  }, [adjustedMonthly]);

  const metricTabs = [
    dataset.yieldPerHa,
    liveMarket?.headlinePrice || dataset.pricePerTon,
    dataset.yieldPerAc,
    dataset.totalValue,
  ];

  const peak1 = chart.pts[dataset.peak1MonthIdx];
  const peak2 = chart.pts[dataset.peak2MonthIdx];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Crop Predictions
            </h1>
            <span
              title="Seasonal forecast combining satellite NDVI, soil telemetry, and live web-grounded commodity rates"
              className="text-slate-400 hover:text-slate-600 cursor-help"
            >
              <Info className="w-4 h-4" />
            </span>

            <div className="hidden xl:flex items-center gap-1 ml-3 p-1 rounded-lg bg-slate-100">
              {(['Forecasts', 'Prices', 'Yield', 'Moisture', 'Soil Index'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setSubMode(tab)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    subMode === tab
                      ? 'bg-[#E6F4EC] text-[#0E6837] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleFetchLiveMarket}
              disabled={marketLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0C6E3B] hover:bg-[#09552D] disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              {marketLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Globe className="w-3.5 h-3.5" />
              )}
              <span>{marketLoading ? 'Searching Live Rates...' : 'Fetch Live Market Rates'}</span>
            </button>

            <button
              type="button"
              onClick={() => setBookmarked((b) => !b)}
              aria-label="Bookmark crop forecast"
              className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                bookmarked
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                  : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
              }`}
            >
              <Bookmark className={`w-4 h-4 ${bookmarked ? 'fill-current' : ''}`} />
            </button>

            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#E9F5EE] border border-emerald-200 text-emerald-950">
              <Search className="w-3.5 h-3.5 text-emerald-700" />
              <select
                aria-label="Select crop dataset"
                value={selectedCrop}
                onChange={(e) => {
                  setSelectedCrop(e.target.value);
                  setLiveMarket(null);
                  setCitations([]);
                }}
                className="bg-transparent text-xs font-semibold focus:outline-none cursor-pointer"
              >
                {Object.keys(CROP_PREDICTION_DATASETS).map((cropKey) => (
                  <option key={cropKey} value={cropKey}>
                    {cropKey}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Live Web-Grounded Market Intelligence Panel */}
        {marketError && (
          <div role="alert" className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
            {marketError}
          </div>
        )}

        {liveMarket && (
          <div className="rounded-xl bg-[#F2FBF5] border border-emerald-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-emerald-700" />
                <span className="font-display text-sm font-bold text-emerald-950">
                  Live Commodity Market Intelligence · {selectedCrop} ({field.locationLabel})
                </span>
              </div>
              <button
                type="button"
                onClick={handleFetchLiveMarket}
                disabled={marketLoading}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${marketLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="rounded-lg bg-white border border-emerald-100 p-3">
                <p className="text-slate-500">Live Benchmark Rate</p>
                <p className="font-mono text-lg font-bold text-slate-950 mt-0.5 tabular-nums">
                  {liveMarket.headlinePrice}
                </p>
                <p className="text-emerald-700 font-semibold mt-0.5">
                  {liveMarket.trendDirection} · {liveMarket.weeklyChange}
                </p>
              </div>
              <div className="rounded-lg bg-white border border-emerald-100 p-3 md:col-span-2 space-y-1.5">
                <p className="text-slate-800 leading-relaxed">{liveMarket.marketSummary}</p>
                <p className="text-emerald-900 font-medium">
                  Grower Action: <span className="font-normal text-slate-700">{liveMarket.sellingTip}</span>
                </p>
              </div>
            </div>

            {citations.length > 0 && (
              <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-600">
                <span className="font-semibold text-slate-700">Sources:</span>
                {citations
                  .filter((c) => isSafeHttpUrl(c.uri))
                  .map((c) => (
                    <a
                      key={c.uri}
                      href={c.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-emerald-800 underline underline-offset-2 hover:text-emerald-950"
                    >
                      <span className="max-w-[200px] truncate">{c.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
              </div>
            )}
          </div>
        )}

        {/* Summary Filter Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white divide-x divide-slate-200 overflow-hidden text-xs font-mono tabular-nums">
            <select
              aria-label="Select season"
              value={season}
              onChange={(e) => setSeason(e.target.value)}
              className="px-3 py-2 bg-white font-semibold text-slate-800 focus:outline-none cursor-pointer"
            >
              <option value="2025-2026">2025-2026</option>
              <option value="2024-2025">2024-2025</option>
              <option value="2026-2027">2026-2027</option>
            </select>
            <span className="px-3 py-2 text-slate-700">{dataset.area}</span>
            <span className="px-3 py-2 text-slate-700">{dataset.totalVolume}</span>
          </div>

          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white divide-x divide-slate-200 overflow-hidden text-xs font-mono tabular-nums">
            {metricTabs.map((label, idx) => (
              <button
                key={`${label}-${idx}`}
                type="button"
                onClick={() => setActiveMetricTab(idx)}
                className={`px-3.5 py-2 font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  activeMetricTab === idx
                    ? 'bg-[#0C6E3B] text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center rounded-lg border border-emerald-200 bg-[#EBF7F0] divide-x divide-emerald-200 overflow-hidden text-xs font-mono tabular-nums">
            <span className="px-3.5 py-2 font-semibold text-emerald-950">{dataset.forecastTotal}</span>
            <span className="px-3 py-2 font-semibold text-emerald-800">{dataset.healthStatus}</span>
          </div>
        </div>

        {/* Yield Forecast Index Smooth Area Chart */}
        <div className="pt-2">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold text-slate-800">
              Yield Forecast Index <span className="text-slate-400 font-normal">· {subMode}</span>
            </h2>

            <div className="flex items-center gap-2.5 text-xs">
              <span className="font-semibold text-slate-700">Data</span>
              <button
                type="button"
                role="switch"
                aria-label="Toggle data overlay"
                aria-checked={showDataOverlay}
                onClick={() => setShowDataOverlay((d) => !d)}
                className={`relative inline-flex items-center h-5 w-10 rounded-full p-0.5 transition-colors cursor-pointer ${
                  showDataOverlay ? 'bg-[#0C6E3B]' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                    showDataOverlay ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          <svg viewBox={`0 0 ${chart.w} ${chart.h}`} className="w-full h-auto overflow-visible">
            <defs>
              <linearGradient id="yieldIndexGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#167948" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#167948" stopOpacity="0.04" />
              </linearGradient>
            </defs>

            {[25, 50, 75, 100].map((tick) => {
              const y = chart.padT + chart.plotH - (tick / 100) * chart.plotH;
              return (
                <g key={tick}>
                  <line x1={chart.padL} y1={y} x2={chart.w - chart.padR} y2={y} stroke="#F1F5F9" strokeWidth="1" />
                  <text x={chart.padL - 8} y={y + 3.5} textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
                    {tick}%
                  </text>
                </g>
              );
            })}

            <path d={chart.area} fill="url(#yieldIndexGrad)" />
            <path d={chart.line} fill="none" stroke="#1E6F4E" strokeWidth="2.2" />

            {showDataOverlay && peak1 && (
              <g transform={`translate(${peak1.x}, ${peak1.y})`}>
                <circle r="4" fill="#FFFFFF" stroke="#1E6F4E" strokeWidth="2" />
                <rect x="-34" y="-28" width="68" height="20" rx="6" fill="#FFFFFF" stroke="#E2E8F0" />
                <text x="0" y="-14.5" textAnchor="middle" className="fill-slate-800 text-[10.5px] font-semibold">
                  Peak {peak1.val}%
                </text>
              </g>
            )}

            {showDataOverlay && peak2 && (
              <g transform={`translate(${peak2.x}, ${peak2.y})`}>
                <circle r="4" fill="#FFFFFF" stroke="#1E6F4E" strokeWidth="2" />
                <rect x="-34" y="-28" width="68" height="20" rx="6" fill="#FFFFFF" stroke="#E2E8F0" />
                <text x="0" y="-14.5" textAnchor="middle" className="fill-slate-800 text-[10.5px] font-semibold">
                  Peak {peak2.val}%
                </text>
              </g>
            )}

            {MONTHS.map((m, idx) => {
              const pt = chart.pts[idx];
              return (
                <g key={m}>
                  <text x={pt.x} y={chart.h - 4} textAnchor="middle" className="fill-slate-600 text-[11px] font-medium">
                    {m}
                  </text>
                  <rect
                    x={pt.x - 24}
                    y={chart.padT}
                    width={48}
                    height={chart.plotH}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoverMonth(idx)}
                    onMouseLeave={() => setHoverMonth(null)}
                  />
                  {hoverMonth === idx && (
                    <g>
                      <circle cx={pt.x} cy={pt.y} r="5" fill="#0C6E3B" />
                      <text x={pt.x} y={pt.y - 10} textAnchor="middle" className="fill-emerald-900 text-[10px] font-mono font-bold">
                        {pt.val}%
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {/* Cornfield Photo Strip with Percentage Gridlines */}
        <div>
          <div className="flex items-stretch gap-2">
            <div className="flex flex-col justify-between text-[10px] font-mono text-slate-500 py-0.5 w-8 text-right shrink-0">
              <span>100%</span>
              <span>85%</span>
              <span>70%</span>
              <span>55%</span>
              <span>40%</span>
              <span>25%</span>
              <span>10%</span>
            </div>

            <div className="relative flex-1 h-48 sm:h-56 rounded-xl overflow-hidden border border-slate-200">
              <ResilientImage
                src={ASSETS.cornfieldStrip}
                alt="Healthy rows of green corn crops"
                fallbackTitle="Crop Canopy Density Strip"
                className="w-full h-full object-cover object-center"
              />
              <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                {[0, 1, 2, 3, 4, 5, 6].map((line) => (
                  <div key={line} className="w-full border-t border-white/45" />
                ))}
              </div>

              {showDataOverlay && (
                <div className="absolute inset-0 grid grid-cols-5 items-end pb-2 px-2 pointer-events-none">
                  {dataset.stripMetrics.map((m) => (
                    <div key={m.label} className="flex flex-col items-center">
                      <span className="px-2 py-0.5 rounded bg-black/65 backdrop-blur-xs text-[11px] font-mono font-semibold text-white tabular-nums">
                        {m.value}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="ml-10 mt-2 grid grid-cols-5 text-center text-[11px] sm:text-xs font-medium text-slate-700 gap-1">
            {dataset.stripMetrics.map((m) => (
              <span key={m.label} className="truncate">
                {m.label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom 5 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="rounded-xl bg-white border border-slate-200/90 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Monthly Yield</span>
            <svg width="40" height="18" viewBox="0 0 40 18" className="text-emerald-700">
              <polyline fill="none" stroke="currentColor" strokeWidth="1.8" points="2,6 14,10 26,8 38,14" />
            </svg>
          </div>
          <p className="mt-2 font-mono text-lg font-bold text-slate-950 tabular-nums">
            {dataset.kpis.monthlyYield}
          </p>
        </div>

        <div className="rounded-xl bg-white border border-slate-200/90 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Est. Revenue</span>
            <span className="w-6 h-6 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <ArrowUpRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <p className="mt-2 font-mono text-lg font-bold text-slate-950 tabular-nums">
            {dataset.kpis.estRevenue}{' '}
            <span className="text-xs font-semibold text-emerald-700">/ {dataset.kpis.revenueDelta}</span>
          </p>
        </div>

        <div className="rounded-xl bg-[#DDF1E4] border border-emerald-300/80 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-950">Soil Health</span>
            <CheckCircle2 className="w-5 h-5 text-[#0E743D] fill-current/10" />
          </div>
          <p className="mt-2 font-mono text-lg font-bold text-emerald-950 tabular-nums">
            {dataset.kpis.soilHealth}
          </p>
        </div>

        <div className="rounded-xl bg-white border border-slate-200/90 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Market Price</span>
            <svg width="40" height="18" viewBox="0 0 40 18" className="text-emerald-700">
              <polyline fill="none" stroke="currentColor" strokeWidth="1.8" points="2,14 14,9 26,12 38,4" />
            </svg>
          </div>
          <p className="mt-2 font-mono text-lg font-bold text-slate-950 tabular-nums">
            {liveMarket?.headlinePrice || dataset.kpis.marketPrice}{' '}
            <span className="text-xs font-semibold text-emerald-700">
              / {liveMarket?.weeklyChange || dataset.kpis.priceDelta}
            </span>
          </p>
        </div>

        <div className="rounded-xl bg-white border border-slate-200/90 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Harvest Index</span>
            <svg width="36" height="16" viewBox="0 0 36 16" className="text-emerald-700">
              <rect x="2" y="10" width="4" height="6" fill="currentColor" opacity="0.4" />
              <rect x="9" y="8" width="4" height="8" fill="currentColor" opacity="0.6" />
              <rect x="16" y="6" width="4" height="10" fill="currentColor" opacity="0.7" />
              <rect x="23" y="4" width="4" height="12" fill="currentColor" opacity="0.85" />
              <rect x="30" y="2" width="4" height="14" fill="currentColor" />
            </svg>
          </div>
          <p className="mt-2 font-mono text-lg font-bold text-slate-950 tabular-nums">
            {dataset.kpis.harvestIndex}
          </p>
        </div>
      </div>
    </div>
  );
}
