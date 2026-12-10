export interface WeatherDay {
  date: string;
  dayLabel: string;
  tempMax: number;
  tempMin: number;
  tempAvg: number;
  precipitationMm: number;
  precipProbPct: number;
  et0Mm: number;
  weatherCode: number;
  condition: 'Clear' | 'Partly Cloudy' | 'Cloudy' | 'Rain' | 'Storm';
}

export interface LiveWeatherData {
  latitude: number;
  longitude: number;
  timezone: string;
  fetchedAt: string;
  current: {
    temperatureC: number;
    humidityPct: number;
    precipitationMm: number;
    windSpeedKmh: number;
    weatherCode: number;
    condition: WeatherDay['condition'];
  };
  rainfallRisk: {
    level: 'Low' | 'Moderate' | 'High';
    maxProbabilityPct: number;
    next48hRainMm: number;
    advisory: string;
  };
  daily: WeatherDay[];
}

export interface SensorReadingRecord {
  id: string;
  fieldId: string;
  moisture: number;
  ph: number;
  temperature: number;
  humidity: number;
  microbialActivity: number;
  npkN: number;
  npkP: number;
  npkK: number;
  batteryLevel: number;
  signalStrength: number;
  source: 'iot-probe' | 'manual' | 'csv-upload';
  recordedAtMs: number;
}

export interface TrendSeries {
  labels: string[];
  moisture: number[];
  ph: number[];
  microbial: number[];
  humidity: number[];
  temperature: number[];
}

export function mapWeatherCode(code: number): WeatherDay['condition'] {
  if (code === 0) return 'Clear';
  if (code >= 1 && code <= 2) return 'Partly Cloudy';
  if (code === 3 || (code >= 45 && code <= 48)) return 'Cloudy';
  if (code >= 95) return 'Storm';
  return 'Rain';
}

export function deriveRainfallRisk(daily: WeatherDay[]): LiveWeatherData['rainfallRisk'] {
  const next2 = daily.slice(0, 2);
  const maxProbabilityPct = next2.reduce((max, d) => Math.max(max, d.precipProbPct), 0);
  const next48hRainMm = Number(next2.reduce((sum, d) => sum + d.precipitationMm, 0).toFixed(1));

  if (maxProbabilityPct >= 65 || next48hRainMm >= 12) {
    return {
      level: 'High',
      maxProbabilityPct,
      next48hRainMm,
      advisory: `High rainfall risk (${next48hRainMm} mm expected in 48h). Pause scheduled irrigation to prevent waterlogging.`,
    };
  }
  if (maxProbabilityPct >= 35 || next48hRainMm >= 3) {
    return {
      level: 'Moderate',
      maxProbabilityPct,
      next48hRainMm,
      advisory: `Moderate rainfall chance (${maxProbabilityPct}%). Reduce planned irrigation depth by 30–50%.`,
    };
  }
  return {
    level: 'Low',
    maxProbabilityPct,
    next48hRainMm,
    advisory: `Low rainfall probability (${maxProbabilityPct}%). Maintain full scheduled irrigation cycle.`,
  };
}

export function parseOpenMeteoResponse(raw: Record<string, unknown>, lat: number, lon: number): LiveWeatherData {
  const currentRaw = (raw.current ?? {}) as Record<string, number>;
  const dailyRaw = (raw.daily ?? {}) as Record<string, unknown[]>;
  const times = Array.isArray(dailyRaw.time) ? (dailyRaw.time as string[]) : [];

  const daily: WeatherDay[] = times.slice(0, 7).map((dateStr, idx) => {
    const tMax = Number((dailyRaw.temperature_2m_max?.[idx] as number) ?? 26);
    const tMin = Number((dailyRaw.temperature_2m_min?.[idx] as number) ?? 16);
    const precip = Number((dailyRaw.precipitation_sum?.[idx] as number) ?? 0);
    const prob = Number((dailyRaw.precipitation_probability_max?.[idx] as number) ?? 0);
    const et0 = Number((dailyRaw.et0_fao_evapotranspiration?.[idx] as number) ?? 4.2);
    const wCode = Number((dailyRaw.weather_code?.[idx] as number) ?? 0);
    const dt = new Date(`${dateStr}T12:00:00Z`);
    const dayLabel = Number.isNaN(dt.getTime())
      ? dateStr
      : dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

    return {
      date: dateStr,
      dayLabel,
      tempMax: Number(tMax.toFixed(1)),
      tempMin: Number(tMin.toFixed(1)),
      tempAvg: Number(((tMax + tMin) / 2).toFixed(1)),
      precipitationMm: Number(precip.toFixed(1)),
      precipProbPct: Math.round(prob),
      et0Mm: Number(et0.toFixed(1)),
      weatherCode: wCode,
      condition: mapWeatherCode(wCode),
    };
  });

  const curCode = Number(currentRaw.weather_code ?? 0);

  return {
    latitude: Number(lat.toFixed(4)),
    longitude: Number(lon.toFixed(4)),
    timezone: typeof raw.timezone === 'string' ? raw.timezone : 'UTC',
    fetchedAt: new Date().toISOString(),
    current: {
      temperatureC: Number(Number(currentRaw.temperature_2m ?? 25).toFixed(1)),
      humidityPct: Math.round(Number(currentRaw.relative_humidity_2m ?? 60)),
      precipitationMm: Number(Number(currentRaw.precipitation ?? 0).toFixed(1)),
      windSpeedKmh: Number(Number(currentRaw.wind_speed_10m ?? 8).toFixed(1)),
      weatherCode: curCode,
      condition: mapWeatherCode(curCode),
    },
    rainfallRisk: deriveRainfallRisk(daily),
    daily,
  };
}

export function projectSoilMoistureFromWeather(
  currentMoisture: number,
  daily: WeatherDay[],
  plannedIrrigationMm: number
): {
  labels: string[];
  projectedNoIrrigation: number[];
  projectedWithIrrigation: number[];
  recommendedMm: number;
  stressDays: { day: string; val: number; state: 'Healthy' | 'Warning' | 'Critical' }[];
} {
  const days = daily.length > 0 ? daily.slice(0, 7) : [];
  let noIrr = Math.min(75, Math.max(8, currentMoisture));
  let withIrr = noIrr;

  const labels: string[] = [];
  const projectedNoIrrigation: number[] = [];
  const projectedWithIrrigation: number[] = [];
  const stressDays: { day: string; val: number; state: 'Healthy' | 'Warning' | 'Critical' }[] = [];

  days.forEach((d, idx) => {
    const rainGain = d.precipitationMm * 0.85;
    const etLoss = d.et0Mm * 1.15;
    noIrr = Math.max(6, Math.min(75, Number((noIrr - etLoss + rainGain).toFixed(1))));
    const appliedIrr = idx === 1 ? plannedIrrigationMm * 0.55 : 0;
    withIrr = Math.max(10, Math.min(75, Number((withIrr - etLoss + rainGain + appliedIrr).toFixed(1))));

    const shortDay = d.dayLabel.split(',')[0] || d.date.slice(5);
    labels.push(d.dayLabel.replace(/^[A-Za-z]+,\s*/, ''));
    projectedNoIrrigation.push(noIrr);
    projectedWithIrrigation.push(withIrr);
    stressDays.push({
      day: shortDay,
      val: Math.round(noIrr),
      state: noIrr >= 32 ? 'Healthy' : noIrr >= 20 ? 'Warning' : 'Critical',
    });
  });

  const rainNext48h = days.slice(0, 2).reduce((sum, d) => sum + d.precipitationMm, 0);
  const rawNeed = Math.max(0, (48 - currentMoisture) * 0.9 - rainNext48h * 0.8);
  const recommendedMm = Math.round(Math.min(30, Math.max(0, rawNeed)));

  return {
    labels,
    projectedNoIrrigation,
    projectedWithIrrigation,
    recommendedMm,
    stressDays,
  };
}

export function validateSensorPayload(input: Record<string, unknown>): {
  valid: boolean;
  errors: string[];
  reading?: Omit<SensorReadingRecord, 'id'>;
} {
  const errors: string[] = [];
  const fieldId = typeof input.fieldId === 'string' ? input.fieldId.trim() : '';
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(fieldId)) {
    errors.push('fieldId must be 1-64 alphanumeric, dash, or underscore characters.');
  }

  const numInRange = (key: string, min: number, max: number, fallback?: number): number => {
    const raw = input[key];
    if (raw === undefined || raw === null || raw === '') {
      if (fallback !== undefined) return fallback;
      errors.push(`${key} is required.`);
      return min;
    }
    const val = Number(raw);
    if (!Number.isFinite(val) || val < min || val > max) {
      errors.push(`${key} must be a number between ${min} and ${max}.`);
      return min;
    }
    return Number(val.toFixed(2));
  };

  const moisture = numInRange('moisture', 0, 100);
  const ph = numInRange('ph', 0, 14, 6.6);
  const temperature = numInRange('temperature', -20, 70, 26.5);
  const humidity = numInRange('humidity', 0, 100, 62);
  const microbialActivity = numInRange('microbialActivity', 0, 500, 41.2);
  const npkN = numInRange('npkN', 0, 1000, 118);
  const npkP = numInRange('npkP', 0, 1000, 48);
  const npkK = numInRange('npkK', 0, 1000, 100);
  const batteryLevel = numInRange('batteryLevel', 0, 100, 88);
  const signalStrength = numInRange('signalStrength', 0, 100, 82);

  const rawSource = input.source;
  const source: SensorReadingRecord['source'] =
    rawSource === 'manual' || rawSource === 'csv-upload' || rawSource === 'iot-probe'
      ? rawSource
      : 'iot-probe';

  const recordedAtMs =
    typeof input.recordedAtMs === 'number' && Number.isFinite(input.recordedAtMs) && input.recordedAtMs > 0
      ? input.recordedAtMs
      : Date.now();

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    reading: {
      fieldId,
      moisture,
      ph,
      temperature,
      humidity,
      microbialActivity,
      npkN,
      npkP,
      npkK,
      batteryLevel,
      signalStrength,
      source,
      recordedAtMs,
    },
  };
}

export function evaluateAutoIrrigation(params: {
  autoIrrigation: boolean;
  moisture: number;
  moistureThreshold: number;
  rainfallRiskLevel?: 'Low' | 'Moderate' | 'High';
  currentlyPumpOn: boolean;
}): { shouldTrigger: boolean; shouldStop: boolean; reason: string } {
  const { autoIrrigation, moisture, moistureThreshold, rainfallRiskLevel, currentlyPumpOn } = params;
  if (!autoIrrigation) {
    return { shouldTrigger: false, shouldStop: false, reason: 'Auto-irrigation disabled.' };
  }
  if (moisture < moistureThreshold) {
    if (rainfallRiskLevel === 'High') {
      return {
        shouldTrigger: false,
        shouldStop: currentlyPumpOn,
        reason: `Moisture ${moisture.toFixed(1)}% is below ${moistureThreshold}%, but held due to high rainfall risk.`,
      };
    }
    return {
      shouldTrigger: !currentlyPumpOn,
      shouldStop: false,
      reason: `Auto-irrigation triggered: moisture (${moisture.toFixed(1)}%) dropped below ${moistureThreshold}% threshold.`,
    };
  }
  if (moisture >= moistureThreshold + 12 && currentlyPumpOn) {
    return {
      shouldTrigger: false,
      shouldStop: true,
      reason: `Auto-irrigation stopped: moisture recovered to ${moisture.toFixed(1)}%.`,
    };
  }
  return { shouldTrigger: false, shouldStop: false, reason: 'Moisture within nominal band.' };
}

export function computeSoilHealthScore(reading: {
  moisture: number;
  ph: number;
  npkN: number;
  npkP: number;
  npkK: number;
}): number {
  const moistureScore = Math.max(0, 100 - Math.abs(reading.moisture - 50) * 1.8);
  const phScore = Math.max(0, 100 - Math.abs(reading.ph - 6.7) * 32);
  const npkScore =
    (Math.min(100, (reading.npkN / 115) * 100) +
      Math.min(100, (reading.npkP / 50) * 100) +
      Math.min(100, (reading.npkK / 100) * 100)) /
    3;
  return Math.round(moistureScore * 0.4 + phScore * 0.3 + npkScore * 0.3);
}

export function buildTrendSeriesFromReadings(
  readings: SensorReadingRecord[],
  timeframe: '24h' | '7d' | '30d',
  nowMs: number = Date.now()
): TrendSeries | null {
  const windowMs =
    timeframe === '24h'
      ? 24 * 60 * 60 * 1000
      : timeframe === '7d'
      ? 7 * 24 * 60 * 60 * 1000
      : 30 * 24 * 60 * 60 * 1000;

  const filtered = readings
    .filter((r) => r.recordedAtMs >= nowMs - windowMs)
    .sort((a, b) => a.recordedAtMs - b.recordedAtMs);

  if (filtered.length < 2) return null;

  const formatLabel = (ms: number) => {
    const dt = new Date(ms);
    if (timeframe === '24h') {
      return dt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
    }
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  const sampled = filtered.slice(-30);
  return {
    labels: sampled.map((r) => formatLabel(r.recordedAtMs)),
    moisture: sampled.map((r) => r.moisture),
    ph: sampled.map((r) => r.ph),
    microbial: sampled.map((r) => r.microbialActivity),
    humidity: sampled.map((r) => r.humidity),
    temperature: sampled.map((r) => r.temperature),
  };
}

export function parseBulkSensorFile(
  content: string,
  defaultFieldId: string
): { readings: Omit<SensorReadingRecord, 'id'>[]; errors: string[] } {
  const trimmed = content.trim();
  if (!trimmed) {
    return { readings: [], errors: ['Uploaded file is empty.'] };
  }

  const readings: Omit<SensorReadingRecord, 'id'>[] = [];
  const errors: string[] = [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      list.slice(0, 50).forEach((item, idx) => {
        const check = validateSensorPayload({
          fieldId: defaultFieldId,
          ...(item as Record<string, unknown>),
          source: 'csv-upload',
        });
        if (check.valid && check.reading) {
          readings.push(check.reading);
        } else {
          errors.push(`Row ${idx + 1}: ${check.errors.join(' ')}`);
        }
      });
      return { readings, errors };
    } catch {
      return { readings: [], errors: ['Invalid JSON syntax in uploaded file.'] };
    }
  }

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { readings: [], errors: ['CSV must contain a header row and at least one data row.'] };
  }

  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const idxOf = (names: string[]) => headers.findIndex((h) => names.includes(h));

  const mIdx = idxOf(['moisture', 'soilmoisture', 'soil_moisture']);
  const phIdx = idxOf(['ph', 'phlevel', 'ph_level']);
  const tIdx = idxOf(['temperature', 'soiltemp', 'temp']);
  const hIdx = idxOf(['humidity']);
  const micIdx = idxOf(['microbial', 'microbialactivity', 'microbial_activity']);
  const nIdx = idxOf(['n', 'npkn', 'nitrogen']);
  const pIdx = idxOf(['p', 'npkp', 'phosphorous', 'phosphorus']);
  const kIdx = idxOf(['k', 'npkk', 'potassium']);
  const tsIdx = idxOf(['timestamp', 'recordedat', 'date']);

  if (mIdx === -1) {
    return { readings: [], errors: ['CSV header must include a "moisture" column.'] };
  }

  const now = Date.now();
  lines.slice(1, 51).forEach((line, rowIdx) => {
    const cols = line.split(',').map((c) => c.trim());
    const parsedTime = tsIdx >= 0 && cols[tsIdx] ? Date.parse(cols[tsIdx]) : NaN;
    const recordedAtMs = Number.isFinite(parsedTime) ? parsedTime : now - (lines.length - 1 - rowIdx) * 3600 * 1000;

    const payload: Record<string, unknown> = {
      fieldId: defaultFieldId,
      moisture: cols[mIdx],
      ph: phIdx >= 0 && cols[phIdx] ? cols[phIdx] : 6.6,
      temperature: tIdx >= 0 && cols[tIdx] ? cols[tIdx] : 26.5,
      humidity: hIdx >= 0 && cols[hIdx] ? cols[hIdx] : 62,
      microbialActivity: micIdx >= 0 && cols[micIdx] ? cols[micIdx] : 41.0,
      npkN: nIdx >= 0 && cols[nIdx] ? cols[nIdx] : 115,
      npkP: pIdx >= 0 && cols[pIdx] ? cols[pIdx] : 48,
      npkK: kIdx >= 0 && cols[kIdx] ? cols[kIdx] : 98,
      source: 'csv-upload',
      recordedAtMs,
    };

    const check = validateSensorPayload(payload);
    if (check.valid && check.reading) {
      readings.push(check.reading);
    } else {
      errors.push(`Line ${rowIdx + 2}: ${check.errors.join(' ')}`);
    }
  });

  return { readings, errors };
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
