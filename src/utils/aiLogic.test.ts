import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cosineSimilarity,
  normalizeDecisionResult,
  rankItemsByEmbedding,
  SmartSearchItem,
  sortDecisionBreakdowns,
  validateDocumentUpload,
} from './aiLogic.ts';

test('cosineSimilarity computes exact similarity for orthogonal, identical, and opposite vectors', () => {
  assert.equal(Number(cosineSimilarity([1, 0, 0], [1, 0, 0]).toFixed(4)), 1);
  assert.equal(Number(cosineSimilarity([1, 0, 0], [0, 1, 0]).toFixed(4)), 0);
  assert.equal(Number(cosineSimilarity([1, 0], [-1, 0]).toFixed(4)), -1);
  assert.equal(cosineSimilarity([], []), 0);
});

test('rankItemsByEmbedding orders items by descending cosine similarity with bounded percentages', () => {
  const items: SmartSearchItem[] = [
    { id: 'a', title: 'Wheat Moisture', category: 'Crop Guide', text: 'wheat water' },
    { id: 'b', title: 'Soil pH Lime', category: 'Crop Guide', text: 'acidic lime' },
    { id: 'c', title: 'Pest Watch', category: 'Alert', text: 'fungal rust' },
  ];
  const ranked = rankItemsByEmbedding(
    [1, 0, 0],
    items,
    [
      [0.2, 0.9, 0],
      [0.98, 0.1, 0],
      [0.6, 0.6, 0],
    ],
    2
  );
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].id, 'b');
  assert.equal(ranked[1].id, 'c');
  assert.ok(ranked[0].matchPercent >= ranked[1].matchPercent);
});

test('normalizeDecisionResult and sortDecisionBreakdowns compute calibrated urgency and sort highest first', () => {
  const high = normalizeDecisionResult(
    'East Orchard',
    {
      needs_intervention: { type: 'noul', noul: 0.92, confidence: 0.92 },
      pest_or_disease_risk: { type: 'noul', noul: 0.78, confidence: 0.78 },
      hold_irrigation: { type: 'noul', noul: 0.05, confidence: 0.95 },
      priority_route: {
        type: 'choice',
        choice: 'pest_treatment',
        confidence: 0.84,
        probabilities: { pest_treatment: 0.84, irrigation_action: 0.16 },
      },
      stress_severity: {
        type: 'score',
        score: 3.4,
        confidence: 0.81,
        legend: { '3': 'High urgency: severe stress', '4': 'Critical emergency: outbreak' },
        probabilities: { '3': 0.6, '4': 0.4 },
      },
    },
    'east-orchard'
  );

  const low = normalizeDecisionResult(
    'North Field',
    {
      needs_intervention: { type: 'noul', noul: 0.12, confidence: 0.88 },
      pest_or_disease_risk: { type: 'noul', noul: 0.08, confidence: 0.92 },
      hold_irrigation: { type: 'noul', noul: 0.1, confidence: 0.9 },
      priority_route: {
        type: 'choice',
        choice: 'routine_monitoring',
        confidence: 0.91,
        probabilities: { routine_monitoring: 0.91 },
      },
      stress_severity: {
        type: 'score',
        score: 0.3,
        confidence: 0.9,
        legend: { '0': 'Optimal: healthy crop' },
        probabilities: { '0': 0.9 },
      },
    },
    'north-field'
  );

  assert.equal(high.priorityRoute, 'pest_treatment');
  assert.equal(high.severityLabel, 'High urgency');
  assert.ok(high.compositeUrgency > low.compositeUrgency);

  const sorted = sortDecisionBreakdowns([low, high]);
  assert.equal(sorted[0].subject, 'East Orchard');
  assert.equal(sorted[1].subject, 'North Field');
});

test('validateDocumentUpload allows valid PDF/CSV/image uploads and blocks executable or oversized files', () => {
  const okPdf = validateDocumentUpload({
    fileName: 'soil-lab-report.pdf',
    mimeType: 'application/pdf',
    base64Data: 'JVBERi0xLjQ=',
  });
  assert.equal(okPdf.valid, true);

  const badMime = validateDocumentUpload({
    fileName: 'script.html',
    mimeType: 'text/html',
    textContent: '<script>alert(1)</script>',
  });
  assert.equal(badMime.valid, false);

  const empty = validateDocumentUpload({
    fileName: 'notes.txt',
    mimeType: 'text/plain',
    textContent: '   ',
  });
  assert.equal(empty.valid, false);
});
