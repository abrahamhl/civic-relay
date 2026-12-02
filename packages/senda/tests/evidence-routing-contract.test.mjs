/** Pruebas directas de evidence-contract.mjs y routing-canonical.mjs (antes sin prueba propia). Datos sintéticos. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EPISTEMIC_STATUS as E, normalizeEpistemicLabel, createEvidenceContractRecord, assessForecastSkillGate, summarizeEvidenceLineage } from '../src/evidence-contract.mjs';
import { assessCanonicalRouteGate, planCanonicalRoute, registerRoutingComparator, compareCanonicalRoutes } from '../src/routing-canonical.mjs';

test('normalizeEpistemicLabel: etiquetas heredadas se mapean; lo desconocido es NO VERIFICADO', () => {
  assert.equal(normalizeEpistemicLabel('simulation'), E.SIMULADO);
  assert.equal(normalizeEpistemicLabel('MEDIDO'), E.OBSERVADO);
  assert.equal(normalizeEpistemicLabel('MODEL_FORECAST'), E.PREDICHO);
  assert.equal(normalizeEpistemicLabel('certificado-por-mi'), E.NO_VERIFICADO);
  assert.equal(normalizeEpistemicLabel(undefined), E.NO_VERIFICADO);
});

test('createEvidenceContractRecord: nunca avisa al público; ancla institucional solo con OBSERVADO', () => {
  assert.throws(() => createEvidenceContractRecord({ basis: 'OBSERVADO' }), /source/);
  const sim = createEvidenceContractRecord({ source: 'lab', basis: 'SIMULATION', institutionalAnchorVerified: true, sha256: 'A'.repeat(64) });
  assert.equal(sim.canPublicWarn, false);
  assert.equal(sim.experimentalOnly, true);
  assert.equal(sim.institutionalAnchorVerified, false, 'una simulación no hereda autoridad institucional');
  assert.equal(sim.sha256, 'a'.repeat(64));
  const obs = createEvidenceContractRecord({ source: 'USGS_NEIC', basis: 'OBSERVED', institutionalAnchorVerified: true, observationTime: '2026-11-30T10:00:00Z', downloadTime: '2026-11-30T10:05:00Z' });
  assert.equal(obs.institutionalAnchorVerified, true);
  assert.equal(obs.ageMs, 300_000);
  assert.equal(obs.canPublicWarn, false);
  assert.equal(createEvidenceContractRecord({ source: 'x', sha256: 'no-hex' }).sha256, null);
});

test('assessForecastSkillGate: peor que persistencia → RECHAZADO; mejor sin campo → solo científico', () => {
  const rej = assessForecastSkillGate({ modelBrier: 0.3, persistenceBrier: 0.2 });
  assert.equal(rej.status, 'EXPERIMENTAL_REJECTED');
  assert.equal(rej.canPublicWarn, false);
  const sci = assessForecastSkillGate({ modelBrier: 0.1, persistenceBrier: 0.2, heldOutUnits: 12 });
  assert.equal(sci.status, 'EXPERIMENTAL_SCIENTIFIC_ONLY');
  assert.equal(sci.experimentalOnly, true);
  assert.equal(assessForecastSkillGate({}).status, 'EXPERIMENTAL_UNVALIDATED');
  assert.equal(assessForecastSkillGate({ modelBrier: 0.1, persistenceBrier: 0.2, operationalFieldValidated: true }).canPublicWarn, false, 'el modelo nunca emite aviso público por sí mismo');
});

test('summarizeEvidenceLineage: agregador y su fuente no son independientes; desconocidos tampoco', () => {
  const r = summarizeEvidenceLineage(['GDACS_EQ', 'USGS_NEIC', 'FEED_INVENTADO', 'GDACS_EQ']);
  assert.equal(r.sources.length, 3);
  assert.equal(r.knownInGraph, 2);
  assert.equal(r.independentPairs, 0);
  assert.equal(r.dependentOrUnknownPairs, 3);
});

const node = (id, extra = {}) => ({ id, role: 'RELAY', consent: true, powered: true, radioEnabled: true, ...extra });
const link = (from, to, extra = {}) => ({ from, to, kind: 'ACTIVE_RADIO', authorized: true, enabled: true, dutyCycleAllowed: true, ...extra });

test('assessCanonicalRouteGate: ruta encontrada ≠ entregada; enlaces no autorizados se rechazan y se cuentan', () => {
  const nodes = [node('A', { role: 'SENDER' }), node('B'), node('C', { consent: false }), node('D', { role: 'RECEIVER' })];
  const links = [link('A', 'C'), link('C', 'D'), link('A', 'B', { authorized: false }), link('A', 'B'), link('B', 'D', { kind: 'PASSIVE' }), link('B', 'D', { dutyCycleAllowed: false })];
  const r = assessCanonicalRouteGate({ nodes, links, source: 'A', destination: 'D' });
  assert.equal(r.modelReachable, false, 'C sin consentimiento no puede retransmitir');
  assert.equal(r.reason, 'NO_AUTHORIZED_ACTIVE_PATH');
  assert.deepEqual(r.rejectedLinks, { NODE_NOT_ELIGIBLE: 2, NOT_AUTHORIZED: 1, NOT_ACTIVE_RADIO: 1, DUTY_CYCLE: 1 });
  const ok = assessCanonicalRouteGate({ nodes, links: [...links, link('B', 'D')], source: 'A', destination: 'D' });
  assert.equal(ok.modelReachable, true);
  assert.deepEqual(ok.path, ['A', 'B', 'D']);
  assert.equal(ok.reason, 'MODEL_PATH_FOUND_NOT_DELIVERED');
  assert.equal(ok.physicalDeliveryVerified, false);
  assert.equal(ok.canPublicWarn, false);
  assert.equal(assessCanonicalRouteGate({ nodes, links, source: 'A', destination: 'A' }).reason, 'SAME_ENDPOINT_NOT_DELIVERY');
  assert.throws(() => assessCanonicalRouteGate({ nodes: [node('A'), node('A')], links: [], source: 'A', destination: 'A' }), /duplicate/);
  assert.equal(assessCanonicalRouteGate({ nodes: [node('A'), node('B'), node('C')], links: [link('A', 'B'), link('B', 'C')], source: 'A', destination: 'C', maxHops: 1 }).modelReachable, false, 'respeta maxHops');
});

test('planCanonicalRoute: un comparador externo NO puede autodeclararse OBSERVADO', async () => {
  registerRoutingComparator('test-claims-observed', async () => ({ basis: 'OBSERVADO', status: 'DELIVERED', routes: [] }));
  const r = await planCanonicalRoute({ engine: 'test-claims-observed' });
  assert.notEqual(r.basis, E.OBSERVADO);
  await assert.rejects(() => planCanonicalRoute({ engine: 'NO-EXISTE' }), RangeError);
  const cmp = await compareCanonicalRoutes(['test-claims-observed'], {});
  assert.equal(cmp.physicalDeliveryVerified, false);
});
