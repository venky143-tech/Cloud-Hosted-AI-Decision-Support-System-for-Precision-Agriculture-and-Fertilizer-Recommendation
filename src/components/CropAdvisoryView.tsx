import React, { useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Circle,
  CloudSun,
  Disc,
  ExternalLink,
  Globe,
  Leaf,
  Loader2,
  Send,
  Sprout,
  User,
} from 'lucide-react';
import { ADVISORY_CROPS, FieldProfile, UserProfile } from '../data/agriData';
import { isSafeHttpUrl, LiveWeatherData } from '../utils/farmLogic';

interface CropAdvisoryViewProps {
  user: UserProfile;
  field: FieldProfile;
  weather: LiveWeatherData | null;
}

interface AiAdvicePayload {
  summary: string;
  irrigationAction: string;
  nutrientAction: string;
  pestWatch: string;
  marketNote?: string;
  expectedImpact: string;
}

interface CitationItem {
  title: string;
  uri: string;
}

export function CropAdvisoryView({ user, field, weather }: CropAdvisoryViewProps) {
  const [selectedCropId, setSelectedCropId] = useState<string>('wheat');
  const [lang, setLang] = useState<'en' | 'hi'>('en');
  const [question, setQuestion] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiAdvice, setAiAdvice] = useState<AiAdvicePayload | null>(null);
  const [citations, setCitations] = useState<CitationItem[]>([]);

  const selectedCrop = ADVISORY_CROPS.find((c) => c.id === selectedCropId) ?? ADVISORY_CROPS[0];

  const cropIcons: Record<string, React.ReactNode> = {
    wheat: <Sprout className="w-4 h-4 text-emerald-700" />,
    rice: <Leaf className="w-4 h-4 text-emerald-700" />,
    cotton: <Circle className="w-4 h-4 text-slate-700" />,
    sugarcane: <Disc className="w-4 h-4 text-indigo-700" />,
  };

  const weatherSummaryText = weather
    ? `${weather.current.temperatureC}°C ${weather.current.condition}, Humidity ${weather.current.humidityPct}%, 48h Rain ${weather.rainfallRisk.next48hRainMm} mm (${weather.rainfallRisk.level} rainfall risk)`
    : 'Live local weather loading';

  const handleAskAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/agronomy/advice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cropName: selectedCrop.name,
          growthStage: selectedCrop.growthStage,
          daysToHarvest: selectedCrop.daysToHarvest,
          healthScore: selectedCrop.healthPct,
          fieldName: field.name,
          locationLabel: field.locationLabel,
          soilMoisture: field.soilMoisture,
          soilPh: field.phLevel,
          weatherSummary: weatherSummaryText,
          rainfallRisk: weather?.rainfallRisk.level ?? 'Low',
          ambientHumidity: weather?.current.humidityPct ?? field.humidity,
          question: question.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to retrieve AI crop guidance.');
      }
      setAiAdvice(data.advice);
      setCitations(Array.isArray(data.citations) ? data.citations : []);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach AI agronomy service.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Bar matching AgriAdvisor Stitch Screen */}
      <div className="rounded-2xl bg-white border border-emerald-100 px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <p className="font-display text-base font-bold text-[#15803D] leading-tight">AgriAdvisor</p>
            <p className="text-xs text-slate-500">
              {lang === 'en' ? 'Weather & Market-Aware AI Crop Guidance' : 'मौसम और बाजार आधारित एआई फसल सलाह'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setLang((l) => (l === 'en' ? 'hi' : 'en'))}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-slate-500" />
            <span>{lang === 'en' ? 'English' : 'हिन्दी'}</span>
          </button>

          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-emerald-100 bg-emerald-50/60 text-xs font-semibold text-emerald-950">
            <User className="w-3.5 h-3.5 text-emerald-700" />
            <span>{user.name}</span>
          </div>
        </div>
      </div>

      {/* Centered Hero Title Card */}
      <div className="flex flex-col items-center text-center pt-2">
        <div className="rounded-2xl bg-[#CEF5DE] px-9 py-5 shadow-xs border border-emerald-200/70">
          <Sprout className="w-7 h-7 text-[#0E7A42] mx-auto mb-1.5" />
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0A7540]">
            {lang === 'en' ? 'Crop Advisory' : 'फसल सलाह केंद्र'}
          </h1>
        </div>
        <p className="mt-3 text-sm text-slate-600">
          {lang === 'en'
            ? `Grounded in live weather & sensor telemetry for ${field.name} (${field.locationLabel})`
            : `${field.name} के लाइव मौसम और सेंसर डेटा पर आधारित सुझाव`}
        </p>
        <div className="mt-3 w-12 h-1 rounded-full bg-[#10B981]" />
      </div>

      {/* Current Crops Section Divider */}
      <div className="flex items-center justify-center gap-3">
        <span className="h-px w-8 bg-emerald-300" />
        <div className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-white border border-slate-200 shadow-xs text-sm font-bold text-[#0F6E3D]">
          <Leaf className="w-4 h-4 text-emerald-600" />
          <span>{lang === 'en' ? 'Current Crops' : 'वर्तमान फसलें'}</span>
        </div>
        <span className="h-px w-8 bg-emerald-300" />
      </div>

      {/* 4 Selectable Crop Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {ADVISORY_CROPS.map((crop) => {
          const active = crop.id === selectedCrop.id;
          return (
            <button
              key={crop.id}
              type="button"
              onClick={() => {
                setSelectedCropId(crop.id);
                setAiAdvice(null);
                setAiError(null);
                setCitations([]);
              }}
              className={`text-left rounded-2xl bg-white p-5 transition-all cursor-pointer flex flex-col justify-between gap-4 ${
                active
                  ? 'border-2 border-[#22C55E] shadow-[0_8px_24px_rgba(34,197,94,0.12)]'
                  : 'border border-slate-200 hover:border-emerald-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-full bg-emerald-50 flex items-center justify-center">
                    {cropIcons[crop.id]}
                  </span>
                  <span className="font-display text-base font-bold text-slate-900">{crop.name}</span>
                </div>
                <span className="font-mono text-xs font-bold text-sky-800 bg-sky-50 border border-sky-100 rounded-md px-2 py-0.5 tabular-nums">
                  {crop.healthPct}%
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Growth Stage:</span>
                  <span className="font-semibold text-slate-900">{crop.growthStage}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Days to Harvest:</span>
                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-900 tabular-nums">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {crop.daysToHarvest} days
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full rounded-full bg-[#10B981]" style={{ width: `${crop.healthPct}%` }} />
                </div>
                <div className="flex justify-center">
                  <span
                    className={`text-xs font-semibold px-3 py-0.5 rounded-md border ${
                      crop.status === 'Excellent'
                        ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                        : 'text-amber-700 bg-amber-50 border-amber-200'
                    }`}
                  >
                    {crop.status}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Crop Recommendations Panel */}
      <div className="rounded-2xl overflow-hidden border border-emerald-200 bg-white shadow-xs">
        <div className="bg-gradient-to-r from-[#17A35D] to-[#0E8248] text-white px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              <Sprout className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold">
                {selectedCrop.name} — Recommendations
              </h2>
              <p className="text-xs text-emerald-100">
                Detailed crop analysis synced with live local weather &amp; market search
              </p>
            </div>
          </div>

          <span className="font-mono text-xs bg-white/15 px-3 py-1 rounded-lg tabular-nums">
            Stage: {selectedCrop.growthStage} · {selectedCrop.daysToHarvest}d to harvest
          </span>
        </div>

        <div className="p-6 space-y-5">
          {/* Live Local Context Strip */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
            <span className="inline-flex items-center gap-2 font-medium">
              <CloudSun className="w-4 h-4 text-amber-500" />
              <span>Local Conditions: {weatherSummaryText}</span>
            </span>
            <span className="font-mono text-slate-600 tabular-nums">
              Soil Moisture {field.soilMoisture.toFixed(1)}% · pH {field.phLevel.toFixed(1)}
            </span>
          </div>

          <p className="text-sm text-slate-700 leading-relaxed">{selectedCrop.summary}</p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {selectedCrop.recommendations.map((rec) => (
              <div
                key={rec.title}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-700">{rec.category}</span>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                      rec.priority === 'High'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {rec.priority} Priority
                  </span>
                </div>
                <h3 className="font-display text-sm font-bold text-slate-900">{rec.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{rec.detail}</p>
              </div>
            ))}
          </div>

          {/* Interactive Weather & Market-Aware AI Agronomist Bar */}
          <div className="pt-4 border-t border-slate-200">
            <form onSubmit={handleAskAi} className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={`Ask weather & market-aware AI about ${selectedCrop.name} in ${field.locationLabel}...`}
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="submit"
                disabled={aiLoading}
                className="px-5 py-2.5 rounded-xl bg-[#167F39] hover:bg-[#11642D] disabled:opacity-60 text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>{aiLoading ? 'Analyzing...' : 'Get Live AI Plan'}</span>
              </button>
            </form>

            {aiError && (
              <div role="alert" className="mt-3 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
                {aiError}
              </div>
            )}

            {aiAdvice && (
              <div className="mt-4 rounded-xl bg-emerald-50/70 border border-emerald-200 p-4 space-y-3">
                <div className="flex items-center gap-2 text-emerald-900 font-display font-bold text-sm">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  <span>Live Weather &amp; Web-Grounded AI Plan · {selectedCrop.name}</span>
                </div>
                <p className="text-xs text-slate-800 leading-relaxed">{aiAdvice.summary}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg bg-white border border-emerald-100 p-3">
                    <p className="font-semibold text-emerald-900 mb-1">Irrigation Action</p>
                    <p className="text-slate-600">{aiAdvice.irrigationAction}</p>
                  </div>
                  <div className="rounded-lg bg-white border border-emerald-100 p-3">
                    <p className="font-semibold text-emerald-900 mb-1">Nutrient Action</p>
                    <p className="text-slate-600">{aiAdvice.nutrientAction}</p>
                  </div>
                  <div className="rounded-lg bg-white border border-emerald-100 p-3">
                    <p className="font-semibold text-emerald-900 mb-1">Pest &amp; Disease Watch</p>
                    <p className="text-slate-600">{aiAdvice.pestWatch}</p>
                  </div>
                  <div className="rounded-lg bg-white border border-emerald-100 p-3">
                    <p className="font-semibold text-emerald-900 mb-1">Market &amp; Yield Outlook</p>
                    <p className="text-slate-600">
                      {aiAdvice.marketNote ? `${aiAdvice.marketNote} ` : ''}
                      {aiAdvice.expectedImpact}
                    </p>
                  </div>
                </div>

                {citations.length > 0 && (
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-600">
                    <span className="font-semibold text-slate-700">Live Sources:</span>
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
          </div>
        </div>
      </div>
    </div>
  );
}
