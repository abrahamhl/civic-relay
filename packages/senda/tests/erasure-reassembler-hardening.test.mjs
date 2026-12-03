import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeShards, packShard, unpackShard, createReassembler, SHARD_HEADER } from '../src/erasure.mjs';
import { splitShards } from '../src/bearers.mjs';

const makeId = (n) => {
  const b = new Uint8Array(8);
  b[4] = (n >>> 24) & 0xff;
  b[5] = (n >>> 16) & 0xff;
  b[6] = (n >>> 8) & 0xff;
  b[7] = n & 0xff;
  return b;
};

test('P0-1 [unpackShard]: rechaza k=0, n<k, index>=n, len=0 y longitud de datos inconsistente', () => {
  const valid = packShard({ id: makeId(1), k: 2, n: 4, len: 10, index: 0, data: new Uint8Array(5) });
  assert.ok(unpackShard(valid));

  // k = 0
  const k0 = Uint8Array.from(valid); k0[3] = 0;
  assert.equal(unpackShard(k0), null);

  // n < k
  const nlt = Uint8Array.from(valid); nlt[3] = 4; nlt[4] = 2;
  assert.equal(unpackShard(nlt), null);

  // index >= n
  const idxOob = Uint8Array.from(valid); idxOob[5] = 4;
  assert.equal(unpackShard(idxOob), null);

  // len = 0
  const len0 = Uint8Array.from(valid); len0[14] = 0; len0[15] = 0;
  assert.equal(unpackShard(len0), null);

  // tamaño de datos distinto a ceil(len/k)
  const truncated = valid.subarray(0, valid.length - 1);
  assert.equal(unpackShard(truncated), null);
  const oversized = new Uint8Array(valid.length + 3);
  oversized.set(valid);
  assert.equal(unpackShard(oversized), null);
});

test('P0-1 [splitShards]: rechaza k=0, n<k, len=0, magia inválida y frena ante basura final', () => {
  assert.deepEqual(splitShards(/** @type {any} */ (null)), []);
  assert.deepEqual(splitShards(new Uint8Array(SHARD_HEADER - 1)), []);

  // k=0 no provoca división por cero ni bucle infinito
  const badK0 = new Uint8Array(SHARD_HEADER + 4);
  badK0[0] = 0x53; badK0[1] = 0x46; badK0[2] = 1; badK0[3] = 0; badK0[4] = 2; badK0[15] = 4;
  assert.deepEqual(splitShards(badK0), []);

  // n < k
  const badNK = Uint8Array.from(badK0); badNK[3] = 3; badNK[4] = 2;
  assert.deepEqual(splitShards(badNK), []);

  // len = 0
  const badLen = Uint8Array.from(badK0); badLen[3] = 2; badLen[4] = 3; badLen[15] = 0;
  assert.deepEqual(splitShards(badLen), []);

  // Dos fragmentos válidos + cola corrupta: solo extrae los dos válidos
  const s0 = packShard({ id: makeId(2), k: 2, n: 3, len: 10, index: 0, data: new Uint8Array(5).fill(1) });
  const s1 = packShard({ id: makeId(2), k: 2, n: 3, len: 10, index: 1, data: new Uint8Array(5).fill(2) });
  const junk = new Uint8Array(s0.length).fill(0xff);
  const concat = new Uint8Array(s0.length * 3);
  concat.set(s0, 0); concat.set(s1, s0.length); concat.set(junk, s0.length * 2);
  const parts = splitShards(concat);
  assert.equal(parts.length, 2);
});

test('P0-1 [DoS memoria]: 10 000 grupos huérfanos no superan maxGroups (64) ni maxBytes', () => {
  const re = createReassembler({ maxGroups: 64, maxBytes: 16 * 1024 });
  for (let i = 0; i < 10_000; i++) {
    const shard = packShard({ id: makeId(i + 1), k: 4, n: 6, len: 40, index: 0, data: new Uint8Array(10).fill(i & 0xff) });
    assert.equal(re.add(shard, 'BLE'), null);
  }
  const st = re.stats();
  assert.ok(st.pendingGroups <= 64, `pendingGroups=${st.pendingGroups}`);
  assert.ok(st.totalBytes <= 16 * 1024, `totalBytes=${st.totalBytes}`);
  assert.equal(st.evictedGroups, 10_000 - 64);
});

test('P0-1 [consistencia]: un fragmento con el mismo id pero distinto k/n/len se rechaza y no corrompe', () => {
  const msg = new TextEncoder().encode('SENDA emergency message payload integrity test 12345');
  const id = makeId(77);
  const enc = encodeShards(msg, 3, 5);
  const re = createReassembler();

  assert.equal(re.add(packShard({ id, k: 3, n: 5, len: msg.length, index: 0, data: enc.shards[0] }), 'SMS'), null);
  // Inyectar fragmento malicioso con mismo id pero k=2, len=20
  const bogus = packShard({ id, k: 2, n: 5, len: 20, index: 1, data: new Uint8Array(10).fill(0xaa) });
  assert.equal(re.add(bogus, 'HOSTILE'), null);
  assert.equal(re.stats().rejectedShards, 1);

  assert.equal(re.add(packShard({ id, k: 3, n: 5, len: msg.length, index: 1, data: enc.shards[1] }), 'LORA'), null);
  const out = re.add(packShard({ id, k: 3, n: 5, len: msg.length, index: 2, data: enc.shards[2] }), 'BLE');
  assert.ok(out);
  assert.deepEqual(out.data, msg);
  assert.equal(out.authenticated, false);
});

test('P0-1 [verifyShard]: rechaza fragmentos falsificados antes de almacenarlos (fail-closed)', () => {
  const msg = new TextEncoder().encode('Authenticated emergency shard test');
  const id = makeId(99);
  const enc = encodeShards(msg, 2, 4);
  const legitShards = enc.shards.map((data, index) => packShard({ id, k: 2, n: 4, len: msg.length, index, data }));
  const allowSet = new Set(legitShards.map((b) => Buffer.from(b).toString('hex')));

  const re = createReassembler({
    requireAuth: true,
    verifyShard: (_shard, raw) => allowSet.has(Buffer.from(raw).toString('hex')),
  });

  // Atacante envía primero index=0 envenenado
  const poisoned0 = Uint8Array.from(legitShards[0]);
  poisoned0[SHARD_HEADER] ^= 0xff;
  assert.equal(re.add(poisoned0, 'HOSTILE'), null);
  assert.equal(re.pending().length, 0);
  assert.equal(re.stats().rejectedShards, 1);

  // Ahora llegan los fragmentos legítimos 0 y 1
  assert.equal(re.add(legitShards[0], 'SMS'), null);
  const out = re.add(legitShards[1], 'LORA');
  assert.ok(out);
  assert.equal(out.authenticated, true);
  assert.deepEqual(out.data, msg);
});

test('P0-1 [verifyReconstructed]: un fragmento envenenado no bloquea permanentemente la reconstrucción', () => {
  const msg = new TextEncoder().encode('Whole-message authentication prevents permanent poisoning');
  const id = makeId(123);
  const enc = encodeShards(msg, 2, 4);
  const legit = enc.shards.map((data, index) => packShard({ id, k: 2, n: 4, len: msg.length, index, data }));
  const expectedHex = Buffer.from(msg).toString('hex');

  const re = createReassembler({
    requireAuth: true,
    verifyReconstructed: (bytes) => Buffer.from(bytes).toString('hex') === expectedHex,
  });

  // Llega index=0 corrupto + index=1 legítimo → reconstrucción falla verificación pero NO marca done
  const bad0 = Uint8Array.from(legit[0]);
  bad0[SHARD_HEADER] ^= 0x55;
  assert.equal(re.add(bad0, 'HOSTILE'), null);
  assert.equal(re.add(legit[1], 'SMS'), null);
  assert.equal(re.stats().failedReconstructions, 1);

  // Llega index=0 legítimo → reemplaza el envenenado y reconstruye verificado
  const out = re.add(legit[0], 'LORA');
  assert.ok(out);
  assert.equal(out.authenticated, true);
  assert.deepEqual(out.data, msg);
});

test('P0-1 [requireAuth]: falla cerrado si no se aporta verificador', () => {
  assert.throws(() => createReassembler({ requireAuth: true }), /REQUIRE_AUTH_NEEDS_VERIFIER/);
  assert.throws(() => createReassembler({ maxGroups: 0 }), /maxGroups/);
  assert.throws(() => createReassembler({ maxBytes: 10 }), /maxBytes/);
  assert.throws(() => createReassembler({ verifyShard: /** @type {any} */ ('bad') }), /verifyShard/);
  assert.throws(() => createReassembler({ verifyReconstructed: /** @type {any} */ ('bad') }), /verifyReconstructed/);
});

test('P0-1 [edge-cases]: verificadores que lanzan excepción, maxBytes y maxDone', () => {
  const msg = new TextEncoder().encode('edge case test payload 1234');
  const id = makeId(500);
  const enc = encodeShards(msg, 2, 3);
  const shards = enc.shards.map((data, index) => packShard({ id, k: 2, n: 3, len: msg.length, index, data }));

  // verifyShard que lanza → rechazado sin romper
  const reThrowShard = createReassembler({ verifyShard: () => { throw new Error('boom'); } });
  assert.equal(reThrowShard.add(shards[0]), null);
  assert.equal(reThrowShard.stats().rejectedShards, 1);

  // verifyReconstructed que lanza → falla sin bloquear
  const reThrowRec = createReassembler({ verifyReconstructed: () => { throw new Error('boom'); } });
  assert.equal(reThrowRec.add(shards[0]), null);
  assert.equal(reThrowRec.add(shards[1]), null);
  assert.equal(reThrowRec.stats().failedReconstructions, 1);

  // maxBytes pequeño → expulsa o rechaza sin superar cuota
  const reSmall = createReassembler({ maxGroups: 10, maxBytes: 64 });
  for (let i = 0; i < 6; i++) {
    reSmall.add(packShard({ id: makeId(600 + i), k: 2, n: 3, len: 40, index: 0, data: new Uint8Array(20) }));
  }
  assert.ok(reSmall.stats().totalBytes <= 64);
  // fragmento individual mayor que maxBytes se rechaza
  assert.equal(reSmall.add(packShard({ id: makeId(700), k: 1, n: 1, len: 100, index: 0, data: new Uint8Array(100) })), null);

  // maxDone acota tombstones de mensajes ya completados
  const reDone = createReassembler({ maxGroups: 4, maxDone: 2 });
  for (let i = 0; i < 4; i++) {
    const s = packShard({ id: makeId(800 + i), k: 1, n: 1, len: 4, index: 0, data: new Uint8Array([1, 2, 3, 4]) });
    assert.ok(reDone.add(s));
    // repetición inmediata se ignora por doneIds
    assert.equal(reDone.add(s), null);
  }
});
