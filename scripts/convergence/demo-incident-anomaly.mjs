#!/usr/bin/env node
/**
 * Demo reproducible de convergencia: fallo de transporte real -> evento -> confianza/evidencia -> resumen de operador.
 *
 * Base honesta: SOFTWARE_INTEGRATION_EVENT_FABRIC. No es una prueba de campo, ni de radio, ni de hardware.
 *
 * Uso:
 *   node scripts/convergence/demo-incident-anomaly.mjs [--no-write]
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  generateTransportNodeIdentity,
  createAuthenticatedShardPackets,
  verifyAuthenticatedShardPacket,
} from '../../packages/senda/src/hop-authenticated-bundle.mjs';
import { b64, unb64 } from '../../packages/senda/src/b64.mjs';
import { anomalyFromVerification, correlateSituationalAnomalies } from '../../packages/senda/src/anomaly-intelligence.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const T0 = 1_765_200_000_000;
const NOW = T0 + 1_000;

async function tamperedTransportAnomaly() {
  const sender = await generateTransportNodeIdentity({ role: 'ORIGIN', trustTier: 1 });
  const recipient = await generateTransportNodeIdentity({ role: 'RECIPIENT', trustTier: 2 });
  const { packets } = await createAuthenticatedShardPackets({
    payloadBytes: new TextEncoder().encode('ALERTA DE DEMOSTRACIÓN · no es un aviso real'),
    sender,
    recipientKid: recipient.kid,
    issuedAtSec: Math.floor(T0 / 1000),
    originMaxTtlSec: 900,
    seq: 7,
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
  return { verification, anomaly: anomalyFromVerification(verification, { sourceId: 'device-A', atMs: T0, incidentId: 'DEMO-INC-1' }) };
}

async function main() {
  const writeEvidence = !process.argv.includes('--no-write');
  const { verification, anomaly } = await tamperedTransportAnomaly();
  if (verification.ok !== false) throw new Error('se esperaba un fallo de verificación de transporte');

  const result = await correlateSituationalAnomalies({
    anomalies: [anomaly],
    observations: [
      { id: 'obs-A', sourceId: 'device-A', incidentId: 'DEMO-INC-1', status: 'FLOODED', summary: 'Agua en calzada', atMs: T0 },
      { id: 'obs-B', sourceId: 'device-B', incidentId: 'DEMO-INC-1', status: 'CLEAR', summary: 'Calzada transitable', atMs: T0 },
    ],
    sourceProfiles: {
      'device-A': { id: 'device-A', reliability: 'B', credibility: 2, root: 'root-A' },
      'device-B': { id: 'device-B', reliability: 'B', credibility: 2, root: 'root-B' },
    },
    confirmRoots: 2,
    nowMs: NOW,
  });

  const report = {
    schema: 'senda.convergence-demo/v1',
    basis: 'SOFTWARE_INTEGRATION_EVENT_FABRIC',
    notFieldTest: true,
    notHardwareValidated: true,
    at: new Date().toISOString(),
    transportVerification: { ok: verification.ok, reason: verification.reason },
    anomaly: { kind: anomaly.kind, severity: anomaly.severity, sourceId: anomaly.sourceId },
    operatorSummary: result.operatorSummary,
    observations: result.observations.map(({ observation, assessment }) => ({
      observationId: observation.id,
      sourceId: observation.sourceId,
      claimedStatus: observation.status,
      eventId: assessment.eventId,
      status: assessment.status,
      integrity: assessment.integrity.status,
      authenticity: assessment.authenticity.status,
      confidence: assessment.factualConfidence.level,
      flags: assessment.flags,
      summary: assessment.operatorSummary,
    })),
    incidents: result.incidents,
    anomalyEvents: result.anomalyEvents.map((e) => ({
      eventId: e.eventId,
      kind: e.payload.anomalyKind,
      severity: e.payload.severity,
      sourceId: e.source.id,
      integrity: e.integrity.algorithm,
    })),
  };

  if (writeEvidence) {
    const dir = resolve(ROOT, 'evidence/convergence');
    mkdirSync(dir, { recursive: true });
    const file = resolve(dir, 'anomaly-correlation-2026-12-04.json');
    writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
    report.evidenceFile = file.slice(ROOT.length + 1);
  }

  process.stdout.write(`${JSON.stringify(report.operatorSummary, null, 2)}\n`);
  for (const o of report.observations) {
    process.stdout.write(`${o.sourceId}: ${o.claimedStatus} -> ${o.status} (${o.confidence})\n`);
  }
  if (report.evidenceFile) process.stdout.write(`Evidencia: ${report.evidenceFile}\n`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
