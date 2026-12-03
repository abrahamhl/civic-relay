// Máquina de estados DTN (Especificación Maestra §3): transiciones, T_mono, tombstones, CRL, cuotas, persistencia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STATE, createDtnNode, createMemoryStore, bloomAdd, bloomHas, bloomFalsePositive } from '../src/dtn-state.mjs';
import { issuer, ring, node, capBundle, crlBundle, shardBundles, T0, PROFILE, TEST_SCORE } from './_senda-fixtures.mjs';

test('sin parámetros con fuente no arranca: skew, modo de revocación, S(b) y capacidad son obligatorios', () => {
  const base = { profile: PROFILE, keyring: new Map(), clock: { now: () => 0 }, store: createMemoryStore(), maxFutureSkewSec: 1, revocationMode: 'RECEIVED_AT', score: TEST_SCORE, capacityBytes: 1 };
  for (const k of ['maxFutureSkewSec', 'revocationMode', 'score', 'capacityBytes']) assert.throws(() => createDtnNode({ ...base, [k]: undefined }), RangeError, k);
});
test('alerta válida → ACTIVE_VALIDATED en P1 (Extreme + Immediate); repetida → idempotente', async () => {
  const a = await issuer(1); const { n } = node(ring(a));
  const b = await capBundle(a);
  const r = await n.ingest(b); assert.equal(r.state, STATE.ACTIVE_VALIDATED); assert.equal(r.partition, 'P1');
  assert.equal((await n.ingest(b)).state, 'DUPLICATE');
});
test('Cancel antes que la alerta (retardo asimétrico) → tombstone; la alerta tardía nace SUPERSEDED_OR_CANCELED', async () => {
  const a = await issuer(1); const { n } = node(ring(a));
  const cancel = await capBundle(a, { msgId: 'C1', msgType: 3, references: ['A1'] });
  assert.equal((await n.ingest(cancel)).partition, 'P0');
  assert.equal((await n.ingest(await capBundle(a))).state, STATE.SUPERSEDED_OR_CANCELED);
});
test('Cancel de un relé comunitario NO anula una alerta oficial (ni por tombstone)', async () => {
  const a = await issuer(1), relay = await issuer(2); const { n } = node(ring(a, relay));
  await n.ingest(await capBundle(relay, { msgId: 'C9', msgType: 3, references: ['A1'] }));
  assert.equal((await n.ingest(await capBundle(a))).state, STATE.ACTIVE_VALIDATED);
});
test('T_mono: un issued_at más allá del margen declarado se rechaza y no adelanta el reloj', async () => {
  const a = await issuer(1); const { n } = node(ring(a), { skew: 300 });
  const r = await n.ingest(await capBundle(a, {}, { issuedAt: T0 + 10 * 86400, expiresAt: T0 + 11 * 86400 }));
  assert.equal(r.reason, 'ISSUED_IN_FUTURE'); assert.ok(n.tMono < T0 + 86400);
});
test('caducidad: tick con T_mono > expires_at → EXPIRED; un fragmento sin completar caduca', async () => {
  const a = await issuer(1); const { n, clock } = node(ring(a));
  await n.ingest(await capBundle(a));
  const inner = await capBundle(a, { msgId: 'A2' });
  const sh = await shardBundles(a, inner, 4, 2);
  assert.equal((await n.ingest(sh[0])).state, STATE.AUTHENTICATED_SHARD);
  clock.t = T0 + 7201; await n.tick();
  assert.equal(n.record('urn:test:auth\nA1').state, STATE.EXPIRED);
  assert.equal(n.bufferCount(), 0);
  assert.ok(n.auditLog().some((e) => e.to === STATE.EXPIRED && e.reason === 'FALTAN_FRAGMENTOS'));
});
test('CRL antigua (crl_seq ≤ actual) no hace nada; nueva revoca; la CRL la propaga P0', async () => {
  const root = await issuer(1, 'ROOT'), op = await issuer(1); const { n } = node(ring(root, op));
  await n.ingest(await capBundle(op));
  const c2 = await crlBundle(root, 2, [{ kid: op.kid, revokedFrom: T0, reason: 1 }]);
  assert.equal((await n.ingest(c2)).revokedNow, 1);
  assert.equal((await n.ingest(await crlBundle(root, 1, []))).reason, 'CRL_STALE');
  assert.equal(n.crlSeq, 2);
  const q = n.forwardQueue({ ephemeralSenderId: new Uint8Array(8), routeBloomAdd: (b) => b });
  assert.equal(q.length, 1); // solo la CRL sigue activa
});
test('equivocación: mismo (kid, seq) con contenido distinto → DROPPED_UNTRUSTED', async () => {
  const a = await issuer(1); const { n } = node(ring(a));
  await n.ingest(await capBundle(a, {}, { seq: 777 }));
  assert.equal((await n.ingest(await capBundle(a, { msgId: 'OTRA' }, { seq: 777 }))).reason, 'EQUIVOCATION');
});
test('persistencia atómica: si el commit falla, el estado anterior sigue y un reinicio lo recupera', async () => {
  const a = await issuer(1); const store = createMemoryStore(); const { n } = node(ring(a), { store });
  await n.ingest(await capBundle(a));
  store.failNextCommit();
  await assert.rejects(n.ingest(await capBundle(a, { msgId: 'A2' })));
  assert.equal(n.active().length, 1);
  const { n: n2 } = node(ring(a), { store });
  assert.equal(n2.active().length, 1); assert.equal(n2.auditLog().length, n.auditLog().length);
});
test('cuota P1 por bytes: al llenarse expulsa por menor S(b) (relé antes que oficial)', async () => {
  const a = await issuer(1), relay = await issuer(2);
  const probe = await capBundle(a, { msgId: 'X' }); const size = probe.length;
  const { n } = node(ring(a, relay), { capacityBytes: Math.ceil((size * 2.5) / 0.45) }); // P1 = 45 %: caben 2
  await n.ingest(await capBundle(relay, { msgId: 'R1' }));
  await n.ingest(await capBundle(a, { msgId: 'O1' }));
  await n.ingest(await capBundle(a, { msgId: 'O2' }));
  const act = n.active().map((r) => r.key.split('\n')[1]).sort();
  assert.deepEqual(act, ['O1', 'O2']);
  assert.equal(n.record('urn:test:auth\nR1').state, STATE.EVICTED_QUOTA);
});
test('purga de emergencia: no queda ninguna alerta ni fragmento; T_mono se conserva', async () => {
  const a = await issuer(1); const { n } = node(ring(a));
  await n.ingest(await capBundle(a)); const t = n.tMono;
  n.wipe(); assert.equal(n.active().length, 0); assert.equal(n.tMono, t);
});
test('Bloom de 128 bits: sin falsos negativos; la tasa de falsos positivos sigue la fórmula (k obligatorio)', () => {
  assert.throws(() => bloomAdd(new Uint8Array(16), new Uint8Array(8), undefined));
  let b = new Uint8Array(16); const ids = Array.from({ length: 32 }, (_, i) => Uint8Array.of(i, 9, 9, 9, 9, 9, 9, 9));
  for (const id of ids) b = bloomAdd(b, id, 3);
  assert.ok(ids.every((id) => bloomHas(b, id, 3)));
  let fp = 0; const N = 20000;
  for (let i = 0; i < N; i++) if (bloomHas(b, Uint8Array.of(1, i & 255, i >> 8, 7, 7, 7, 7, 7), 3)) fp++;
  const theory = bloomFalsePositive(32, 3);
  assert.ok(Math.abs(fp / N - theory) < 0.05, `medido ${fp / N} vs teoría ${theory}`);
  assert.ok(theory > 0.1); // con 32 saltos el filtro suprime reenvíos legítimos en más del 10 % de los casos
});
