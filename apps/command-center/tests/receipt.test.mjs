// Recibos de entrega firmados por el par (continuación de la auditoría P1-2).
//
// Antes: `outbox.ack` comparaba `verifyReceipt(...) !== true` de forma síncrona, así que
// cualquier verificador criptográfico real (WebCrypto es asíncrono → Promise) quedaba
// rechazado siempre y ACKNOWLEDGED era inalcanzable fuera de un test con un falso síncrono.
// Estas pruebas usan claves Ed25519 reales, sin dobles.

import test from 'node:test';
import assert from 'node:assert/strict';

import { generateSigningIdentity } from '../src/security/crypto.mjs';
import { createEnvelope, envelopeId } from '../src/security/envelope.mjs';
import { createOutbox } from '../src/security/transport.mjs';
import {
  RECEIPT_SCHEMA,
  createReceipt,
  createReceiptVerifier,
  verifyReceipt,
} from '../src/security/receipt.mjs';

const T0 = '2026-12-02T10:00:00.000Z';

async function setup() {
  const sender = await generateSigningIdentity();
  const receiver = await generateSigningIdentity();
  const envelope = await createEnvelope({
    kind: 'family.message',
    payload: { text: 'Estoy bien, voy al punto de encuentro' },
    senderPublicKeyRaw: sender.publicKeyRaw,
    privateKey: sender.privateKey,
    createdAt: T0,
    ttlSeconds: 3600,
  });
  return { sender, receiver, envelope, id: await envelopeId(envelope) };
}

test('el receptor solo firma un recibo si el sobre verifica con la clave del emisor', async () => {
  const { sender, receiver, envelope } = await setup();
  const now = new Date('2026-12-02T10:01:00.000Z');

  const receipt = await createReceipt({ envelope, senderPublicKeyRaw: sender.publicKeyRaw, receiver, now });
  assert.equal(receipt.schema, RECEIPT_SCHEMA);
  assert.equal(receipt.receiver, receiver.fingerprint);
  assert.equal(receipt.sigAlg, 'Ed25519');

  const tampered = { ...envelope, payload: { text: 'alterado' } };
  await assert.rejects(
    createReceipt({ envelope: tampered, senderPublicKeyRaw: sender.publicKeyRaw, receiver, now }),
    /ENVELOPE_NOT_VERIFIED/,
  );
  const impostor = await generateSigningIdentity();
  await assert.rejects(
    createReceipt({ envelope, senderPublicKeyRaw: impostor.publicKeyRaw, receiver, now }),
    /ENVELOPE_NOT_VERIFIED/,
  );
});

test('verifyReceipt: válido con la clave fijada del par; falla ante cualquier alteración', async () => {
  const { sender, receiver, envelope, id } = await setup();
  const now = new Date('2026-12-02T10:01:00.000Z');
  const receipt = await createReceipt({ envelope, senderPublicKeyRaw: sender.publicKeyRaw, receiver, now });

  const ok = await verifyReceipt(receipt, { envelopeId: id, peerPublicKeyRaw: receiver.publicKeyRaw, now });
  assert.equal(ok.ok, true, ok.reasons.join(','));

  const otherId = '0'.repeat(64);
  assert.deepEqual((await verifyReceipt(receipt, { envelopeId: otherId, peerPublicKeyRaw: receiver.publicKeyRaw, now })).reasons, ['ENVELOPE_ID_MISMATCH']);

  const stranger = await generateSigningIdentity();
  assert.ok((await verifyReceipt(receipt, { envelopeId: id, peerPublicKeyRaw: stranger.publicKeyRaw, now })).reasons.includes('RECEIVER_NOT_PINNED_PEER'));

  const forged = { ...receipt, receivedAt: '2026-12-02T10:00:30.000Z' };
  assert.ok((await verifyReceipt(forged, { envelopeId: id, peerPublicKeyRaw: receiver.publicKeyRaw, now })).reasons.includes('SIGNATURE_INVALID'));

  const future = await createReceipt({ envelope, senderPublicKeyRaw: sender.publicKeyRaw, receiver, now: new Date('2026-12-02T10:30:00.000Z') });
  assert.ok((await verifyReceipt(future, { envelopeId: id, peerPublicKeyRaw: receiver.publicKeyRaw, now })).reasons.includes('RECEIVED_IN_FUTURE'));

  for (const bad of [null, 'x', { schema: 'otro' }]) {
    assert.equal((await verifyReceipt(bad, { envelopeId: id, peerPublicKeyRaw: receiver.publicKeyRaw, now })).ok, false);
  }
});

test('outbox: un recibo criptográfico real (verificador asíncrono) llega a ACKNOWLEDGED', async () => {
  const { sender, receiver, envelope, id } = await setup();
  const clock = { t: new Date('2026-12-02T10:01:00.000Z') };
  const outbox = createOutbox({
    now: () => clock.t,
    verifyReceipt: createReceiptVerifier({ peerPublicKeyRaw: receiver.publicKeyRaw, now: () => clock.t }),
  });
  assert.equal((await outbox.enqueue(envelope)).accepted, true);

  const stranger = await generateSigningIdentity();
  const strangerReceipt = await createReceipt({ envelope, senderPublicKeyRaw: sender.publicKeyRaw, receiver: stranger, now: clock.t });
  assert.equal((await outbox.ack(id, { receipt: strangerReceipt })).reason, 'RECEIPT_INVALID', 'un tercero no puede acusar por el par');
  assert.equal(outbox.stats().ACKNOWLEDGED, 0);

  const receipt = await createReceipt({ envelope, senderPublicKeyRaw: sender.publicKeyRaw, receiver, now: clock.t });
  const res = await outbox.ack(id, { receipt });
  assert.equal(res.basis, 'PEER_RECEIPT_VERIFIED');
  assert.equal(outbox.stats().ACKNOWLEDGED, 1);
  assert.equal(outbox.stats().QUEUED, 0);
});

test('outbox: dos acuses concurrentes del mismo mensaje solo cuentan una vez', async () => {
  const { sender, receiver, envelope, id } = await setup();
  const now = new Date('2026-12-02T10:01:00.000Z');
  const outbox = createOutbox({
    now: () => now,
    verifyReceipt: createReceiptVerifier({ peerPublicKeyRaw: receiver.publicKeyRaw, now: () => now }),
  });
  await outbox.enqueue(envelope);
  const receipt = await createReceipt({ envelope, senderPublicKeyRaw: sender.publicKeyRaw, receiver, now });
  const [a, b] = await Promise.all([outbox.ack(id, { receipt }), outbox.ack(id, { receipt })]);
  assert.equal([a, b].filter((r) => r.ok).length, 1);
  assert.equal([a, b].find((r) => !r.ok).reason, 'NOT_PENDING');
  assert.equal(outbox.stats().ACKNOWLEDGED, 1);
});

test('outbox: un verificador que lanza o devuelve algo distinto de true no acusa', async () => {
  const { envelope, id } = await setup();
  const now = new Date('2026-12-02T10:01:00.000Z');
  for (const verifyReceipt of [async () => { throw new Error('boom'); }, async () => 'true', () => 1]) {
    const outbox = createOutbox({ now: () => now, verifyReceipt });
    await outbox.enqueue(envelope);
    assert.equal((await outbox.ack(id, { receipt: { any: 1 } })).reason, 'RECEIPT_INVALID');
    assert.equal(outbox.stats().ACKNOWLEDGED, 0);
  }
});
