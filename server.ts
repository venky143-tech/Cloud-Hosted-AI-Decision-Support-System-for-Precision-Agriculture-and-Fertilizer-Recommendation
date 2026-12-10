import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";
import {
  isSafeHttpUrl,
  parseOpenMeteoResponse,
  SensorReadingRecord,
  validateSensorPayload,
} from "./src/utils/farmLogic.ts";
import {
  normalizeDecisionResult,
  PRIORITY_ROUTE_CRITERIA,
  rankItemsByEmbedding,
  SEVERITY_RUBRIC_LEVELS,
  SmartSearchItem,
  sortDecisionBreakdowns,
  validateDocumentUpload,
} from "./src/utils/aiLogic.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MAX_SSE_CLIENTS = 100;
const MAX_BUFFERED_READINGS = 500;

interface GroundingCitation {
  title: string;
  uri: string;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function getDecisionsClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function extractGroundingCitations(response: unknown): GroundingCitation[] {
  const r = response as {
    candidates?: {
      groundingMetadata?: {
        groundingChunks?: { web?: { uri?: string; title?: string } }[];
      };
    }[];
  };
  const chunks = r?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const citations: GroundingCitation[] = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (uri && isSafeHttpUrl(uri) && !seen.has(uri)) {
      seen.add(uri);
      citations.push({ title: (title || uri).slice(0, 120), uri });
    }
  }
  return citations.slice(0, 6);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "9mb" }));

  // In-memory live telemetry buffer & SSE subscriber registry
  const sseClients = new Set<express.Response>();
  const liveReadings: SensorReadingRecord[] = [];

  const broadcastSse = (event: string, payload: unknown) => {
    const encoded = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(encoded);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  const checkIngestAuth = (req: express.Request): boolean => {
    const requiredKey = process.env.SENSOR_INGEST_KEY?.trim();
    if (!requiredKey || requiredKey === "MY_SENSOR_INGEST_KEY") return true;
    const provided = req.header("x-sensor-key")?.trim();
    if (provided && provided === requiredKey) return true;
    // Allow first-party browser UI actions (Data Manager CSV upload & IoT live probe tester)
    // without exposing server-side SENSOR_INGEST_KEY to client JavaScript.
    const secFetchSite = req.header("sec-fetch-site");
    if (secFetchSite === "same-origin") return true;
    return false;
  };

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      hasGeminiKey: Boolean(getGeminiClient()),
      sseSubscribers: sseClients.size,
      bufferedReadings: liveReadings.length,
    });
  });

  // --- Live Weather API (Open-Meteo, no API key required) ---
  app.get("/api/weather", async (req, res) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);

    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      res.status(400).json({ error: "Valid numeric lat (-90..90) and lon (-180..180) query parameters are required." });
      return;
    }

    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", lat.toFixed(4));
    url.searchParams.set("longitude", lon.toFixed(4));
    url.searchParams.set(
      "current",
      "temperature_2m,relative_humidity_2m,precipitation,rain,weather_code,wind_speed_10m"
    );
    url.searchParams.set(
      "daily",
      "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,et0_fao_evapotranspiration"
    );
    url.searchParams.set("forecast_days", "7");
    url.searchParams.set("timezone", "auto");

    try {
      const upstream = await fetch(url.toString(), {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      });
      if (!upstream.ok) {
        res.status(502).json({ error: `Open-Meteo returned HTTP ${upstream.status}.` });
        return;
      }
      const raw = (await upstream.json()) as Record<string, unknown>;
      const weather = parseOpenMeteoResponse(raw, lat, lon);
      res.json({ weather });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unable to fetch live weather from Open-Meteo.";
      console.error("Open-Meteo fetch error:", message);
      res.status(502).json({ error: message });
    }
  });

  // --- Live IoT Sensor SSE Stream ---
  app.get("/api/sensors/stream", (req, res) => {
    if (sseClients.size >= MAX_SSE_CLIENTS) {
      res.status(503).json({ error: "Maximum live telemetry streams reached." });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    sseClients.add(res);
    res.write(
      `event: init\ndata: ${JSON.stringify({
        connectedAt: new Date().toISOString(),
        readings: liveReadings.slice(-80),
      })}\n\n`
    );

    const heartbeat = setInterval(() => {
      try {
        res.write(`: keepalive ${Date.now()}\n\n`);
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 20000);

    req.on("close", () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  // --- IoT Sensor Ingestion Endpoints (Create / Batch / List / Update / Delete) ---
  app.get("/api/sensors/readings", (req, res) => {
    const fieldId = typeof req.query.fieldId === "string" ? req.query.fieldId.trim() : "";
    const filtered = fieldId
      ? liveReadings.filter((r) => r.fieldId === fieldId)
      : liveReadings;
    res.json({ readings: filtered.slice(-100) });
  });

  app.post("/api/sensors/ingest", (req, res) => {
    if (!checkIngestAuth(req)) {
      res.status(401).json({ error: "Invalid or missing X-Sensor-Key header." });
      return;
    }

    const validated = validateSensorPayload((req.body ?? {}) as Record<string, unknown>);
    if (!validated.valid || !validated.reading) {
      res.status(400).json({ error: validated.errors.join(" ") });
      return;
    }

    const record: SensorReadingRecord = {
      id: `iot-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      ...validated.reading,
    };

    liveReadings.push(record);
    if (liveReadings.length > MAX_BUFFERED_READINGS) {
      liveReadings.splice(0, liveReadings.length - MAX_BUFFERED_READINGS);
    }

    broadcastSse("reading", record);
    res.status(201).json({ reading: record });
  });

  app.post("/api/sensors/ingest-batch", (req, res) => {
    if (!checkIngestAuth(req)) {
      res.status(401).json({ error: "Invalid or missing X-Sensor-Key header." });
      return;
    }

    const rows = Array.isArray(req.body?.readings) ? req.body.readings : [];
    if (rows.length === 0 || rows.length > 50) {
      res.status(400).json({ error: "Provide between 1 and 50 readings in the 'readings' array." });
      return;
    }

    const created: SensorReadingRecord[] = [];
    for (const row of rows) {
      const validated = validateSensorPayload((row ?? {}) as Record<string, unknown>);
      if (!validated.valid || !validated.reading) {
        res.status(400).json({ error: validated.errors.join(" ") });
        return;
      }
      const record: SensorReadingRecord = {
        id: `iot-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        ...validated.reading,
      };
      liveReadings.push(record);
      created.push(record);
    }

    if (liveReadings.length > MAX_BUFFERED_READINGS) {
      liveReadings.splice(0, liveReadings.length - MAX_BUFFERED_READINGS);
    }

    broadcastSse("readings_batch", created);
    res.status(201).json({ readings: created });
  });

  app.put("/api/sensors/readings/:id", (req, res) => {
    const id = req.params.id;
    const idx = liveReadings.findIndex((r) => r.id === id);
    if (idx === -1) {
      res.status(404).json({ error: "Reading not found in live buffer." });
      return;
    }
    const merged = { ...liveReadings[idx], ...(req.body ?? {}), fieldId: liveReadings[idx].fieldId };
    const validated = validateSensorPayload(merged);
    if (!validated.valid || !validated.reading) {
      res.status(400).json({ error: validated.errors.join(" ") });
      return;
    }
    const updated: SensorReadingRecord = { id, ...validated.reading };
    liveReadings[idx] = updated;
    broadcastSse("reading_updated", updated);
    res.json({ reading: updated });
  });

  app.delete("/api/sensors/readings/:id", (req, res) => {
    const id = req.params.id;
    const idx = liveReadings.findIndex((r) => r.id === id);
    if (idx === -1) {
      res.status(404).json({ error: "Reading not found in live buffer." });
      return;
    }
    const [removed] = liveReadings.splice(idx, 1);
    broadcastSse("reading_deleted", { id: removed.id, fieldId: removed.fieldId });
    res.json({ deletedId: removed.id });
  });

  // --- Live Web-Grounded Crop Market Rates (Gemini Google Search Grounding) ---
  app.post("/api/market/prices", async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          "GEMINI_API_KEY is not configured in Settings > Secrets. Add a Gemini API key to fetch live web-grounded commodity prices.",
      });
      return;
    }

    const crop = typeof req.body?.crop === "string" ? req.body.crop.trim().slice(0, 80) : "Corn & Soybeans";
    const location =
      typeof req.body?.location === "string" ? req.body.location.trim().slice(0, 120) : "India / Global";

    try {
      const prompt = `Search for the latest current wholesale/mandi and benchmark commodity market prices for ${crop} relevant to ${location}.
Return a concise, factual summary in JSON format (with no markdown fences) containing:
{
  "headlinePrice": "concise current price with unit, e.g. $342/t or ₹2,450/quintal",
  "trendDirection": "Up" | "Down" | "Stable",
  "weeklyChange": "short percentage or directional estimate",
  "marketSummary": "2 concise sentences summarizing current supply, demand, and local market tone",
  "sellingTip": "1 practical marketing/storage timing recommendation for growers"
}`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const rawText = (response.text ?? "").trim();
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      let market: Record<string, string>;
      if (jsonMatch) {
        try {
          market = JSON.parse(jsonMatch[0]);
        } catch {
          market = {
            headlinePrice: "Live quote available",
            trendDirection: "Stable",
            weeklyChange: "Live web update",
            marketSummary: rawText.slice(0, 420),
            sellingTip: "Compare local mandi rates with futures quotes before booking sales.",
          };
        }
      } else {
        market = {
          headlinePrice: "Live quote available",
          trendDirection: "Stable",
          weeklyChange: "Live web update",
          marketSummary: rawText.slice(0, 420),
          sellingTip: "Compare local mandi rates with futures quotes before booking sales.",
        };
      }

      const citations = extractGroundingCitations(response);
      res.json({
        market: {
          ...market,
          fetchedAt: new Date().toISOString(),
        },
        citations,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to fetch live crop market prices.";
      console.error("Gemini market prices error:", message);
      res.status(502).json({ error: message });
    }
  });

  // --- Weather-Aware & Market-Aware AI Crop Advisory (Gemini + Google Search Grounding) ---
  app.post("/api/agronomy/advice", async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          "GEMINI_API_KEY is not configured in Settings > Secrets. Add a Gemini API key to generate live weather-aware AI agronomic plans.",
      });
      return;
    }

    const {
      cropName,
      growthStage,
      daysToHarvest,
      healthScore,
      fieldName,
      locationLabel,
      soilMoisture,
      soilPh,
      weatherSummary,
      rainfallRisk,
      ambientHumidity,
      question,
    } = req.body ?? {};

    if (!cropName || typeof cropName !== "string") {
      res.status(400).json({ error: "cropName is required." });
      return;
    }

    try {
      const prompt = [
        `Crop: ${cropName.slice(0, 60)}`,
        `Field & Location: ${(fieldName || "North Field").toString().slice(0, 80)} (${(locationLabel || "Farm").toString().slice(0, 120)})`,
        `Growth Stage: ${(growthStage || "Active vegetative").toString().slice(0, 60)}`,
        `Days to Harvest: ${daysToHarvest ?? "Unknown"}`,
        `Crop Health Index: ${healthScore ?? 85}%`,
        `Live Soil Moisture: ${soilMoisture ?? 48}%`,
        `Soil pH: ${soilPh ?? 6.6}`,
        `Live Weather: ${weatherSummary || "Clear, moderate temperature"}`,
        `Rainfall Risk: ${rainfallRisk || "Low"} · Ambient Humidity: ${ambientHumidity ?? 62}%`,
        question
          ? `Farmer Question: ${String(question).slice(0, 400)}`
          : "Provide an actionable 7-day weather-aware agronomic and market readiness plan.",
        `Use live web search if helpful for regional pest advisories or current ${cropName} market timing. Return ONLY raw JSON (no markdown code fences) with keys: summary, irrigationAction, nutrientAction, pestWatch, marketNote, expectedImpact.`,
      ].join("\n");

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction:
            "You are a senior precision agronomist advising a commercial farmer. Ground recommendations strictly in the live soil telemetry, local weather forecast, and current regional crop conditions.",
          tools: [{ googleSearch: {} }],
        },
      });

      const raw = (response.text ?? "{}").trim();
      const match = raw.match(/\{[\s\S]*\}/);
      let advice: Record<string, string>;
      if (match) {
        advice = JSON.parse(match[0]);
      } else {
        advice = {
          summary: raw.slice(0, 360),
          irrigationAction: "Align irrigation cycles with upcoming local rainfall forecasts.",
          nutrientAction: "Monitor foliar vigor and split-apply nitrogen if moisture is optimal.",
          pestWatch: "Scout canopy regularly during humid mornings.",
          marketNote: "Check local market demand ahead of harvest scheduling.",
          expectedImpact: "Protected yield stability and reduced input waste.",
        };
      }

      const citations = extractGroundingCitations(response);
      res.json({ advice, citations });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to generate agronomy advice.";
      console.error("Gemini agronomy advice error:", message);
      res.status(502).json({ error: message });
    }
  });

  app.post("/api/agronomy/fertilizer", async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          "GEMINI_API_KEY is not configured in Settings > Secrets. Add a Gemini API key to generate live AI fertilizer notes.",
      });
      return;
    }

    const { temperature, humidity, moisture, nitrogen, phosphorous, potassium, soilType, cropType, recommendedFertilizer } =
      req.body ?? {};

    try {
      const prompt = `Analyze soil test parameters for ${cropType} in ${soilType} soil:
- Temperature: ${temperature}°C, Humidity: ${humidity}%, Soil Moisture: ${moisture}%
- Nitrogen (N): ${nitrogen} mg/kg, Phosphorous (P): ${phosphorous} mg/kg, Potassium (K): ${potassium} mg/kg
- Primary recommended fertilizer: ${recommendedFertilizer}
Provide a concise 3-bullet field application protocol (split dosage timing, placement method, and moisture precaution). Keep it under 110 words.`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
      });

      res.json({ protocol: (response.text ?? "").trim() });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to generate fertilizer protocol.";
      console.error("Gemini fertilizer protocol error:", message);
      res.status(502).json({ error: message });
    }
  });

  // --- 1. Gemini Agronomy Chatbot with Optional Live Google Search Grounding ---
  app.post("/api/ai/chat", async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: "GEMINI_API_KEY is not configured in Settings > Secrets.",
      });
      return;
    }

    const message = typeof req.body?.message === "string" ? req.body.message.trim().slice(0, 2000) : "";
    if (!message) {
      res.status(400).json({ error: "A non-empty message is required." });
      return;
    }

    const useGoogleSearch = Boolean(req.body?.useGoogleSearch);
    const fieldContext =
      typeof req.body?.fieldContext === "string" ? req.body.fieldContext.slice(0, 800) : "";
    const weatherContext =
      typeof req.body?.weatherContext === "string" ? req.body.weatherContext.slice(0, 500) : "";
    const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-10) : [];

    const contents: { role: "user" | "model"; parts: { text: string }[] }[] = [];
    for (const turn of rawHistory) {
      if (turn && typeof turn.content === "string" && turn.content.trim()) {
        contents.push({
          role: turn.role === "assistant" ? "model" : "user",
          parts: [{ text: turn.content.trim().slice(0, 1500) }],
        });
      }
    }
    contents.push({ role: "user", parts: [{ text: message }] });

    try {
      const systemInstruction = [
        "You are Smart Kisan AI, an expert precision agronomy assistant.",
        "Provide clear, concise, practical farming recommendations tailored to the grower's live field telemetry and weather.",
        fieldContext ? `Active Field Context: ${fieldContext}` : "",
        weatherContext ? `Live Weather Context: ${weatherContext}` : "",
        useGoogleSearch
          ? "Live Google Search is enabled—use web search for current commodity prices, regional pest alerts, or seasonal advisories when relevant."
          : "",
      ]
        .filter(Boolean)
        .join("\n");

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents,
        config: {
          systemInstruction,
          ...(useGoogleSearch ? { tools: [{ googleSearch: {} }] } : {}),
        },
      });

      const reply = (response.text ?? "").trim();
      const citations = useGoogleSearch ? extractGroundingCitations(response) : [];
      res.json({ reply, citations, usedGoogleSearch: useGoogleSearch });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to complete Gemini chat turn.";
      console.error("Gemini chat error:", msg);
      res.status(502).json({ error: msg });
    }
  });

  // --- 2. Smart Search & Match (Semantic Embeddings via gemini-embedding-2) ---
  app.post("/api/ai/smart-search", async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: "GEMINI_API_KEY is not configured in Settings > Secrets.",
      });
      return;
    }

    const queryText = typeof req.body?.query === "string" ? req.body.query.trim().slice(0, 400) : "";
    const rawItems = Array.isArray(req.body?.items) ? req.body.items.slice(0, 30) : [];
    const topK = Math.max(1, Math.min(12, Number(req.body?.topK) || 6));

    if (!queryText) {
      res.status(400).json({ error: "Search query is required." });
      return;
    }

    const items: SmartSearchItem[] = rawItems
      .filter((it: unknown): it is SmartSearchItem => Boolean(it && typeof (it as SmartSearchItem).text === "string"))
      .map((it: SmartSearchItem, i: number) => ({
        id: String(it.id || `item-${i}`).slice(0, 80),
        title: String(it.title || "Farm Record").slice(0, 120),
        category:
          it.category === "Field" || it.category === "Document" || it.category === "Alert"
            ? it.category
            : "Crop Guide",
        text: String(it.text).slice(0, 1200),
        meta: typeof it.meta === "string" ? it.meta.slice(0, 120) : undefined,
      }));

    if (items.length === 0) {
      res.status(400).json({ error: "At least one searchable item is required." });
      return;
    }

    try {
      const result = await ai.models.embedContent({
        model: "gemini-embedding-2",
        contents: [queryText, ...items.map((it) => `${it.title}. ${it.text}`)],
      });

      const embeddings = result.embeddings ?? [];
      const queryVec = embeddings[0]?.values ?? [];
      const itemVecs = items.map((_, idx) => embeddings[idx + 1]?.values ?? []);
      const matches = rankItemsByEmbedding(queryVec, items, itemVecs, topK);

      res.json({ matches, model: "gemini-embedding-2" });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to run semantic embedding search.";
      console.error("Gemini smart-search error:", msg);
      res.status(502).json({ error: msg });
    }
  });

  // --- 3. Analyze Docs & Files (Multimodal Gemini Document & Image Analysis) ---
  app.post("/api/ai/analyze-doc", async (req, res) => {
    const { fileName, mimeType, base64Data, textContent, question, prompt, fieldName } = req.body ?? {};
    const validation = validateDocumentUpload({ fileName, mimeType, base64Data, textContent });
    if (!validation.valid || !validation.mimeType || !validation.fileName) {
      res.status(400).json({ error: validation.error || "Invalid file upload." });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: "GEMINI_API_KEY is not configured in Settings > Secrets.",
      });
      return;
    }

    const focusText = typeof question === "string" && question.trim()
      ? question.trim()
      : typeof prompt === "string" && prompt.trim()
      ? prompt.trim()
      : "";

    const promptText = [
      `Analyze the uploaded agricultural document/file "${validation.fileName}" for field "${String(fieldName || "Monitored Field").slice(0, 80)}".`,
      focusText
        ? `Specific farmer focus: ${focusText.slice(0, 300)}`
        : "Extract key agronomic observations, soil/crop metrics, risks, and actionable recommendations.",
      "Return structured JSON strictly matching the schema.",
    ].join("\n");

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (typeof base64Data === "string" && base64Data.length > 0 && !validation.mimeType.startsWith("text/") && validation.mimeType !== "application/json") {
      parts.push({
        inlineData: {
          mimeType: validation.mimeType,
          data: base64Data,
        },
      });
      parts.push({ text: promptText });
    } else {
      const decodedText =
        typeof textContent === "string" && textContent.trim().length > 0
          ? textContent.slice(0, 24000)
          : Buffer.from(String(base64Data || ""), "base64").toString("utf8").slice(0, 24000);
      parts.push({
        text: `${promptText}\n\n--- FILE CONTENT (${validation.fileName}) ---\n${decodedText}`,
      });
    }

    try {
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: { parts },
        config: {
          systemInstruction:
            "You are a precision agriculture laboratory analyst. Extract accurate metrics, diagnose soil/crop issues, and output clear farmer-ready recommendations.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING, description: "2-3 sentence executive summary of the file." },
              riskLevel: { type: Type.STRING, description: "One of Low, Moderate, or High." },
              keyFindings: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "Up to 5 concise bullet findings extracted from the file.",
              },
              recommendedActions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "Up to 5 specific field actions for the farmer.",
              },
              extractedMetrics: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    value: { type: Type.STRING },
                  },
                },
                description: "Key numeric metrics or parameters found in the file.",
              },
            },
            required: ["summary", "riskLevel", "keyFindings", "recommendedActions", "extractedMetrics"],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim());
      const normalizedRisk =
        parsed.riskLevel === "High" || parsed.riskLevel === "Moderate" ? parsed.riskLevel : "Low";
      res.json({
        analysis: {
          fileName: validation.fileName,
          mimeType: validation.mimeType,
          summary: String(parsed.summary || "File analyzed successfully.").slice(0, 2000),
          riskLevel: normalizedRisk,
          keyFindings: Array.isArray(parsed.keyFindings)
            ? parsed.keyFindings.slice(0, 8).map((s: unknown) => String(s).slice(0, 300))
            : [],
          recommendedActions: Array.isArray(parsed.recommendedActions)
            ? parsed.recommendedActions.slice(0, 8).map((s: unknown) => String(s).slice(0, 300))
            : [],
          extractedMetrics: Array.isArray(parsed.extractedMetrics)
            ? parsed.extractedMetrics.slice(0, 8).map((m: { label?: unknown; value?: unknown }) => ({
                label: String(m?.label || "Metric").slice(0, 60),
                value: String(m?.value || "-").slice(0, 60),
              }))
            : [],
        },
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to analyze uploaded file.";
      console.error("Gemini analyze-doc error:", msg);
      res.status(502).json({ error: msg });
    }
  });

  // --- 4. Sort, Score & Decide (Calibrated Decisions API via gemini-decision-1) ---
  app.post("/api/ai/decide", async (req, res) => {
    const decisionsAi = getDecisionsClient();
    if (!decisionsAi) {
      res.status(503).json({
        error: "GEMINI_API_KEY is not configured in Settings > Secrets.",
      });
      return;
    }

    const rawCandidates = Array.isArray(req.body?.candidates) ? req.body.candidates.slice(0, 8) : [];
    const candidates = rawCandidates
      .filter((c: unknown) => Boolean(c && typeof (c as { text?: unknown }).text === "string"))
      .map((c: { subject?: unknown; fieldId?: unknown; text: string }, idx: number) => ({
        subject: String(c.subject || `Field Scenario ${idx + 1}`).slice(0, 120),
        fieldId: typeof c.fieldId === "string" ? c.fieldId.slice(0, 80) : undefined,
        text: c.text.trim().slice(0, 2500),
      }))
      .filter((c: { text: string }) => c.text.length > 0);

    if (candidates.length === 0) {
      res.status(400).json({ error: "Provide at least one non-empty scenario in 'candidates'." });
      return;
    }

    try {
      const evaluations = await Promise.all(
        candidates.map(async (cand: { subject: string; fieldId?: string; text: string }) => {
          const result = await decisionsAi.decisions.create({
            model: "gemini-decision-1",
            input: [{ type: "text", text: cand.text }],
            questions: {
              needs_intervention: {
                type: "noul",
                instructions:
                  "Does this field telemetry or farm report require immediate agronomic intervention within the next 24 hours?",
                criteria: {
                  true_description:
                    "Moisture below threshold without rain, severe pH/NPK deficiency, heatwave stress, or active pest/disease symptoms.",
                  false_description:
                    "Healthy or stable crop metrics that only need routine automated monitoring.",
                },
              },
              pest_or_disease_risk: {
                type: "noul",
                instructions:
                  "Is there elevated fungal, pest, or crop disease risk indicated by high humidity, wet canopy, or leaf symptoms?",
                criteria: {
                  true_description: "Explicit pest/disease indicators or high humidity/rainfall disease pressure.",
                  false_description: "Dry, healthy, or non-biological moisture/nutrient issue only.",
                },
              },
              hold_irrigation: {
                type: "noul",
                instructions:
                  "Should scheduled irrigation be paused or held due to upcoming rain, waterlogging, or already sufficient moisture?",
                criteria: {
                  true_description: "High rainfall probability, heavy rain forecast, or already ample moisture.",
                  false_description: "Soil is dry or needs scheduled watering with low rainfall risk.",
                },
              },
              priority_route: {
                type: "choice",
                instructions: "Which operational action route is the single best priority for this parcel right now?",
                criteria: PRIORITY_ROUTE_CRITERIA,
              },
              stress_severity: {
                type: "score",
                instructions: "Rate the overall crop and soil stress severity for this parcel on the 5-level rubric.",
                criteria: SEVERITY_RUBRIC_LEVELS,
              },
            },
          });

          if (!result.answers) {
            throw new Error(`Decisions API did not return answers for "${cand.subject}".`);
          }
          return normalizeDecisionResult(
            cand.subject,
            result.answers as unknown as Record<string, unknown>,
            cand.fieldId
          );
        })
      );

      const ranked = sortDecisionBreakdowns(evaluations);
      res.json({ ranked, model: "gemini-decision-1" });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to run calibrated Decisions API triage.";
      console.error("Gemini decisions error:", msg);
      res.status(502).json({ error: msg });
    }
  });

  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build artifacts not found. Run npm run build first.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Smart Kisan server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
