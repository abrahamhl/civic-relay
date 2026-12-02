import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRelay } from '../server.mjs';
import { generateIdentity, sealMessage, openMessage } from '../../senda/src/envelope.mjs';
import { createBundleStore } from '../../senda/src/bundle.mjs';
import { b64 } from '../../senda/src/b64.mjs';

const post = (port, body) => fetch(`http://127.0.0.1:${port}/sync`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
async function syncWith(port, store, now) {
  const p = store.prepareFor({ owner: 'senda-relay', ids: [], receipts: [], broadcasts: [] }, { now });
  const r = await post(port, { summary: store.summary(), ...p });
  return store.ingest(await r.json(), { now });
}

test('relé: Abraham (Arnhem) sube; la vecina con Starlink baja y transporta; ciego al contenido; persiste', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'senda-relay-'));
  let relay = createRelay({ dataDir: dir }); await new Promise((r) => relay.server.listen(0, r));
  const port = relay.server.address().port, now = Date.now();
  const abraham = await generateIdentity(), ismael = await generateIdentity(), maria = await generateIdentity();
  const sa = createBundleStore({ owner: abraham.publicIdentity.fingerprint });
  const env = await sealMessage({ sender: abraham, recipient: ismael.publicIdentity, body: 'Ismael, ¿qué tal estás?', priority: 3, ttlS: 86400, now });
  sa.put(env, { now });
  await syncWith(port, sa, now);
  assert.equal((await (await fetch(`http://127.0.0.1:${port}/health`)).json()).items, 1);
  assert.ok(!JSON.stringify(relay.store.snapshot()).includes('Ismael'), 'el relé no ve el contenido');
  await relay.close();
  relay = createRelay({ dataDir: dir }); await new Promise((r) => relay.server.listen(0, r));   // reinicio
  const sm = createBundleStore({ owner: maria.publicIdentity.fingerprint });
  await syncWith(relay.server.address().port, sm, now + 1000);
  assert.equal(sm.has(env.header.id), true, 'María transporta el sobre tras el reinicio del relé');
  const si = createBundleStore({ owner: ismael.publicIdentity.fingerprint });
  const got = await si.ingest(sm.prepareFor(si.summary(), { now }), { now });
  assert.equal((await openMessage({ recipient: ismael, envelope: got.forMe[0], now })).body, 'Ismael, ¿qué tal estás?');
  await relay.close();
});

test('relé: rechaza basura, cuerpos enormes y ruta desconocida', async () => {
  const relay = createRelay({ dataDir: mkdtempSync(join(tmpdir(), 'senda-relay-')), maxBody: 1000 }); await new Promise((r) => relay.server.listen(0, r));
  const port = relay.server.address().port;
  assert.equal((await fetch(`http://127.0.0.1:${port}/sync`, { method: 'POST', body: '{no json' })).status, 400);
  assert.equal((await post(port, { summary: {}, envelopes: [{ env: { x: 'a'.repeat(2000) } }] })).status, 413);
  assert.equal((await fetch(`http://127.0.0.1:${port}/admin`)).status, 404);
  const ok = await post(port, { summary: { owner: 'z' }, envelopes: [{ env: { header: { id: 1 } } }] });
  assert.equal(ok.status, 200); assert.equal(relay.store.count(), 0);
  await relay.close();
});

test('relé: el recibo sin sobre queda en cuarentena, no se reenvía a quien ya lo tiene y persiste', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'senda-relay-'));
  let relay = createRelay({ dataDir: dir }); await new Promise((r) => relay.server.listen(0, r));
  const port = relay.server.address().port, now = Date.now();
  const [a, b] = await Promise.all([generateIdentity(), generateIdentity()]);
  const env = await sealMessage({ sender: a, recipient: b.publicIdentity, body: 'x', priority: 3, ttlS: 3600, now });
  const ackSecret = b64(new Uint8Array(16).fill(7));

  const r = await post(port, { summary: { owner: 'peer', ids: [], receipts: [], pendingReceipts: [] }, receipts: [{ id: env.header.id, ackSecret }] });
  assert.equal(r.status, 200);
  assert.ok(relay.store.summary().pendingReceipts.includes(env.header.id));

  const next = await post(port, { summary: { owner: 'peer', ids: [], receipts: [], pendingReceipts: [env.header.id] } });
  assert.equal(next.status, 200);
  const out = await next.json();
  assert.equal(out.receipts.some((x) => x.id === env.header.id), false, 'no reenviar a quien ya lo tiene');

  await relay.close();
  relay = createRelay({ dataDir: dir }); await new Promise((r) => relay.server.listen(0, r));
  assert.ok(relay.store.summary().pendingReceipts.includes(env.header.id), 'la cuarentena persiste');
  await relay.close();
});

test('seguridad: CORS cerrado por defecto, token de par y cuota por emisor con margen para SOS', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'senda-relay-'));
  const relay = createRelay({ dataDir: dir, ownerQuotaPerHour: 1, peerTokens: ['peer-secret'] });
  await new Promise((r) => relay.server.listen(0, r));
  const port = relay.server.address().port;
  const url = `http://127.0.0.1:${port}`;

  const cors = await fetch(`${url}/health`, { headers: { origin: 'https://evil.example' } });
  assert.equal(cors.headers.get('access-control-allow-origin'), null, 'sin CORS abierto por defecto');

  const noToken = await fetch(`${url}/nostr-sync`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ have: [] }) });
  assert.equal(noToken.status, 401);
  const withToken = await fetch(`${url}/nostr-sync`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer peer-secret' }, body: JSON.stringify({ have: [] }) });
  assert.equal(withToken.status, 200);

  const flood = await post(port, { summary: { owner: 'heavy' }, envelopes: [{}, {}] });
  assert.equal(flood.status, 429, 'un emisor no puede superar su cuota');
  const sos = await post(port, { summary: { owner: 'heavy' }, envelopes: [{ env: { header: { priority: 0 } } }] });
  assert.equal(sos.status, 200, 'el SOS conserva una reserva aunque el emisor haya agotado la cuota normal');
  await relay.close();

  const open = createRelay({ dataDir: mkdtempSync(join(tmpdir(), 'senda-relay-')), allowedOrigins: ['https://app.example'] });
  await new Promise((r) => open.server.listen(0, r));
  const p2 = open.server.address().port;
  const allowed = await fetch(`http://127.0.0.1:${p2}/health`, { headers: { origin: 'https://app.example' } });
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://app.example');
  await open.close();
});

test('SSE: la política de backpressure es explícita y visible en /health', async () => {
  const { sseBacklogged } = await import('../server.mjs');
  assert.equal(sseBacklogged(1024, 1024), false);
  assert.equal(sseBacklogged(1025, 1024), true);
  assert.equal(sseBacklogged(0, 0), false);
  assert.equal(sseBacklogged(1, 0), true);
  assert.equal(sseBacklogged(NaN, 1024), false);
  assert.equal(sseBacklogged(10, Infinity), false);

  const relay = createRelay({ dataDir: mkdtempSync(join(tmpdir(), 'senda-relay-')), maxSseBufferBytes: 4096 });
  await new Promise((r) => relay.server.listen(0, r));
  const port = relay.server.address().port;
  const health = await (await fetch(`http://127.0.0.1:${port}/health`)).json();
  assert.equal(health.maxSseBufferBytes, 4096);
  assert.equal(health.maxSseClients >= 1, true);
  await relay.close();
});
