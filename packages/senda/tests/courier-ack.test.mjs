// Acuse familiar compacto (SNA1): «¿le ha llegado mi mensaje?» sin red y sin servidor.
// Claves ECDH P-256 reales; nada simulado salvo el canal (los bytes se pasan en memoria).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPairingKeys, derivePairing, sealCompact, openCompact, sealAck, openAck, ackWindow, ACK_BYTES, ACK_WINDOW } from '../src/courier.mjs';

async function couple() {
  const a = await createPairingKeys(), b = await createPairingKeys(), x = await createPairingKeys();
  return { ab: await derivePairing(a, b.publicJwk), ba: await derivePairing(b, a.publicJwk), xb: await derivePairing(x, b.publicJwk), bx: await derivePairing(b, x.publicJwk) };
}

test('ackWindow: más alto + mapa de 32 anteriores, como SACK (RFC 2018)', () => {
  assert.deepEqual(ackWindow(new Set()), { highest: 0, bitmap: 0, covered: [] });
  const w = ackWindow(new Set([7, 5, 4, 1]));
  assert.equal(w.highest, 7);
  assert.deepEqual(w.covered, [7, 5, 4, 1]);
  // fuera de la ventana: el 1 no cabe si el más alto es 40
  const far = ackWindow(new Set([40, 39, 8, 7, 1]));
  assert.deepEqual(far.covered, [40, 39, 8], 'el 8 está a distancia 32 (último bit), el 7 y el 1 quedan fuera');
  assert.equal(ACK_WINDOW, 33);
});

test('un acuse de 33 B confirma varios mensajes a la vez y solo de esta pareja', async () => {
  const { ab, ba, xb } = await couple();
  for (const t of ['Estoy bien', 'Voy al punto de encuentro', 'Sin batería pronto']) {
    assert.equal((await openCompact(ba, await sealCompact(ab, t))).ok, true);
  }
  const ack = await sealAck(ba);
  assert.equal(ack.length, ACK_BYTES);
  assert.equal(ACK_BYTES, 33);
  const r = await openAck(ab, ack);
  assert.equal(r.ok, true);
  assert.deepEqual(r.acked, [3, 2, 1]);
  assert.equal((await openAck(xb, ack)).reason, 'NOT_FOR_THIS_PAIR');
});

test('un acuse alterado, de otra dirección o con mensajes que nunca envié no vale', async () => {
  const { ab, ba } = await couple();
  await openCompact(ba, await sealCompact(ab, 'uno'));
  const ack = await sealAck(ba);
  const t = Uint8Array.from(ack); t[10] ^= 1; // cambia el «más alto recibido»
  assert.equal((await openAck(ab, t)).reason, 'BAD_TAG');
  // el que envió no puede fabricarse un acuse «del otro»: su acuse va con su propia etiqueta de nonce
  assert.equal((await openAck(ab, await sealAck(ab))).reason, 'BAD_TAG');
  // un mensaje normal no se confunde con un acuse
  assert.equal((await openAck(ab, await sealCompact(ba, 'hola'))).reason, 'NOT_AN_ACK');
  // acuse de números que el emisor no ha usado todavía → no se marcan
  ba.seen.add(9);
  const r = await openAck(ab, await sealAck(ba));
  assert.equal(r.ok, true);
  assert.deepEqual(r.acked, [1], 'el 9 se ignora: ab.seq es 1');
  assert.deepEqual(r.ignoredUnsent, [9]);
});

test('nonces: cada acuse usa un contador propio y nunca coincide con el de un mensaje', async () => {
  const { ab, ba } = await couple();
  await openCompact(ba, await sealCompact(ab, 'uno'));
  const a1 = await sealAck(ba), a2 = await sealAck(ba);
  assert.equal(ba.ackSeq, 2);
  assert.notDeepEqual(a1.subarray(5, 9), a2.subarray(5, 9), 'contador de acuse distinto en cada uno');
  assert.equal((await openAck(ab, a1)).ok, true);
  assert.equal((await openAck(ab, a2)).ok, true, 'repetir un acuse es inocuo (idempotente)');
  // un mensaje de ba con seq=1 y su acuse con ackSeq=1 no comparten nonce: los dos abren
  const m = await sealCompact(ba, 'respuesta');
  assert.equal((await openCompact(ab, m)).ok, true);
});

test('bytes basura o cortos: rechazo sin lanzar', async () => {
  const { ab } = await couple();
  for (const junk of [new Uint8Array(0), new Uint8Array(5), new Uint8Array(33)]) {
    assert.equal((await openAck(ab, junk)).ok, false);
  }
});

test('huecos: si llegó el 3 y no el 2, el 2 se perdió (no es «sin acuse todavía»)', async () => {
  const { ab, ba } = await couple();
  const m1 = await sealCompact(ab, 'uno'), m2 = await sealCompact(ab, 'dos'), m3 = await sealCompact(ab, 'tres');
  await openCompact(ba, m1); await openCompact(ba, m3); // el 2 se pierde por el camino
  const r = await openAck(ab, await sealAck(ba));
  assert.deepEqual(r.acked, [3, 1]);
  assert.deepEqual(r.lostInWindow, [2]);
  // reenviar los mismos bytes: el receptor lo abre (no lo había visto) y el siguiente acuse ya no tiene hueco
  assert.equal((await openCompact(ba, m2)).ok, true);
  const r2 = await openAck(ab, await sealAck(ba));
  assert.deepEqual(r2.acked, [3, 2, 1]);
  assert.deepEqual(r2.lostInWindow, []);
});
