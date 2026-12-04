// Anomaly Intelligence: convergencia transporte → evento → confianza/evidencia → resumen de operador.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  generateTransportNodeIdentity,
  createAuthenticatedShardPackets,
  verifyAuthenticatedShardPacket,
} from '../src/hop-authenticated-bundle.mjs';
import { b64, unb64 } from '../src/b64.mjs';
import {
  anomalyFromVerification,
  createAnomalyEvent,
  correlateSituationalAnomalies,
  SEVERITY,
} from '../src/anomaly-intelligence.mjs';

const T0 = 1_765_200_000_000;
const NOW = T0 + 1_000;
const profiles = {
  'src-A': { id: 'src-A', reliability: 'B', credibility: 2, root: 'root-A' },
  'src-B': { id: 'src-B', reliability: 'B', credibility: 2, root: 'root-B' },
};

test('Anomaly: un fallo real de Merkle en transporte se traduce a MERKLE_MISMATCH', async () => {
  const sender = await generateTransportNodeIdentity({ role: 'ORIGIN', trustTier: 1 });
  const recipient = await generateTransportNodeIdentity({ role: 'RECIPIENT', trustTier: 2 });
  const { packets } = await createAuthenticatedShardPackets({
    payloadBytes: new TextEncoder().encode('ALERTA DE PRUEBA'),
    sender,
    recipientKid: recipient.kid,
    issuedAtSec: Math.floor(T0 / 1000),
    originMaxTtlSec: 900,
    seq: 1,
    k: 2,
    n: 3,
  });
  const tampered = structuredClone(packets[0]);
  const raw = unb64(tampered.shardDataB64);
  raw[0] ^= 0xff;
  tampered.shardDataB64 = b64(raw);
  const verification = await verifyAuthenticatedShardPacket(tampered, {
    senderKeyring: new Map([[sender.kid, { publicJwk: sender.publicJwk, trustTier: 1 }]]),
    relayKeyring: new Map(),
    nowSec: Math.floor(T0 / 1000) + 5,
    maxFutureSkewSec: 60,
  });
  assert.equal(verification.ok, false);
  assert.equal(verification.reason, 'BAD_SHARD_MERKLE_PROOF');
  const anomaly = anomalyFromVerification(verification, { sourceId: sender.kid, atMs: T0, incidentId: 'INC-1' });
  assert.equal(anomaly.kind, 'MERKLE_MISMATCH');
  assert.equal(anomaly.severity, SEVERITY.CRITICAL);
  const event = await createAnomalyEvent(anomaly);
  assert.equal(event.type, 'TRANSPORT_ANOMALY');
  assert.equal(event.payload.anomalyKind, 'MERKLE_MISMATCH');
  assert.equal(event.integrity.algorithm, 'SHA-256');
});

test('Escenario G/C: replay de A + observaciones contradictorias A/B → confianza baja y ambas preservadas', async () => {
  const result = await correlateSituationalAnomalies({
    anomalies: [{ kind: 'REPLAY_DETECTED', sourceId: 'src-A', severity: 'HIGH', atMs: T0, incidentId: 'INC-1' }],
    observations: [
      { id: 'obs-A', sourceId: 'src-A', incidentId: 'INC-1', status: 'FLOODED', summary: 'Agua en calzada', atMs: T0 },
      { id: 'obs-B', sourceId: 'src-B', incidentId: 'INC-1', status: 'CLEAR', summary: 'Calzada transitable', atMs: T0 },
    ],
    sourceProfiles: profiles,
    confirmRoots: 2,
    nowMs: NOW,
  });
  assert.equal(result.observations.length, 2);
  assert.deepEqual([...result.operatorSummary.affectedSources], ['src-A']);
  assert.equal(result.operatorSummary.contestedIncidents.length, 1);
  assert.ok(result.operatorSummary.flags.includes('SOURCE_ANOMALY'));
  assert.ok(result.operatorSummary.flags.includes('CONTESTED_OBSERVATIONS'));
  assert.equal(result.operatorSummary.authorityRequired, true);
  const a = result.observations.find((x) => x.observation.sourceId === 'src-A').assessment;
  const b = result.observations.find((x) => x.observation.sourceId === 'src-B').assessment;
  assert.equal(a.status, 'CONTESTED');
  assert.equal(a.factualConfidence.level, 'LOW');
  assert.ok(a.flags.includes('SOURCE_ANOMALY'));
  assert.equal(b.status, 'CONTESTED');
  assert.equal(b.factualConfidence.level, 'LOW');
  // Ambas versiones siguen ahí: no se resuelve por mayoría ni se borra la incómoda.
  assert.equal(result.incidents[0].versions.length, 2);
});

test('Anomalía sin contradicción → SOURCE_ANOMALY, no CORROBORATED', async () => {
  const result = await correlateSituationalAnomalies({
    anomalies: [{ kind: 'REPLAY_DETECTED', sourceId: 'src-A', severity: 'HIGH', atMs: T0, incidentId: 'INC-2' }],
    observations: [{ id: 'obs-A2', sourceId: 'src-A', incidentId: 'INC-2', status: 'FLOODED', atMs: T0 }],
    sourceProfiles: profiles,
    nowMs: NOW,
  });
  const a = result.observations[0].assessment;
  assert.equal(a.status, 'SOURCE_ANOMALY');
  assert.equal(a.factualConfidence.level, 'LOW');
  assert.equal(a.flags.includes('CONTESTED'), false);
});

test('Escenario D: fuente revocada → REVOKED, sin elevar confianza', async () => {
  const result = await correlateSituationalAnomalies({
    observations: [{ id: 'obs-rev', sourceId: 'src-A', incidentId: 'INC-3', status: 'FLOODED', atMs: T0 }],
    sourceProfiles: { 'src-A': { ...profiles['src-A'], revokedAtMs: T0 } },
    nowMs: NOW,
  });
  const a = result.observations[0].assessment;
  assert.equal(a.authenticity.status, 'REVOKED');
  assert.equal(a.status, 'REVOKED');
  assert.equal(a.factualConfidence.level, 'LOW');
});

test('Detección de campaña coordinada se incorpora como anomalía para revisión humana', async () => {
  const text = 'Carretera cortada por inundación en el kilómetro 12, todos los coches parados';
  const result = await correlateSituationalAnomalies({
    observations: [
      { id: 'c1', sourceId: 'src-1', incidentId: 'INC-4', status: 'FLOODED', text, key: 'k1', atMs: T0 },
      { id: 'c2', sourceId: 'src-2', incidentId: 'INC-4', status: 'FLOODED', text, key: 'k2', atMs: T0 + 1000 },
      { id: 'c3', sourceId: 'src-3', incidentId: 'INC-4', status: 'FLOODED', text, key: 'k3', atMs: T0 + 2000 },
    ],
    sourceProfiles: profiles,
    coordination: {
      similarity: 0.9,
      minKeys: 3,
      windowMs: 60_000,
      reports: [
        { id: 'c1', text, key: 'k1', tMs: T0 },
        { id: 'c2', text, key: 'k2', tMs: T0 + 1000 },
        { id: 'c3', text, key: 'k3', tMs: T0 + 2000 },
      ],
    },
    nowMs: NOW,
  });
  assert.equal(result.coordination.flagged.length, 1);
  assert.ok(result.operatorSummary.flags.includes('COORDINATED_REPORTING_SUSPECTED'));
  assert.ok(result.anomalyEvents.some((e) => e.payload.anomalyKind === 'COORDINATED_REPORTING_SUSPECTED'));
  assert.equal(result.operatorSummary.authorityRequired, true);
});

test('Feed no disponible se declara como anomalía de degradación, no como dato inventado', async () => {
  const result = await correlateSituationalAnomalies({
    anomalies: [{ kind: 'FEED_UNAVAILABLE', sourceId: 'feed-aemet', severity: 'MEDIUM', atMs: T0 }],
    observations: [],
    nowMs: NOW,
  });
  assert.ok(result.operatorSummary.affectedSources.includes('feed-aemet'));
  assert.equal(result.observations.length, 0);
  assert.equal(result.anomalyEvents[0].payload.anomalyKind, 'FEED_UNAVAILABLE');
});
