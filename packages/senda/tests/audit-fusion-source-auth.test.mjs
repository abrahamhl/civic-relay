/**
 * Auditoría 7c7f8a9 — P1-3: sourceId arbitrarios no autenticados no pueden fabricar corroboración.
 * Datos sintéticos (fixtures), no observaciones reales.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { fuseCausalEvidenceDag, isCataloguedSource } from '../src/causal-evidence-fusion.mjs';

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
