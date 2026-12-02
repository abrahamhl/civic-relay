/**
 * Auditoría 7c7f8a9 — P2-2 (DTN/routing). Escenarios SINTÉTICOS: prueban la lógica, no radio real.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateIdentity, sealMessage } from '../src/envelope.mjs';
import { createBundleStore, exportBundleFile, reserveBundleFile } from '../src/bundle.mjs';
import { routeMessage, unionSuccessProbability } from '../src/router.mjs';
import { simulateRouting, EAOR } from '../src/opportunistic-routing.mjs';
import { createSyncLedger } from '../src/sync-protocol.mjs';
import { createCitizenKeyPair, createCitizenReport } from '../src/citizen-report.mjs';

test('P2-2: exportar a fichero NO descuenta copias; solo commit() tras ACK lo hace', async () => {
  const now = Date.now();
  const [a, b] = await Promise.all([generateIdentity(), generateIdentity()]);
  const env = await sealMessage({ sender: a, recipient: b.publicIdentity, body: 'x', priority: 2, ttlS: 3600, now });
  const s = createBundleStore({ owner: 'emisor' });
  s.put(env, { now, copies: 4 });
  const peer = { owner: 'par', ids: [], receipts: [] };
  exportBundleFile(s, { now, peerSummary: peer });
  assert.equal(s.copiesOf(env.header.id), 4, 'antes: el export descontaba copias sin ACK');
  const r = reserveBundleFile(s, { now, peerSummary: peer });
  assert.ok(r.text.length > 0);
  assert.equal(s.copiesOf(env.header.id), 4);
  r.commit();
  assert.ok(s.copiesOf(env.header.id) < 4, 'commit tras ACK sí descuenta');
});

test('P2-2: colisión de reportId (mismo contenido, distinto firmante) converge igual en todas las réplicas', async () => {
  const consent = { accepted: true, purpose: 'peritaje_civil_emergencia', shareWithAuthorities: true, allowVerificationByPassersby: true, redactBeforeShare: true, consentVersion: 'v1', acceptedAtIso: '2026-11-25T17:50:00Z' };
  const input = { kind: 'nivel_agua', operationalStatus: 'ACTUAL', modalities: ['texto'], capturedAtIso: '2026-11-25T18:00:00.000Z', location: { lat: 39.4, lon: -0.4, accuracyM: 10 }, text: 'x', consent };
  const [k1, k2] = await Promise.all([createCitizenKeyPair(), createCitizenKeyPair()]);
  const r1 = await createCitizenReport(input, k1), r2 = await createCitizenReport(input, k2);
  assert.equal(r1.reportId, r2.reportId);
  const x = createSyncLedger({ channelId: 'web' }), y = createSyncLedger({ channelId: 'mesh' });
  await x.putReport(r1); await x.putReport(r2);
  await y.putReport(r2); const res = await y.putReport(r1);
  assert.equal(res.conflict, true, 'la colisión se señala');
  const sx = x.getReport(r1.reportId), sy = y.getReport(r1.reportId);
  assert.equal(sx.contentHash, sy.contentHash, 'antes: cada réplica conservaba el primero que le llegó');
  assert.equal(sx.envelope.signature.sigB64u, sy.envelope.signature.sigB64u);
  assert.deepEqual(sx.conflictHashes, sy.conflictHashes);
});

test('P2-2: rutas con primer salto compartido no se tratan como independientes', () => {
  const far = 1e6;
  // a → x es el único primer salto (confianza 0.5); luego dos ramas distintas hasta b.
  const r = routeMessage({ t0: 0, source: 'a', dest: 'b', k: 2, contacts: [
    { from: 'a', to: 'x', channel: 'BLE', start: 0, end: far, confidence: 0.5 },
    { from: 'x', to: 'b', channel: 'BLE', start: 0, end: far, confidence: 0.9 },
    { from: 'x', to: 'y', channel: 'BLE', start: 0, end: far, confidence: 0.9 },
    { from: 'y', to: 'b', channel: 'BLE', start: 0, end: far, confidence: 0.9 },
  ] });
  assert.equal(r.routes.length, 2);
  const naive = 1 - r.routes.reduce((p, x) => p * (1 - x.confidence), 1);
  const exact = 0.5 * (1 - (1 - 0.9) * (1 - 0.81));
  assert.ok(Math.abs(r.deliveryProbability - exact) < 1e-9, `exacta ${exact}, obtenida ${r.deliveryProbability}`);
  assert.ok(r.deliveryProbability <= 0.5 + 1e-12, 'nunca supera la fiabilidad del salto compartido');
  assert.ok(naive > r.deliveryProbability, 'la fórmula independiente sobreestimaba');
  assert.equal(unionSuccessProbability([]), 0);
});

test('P2-2: EAOR no devuelve rutas por debajo de la confianza mínima configurada', () => {
  const contacts = [
    { from: 'S', to: 'R', channel: 'BLE', start: 0, end: 500, confidence: 0.2 },
    { from: 'R', to: 'T', channel: 'BLE', start: 0, end: 500, confidence: 0.2 },
  ];
  const r = simulateRouting({ contacts, source: 'S', dest: 'T', strategy: EAOR, tEnd: 600, eaorMinConfidence: 0.5 });
  assert.deepEqual(r.eaor.routes, [], 'antes: caía a rutas de confianza 0.04 < 0.5');
});
