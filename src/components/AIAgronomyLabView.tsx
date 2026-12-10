import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSearch,
  FileText,
  Globe,
  Loader2,
  MessageSquare,
  Scale,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { ActivityEvent, FieldProfile } from '../data/agriData';
import {
  StoredAnalyzedDoc,
  StoredChatMessage,
  StoredDecisionLog,
} from '../lib/firebase';
import { LiveWeatherData } from '../utils/farmLogic';
import {
  AGRONOMY_KNOWLEDGE_BASE,
  DecisionBreakdown,
  RankedSearchMatch,
  SmartSearchItem,
} from '../utils/aiLogic';

interface AIAgronomyLabViewProps {
  field: FieldProfile;
  fields: FieldProfile[];
  weather: LiveWeatherData | null;
  activities: ActivityEvent[];
  isCloudSynced: boolean;
  chatMessages: StoredChatMessage[];
  analyzedDocs: StoredAnalyzedDoc[];
  decisionLogs: StoredDecisionLog[];
  onSaveChatMessage: (
    fieldId: string,
    role: 'user' | 'assistant',
    content: string,
    usedGoogleSearch: boolean
  ) => Promise<void>;
  onDeleteChatMessage: (messageId: string) => Promise<void>;
  onSaveAnalyzedDoc: (
    fieldId: string,
    docData: Omit<StoredAnalyzedDoc, 'id' | 'fieldId' | 'time'>
  ) => Promise<void>;
  onDeleteAnalyzedDoc: (docId: string) => Promise<void>;
  onSaveDecisionLog: (
    fieldId: string,
    record: Omit<StoredDecisionLog, 'id' | 'fieldId' | 'time'>
  ) => Promise<void>;
  onDeleteDecisionLog: (decisionId: string) => Promise<void>;
}

type LabTab = 'chat' | 'search' | 'docs' | 'decide';

interface ChatCitation {
  title: string;
  url: string;
}

interface AnalyzedDocResult {
  summary: string;
  riskLevel: 'Low' | 'Moderate' | 'High';
  extractedMetrics: { label: string; value: string }[];
  keyFindings: string[];
  recommendedActions: string[];
}

const SAMPLE_SOIL_REPORT_TEXT = `SMART KISAN AGRONOMY LAB — SOIL & TISSUE DIAGNOSTIC REPORT
Parcel: North Field (25 Acres, Loamy Soil)
Crop: Winter Wheat (Flowering / Anthesis Stage)
Sample Date: Current Growing Season

Measured Parameters:
- Root-Zone Moisture (15 cm): 34.2% (Below 48% flowering target)
- Soil pH (1:2.5 H2O): 5.7 (Slightly Acidic — Phosphorus availability reduced)
- Available Nitrogen (N): 88 kg/ha (Target: 110 kg/ha)
- Available Phosphorus (P): 29 kg/ha (Target: 50 kg/ha)
- Available Potassium (K): 96 kg/ha (Adequate)
- Electrical Conductivity (EC): 0.42 dS/m (Normal)
- Foliar Scout Note: Mild chlorosis on lower leaves and scattered yellow rust pustules observed on 8% of eastern border plants after humid mornings.

Lab Remarks:
Immediate moisture replenishment recommended alongside split nitrogen top-dressing and fungicide scouting on eastern headland rows.`;

const SAMPLE_TRIAGE_NOTES = `North Field (Wheat, Flowering): Soil moisture dropped to 31% with 34C afternoon heat and 0% rain forecast for 72h; lower flag leaves curling.
---
South Block (Corn & Soybeans): Soil moisture steady at 52%, pH 6.6, balanced NPK, healthy canopy with light rain expected tomorrow.
---
East Orchard (Sugarcane): Ambient humidity 86% for 3 days, visible orange rust pustules spreading on young cane leaves and soil pH dipped to 5.6.`;

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function formatRouteLabel(route: string): string {
  const map: Record<string, string> = {
    irrigation_action: 'Irrigation Action',
    nutrient_correction: 'Nutrient Correction',
    pest_treatment: 'Pest / Disease Treatment',
    weather_hold: 'Weather Hold',
    routine_monitoring: 'Routine Monitoring',
  };
  return map[route] || route.replace(/_/g, ' ');
}

export const AIAgronomyLabView: React.FC<AIAgronomyLabViewProps> = ({
  field,
  fields,
  weather,
  activities,
  isCloudSynced,
  chatMessages,
  analyzedDocs,
  decisionLogs,
  onSaveChatMessage,
  onDeleteChatMessage,
  onSaveAnalyzedDoc,
  onDeleteAnalyzedDoc,
  onSaveDecisionLog,
  onDeleteDecisionLog,
}) => {
  const [activeTab, setActiveTab] = useState<LabTab>('chat');

  // --- Tab 1: Gemini Chatbot + Google Search Grounding ---
  const [chatInput, setChatInput] = useState('');
  const [useGoogleSearch, setUseGoogleSearch] = useState(true);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [latestCitations, setLatestCitations] = useState<ChatCitation[]>([]);

  // --- Tab 2: Smart Search & Match (gemini-embedding-2) ---
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchMatches, setSearchMatches] = useState<RankedSearchMatch[]>([]);
  const [searchModelUsed, setSearchModelUsed] = useState<string | null>(null);

  // --- Tab 3: Analyze Docs & Files ---
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<{
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    base64Data?: string;
    textContent?: string;
  } | null>(null);
  const [docPrompt, setDocPrompt] = useState('');
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [docResult, setDocResult] = useState<AnalyzedDocResult | null>(null);

  // --- Tab 4: Sort, Score & Decide (gemini-decision-1) ---
  const [triageMode, setTriageMode] = useState<'fields' | 'custom'>('fields');
  const [customNotes, setCustomNotes] = useState(SAMPLE_TRIAGE_NOTES);
  const [decideLoading, setDecideLoading] = useState(false);
  const [decideError, setDecideError] = useState<string | null>(null);
  const [rankedDecisions, setRankedDecisions] = useState<DecisionBreakdown[]>([]);

  // Build dynamic semantic search corpus from live fields, knowledge base, analyzed docs & alerts
  const searchCorpus = useMemo<SmartSearchItem[]>(() => {
    const fieldItems: SmartSearchItem[] = fields.map((f) => ({
      id: `field-${f.id}`,
      title: `${f.name} — ${f.crop} (${f.acres} ac)`,
      category: 'Field',
      text: `${f.name} growing ${f.crop} in ${f.soilType} soil at ${f.locationLabel}. Soil moisture ${f.soilMoisture}% (threshold ${f.moistureThreshold}%), pH ${f.phLevel}, temperature ${f.soilTemp}C, humidity ${f.humidity}%, NPK ${f.npk.n}-${f.npk.p}-${f.npk.k}, health score ${f.soilHealthScore}/100, pump ${f.pumpOn ? 'ON' : 'OFF'}.`,
      meta: `${f.locationLabel} · Health ${f.soilHealthScore}/100`,
    }));

    const docItems: SmartSearchItem[] = analyzedDocs.slice(0, 8).map((d) => ({
      id: `doc-${d.id}`,
      title: d.fileName,
      category: 'Document',
      text: `${d.summary} ${d.keyFindings.join(' ')} ${d.recommendedActions.join(' ')}`,
      meta: `Risk: ${d.riskLevel} · ${d.time}`,
    }));

    const alertItems: SmartSearchItem[] = activities.slice(0, 6).map((a) => ({
      id: `act-${a.id}`,
      title: `Farm Activity (${a.category.toUpperCase()})`,
      category: 'Alert',
      text: a.message,
      meta: a.time,
    }));

    return [...fieldItems, ...AGRONOMY_KNOWLEDGE_BASE, ...docItems, ...alertItems];
  }, [fields, analyzedDocs, activities]);

  // --- Handlers: Tab 1 (Gemini Chat + Google Search) ---
  const sendChatMessage = async (overrideText?: string) => {
    const text = (overrideText ?? chatInput).trim();
    if (!text || chatLoading) return;
    setChatError(null);
    setChatLoading(true);
    setChatInput('');

    try {
      const historyForApi = chatMessages.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      await onSaveChatMessage(field.id, 'user', text, useGoogleSearch);

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: historyForApi,
          useGoogleSearch,
          fieldContext: {
            name: field.name,
            crop: field.crop,
            soilType: field.soilType,
            locationLabel: field.locationLabel,
            soilMoisture: field.soilMoisture,
            moistureThreshold: field.moistureThreshold,
            phLevel: field.phLevel,
            soilTemp: field.soilTemp,
            humidity: field.humidity,
            npk: field.npk,
            pumpOn: field.pumpOn,
            weatherSummary: weather
              ? `${weather.current.temperatureC}°C ${weather.current.condition}, humidity ${weather.current.humidityPct}%, 48h rain risk ${weather.rainfallRisk.maxProbabilityPct}% (${weather.rainfallRisk.level})`
              : 'Live weather syncing',
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gemini chat request failed.');
      }

      const replyText = String(data.reply || 'No response generated.');
      await onSaveChatMessage(field.id, 'assistant', replyText, Boolean(data.usedGoogleSearch));
      setLatestCitations(
        Array.isArray(data.citations)
          ? (data.citations as ChatCitation[]).filter((c) => c?.url && isSafeHttpUrl(c.url))
          : []
      );
    } catch (err: unknown) {
      setChatError(err instanceof Error ? err.message : 'Unable to complete chat request.');
    } finally {
      setChatLoading(false);
    }
  };

  // --- Handlers: Tab 2 (Smart Search & Match) ---
  const runSmartSearch = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? searchQuery).trim();
    if (!q || searchLoading) return;
    if (overrideQuery) setSearchQuery(overrideQuery);
    setSearchError(null);
    setSearchLoading(true);
    try {
      const res = await fetch('/api/ai/smart-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          items: searchCorpus.slice(0, 30),
          topK: 8,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Semantic search failed.');
      }
      setSearchMatches(Array.isArray(data.matches) ? (data.matches as RankedSearchMatch[]) : []);
      setSearchModelUsed(typeof data.model === 'string' ? data.model : 'gemini-embedding-2');
    } catch (err: unknown) {
      setSearchError(err instanceof Error ? err.message : 'Smart Search failed.');
    } finally {
      setSearchLoading(false);
    }
  };

  // --- Handlers: Tab 3 (Analyze Docs & Files) ---
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDocError(null);
    setDocResult(null);

    if (file.size > 6 * 1024 * 1024) {
      setDocError('Selected file exceeds the 6 MB limit.');
      return;
    }

    const mimeType =
      file.type ||
      (file.name.endsWith('.csv')
        ? 'text/csv'
        : file.name.endsWith('.md')
        ? 'text/markdown'
        : file.name.endsWith('.json')
        ? 'application/json'
        : 'text/plain');

    const isText =
      mimeType.startsWith('text/') || mimeType === 'application/json';

    const reader = new FileReader();
    reader.onload = () => {
      if (isText) {
        setSelectedFile({
          fileName: file.name,
          mimeType,
          sizeBytes: file.size,
          textContent: String(reader.result || ''),
        });
      } else {
        const dataUrl = String(reader.result || '');
        const commaIdx = dataUrl.indexOf(',');
        const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
        setSelectedFile({
          fileName: file.name,
          mimeType,
          sizeBytes: file.size,
          base64Data,
        });
      }
    };
    reader.onerror = () => setDocError('Failed to read selected file.');
    if (isText) {
      reader.readAsText(file);
    } else {
      reader.readAsDataURL(file);
    }
  };

  const loadSampleReport = () => {
    setDocError(null);
    setDocResult(null);
    setSelectedFile({
      fileName: 'north_field_soil_lab_report.txt',
      mimeType: 'text/plain',
      sizeBytes: SAMPLE_SOIL_REPORT_TEXT.length,
      textContent: SAMPLE_SOIL_REPORT_TEXT,
    });
  };

  const runDocumentAnalysis = async () => {
    if (!selectedFile || docLoading) return;
    setDocError(null);
    setDocLoading(true);
    try {
      const res = await fetch('/api/ai/analyze-doc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: selectedFile.fileName,
          mimeType: selectedFile.mimeType,
          base64Data: selectedFile.base64Data,
          textContent: selectedFile.textContent,
          prompt: docPrompt.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Document analysis failed.');
      }
      const analysis = data.analysis as AnalyzedDocResult;
      setDocResult(analysis);

      await onSaveAnalyzedDoc(field.id, {
        fileName: selectedFile.fileName,
        mimeType: selectedFile.mimeType,
        summary: analysis.summary || 'Document analyzed.',
        riskLevel:
          analysis.riskLevel === 'High' || analysis.riskLevel === 'Moderate'
            ? analysis.riskLevel
            : 'Low',
        keyFindings: analysis.keyFindings || [],
        recommendedActions: analysis.recommendedActions || [],
      });
    } catch (err: unknown) {
      setDocError(err instanceof Error ? err.message : 'Unable to analyze document.');
    } finally {
      setDocLoading(false);
    }
  };

  // --- Handlers: Tab 4 (Sort, Score & Decide via Decisions API) ---
  const runDecisionsTriage = async () => {
    if (decideLoading) return;
    setDecideError(null);
    setDecideLoading(true);
    try {
      const payloadItems =
        triageMode === 'fields'
          ? fields.map((f) => ({
              fieldId: f.id,
              subject: `${f.name} (${f.crop})`,
              context: [
                `Field: ${f.name}, Crop: ${f.crop}, Area: ${f.acres} acres, Soil: ${f.soilType}, Location: ${f.locationLabel}.`,
                `Soil Moisture: ${f.soilMoisture}% (Target threshold: ${f.moistureThreshold}%). Pump currently ${f.pumpOn ? 'ON' : 'OFF'}.`,
                `Soil pH: ${f.phLevel}, Soil Temp: ${f.soilTemp}°C, Ambient Humidity: ${f.humidity}%, Soil Health Score: ${f.soilHealthScore}/100.`,
                `NPK: N=${f.npk.n}, P=${f.npk.p}, K=${f.npk.k} kg/ha.`,
                weather && f.id === field.id
                  ? `Live Weather: ${weather.current.temperatureC}°C ${weather.current.condition}, 48h rain risk ${weather.rainfallRisk.maxProbabilityPct}% (${weather.rainfallRisk.level}).`
                  : '',
              ]
                .filter(Boolean)
                .join(' '),
            }))
          : customNotes
              .split(/\n?---\n?/)
              .map((chunk) => chunk.trim())
              .filter(Boolean)
              .slice(0, 8)
              .map((chunk, i) => ({
                fieldId: field.id,
                subject: chunk.split(':')[0]?.slice(0, 60) || `Scout Report #${i + 1}`,
                context: chunk,
              }));

      if (payloadItems.length === 0) {
        throw new Error('Provide at least one field or scouting report to score.');
      }

      const res = await fetch('/api/ai/decide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: payloadItems }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Decision scoring failed.');
      }
      const ranked = Array.isArray(data.ranked) ? (data.ranked as DecisionBreakdown[]) : [];
      setRankedDecisions(ranked);

      // Persist top ranked decision to Firestore/local decision history
      if (ranked[0]) {
        await onSaveDecisionLog(ranked[0].fieldId || field.id, {
          subject: ranked[0].subject,
          priorityRoute: ranked[0].priorityRoute,
          severityScore: ranked[0].severityScore,
          interventionProb: ranked[0].needsInterventionProb,
          confidence: ranked[0].routeConfidence,
        });
      }
    } catch (err: unknown) {
      setDecideError(err instanceof Error ? err.message : 'Unable to run Decisions API triage.');
    } finally {
      setDecideLoading(false);
    }
  };

  const tabs: { id: LabTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'chat', label: 'Gemini Chat & Search', icon: MessageSquare },
    { id: 'search', label: 'Smart Search & Match', icon: Search },
    { id: 'docs', label: 'Analyze Docs & Files', icon: FileSearch },
    { id: 'decide', label: 'Sort, Score & Decide', icon: Scale },
  ];

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-xs p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#167F39]" />
            <h1 className="font-display text-xl font-bold text-slate-900">
              AI Agronomy Lab
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Active Field Context: <strong className="text-slate-700">{field.name}</strong> ({field.crop}, {field.soilMoisture}% moisture, pH {field.phLevel}) ·{' '}
            {isCloudSynced ? 'Synced to Firebase Firestore' : 'Local Preview Session'}
          </p>
        </div>

        {/* Tab Bar */}
        <div role="tablist" aria-label="AI Agronomy Tools" className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#167F39] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: GEMINI CHATBOT + GOOGLE SEARCH GROUNDING */}
      {activeTab === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 rounded-2xl bg-white border border-slate-200 shadow-xs flex flex-col min-h-[540px]">
            {/* Chat Toolbar */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Agronomy Assistant Chat
                </h2>
                <p className="text-[11px] text-slate-500">
                  Multi-turn advice aware of {field.name} telemetry & live weather
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg">
                <input
                  type="checkbox"
                  checked={useGoogleSearch}
                  onChange={(e) => setUseGoogleSearch(e.target.checked)}
                  className="accent-[#167F39] w-3.5 h-3.5 cursor-pointer"
                />
                <Globe className="w-3.5 h-3.5 text-[#167F39]" />
                <span>Use Google Search Data</span>
              </label>
            </div>

            {/* Chat Transcript */}
            <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[420px]">
              {chatMessages.length === 0 ? (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-5 text-center space-y-3">
                  <MessageSquare className="w-7 h-7 text-emerald-600 mx-auto" />
                  <div>
                    <p className="text-sm font-semibold text-slate-800">
                      Ask about crops, live commodity prices, pests, or irrigation
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Toggle Google Search grounding to pull up-to-date market and regional weather data with verified citations.
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    {[
                      `What are current ${field.crop} market prices near ${field.locationLabel}?`,
                      `Should I irrigate ${field.name} today based on ${field.soilMoisture}% moisture?`,
                      `Recommend a fertilizer split for NPK ${field.npk.n}-${field.npk.p}-${field.npk.k}`,
                    ].map((starter) => (
                      <button
                        key={starter}
                        type="button"
                        onClick={() => sendChatMessage(starter)}
                        className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-emerald-400 text-xs text-slate-700 font-medium cursor-pointer"
                      >
                        {starter}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                chatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-[#0A4A28] text-white'
                          : 'bg-slate-50 border border-slate-200 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 mb-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider opacity-75">
                          {msg.role === 'user' ? 'You' : 'Smart Kisan Assistant'}
                          {msg.role === 'assistant' && msg.usedGoogleSearch ? ' · Google Search' : ''}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] opacity-65">{msg.time}</span>
                          <button
                            type="button"
                            onClick={() => onDeleteChatMessage(msg.id)}
                            aria-label={`Delete message from ${msg.time}`}
                            className="opacity-60 hover:opacity-100 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    </div>
                  </div>
                ))
              )}

              {chatLoading && (
                <div className="flex items-center gap-2 text-xs text-emerald-700 font-medium px-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {useGoogleSearch
                      ? 'Searching live web data & drafting agronomy answer...'
                      : 'Drafting agronomy answer...'}
                  </span>
                </div>
              )}

              {chatError && (
                <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{chatError}</span>
                </div>
              )}
            </div>

            {/* Chat Input Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendChatMessage();
              }}
              className="p-4 border-t border-slate-200 flex items-center gap-2"
            >
              <label htmlFor="ai-chat-input" className="sr-only">
                Ask Smart Kisan Assistant
              </label>
              <input
                id="ai-chat-input"
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={`Ask about ${field.crop} in ${field.name}, weather risks, or market rates...`}
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                className="px-4 py-2.5 rounded-xl bg-[#167F39] hover:bg-[#11642D] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </form>
          </div>

          {/* Right Panel: Google Search Verified Sources & Live Field Context */}
          <div className="space-y-4">
            <div className="rounded-2xl bg-white border border-slate-200 shadow-xs p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#167F39]" />
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Google Search Citations
                </h3>
              </div>
              {latestCitations.length === 0 ? (
                <p className="text-xs text-slate-500 leading-relaxed">
                  Enable &ldquo;Use Google Search Data&rdquo; and ask a question about current mandi prices, regional weather alerts, or pest advisories to view verified web sources here.
                </p>
              ) : (
                <ul className="space-y-2">
                  {latestCitations.map((c, idx) => (
                    <li key={`${c.url}-${idx}`}>
                      <a
                        href={c.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-start justify-between gap-2 p-2.5 rounded-xl bg-emerald-50/60 hover:bg-emerald-50 border border-emerald-200/70 text-xs text-emerald-950 font-medium"
                      >
                        <span className="line-clamp-2">{c.title}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-700" />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-2xl bg-white border border-slate-200 shadow-xs p-5 space-y-2.5 text-xs">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Grounded Telemetry Context
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <span className="text-[10px] text-slate-500 block">Soil Moisture</span>
                  <strong className="text-slate-900">{field.soilMoisture}%</strong>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <span className="text-[10px] text-slate-500 block">Soil pH</span>
                  <strong className="text-slate-900">{field.phLevel}</strong>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <span className="text-[10px] text-slate-500 block">NPK (kg/ha)</span>
                  <strong className="text-slate-900">
                    {field.npk.n}-{field.npk.p}-{field.npk.k}
                  </strong>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <span className="text-[10px] text-slate-500 block">48h Rain Risk</span>
                  <strong className="text-slate-900">
                    {weather ? `${weather.rainfallRisk.maxProbabilityPct}%` : 'Syncing'}
                  </strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SMART SEARCH & MATCH (EMBEDDINGS) */}
      {activeTab === 'search' && (
        <div className="rounded-2xl bg-white border border-slate-200 shadow-xs p-5 space-y-5">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Semantic Farm Search & Match
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Search by meaning across {searchCorpus.length} live records (monitored fields, agronomy guides, analyzed documents, and sensor alerts) using neural embeddings.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSmartSearch();
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <label htmlFor="smart-search-input" className="sr-only">
              Semantic search query
            </label>
            <input
              id="smart-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Describe symptoms, crop stage, soil conditions, or irrigation issues..."
              className="flex-1 min-w-[240px] px-4 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            <button
              type="submit"
              disabled={searchLoading || !searchQuery.trim()}
              className="px-4 py-2.5 rounded-xl bg-[#167F39] hover:bg-[#11642D] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {searchLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              <span>Find Best Matches</span>
            </button>
          </form>

          {/* Quick Semantic Queries */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-500">Try semantic queries:</span>
            {[
              'low soil moisture during wheat flowering',
              'high humidity fungal rust prevention',
              'acidic soil phosphorus lockout lime',
              'sugarcane potash sugar accumulation',
            ].map((sampleQ) => (
              <button
                key={sampleQ}
                type="button"
                onClick={() => runSmartSearch(sampleQ)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-[11px] font-medium text-slate-700 cursor-pointer"
              >
                {sampleQ}
              </button>
            ))}
          </div>

          {searchError && (
            <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{searchError}</span>
            </div>
          )}

          {searchMatches.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>
                  Top <strong>{searchMatches.length}</strong> semantic matches ranked by cosine similarity
                </span>
                {searchModelUsed && <span className="font-mono text-[11px]">{searchModelUsed}</span>}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {searchMatches.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-slate-200 p-4 space-y-2 hover:border-emerald-300 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 mb-1">
                          {m.category}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900">{m.title}</h3>
                      </div>
                      <span className="text-xs font-bold text-[#167F39] shrink-0">
                        {m.matchPercent}% match
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full bg-[#167F39] rounded-full"
                        style={{ width: `${Math.max(6, m.matchPercent)}%` }}
                      />
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{m.text}</p>
                    {m.meta && <p className="text-[11px] text-slate-400">{m.meta}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ANALYZE DOCS & FILES */}
      {activeTab === 'docs' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 rounded-2xl bg-white border border-slate-200 shadow-xs p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Analyze Farm Documents & Field Images
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload soil lab PDFs, leaf photos (PNG/JPEG/WebP), CSV sensor logs, or agronomy notes (up to 6 MB).
                </p>
              </div>
              <button
                type="button"
                onClick={loadSampleReport}
                className="px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold cursor-pointer"
              >
                Load Sample Soil Report (.txt)
              </button>
            </div>

            <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-5 text-center space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.txt,.md,.json"
                onChange={handleFileChange}
                className="hidden"
                aria-label="Upload farm document or image"
              />
              <Upload className="w-7 h-7 text-slate-400 mx-auto" />
              {selectedFile ? (
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-900">{selectedFile.fileName}</p>
                  <p className="text-xs text-slate-500">
                    {selectedFile.mimeType} · {(selectedFile.sizeBytes / 1024).toFixed(1)} KB ready for analysis
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-600">
                  Select a lab report, crop photo, or sensor CSV file to extract metrics and recommendations.
                </p>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-semibold cursor-pointer"
              >
                {selectedFile ? 'Choose Different File' : 'Select File to Upload'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="doc-focus-prompt" className="sr-only">
                Optional analysis focus question
              </label>
              <input
                id="doc-focus-prompt"
                type="text"
                value={docPrompt}
                onChange={(e) => setDocPrompt(e.target.value)}
                placeholder="Optional focus (e.g., 'Check pH and nitrogen deficit' or 'Identify leaf disease')..."
                className="flex-1 min-w-[220px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="button"
                disabled={!selectedFile || docLoading}
                onClick={runDocumentAnalysis}
                className="px-4 py-2.5 rounded-xl bg-[#167F39] hover:bg-[#11642D] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {docLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileSearch className="w-3.5 h-3.5" />}
                <span>Analyze Document</span>
              </button>
            </div>

            {docError && (
              <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{docError}</span>
              </div>
            )}

            {docResult && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Structured Extraction Summary
                  </h3>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      docResult.riskLevel === 'High'
                        ? 'bg-rose-100 text-rose-800'
                        : docResult.riskLevel === 'Moderate'
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    Risk Level: {docResult.riskLevel}
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">{docResult.summary}</p>

                {docResult.extractedMetrics?.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {docResult.extractedMetrics.map((m, idx) => (
                      <div key={idx} className="rounded-lg bg-white border border-slate-200 p-2.5">
                        <span className="text-[10px] text-slate-500 block">{m.label}</span>
                        <strong className="text-xs text-slate-900">{m.value}</strong>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-1.5">
                    <p className="font-bold text-slate-900">Key Findings</p>
                    <ul className="list-disc pl-4 space-y-1 text-slate-600">
                      {(docResult.keyFindings || []).map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-1.5">
                    <p className="font-bold text-emerald-900">Recommended Actions</p>
                    <ul className="list-disc pl-4 space-y-1 text-slate-700">
                      {(docResult.recommendedActions || []).map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Saved Analyzed Documents History */}
          <div className="rounded-2xl bg-white border border-slate-200 shadow-xs p-5 space-y-3">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#167F39]" />
              <h3 className="font-display text-sm font-bold text-slate-900">
                Analyzed Files ({analyzedDocs.length})
              </h3>
            </div>
            {analyzedDocs.length === 0 ? (
              <p className="text-xs text-slate-500">
                Completed analyses are automatically saved here and indexed into Smart Search & Match.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[460px] overflow-y-auto">
                {analyzedDocs.map((d) => (
                  <div key={d.id} className="rounded-xl border border-slate-200 p-3 space-y-1.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold text-slate-900 truncate">{d.fileName}</p>
                      <button
                        type="button"
                        onClick={() => onDeleteAnalyzedDoc(d.id)}
                        aria-label={`Delete analyzed document ${d.fileName}`}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2 text-[10px]">
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold ${
                          d.riskLevel === 'High'
                            ? 'bg-rose-100 text-rose-800'
                            : d.riskLevel === 'Moderate'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {d.riskLevel} Risk
                      </span>
                      <span className="text-slate-400">{d.time}</span>
                    </div>
                    <p className="text-slate-600 line-clamp-3">{d.summary}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: SORT, SCORE & DECIDE (DECISIONS API) */}
      {activeTab === 'decide' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 rounded-2xl bg-white border border-slate-200 shadow-xs p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Calibrated Field Triage & Priority Ranking
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Uses calibrated yes/no probabilities, operational route classification, and a 0–4 stress rubric to sort parcels by urgency.
                </p>
              </div>
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setTriageMode('fields')}
                  className={`px-2.5 py-1 rounded cursor-pointer ${
                    triageMode === 'fields' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  All Fields ({fields.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTriageMode('custom')}
                  className={`px-2.5 py-1 rounded cursor-pointer ${
                    triageMode === 'custom' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Custom Notes
                </button>
              </div>
            </div>

            {triageMode === 'custom' ? (
              <div className="space-y-1.5">
                <label htmlFor="triage-notes" className="block text-xs font-semibold text-slate-700">
                  Scouting Notes (separate multiple parcels with <code>---</code>)
                </label>
                <textarea
                  id="triage-notes"
                  rows={5}
                  value={customNotes}
                  onChange={(e) => setCustomNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                {fields.map((f) => (
                  <div key={f.id} className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <p className="font-bold text-slate-900">{f.name}</p>
                    <p className="text-[11px] text-slate-500">{f.crop} · {f.soilType}</p>
                    <p className="text-[11px] text-slate-700 mt-1">
                      Moisture {f.soilMoisture}% (min {f.moistureThreshold}%) · pH {f.phLevel}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={decideLoading}
                onClick={runDecisionsTriage}
                className="px-4 py-2.5 rounded-xl bg-[#167F39] hover:bg-[#11642D] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
              >
                {decideLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Scale className="w-4 h-4" />}
                <span>
                  {triageMode === 'fields'
                    ? `Score & Rank All ${fields.length} Fields`
                    : 'Score & Rank Scouting Notes'}
                </span>
              </button>
            </div>

            {decideError && (
              <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{decideError}</span>
              </div>
            )}

            {rankedDecisions.length > 0 && (
              <div className="space-y-3 pt-1">
                {rankedDecisions.map((item, rankIdx) => (
                  <div
                    key={`${item.subject}-${rankIdx}`}
                    className="rounded-xl border border-slate-200 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="w-6 h-6 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center">
                          #{rankIdx + 1}
                        </span>
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">{item.subject}</h3>
                          <p className="text-[11px] text-slate-500">
                            Route: <strong className="text-emerald-800">{formatRouteLabel(item.priorityRoute)}</strong> ({Math.round(item.routeConfidence * 100)}% confidence)
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            item.severityScore >= 2.5
                              ? 'bg-rose-100 text-rose-800'
                              : item.severityScore >= 1.5
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {item.severityLabel} ({item.severityScore.toFixed(1)} / 4)
                        </span>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          Composite Urgency: {item.compositeUrgency}/100
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
                      <div className="rounded-lg bg-slate-50 p-2.5 space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-600">Immediate Action</span>
                          <strong className="text-slate-900">{Math.round(item.needsInterventionProb * 100)}%</strong>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className="h-full bg-rose-600 rounded-full"
                            style={{ width: `${Math.round(item.needsInterventionProb * 100)}%` }}
                          />
                        </div>
                      </div>

                      <div className="rounded-lg bg-slate-50 p-2.5 space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-600">Pest / Disease Risk</span>
                          <strong className="text-slate-900">{Math.round(item.pestRiskProb * 100)}%</strong>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className="h-full bg-amber-500 rounded-full"
                            style={{ width: `${Math.round(item.pestRiskProb * 100)}%` }}
                          />
                        </div>
                      </div>

                      <div className="rounded-lg bg-slate-50 p-2.5 space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-600">Hold Irrigation</span>
                          <strong className="text-slate-900">{Math.round(item.irrigationHoldProb * 100)}%</strong>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className="h-full bg-sky-600 rounded-full"
                            style={{ width: `${Math.round(item.irrigationHoldProb * 100)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Saved Decision History */}
          <div className="rounded-2xl bg-white border border-slate-200 shadow-xs p-5 space-y-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#167F39]" />
              <h3 className="font-display text-sm font-bold text-slate-900">
                Saved Triage Log ({decisionLogs.length})
              </h3>
            </div>
            {decisionLogs.length === 0 ? (
              <p className="text-xs text-slate-500">
                Top-ranked parcel decisions are logged here for historical comparison across devices.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[460px] overflow-y-auto">
                {decisionLogs.map((log) => (
                  <div key={log.id} className="rounded-xl border border-slate-200 p-3 space-y-1 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold text-slate-900 truncate">{log.subject}</p>
                      <button
                        type="button"
                        onClick={() => onDeleteDecisionLog(log.id)}
                        aria-label={`Delete decision log ${log.subject}`}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-[11px] font-semibold text-emerald-800">
                      {formatRouteLabel(log.priorityRoute)}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Severity {log.severityScore.toFixed(1)}/4 · Action {Math.round(log.interventionProb * 100)}% · {log.time}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
