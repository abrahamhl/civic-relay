/**
 * EFS · secreto hacia delante por épocas sin servidor. Pruebas criptográficas REALES (WebCrypto) con
 * tráfico SINTÉTICO: la medición de exposición es un experimento controlado, no un dato de campo.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateIdentity, sealMessage, openMessage } from '../src/envelope.mjs';
import { createEpochKeyring, verifyEpochBundle, sealForEpoch, deletionTimeOf, epochOf } from '../src/epoch-keys.mjs';

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 2, 0, 0, 0);

async function setup({ epochMs = H, ahead = 6, maxTtlS = 2 * 3600 } = {}) {
  const [alice, bob] = await Promise.all([generateIdentity(), generateIdentity()]);
  const ring = await createEpochKeyring({ identity: bob, epochMs, ahead, maxTtlS, now: T0 });
  const v = await verifyEpochBundle(await ring.exportBundle(), bob.publicIdentity);
  assert.equal(v.ok, true, v.reason);
  return { alice, bob, ring, bundle: v.bundle };
}

test('ida y vuelta: Alice sella a la época de Bob; Bob abre y verifica que es Alice', async () => {
  const { alice, ring, bundle } = await setup();
  const { envelope, epoch } = await sealForEpoch({ sender: alice, verifiedBundle: bundle, body: 'hola sin red', priority: 2, ttlS: 3600, now: T0 + 10 });
  const out = await ring.open(envelope, { now: T0 + 20, expectedSender: alice.publicIdentity });
  assert.equal(out.body, 'hola sin red');
  assert.equal(out.epoch, epoch);
  assert.equal(out.senderBinding, 'SIGN_AND_BOX');
});

test('secreto hacia delante: tras la purga, un compromiso TOTAL de Bob no descifra lo capturado', async () => {
  const { alice, bob, ring, bundle } = await setup();
  const { envelope, exposureEndsAt } = await sealForEpoch({ sender: alice, verifiedBundle: bundle, body: 'secreto', priority: 2, ttlS: 3600, now: T0 + 1 });
  const captured = structuredClone(envelope); // un relé/mula se queda una copia
  assert.equal(exposureEndsAt, deletionTimeOf(0 + epochOf(T0, H), H, 7200));
  ring.prune(exposureEndsAt - 1);
  assert.equal((await ring.open(captured, { now: T0 + 2 })).body, 'secreto', 'antes de la ventana sigue legible');
  ring.prune(exposureEndsAt);
  // El atacante se lleva el móvil: identidad estática + todas las claves de época que queden.
  await assert.rejects(() => ring.open(captured, { now: T0 + 2 }), /EPOCH_KEY_UNAVAILABLE/);
  await assert.rejects(() => openMessage({ recipient: bob, envelope: captured, now: T0 + 2 }), /NOT_FOR_ME/);
  await assert.rejects(() => openMessage({ recipient: bob, envelope: { ...captured, header: { ...captured.header, to: bob.publicIdentity.fingerprint } }, now: T0 + 2 }));
});

test('seudónimos de ruta: la etiqueta cambia por época y no es la huella estática de Bob', async () => {
  const { alice, bob, bundle } = await setup();
  const a = await sealForEpoch({ sender: alice, verifiedBundle: bundle, body: 'a', priority: 2, ttlS: 600, now: T0 + 1 });
  const b = await sealForEpoch({ sender: alice, verifiedBundle: bundle, body: 'b', priority: 2, ttlS: 600, now: T0 + H + 1 });
  assert.notEqual(a.envelope.header.to, b.envelope.header.to);
  for (const x of [a, b]) assert.notEqual(x.envelope.header.to, bob.publicIdentity.fingerprint);
});

test('lote fail-closed: firma ajena, clave alterada o propietario distinto se rechazan; sin época vigente no se sella', async () => {
  const { alice, bob, ring, bundle } = await setup();
  const raw = await ring.exportBundle();
  assert.equal((await verifyEpochBundle(raw, alice.publicIdentity)).reason, 'OWNER_MISMATCH');
  const swapped = structuredClone(raw); swapped.entries[0].x = raw.entries[1].x; swapped.entries[0].y = raw.entries[1].y;
  assert.equal((await verifyEpochBundle(swapped, bob.publicIdentity)).reason, 'BAD_SIGNATURE', 'un relé no puede cambiar una clave por la suya');
  const evil = await generateIdentity();
  const forged = { ...structuredClone(raw), ownerSignPub: evil.publicIdentity.signPub };
  assert.equal((await verifyEpochBundle(forged, bob.publicIdentity)).reason, 'OWNER_MISMATCH');
  await assert.rejects(() => sealForEpoch({ sender: alice, verifiedBundle: bundle, body: 'x', priority: 2, ttlS: 600, now: T0 + 100 * H }), /NO_FRESH_EPOCH_KEY/);
  await assert.rejects(() => sealForEpoch({ sender: alice, verifiedBundle: bundle, body: 'x', priority: 2, ttlS: 99_999, now: T0 }), /TTL_EXCEEDS/);
});

test('entrega tardía y desordenada dentro del TTL: se abre; manipulación en tránsito: se rechaza', async () => {
  const { alice, ring, bundle } = await setup();
  const m1 = await sealForEpoch({ sender: alice, verifiedBundle: bundle, body: '1', priority: 2, ttlS: 7200, now: T0 + 5 });
  const m2 = await sealForEpoch({ sender: alice, verifiedBundle: bundle, body: '2', priority: 2, ttlS: 7200, now: T0 + H + 5 });
  ring.prune(T0 + 2 * H); await ring.refill(T0 + 2 * H);
  assert.equal((await ring.open(m2.envelope, { now: T0 + 2 * H })).body, '2');
  assert.equal((await ring.open(m1.envelope, { now: T0 + 2 * H })).body, '1', 'la mula llegó tarde pero dentro de la ventana');
  const t = structuredClone(m2.envelope); t.header.priority = 0;
  await assert.rejects(() => ring.open(t, { now: T0 + 2 * H }));
});

test('MEDICIÓN: exposición tras compromiso del receptor — sobre v2 estático frente a EFS (30 épocas de tráfico sintético)', async () => {
  const epochMs = H, maxTtlS = 2 * 3600, N = 30;
  const [alice, bob] = await Promise.all([generateIdentity(), generateIdentity()]);
  const ring = await createEpochKeyring({ identity: bob, epochMs, ahead: 4, maxTtlS, now: T0 });
  const relayStoreV2 = [], relayStoreEfs = [];
  for (let i = 0; i < N; i++) {
    const t = T0 + i * epochMs + 60_000;
    await ring.refill(t); ring.prune(t);
    const v = await verifyEpochBundle(await ring.exportBundle(), bob.publicIdentity);
    relayStoreV2.push(await sealMessage({ sender: alice, recipient: bob.publicIdentity, body: `v2-${i}`, priority: 2, ttlS: 3600, now: t }));
    relayStoreEfs.push((await sealForEpoch({ sender: alice, verifiedBundle: v.bundle, body: `efs-${i}`, priority: 2, ttlS: 3600, now: t })).envelope);
  }
  const x = T0 + N * epochMs; // compromiso total de Bob al final del periodo
  ring.prune(x);
  const tryOpen = async (fn) => { try { await fn(); return 1; } catch { return 0; } };
  let v2 = 0, efs = 0;
  for (const e of relayStoreV2) v2 += await tryOpen(() => openMessage({ recipient: bob, envelope: e, now: e.header.expiresAt - 1 }));
  for (const e of relayStoreEfs) efs += await tryOpen(() => ring.open(e, { now: e.header.expiresAt - 1 }));
  // Predicción cerrada: legibles solo las épocas e con x < (e+1)·T + TTL  →  e > x/T − 1 − TTL/T
  const e0 = epochOf(T0, epochMs), lastEpoch = e0 + N - 1;
  const predicted = Array.from({ length: N }, (_, i) => e0 + i).filter((e) => x < deletionTimeOf(e, epochMs, maxTtlS)).length;
  assert.equal(v2, N, 'v2: el compromiso expone el 100 % de lo capturado');
  assert.equal(efs, predicted, 'EFS: exactamente lo que predice la ventana');
  assert.ok(predicted <= Math.ceil(maxTtlS * 1000 / epochMs) + 1 && lastEpoch > 0);
  console.log(`# MEDICIÓN EFS (sintética): expuestos tras compromiso → v2 ${v2}/${N} (100 %) · EFS ${efs}/${N} (${(100 * efs / N).toFixed(1)} %), predicho ${predicted}`);
});
