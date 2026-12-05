import { test } from 'node:test';
import assert from 'node:assert/strict';

import { evaluatePathRisk, semanticRiskReasons } from '../src/semantic-risk.mjs';
import { chooseSemanticSurvivableRoute } from '../src/semantic-survivability-router.mjs';

function tr(fieldPreservation, over = {}) {
  return { fromProtocol: 'HTTP', toProtocol: 'MQTT', fieldsPreserved: ['status', 'location'], fieldsLost: [], fieldPreservation, ...over };
}
function path(transforms) {
  return {
    key: 'p1',
    forwards: [{ linkId: 'l0' }],
    transforms,
    latencyMs: 100,
    costEUR: 0.1,
    energyJ: 1,
    evidenceClass: 'OBSERVED_RECENT',
  };
}
const resolveLink = () => ({ id: 'l0', failureDomain: 'BACKBONE' });

test('semántica probabilística: acepta una ruta con cotas declaradas por encima del umbral', () => {
  const p = path([
    tr({ status: { pPreserve: 0.99, lowerBound: 0.97, confidence: 0.9, basis: 'DECLARED_SCENARIO' } }),
    tr({ status: { pPreserve: 0.98, lowerBound: 0.96, confidence: 0.85, basis: 'DECLARED_SCENARIO' } }),
  ]);
  const risk = evaluatePathRisk({ path: p, requiredFields: ['status'], minPreservation: 0.9 });
  assert.equal(risk.accepted, true);
  assert.equal(risk.basis, 'DECLARED_SCENARIO');
  assert.equal(risk.composition, 'INDEPENDENCE_DECLARED');
  assert.ok(Math.abs(risk.perField.status.pPreserve - 0.99 * 0.98) < 1e-12);
  assert.ok(Math.abs(risk.conservativeLowerBound - 0.97 * 0.96) < 1e-12);
  assert.equal(risk.confidence, 0.85);
  assert.ok(risk.expectedLoss > 0);
});

test('semántica probabilística: rechaza si la cota inferior < umbral', () => {
  const p = path([tr({ status: { pPreserve: 0.99, lowerBound: 0.8, confidence: 0.9, basis: 'DECLARED_SCENARIO' } })]);
  const risk = evaluatePathRisk({ path: p, requiredFields: ['status'], minPreservation: 0.9 });
  assert.equal(risk.accepted, false);
  assert.ok(risk.reasons.includes('status:LOWER_BOUND_BELOW_THRESHOLD'));
});

test('semántica probabilística: sin cota inferior falla en cerrado (no se inventa)', () => {
  const p = path([tr({ status: { pPreserve: 0.999, confidence: 0.99, basis: 'DECLARED_SCENARIO' } })]);
  const risk = evaluatePathRisk({ path: p, requiredFields: ['status'], minPreservation: 0.9 });
  assert.equal(risk.accepted, false);
  assert.equal(risk.conservativeLowerBound, null);
  assert.ok(risk.reasons.includes('status:MISSING_LOWER_BOUND'));
});

test('semántica probabilística: sin datos del campo requerido rechaza', () => {
  const p = path([tr({ status: { pPreserve: 0.99, lowerBound: 0.97, basis: 'DECLARED_SCENARIO' } })]);
  const risk = evaluatePathRisk({ path: p, requiredFields: ['location'], minPreservation: 0.9 });
  assert.equal(risk.accepted, false);
  assert.ok(risk.reasons.includes('location:MISSING_FIELD_DATA'));
  assert.equal(risk.perField.location.available, false);
});

test('semántica probabilística: sin basis rechaza aunque haya números', () => {
  const p = path([tr({ status: { pPreserve: 0.99, lowerBound: 0.97 } })]);
  const risk = evaluatePathRisk({ path: p, requiredFields: ['status'], minPreservation: 0.9 });
  assert.equal(risk.accepted, false);
  assert.equal(risk.basis, null);
  assert.ok(risk.reasons.includes('status:MISSING_BASIS'));
});

test('semántica probabilística: cota inferior por encima del punto estimado es inválida', () => {
  const p = path([tr({ status: { pPreserve: 0.5, lowerBound: 0.9, basis: 'DECLARED_SCENARIO' } })]);
  const risk = evaluatePathRisk({ path: p, requiredFields: ['status'], minPreservation: 0.1 });
  assert.equal(risk.accepted, false);
  assert.ok(risk.reasons.includes('status:LOWER_BOUND_ABOVE_POINT_ESTIMATE'));
});

test('semántica probabilística: confianza mínima declarada se exige', () => {
  const p = path([tr({ status: { pPreserve: 0.99, lowerBound: 0.97, confidence: 0.4, basis: 'DECLARED_SCENARIO' } })]);
  const risk = evaluatePathRisk({ path: p, requiredFields: ['status'], minPreservation: 0.9, minConfidence: 0.8 });
  assert.equal(risk.accepted, false);
  assert.ok(risk.reasons.includes('status:CONFIDENCE_BELOW_THRESHOLD'));
});

test('semántica probabilística: conjunto requerido vacío es trivialmente aceptado', () => {
  const risk = evaluatePathRisk({ path: path([]), requiredFields: [], minPreservation: 0.9 });
  assert.equal(risk.accepted, true);
  assert.equal(risk.conservativeLowerBound, 1);
  assert.equal(risk.basis, 'TRIVIAL_EMPTY_REQUIRED_SET');
});

test('integración UF-06: minFieldPreservation rechaza rutas sin datos probabilísticos', () => {
  const p = path([tr({})]);
  const decision = chooseSemanticSurvivableRoute({
    paths: [p], resolveLink, requiredFields: ['status'], linkPolicy: 'NONE',
    minFieldPreservation: 0.9, now: 1_764_750_000_000,
  });
  assert.equal(decision.feasible, false);
  assert.ok(decision.rejected[0].reasons.some((r) => r.startsWith('SEMANTIC_RISK:')));
});

test('integración UF-06: minFieldPreservation acepta ruta con cota declarada suficiente', () => {
  const p = path([tr({ status: { pPreserve: 0.99, lowerBound: 0.96, confidence: 0.9, basis: 'DECLARED_SCENARIO' } })]);
  const decision = chooseSemanticSurvivableRoute({
    paths: [p], resolveLink, requiredFields: ['status'], linkPolicy: 'NONE',
    minFieldPreservation: 0.9, now: 1_764_750_000_000,
  });
  assert.equal(decision.feasible, true);
  assert.equal(decision.selected.semanticRisk.accepted, true);
  assert.ok(Math.abs(decision.selected.semanticRisk.conservativeLowerBound - 0.96) < 1e-12);
});

test('integración UF-06: sin minFieldPreservation el comportamiento booleano no cambia', () => {
  const p = path([tr({})]);
  const decision = chooseSemanticSurvivableRoute({
    paths: [p], resolveLink, requiredFields: ['status'], linkPolicy: 'NONE', now: 1_764_750_000_000,
  });
  assert.equal(decision.feasible, true);
  assert.equal(decision.selected.semanticRisk, null);
});

test('semanticRiskReasons: prefija las razones para el router', () => {
  const p = path([tr({ status: { pPreserve: 0.99, lowerBound: 0.5, basis: 'DECLARED_SCENARIO' } })]);
  const { risk, reasons } = semanticRiskReasons(p, { requiredFields: ['status'], minPreservation: 0.9 });
  assert.equal(risk.accepted, false);
  assert.ok(reasons.includes('SEMANTIC_RISK:status:LOWER_BOUND_BELOW_THRESHOLD'));
});
