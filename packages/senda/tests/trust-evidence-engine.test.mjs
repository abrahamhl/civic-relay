// Trust & Evidence Engine: separa integridad, autenticidad, fiabilidad de fuente y confianza factual.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createEvent } from '../src/event-fabric.mjs';
import { assessEvent } from '../src/trust-evidence-engine.mjs';

const T0 = 1_765_200_000_000;
const NOW = T0 + 1_000;

async function mk(overrides = {}) {
  return createEvent({
    type: 'INCIDENT_STATUS',
    eventClass: 'HUMAN_REPORT',
    originSubsystem: 'SITUATIONAL_AWARENESS',
    source: { id: 'src-A', kind: 'REPORTING_SOURCE', reliability: 'B', credibility: 2 },
    observedAtMs: T0,
    receivedAtMs: T0,
    geography: { lat: 39.4699, lon: -0.3763 },
    confidence: 0.7,
    confidenceBasis: 'declaración de la fuente',
    provenance: ['src-A'],
    expiresAtMs: T0 + 3_600_000,
    classification: 'RESTRICTED',
    authorization: null,
    payload: { summary: 'Agua en calzada', incidentId: 'INC-1', status: 'FLOODED' },
    status: 'RAW',
    ...overrides,
  });
}

const sig = { kind: 'SIGNATURE', verified: true, signerKid: 'src-A' };
const profileA1 = { id: 'src-A', reliability: 'A', credibility: 1, root: 'root-A' };

test('Trust: integridad verificada no implica autenticidad ni verdad', async () => {
  const e = await mk();
  const a = await assessEvent(e, { sourceProfile: profileA1, nowMs: NOW });
  assert.equal(a.integrity.status, 'VERIFIED');
  assert.equal(a.authenticity.status, 'UNKNOWN');
  assert.equal(a.status, 'INTEGRITY_VERIFIED');
  assert.equal(a.factualConfidence.level, 'MEDIUM');
  assert.equal(a.corroboration.independentRoots, 1);
});

test('Trust: firma válida + dos raíces independientes → CORROBORATED/HIGH', async () => {
  const e = await mk();
  const a = await assessEvent(e, {
    evidence: [sig],
    sourceProfile: profileA1,
    corroboratingEvents: [{ eventId: 'evt-B', source: { id: 'src-B', root: 'root-B' } }],
    nowMs: NOW,
  });
  assert.equal(a.integrity.status, 'VERIFIED');
  assert.equal(a.authenticity.status, 'AUTHENTIC');
  assert.equal(a.corroboration.independentRoots, 2);
  assert.equal(a.factualConfidence.level, 'HIGH');
  assert.equal(a.status, 'CORROBORATED');
});

test('Trust: firma válida con una sola raíz → AUTHENTIC_UNVERIFIED, no CORROBORATED', async () => {
  const e = await mk();
  const a = await assessEvent(e, { evidence: [sig], sourceProfile: profileA1, nowMs: NOW });
  assert.equal(a.authenticity.status, 'AUTHENTIC');
  assert.equal(a.corroboration.independentRoots, 1);
  assert.equal(a.status, 'AUTHENTIC_UNVERIFIED');
  assert.equal(a.factualConfidence.level, 'MEDIUM');
});

test('Trust: dos observaciones que copian del mismo origen son cámara de eco, no corroboración', async () => {
  const e = await mk();
  const a = await assessEvent(e, {
    evidence: [sig, { kind: 'INDEPENDENT_OBSERVATION', verified: true, independentRoot: 'root-A', sourceId: 'src-copy' }],
    sourceProfile: profileA1,
    corroboratingEvents: [{ eventId: 'evt-copy', source: { id: 'src-copy', root: 'root-A' } }],
    nowMs: NOW,
  });
  assert.equal(a.corroboration.independentRoots, 1);
  assert.equal(a.sourceReliability.echoDetected, true);
  assert.equal(a.status, 'AUTHENTIC_UNVERIFIED');
  assert.ok(a.flags.includes('ECHO_CHAMBER'));
});

test('Trust: fuente revocada → REVOKED y confianza baja, aunque la firma sea válida', async () => {
  const e = await mk();
  const a = await assessEvent(e, {
    evidence: [sig],
    sourceProfile: { ...profileA1, revokedAtMs: T0 },
    nowMs: NOW,
  });
  assert.equal(a.authenticity.status, 'REVOKED');
  assert.equal(a.status, 'REVOKED');
  assert.equal(a.factualConfidence.level, 'LOW');
});

test('Trust: contradicción preservada → CONTESTED, nunca se elige ganador', async () => {
  const e = await mk();
  const a = await assessEvent(e, {
    evidence: [sig],
    sourceProfile: profileA1,
    conflicts: [{ eventId: 'evt-B', sourceId: 'src-B', summary: 'CLEAR', observedAtMs: T0 }],
    nowMs: NOW,
  });
  assert.equal(a.status, 'CONTESTED');
  assert.equal(a.factualConfidence.level, 'LOW');
  assert.equal(a.conflicts.length, 1);
  assert.equal(a.conflicts[0].summary, 'CLEAR');
});

test('Trust: sello manipulado → INTEGRITY_FAILED', async () => {
  const e = await mk();
  const tampered = { ...e, payload: { ...e.payload, status: 'CLEAR' } };
  const a = await assessEvent(tampered, { evidence: [sig], sourceProfile: profileA1, nowMs: NOW });
  assert.equal(a.integrity.status, 'FAILED');
  assert.equal(a.status, 'INTEGRITY_FAILED');
  assert.equal(a.factualConfidence.level, 'LOW');
});

test('Trust: anomalía de fuente/transporte baja confianza y queda visible', async () => {
  const e = await mk();
  const a = await assessEvent(e, {
    evidence: [sig],
    sourceProfile: profileA1,
    sourceAnomalies: [{ kind: 'REPLAY_DETECTED', severity: 0.75, eventId: 'anom-1' }],
    nowMs: NOW,
  });
  assert.equal(a.status, 'SOURCE_ANOMALY');
  assert.equal(a.factualConfidence.level, 'LOW');
  assert.ok(a.flags.includes('SOURCE_ANOMALY'));
  assert.match(a.operatorSummary, /REPLAY_DETECTED/);
});

test('Trust: evento caducado → EXPIRED; evento inválido → INVALID_EVENT', async () => {
  const e = await mk();
  const expired = await assessEvent(e, { sourceProfile: profileA1, nowMs: T0 + 4_000_000 });
  assert.equal(expired.status, 'EXPIRED');
  assert.equal(expired.factualConfidence.level, 'LOW');
  const invalid = await assessEvent({ eventId: 'x' }, {});
  assert.equal(invalid.status, 'INVALID_EVENT');
  assert.equal(invalid.factualConfidence.level, 'UNKNOWN');
});

test('Trust: una fuente fiable no convierte por sí sola una observación sin sello en HIGH', async () => {
  const e = await mk({ integrity: { algorithm: 'NONE' } });
  const a = await assessEvent(e, {
    sourceProfile: profileA1,
    corroboratingEvents: [{ source: { id: 'src-B', root: 'root-B' } }],
    nowMs: NOW,
  });
  assert.equal(a.integrity.status, 'UNVERIFIED');
  assert.equal(a.factualConfidence.level, 'MEDIUM');
  assert.notEqual(a.factualConfidence.level, 'HIGH');
});
