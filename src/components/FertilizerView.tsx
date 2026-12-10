import React, { useState } from 'react';
import { CheckSquare, Loader2, Minus, Plus, Sprout } from 'lucide-react';
import {
  calculateFertilizerRecommendation,
  FertilizerInput,
  FertilizerResult,
} from '../data/agriData';

const DEFAULT_INPUT: FertilizerInput = {
  temperature: 28,
  humidity: 38,
  moisture: 36,
  nitrogen: 18,
  phosphorous: 46,
  potassium: 25,
  soilType: 'Sandy',
  cropType: 'Maize',
};

export function FertilizerView() {
  const [form, setForm] = useState<FertilizerInput>(DEFAULT_INPUT);
  const [result, setResult] = useState<FertilizerResult>(() =>
    calculateFertilizerRecommendation(DEFAULT_INPUT)
  );
  const [aiProtocol, setAiProtocol] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const handleCompute = () => {
    const computed = calculateFertilizerRecommendation(form);
    setResult(computed);
    setAiProtocol(null);
    setAiError(null);
  };

  const handleFetchProtocol = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/agronomy/fertilizer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          recommendedFertilizer: result.fertilizer,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to generate AI application protocol.');
      }
      setAiProtocol(data.protocol);
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach AI agronomy service.');
    } finally {
      setAiLoading(false);
    }
  };

  const stepNutrient = (key: 'nitrogen' | 'phosphorous' | 'potassium', delta: number) => {
    setForm((prev) => ({
      ...prev,
      [key]: Math.max(0, Math.min(300, prev[key] + delta)),
    }));
  };

  return (
    <div className="rounded-2xl overflow-hidden border border-slate-800 bg-[#0E1117] text-slate-100 shadow-lg grid grid-cols-1 lg:grid-cols-12 min-h-[620px]">
      {/* Left Input Parameters Panel matching Fertilizer Recommendation System Stitch Screenshot */}
      <aside className="lg:col-span-4 bg-[#262730] border-b lg:border-b-0 lg:border-r border-slate-700/80 p-6 space-y-5">
        <h2 className="font-display text-base font-bold text-white">Input Parameters</h2>

        {/* Temperature Slider */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="fert-temp" className="text-slate-300 font-medium">
              Temperature (°C)
            </label>
            <span className="font-mono font-semibold text-rose-400 tabular-nums">{form.temperature}</span>
          </div>
          <input
            id="fert-temp"
            type="range"
            min={10}
            max={40}
            value={form.temperature}
            onChange={(e) => setForm((p) => ({ ...p, temperature: Number(e.target.value) }))}
            className="w-full agri-range"
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-400 mt-1">
            <span>10</span>
            <span>40</span>
          </div>
        </div>

        {/* Humidity Slider */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="fert-humidity" className="text-slate-300 font-medium">
              Humidity (%)
            </label>
            <span className="font-mono font-semibold text-rose-400 tabular-nums">{form.humidity}</span>
          </div>
          <input
            id="fert-humidity"
            type="range"
            min={10}
            max={100}
            value={form.humidity}
            onChange={(e) => setForm((p) => ({ ...p, humidity: Number(e.target.value) }))}
            className="w-full agri-range"
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-400 mt-1">
            <span>10</span>
            <span>100</span>
          </div>
        </div>

        {/* Soil Moisture Slider */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <label htmlFor="fert-moisture" className="text-slate-300 font-medium">
              Soil Moisture (%)
            </label>
            <span className="font-mono font-semibold text-rose-400 tabular-nums">{form.moisture}</span>
          </div>
          <input
            id="fert-moisture"
            type="range"
            min={0}
            max={100}
            value={form.moisture}
            onChange={(e) => setForm((p) => ({ ...p, moisture: Number(e.target.value) }))}
            className="w-full agri-range"
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-400 mt-1">
            <span>0</span>
            <span>100</span>
          </div>
        </div>

        {/* Nitrogen, Phosphorous, Potassium Numeric Steppers */}
        {(
          [
            { key: 'nitrogen', label: 'Nitrogen (N, mg/kg)' },
            { key: 'phosphorous', label: 'Phosphorous (P, mg/kg)' },
            { key: 'potassium', label: 'Potassium (K, mg/kg)' },
          ] as const
        ).map((item) => (
          <div key={item.key}>
            <label htmlFor={`fert-${item.key}`} className="block text-xs font-medium text-slate-300 mb-1.5">
              {item.label}
            </label>
            <div className="flex items-center rounded-lg bg-[#0E1117] border border-slate-700 overflow-hidden">
              <input
                id={`fert-${item.key}`}
                type="number"
                min={0}
                max={300}
                value={form[item.key]}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    [item.key]: Math.max(0, Math.min(300, Number(e.target.value) || 0)),
                  }))
                }
                className="flex-1 bg-transparent px-3 py-2 text-sm font-mono text-white tabular-nums focus:outline-none"
              />
              <button
                type="button"
                aria-label={`Decrease ${item.label}`}
                onClick={() => stepNutrient(item.key, -1)}
                className="px-3 py-2 text-slate-300 hover:bg-slate-800 border-l border-slate-700 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label={`Increase ${item.label}`}
                onClick={() => stepNutrient(item.key, 1)}
                className="px-3 py-2 text-slate-300 hover:bg-slate-800 border-l border-slate-700 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}

        {/* Soil Type & Crop Type Selectors */}
        <div>
          <label htmlFor="fert-soil" className="block text-xs font-medium text-slate-300 mb-1.5">
            Soil Type
          </label>
          <select
            id="fert-soil"
            value={form.soilType}
            onChange={(e) =>
              setForm((p) => ({ ...p, soilType: e.target.value as FertilizerInput['soilType'] }))
            }
            className="w-full rounded-lg bg-[#0E1117] border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer"
          >
            {(['Sandy', 'Loamy', 'Black', 'Red', 'Clayey'] as const).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="fert-crop" className="block text-xs font-medium text-slate-300 mb-1.5">
            Crop Type
          </label>
          <select
            id="fert-crop"
            value={form.cropType}
            onChange={(e) =>
              setForm((p) => ({ ...p, cropType: e.target.value as FertilizerInput['cropType'] }))
            }
            className="w-full rounded-lg bg-[#0E1117] border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer"
          >
            {(['Maize', 'Wheat', 'Rice', 'Cotton', 'Sugarcane', 'Millet', 'Pulses'] as const).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </aside>

      {/* Main Output Panel */}
      <div className="lg:col-span-8 p-7 sm:p-10 flex flex-col justify-between">
        <div className="max-w-2xl mx-auto w-full space-y-6">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center justify-center gap-2.5 text-[#34A853]">
              <Sprout className="w-7 h-7" />
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                Fertilizer Recommendation System
              </h1>
            </div>
            <p className="text-sm text-slate-400">
              Enter soil and crop parameters to get smart fertilizer advice.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleCompute}
              className="px-5 py-2.5 rounded-lg border border-rose-500/80 bg-transparent hover:bg-rose-500/15 text-rose-400 text-sm font-semibold transition-colors cursor-pointer"
            >
              Get Fertilizer Recommendation
            </button>

            <button
              type="button"
              onClick={handleFetchProtocol}
              disabled={aiLoading}
              className="px-4 py-2.5 rounded-lg border border-emerald-500/60 bg-emerald-500/10 hover:bg-emerald-500/20 disabled:opacity-60 text-emerald-300 text-sm font-semibold transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              {aiLoading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{aiLoading ? 'Generating Protocol...' : 'AI Application Protocol'}</span>
            </button>
          </div>

          {/* Recommendation Result Card */}
          <div className="space-y-4 pt-2 border-t border-slate-800">
            <div className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded bg-emerald-600/20 text-emerald-400 flex items-center justify-center">
                <CheckSquare className="w-4 h-4" />
              </span>
              <h2 className="font-display text-xl font-bold text-white">Recommendation Result</h2>
            </div>

            <div className="rounded-xl bg-[#161B22] border border-slate-800 p-5 space-y-3">
              <div className="flex items-center gap-2.5 text-lg font-bold text-white">
                <Sprout className="w-5 h-5 text-emerald-400 shrink-0" />
                <span>Fertilizer Recommendation: {result.fertilizer}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                <div>
                  <span className="text-slate-400">Confidence Level: </span>
                  <span className="font-semibold text-emerald-300">{result.confidence}</span>
                </div>
                <div>
                  <span className="text-slate-400">Recommended Rate: </span>
                  <span className="font-mono font-semibold text-white tabular-nums">
                    {result.dosageKgPerHa} kg/ha
                  </span>
                </div>
              </div>

              <p className="text-sm text-slate-200 leading-relaxed">
                <span className="font-semibold text-white">Explanation: </span>
                {result.explanation}
              </p>

              <p className="text-xs text-slate-400 leading-relaxed border-t border-slate-800 pt-3">
                <span className="font-semibold text-slate-300">Application Schedule: </span>
                {result.schedule}
              </p>
            </div>

            {aiError && (
              <div role="alert" className="rounded-xl bg-amber-950/60 border border-amber-700/60 p-4 text-xs text-amber-200">
                {aiError}
              </div>
            )}

            {aiProtocol && (
              <div className="rounded-xl bg-emerald-950/40 border border-emerald-700/50 p-4 space-y-2">
                <p className="text-xs font-bold text-emerald-300">AI Field Application Protocol</p>
                <div className="text-xs text-slate-200 whitespace-pre-line leading-relaxed">{aiProtocol}</div>
              </div>
            )}
          </div>
        </div>

        <p className="mt-8 text-center text-xs text-slate-500 max-w-lg mx-auto border-t border-slate-800/80 pt-4">
          If the recommendation seems off, double-check soil test values and crop type. For critical
          decisions, always consult a certified agriculture expert.
        </p>
      </div>
    </div>
  );
}
