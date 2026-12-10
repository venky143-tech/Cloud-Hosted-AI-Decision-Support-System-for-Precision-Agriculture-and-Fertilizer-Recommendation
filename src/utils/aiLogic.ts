export interface SmartSearchItem {
  id: string;
  title: string;
  category: 'Field' | 'Crop Guide' | 'Document' | 'Alert';
  text: string;
  meta?: string;
}

export interface RankedSearchMatch extends SmartSearchItem {
  score: number;
  matchPercent: number;
}

export interface DecisionBreakdown {
  subject: string;
  fieldId?: string;
  needsInterventionProb: number;
  pestRiskProb: number;
  irrigationHoldProb: number;
  priorityRoute: string;
  routeConfidence: number;
  routeProbabilities: Record<string, number>;
  severityScore: number;
  severityNormalizedPct: number;
  severityLabel: string;
  severityConfidence: number;
  compositeUrgency: number;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function rankItemsByEmbedding(
  queryEmbedding: number[],
  items: SmartSearchItem[],
  itemEmbeddings: number[][],
  topK = 8
): RankedSearchMatch[] {
  const scored: RankedSearchMatch[] = items.map((item, idx) => {
    const vec = itemEmbeddings[idx] ?? [];
    const rawSim = cosineSimilarity(queryEmbedding, vec);
    const clamped = Math.max(0, Math.min(1, rawSim));
    return {
      ...item,
      score: Number(rawSim.toFixed(4)),
      matchPercent: Math.round(clamped * 100),
    };
  });
  return scored.sort((a, b) => b.score - a.score).slice(0, Math.max(1, topK));
}

export const SEVERITY_RUBRIC_LEVELS = [
  'Optimal: healthy crop, balanced moisture and soil parameters, routine monitoring only.',
  'Low watch: minor variance in moisture, weather, or nutrients; monitor within 48 hours.',
  'Moderate stress: measurable moisture deficit, pH drift, or early canopy stress needing scheduled action.',
  'High urgency: significant water stress, nutrient deficiency, or pest pressure threatening yield.',
  'Critical emergency: severe drought stress, waterlogging, or active outbreak requiring immediate intervention.',
];

export const PRIORITY_ROUTE_CRITERIA: Record<string, string> = {
  irrigation_action: 'Run or adjust irrigation cycle due to low soil moisture or high evapotranspiration.',
  nutrient_correction: 'Apply targeted fertilizer or pH amendment based on NPK or soil chemistry.',
  pest_treatment: 'Scout and treat for fungal disease, insects, or leaf symptoms.',
  weather_hold: 'Pause field operations or irrigation due to heavy rainfall, storm, or frost risk.',
  routine_monitoring: 'Conditions are healthy and stable; continue automated sensor tracking.',
};

export function normalizeDecisionResult(
  subject: string,
  answers: Record<string, unknown> | undefined,
  fieldId?: string
): DecisionBreakdown {
  const needs = answers?.needs_intervention as { type?: string; noul?: number; confidence?: number } | undefined;
  const pest = answers?.pest_or_disease_risk as { type?: string; noul?: number } | undefined;
  const hold = answers?.hold_irrigation as { type?: string; noul?: number } | undefined;
  const route = answers?.priority_route as
    | { type?: string; choice?: string; confidence?: number; probabilities?: Record<string, number> }
    | undefined;
  const severity = answers?.stress_severity as
    | {
        type?: string;
        score?: number;
        confidence?: number;
        legend?: Record<string, string>;
        probabilities?: Record<string, number>;
      }
    | undefined;

  const needsInterventionProb = needs?.type === 'noul' && typeof needs.noul === 'number' ? needs.noul : 0.5;
  const pestRiskProb = pest?.type === 'noul' && typeof pest.noul === 'number' ? pest.noul : 0.1;
  const irrigationHoldProb = hold?.type === 'noul' && typeof hold.noul === 'number' ? hold.noul : 0.1;

  const priorityRoute =
    route?.type === 'choice' && typeof route.choice === 'string' ? route.choice : 'routine_monitoring';
  const routeConfidence =
    route?.type === 'choice' && typeof route.confidence === 'number' ? route.confidence : 0.5;
  const routeProbabilities =
    route?.type === 'choice' && route.probabilities ? route.probabilities : {};

  const maxIdx = SEVERITY_RUBRIC_LEVELS.length - 1;
  const severityScore =
    severity?.type === 'score' && typeof severity.score === 'number'
      ? Math.max(0, Math.min(maxIdx, Number(severity.score.toFixed(2))))
      : 0;
  const severityNormalizedPct = Math.round((severityScore / maxIdx) * 100);
  const severityConfidence =
    severity?.type === 'score' && typeof severity.confidence === 'number' ? severity.confidence : 0.5;

  let severityLabel = SEVERITY_RUBRIC_LEVELS[Math.round(severityScore)]?.split(':')[0] ?? 'Optimal';
  if (severity?.type === 'score' && severity.probabilities && severity.legend) {
    const topEntry = Object.entries(severity.probabilities).sort(([, a], [, b]) => b - a)[0];
    if (topEntry && severity.legend[topEntry[0]]) {
      severityLabel = severity.legend[topEntry[0]].split(':')[0];
    }
  }

  const compositeUrgency = Math.round(
    (severityScore / maxIdx) * 60 + needsInterventionProb * 30 + pestRiskProb * 10
  );

  return {
    subject,
    fieldId,
    needsInterventionProb: Number(needsInterventionProb.toFixed(3)),
    pestRiskProb: Number(pestRiskProb.toFixed(3)),
    irrigationHoldProb: Number(irrigationHoldProb.toFixed(3)),
    priorityRoute,
    routeConfidence: Number(routeConfidence.toFixed(3)),
    routeProbabilities,
    severityScore,
    severityNormalizedPct,
    severityLabel,
    severityConfidence: Number(severityConfidence.toFixed(3)),
    compositeUrgency: Math.max(0, Math.min(100, compositeUrgency)),
  };
}

export function sortDecisionBreakdowns(items: DecisionBreakdown[]): DecisionBreakdown[] {
  return [...items].sort((a, b) => {
    if (b.compositeUrgency !== a.compositeUrgency) return b.compositeUrgency - a.compositeUrgency;
    return b.severityScore - a.severityScore;
  });
}

const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'text/csv',
  'text/markdown',
  'application/json',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export function validateDocumentUpload(input: {
  fileName?: unknown;
  mimeType?: unknown;
  base64Data?: unknown;
  textContent?: unknown;
}): { valid: boolean; error?: string; mimeType?: string; fileName?: string } {
  const fileName = typeof input.fileName === 'string' ? input.fileName.trim().slice(0, 140) : '';
  const mimeType = typeof input.mimeType === 'string' ? input.mimeType.trim().toLowerCase() : '';
  if (!fileName) {
    return { valid: false, error: 'fileName is required.' };
  }
  if (!ALLOWED_DOC_MIMES.has(mimeType)) {
    return {
      valid: false,
      error: `Unsupported file type "${mimeType || 'unknown'}". Upload PDF, PNG, JPEG, WebP, CSV, TXT, Markdown, or JSON.`,
    };
  }
  const hasBase64 = typeof input.base64Data === 'string' && input.base64Data.length > 0;
  const hasText = typeof input.textContent === 'string' && input.textContent.trim().length > 0;
  if (!hasBase64 && !hasText) {
    return { valid: false, error: 'File content is empty.' };
  }
  // Cap base64 payload at ~6 MB (~8M base64 chars) to keep server memory safe
  if (hasBase64 && (input.base64Data as string).length > 8_000_000) {
    return { valid: false, error: 'File exceeds the 6 MB analysis size limit.' };
  }
  return { valid: true, mimeType, fileName };
}

export const AGRONOMY_KNOWLEDGE_BASE: SmartSearchItem[] = [
  {
    id: 'kb-wheat-flowering',
    title: 'Wheat Anthesis & Flowering Moisture Guide',
    category: 'Crop Guide',
    text: 'Wheat flowering and grain filling require 48% to 58% root-zone soil moisture, pH 6.2 to 7.0, and foliar potassium (SOP 0-0-50) to prevent floret sterility and heat stress.',
    meta: 'Cereal Agronomy Protocol',
  },
  {
    id: 'kb-drip-fertigation',
    title: 'Split Nitrogen & Drip Fertigation Timing',
    category: 'Crop Guide',
    text: 'Split urea or ammonium nitrate doses across vegetative stages with drip irrigation when soil moisture is above 35% to cut nitrate leaching by 30%.',
    meta: 'Precision Nutrient Guide',
  },
  {
    id: 'kb-fungal-humidity',
    title: 'High Humidity Fungal & Rust Prevention',
    category: 'Crop Guide',
    text: 'When ambient humidity exceeds 80% with 48-hour rainfall risk above 65%, pause overhead irrigation and scout wheat and sugarcane leaves for rust, blight, or mildew.',
    meta: 'Integrated Pest Management',
  },
  {
    id: 'kb-acidic-ph',
    title: 'Soil pH Correction for Acidic & Alkaline Parcels',
    category: 'Crop Guide',
    text: 'Soil pH below 5.8 locks phosphorus uptake and requires agricultural lime; alkaline soil above 7.8 benefits from elemental sulfur and gypsum incorporation.',
    meta: 'Soil Chemistry Handbook',
  },
  {
    id: 'kb-corn-silking',
    title: 'Corn & Soybean Silking Water Stress Thresholds',
    category: 'Crop Guide',
    text: 'Corn tasseling and silking are highly sensitive to soil moisture below 38% and temperatures above 32°C; trigger 20mm irrigation cycles during early morning hours.',
    meta: 'Row Crop Irrigation Standard',
  },
  {
    id: 'kb-sugarcane-potash',
    title: 'Sugarcane Sucrose Accumulation & Potash Schedule',
    category: 'Crop Guide',
    text: 'Sugarcane grand growth phase demands balanced NPK with elevated potassium (MOP/SOP) and steady 45-60% soil moisture to maximize Brix sugar content.',
    meta: 'Orchard & Cane Advisory',
  },
];
