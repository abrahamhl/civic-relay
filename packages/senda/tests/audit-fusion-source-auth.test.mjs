/**
 * Auditoría 7c7f8a9 — P1-3: sourceId arbitrarios no autenticados no pueden fabricar corroboración.
 * Datos sintéticos (fixtures), no observaciones reales.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { fuseCausalEvidenceDag, isCataloguedSource } from '../src/causal-evidence-fusion.mjs';
import { EPISTEMIC_STATUS } from '../src/evidence-contract.mjs';

const T = Date.parse('2026-11-30T12:00:00Z');
const item = (id, sourceId, p = 0.9) => ({ id, sourceId, pEvent: p, observedAtUtc: new Date(T - 60_000).toISOString(), availableAtUtc: new Date(T - 30_000).toISOString(), rightsApproved: true });

test('P1-3: dos IDs inventados con p alta NO producen CORROBORATED_RESEARCH_ONLY', () => {
  const r = fuseCausalEvidenceDag([item('a', 'TOTALLY_REAL_AGENCY', 0.95), item('b', 'ANOTHER_OFFICIAL_FEED', 0.95)], { evaluationTimeMs: T });
  assert.equal(r.clusters.length, 2, 'ambos ítems aceptados (el test no pasa en vacío)');
  assert.notEqual(r.status, 'CORROBORATED_RESEARCH_ONLY');
  assert.equal(r.abstained, true);
  assert.equal(r.canIssueOfficialAlert, false);
  assert.ok(r.clusters.every((c) => c.hasPrimaryLineage === false));
});

test('P1-3: fuentes catalogadas independientes siguen pudiendo corroborar (sin regresión)', () => {
  const r = fuseCausalEvidenceDag([item('a', 'USGS_NEIC', 0.8), item('b', 'NASA_FIRMS', 0.8)], { evaluationTimeMs: T });
  assert.equal(r.clusters.length, 2);
  assert.ok(r.clusters.every((c) => c.hasPrimaryLineage));
  assert.equal(r.status, 'CORROBORATED_RESEARCH_ONLY');
  assert.equal(r.canIssueOfficialAlert, false, 'la alerta oficial sigue bloqueada');
});

test('isCataloguedSource normaliza y rechaza no-strings', () => {
  assert.equal(isCataloguedSource('usgs-neic'), true);
  assert.equal(isCataloguedSource({ toString: () => 'USGS_NEIC' }), false);
  assert.equal(isCataloguedSource(''), false);
});

// --- Continuación P1-3 (2026-12-02): el nombre de la fuente y el ancla institucional los
// declara el propio elemento. Sin atestación del llamante no pueden valer como observación.

test('P1-3+: suplantar nombres catalogados sin atestación → como mucho NO_VERIFICADO, base declarada', () => {
  const r = fuseCausalEvidenceDag([item('a', 'USGS_NEIC', 0.8), item('b', 'NASA_FIRMS', 0.8)], { evaluationTimeMs: T });
  assert.equal(r.provenanceBasis, 'SELF_DECLARED_SOURCE_ID');
  assert.equal(r.epistemicStatus, EPISTEMIC_STATUS.NO_VERIFICADO, 'un sourceId auto-declarado no es una observación verificada');
});

test('P1-3+: con atestación del llamante, solo cuentan los elementos atestados', () => {
  const attested = new Set(['a']);
  const opts = { evaluationTimeMs: T, isProvenanceAttested: (m) => attested.has(m.id) };
  const one = fuseCausalEvidenceDag([item('a', 'USGS_NEIC', 0.8), item('b', 'NASA_FIRMS', 0.8)], opts);
  assert.equal(one.provenanceBasis, 'ATTESTED_BY_CALLER');
  assert.equal(one.status, 'UNKNOWN', 'b se hace pasar por NASA_FIRMS sin atestación: no corrobora');
  attested.add('b');
  const two = fuseCausalEvidenceDag([item('a', 'USGS_NEIC', 0.8), item('b', 'NASA_FIRMS', 0.8)], opts);
  assert.equal(two.status, 'CORROBORATED_RESEARCH_ONLY');
  assert.equal(two.epistemicStatus, EPISTEMIC_STATUS.OBSERVADO);
  const throws = fuseCausalEvidenceDag([item('a', 'USGS_NEIC', 0.8), item('b', 'NASA_FIRMS', 0.8)], { evaluationTimeMs: T, isProvenanceAttested: () => { throw new Error('x'); } });
  assert.equal(throws.status, 'UNKNOWN', 'un atestador que falla no atesta (fail-closed)');
});

test('P1-3+: institutionalAnchorVerified auto-declarado no da peso institucional', () => {
  const anchored = (id, p) => ({ ...item(id, `CITIZEN_REPORT_${id}`, p), institutionalAnchorVerified: true, institutionalAnchorId: `cap-${id}` });
  const r = fuseCausalEvidenceDag([anchored('a', 0.95), anchored('b', 0.95)], { evaluationTimeMs: T });
  assert.equal(r.verifiedInstitutionalClusterCount, 0);
  assert.notEqual(r.status, 'CORROBORATED_RESEARCH_ONLY');
  assert.deepEqual(r.clusters.flatMap((c) => c.unverifiedAnchorClaims).sort(), ['a', 'b']);
  assert.ok(r.clusters.every((c) => c.representativeProb <= 0.65), 'sigue con el tope de fuente no verificada');

  const ok = fuseCausalEvidenceDag([anchored('a', 0.95), anchored('b', 0.95)], { evaluationTimeMs: T, trustedAnchorIds: ['cap-a', 'cap-b'] });
  assert.equal(ok.verifiedInstitutionalClusterCount, 2, 'anclas verificadas aguas arriba (p. ej. firma CAP) sí cuentan');
});
