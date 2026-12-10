import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrendSeriesFromReadings,
  computeSoilHealthScore,
  deriveRainfallRisk,
  evaluateAutoIrrigation,
  isSafeHttpUrl,
  parseBulkSensorFile,
  parseOpenMeteoResponse,
  projectSoilMoistureFromWeather,
  validateSensorPayload,
} from './farmLogic';
import { calculateFertilizerRecommendation } from '../data/agriData';

test('parseOpenMeteoResponse normalizes current weather and derives High rainfall risk', () => {
  const mockApi = {
    timezone: 'Asia/Kolkata',
    current: {
      temperature_2m: 29.4,
      relative_humidity_2m: 74,
      precipitation: 1.2,
      wind_speed_10m: 12.5,
      weather_code: 61,
    },
    daily: {
      time: ['2026-12-10', '2026-12-11', '2026-12-12'],
      temperature_2m_max: [31.2, 28.4, 29.0],
      temperature_2m_min: [21.0, 20.0, 19.5],
      precipitation_sum: [8.5, 6.2, 0.0],
      precipitation_probability_max: [80, 70, 15],
      et0_fao_evapotranspiration: [3.8, 3.2, 4.5],
      weather_code: [61, 63, 1],
    },
  };

  const parsed = parseOpenMeteoResponse(mockApi, 28.6139, 77.209);
  assert.equal(parsed.current.temperatureC, 29.4);
  assert.equal(parsed.current.humidityPct, 74);
  assert.equal(parsed.current.condition, 'Rain');
  assert.equal(parsed.rainfallRisk.level, 'High');
  assert.equal(parsed.rainfallRisk.next48hRainMm, 14.7);
  assert.equal(parsed.daily.length, 3);
});

test('deriveRainfallRisk returns Low when precipitation probability and depth are minimal', () => {
  const risk = deriveRainfallRisk([
    {
      date: '2026-12-10',
      dayLabel: 'Thu, Dec 10',
      tempMax: 27,
      tempMin: 15,
      tempAvg: 21,
      precipitationMm: 0,
      precipProbPct: 10,
      et0Mm: 4.5,
      weatherCode: 0,
      condition: 'Clear',
    },
  ]);
  assert.equal(risk.level, 'Low');
  assert.equal(risk.maxProbabilityPct, 10);
});

test('validateSensorPayload accepts valid IoT telemetry and rejects out-of-range values', () => {
  const ok = validateSensorPayload({
    fieldId: 'north-field',
    moisture: 31.5,
    ph: 6.7,
    temperature: 26.2,
    humidity: 58,
    npkN: 120,
    npkP: 48,
    npkK: 102,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.reading?.moisture, 31.5);

  const bad = validateSensorPayload({
    fieldId: 'bad field!!',
    moisture: 145,
    ph: 19,
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 2);
});

test('evaluateAutoIrrigation triggers pump when dry and holds during high rainfall risk', () => {
  const trigger = evaluateAutoIrrigation({
    autoIrrigation: true,
    moisture: 29,
    moistureThreshold: 38,
    rainfallRiskLevel: 'Low',
    currentlyPumpOn: false,
  });
  assert.equal(trigger.shouldTrigger, true);

  const rainHold = evaluateAutoIrrigation({
    autoIrrigation: true,
    moisture: 29,
    moistureThreshold: 38,
    rainfallRiskLevel: 'High',
    currentlyPumpOn: false,
  });
  assert.equal(rainHold.shouldTrigger, false);

  const stop = evaluateAutoIrrigation({
    autoIrrigation: true,
    moisture: 55,
    moistureThreshold: 38,
    rainfallRiskLevel: 'Low',
    currentlyPumpOn: true,
  });
  assert.equal(stop.shouldStop, true);
});

test('parseBulkSensorFile parses CSV rows cleanly and flags malformed rows', () => {
  const csv = [
    'moisture,ph,temperature,humidity,n,p,k',
    '44.5,6.7,26.1,63,115,49,101',
    '39.2,6.5,27.0,60,110,47,96',
  ].join('\n');

  const res = parseBulkSensorFile(csv, 'north-field');
  assert.equal(res.errors.length, 0);
  assert.equal(res.readings.length, 2);
  assert.equal(res.readings[0].moisture, 44.5);
  assert.equal(res.readings[1].npkN, 110);
});

test('buildTrendSeriesFromReadings aggregates chronological windows and soil health score stays bounded', () => {
  const now = Date.now();
  const series = buildTrendSeriesFromReadings(
    [
      {
        id: 'r1',
        fieldId: 'f1',
        moisture: 48,
        ph: 6.6,
        temperature: 25,
        humidity: 60,
        microbialActivity: 40,
        npkN: 120,
        npkP: 50,
        npkK: 100,
        batteryLevel: 90,
        signalStrength: 80,
        source: 'iot-probe',
        recordedAtMs: now - 3600 * 1000 * 2,
      },
      {
        id: 'r2',
        fieldId: 'f1',
        moisture: 52,
        ph: 6.7,
        temperature: 26,
        humidity: 62,
        microbialActivity: 42,
        npkN: 122,
        npkP: 50,
        npkK: 101,
        batteryLevel: 89,
        signalStrength: 81,
        source: 'iot-probe',
        recordedAtMs: now - 3600 * 1000,
      },
    ],
    '24h',
    now
  );
  assert.ok(series !== null);
  assert.equal(series.moisture.length, 2);
  assert.deepEqual(series.moisture, [48, 52]);

  const health = computeSoilHealthScore({ moisture: 50, ph: 6.7, npkN: 115, npkP: 50, npkK: 100 });
  assert.equal(health, 100);
});

test('projectSoilMoistureFromWeather computes depletion projection and safe URL check blocks javascript:', () => {
  const proj = projectSoilMoistureFromWeather(
    36,
    [
      {
        date: '2026-12-10',
        dayLabel: 'Thu, Dec 10',
        tempMax: 30,
        tempMin: 20,
        tempAvg: 25,
        precipitationMm: 0,
        precipProbPct: 5,
        et0Mm: 5.0,
        weatherCode: 0,
        condition: 'Clear',
      },
      {
        date: '2026-12-11',
        dayLabel: 'Fri, Dec 11',
        tempMax: 31,
        tempMin: 21,
        tempAvg: 26,
        precipitationMm: 0,
        precipProbPct: 10,
        et0Mm: 5.2,
        weatherCode: 0,
        condition: 'Clear',
      },
    ],
    20
  );
  assert.ok(proj.projectedWithIrrigation[1] > proj.projectedNoIrrigation[1]);
  assert.equal(isSafeHttpUrl('https://agmarknet.gov.in'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);

  const fert = calculateFertilizerRecommendation({
    temperature: 28,
    humidity: 38,
    moisture: 36,
    nitrogen: 18,
    phosphorous: 46,
    potassium: 25,
    soilType: 'Sandy',
    cropType: 'Maize',
  });
  assert.equal(fert.fertilizer, 'Urea');
});
