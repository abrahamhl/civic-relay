// Auditoría 2026-11-30, SEC-05: presupuesto por IP, cuota por destinatario, IP real tras proxy y pares autenticados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRelay } from '../server.mjs';
import { generateIdentity, sealMessage } from '../../senda/src/envelope.mjs';

const dir = () => mkdtempSync(join(tmpdir(), 'senda-relay-h-'));
const start = async (opts) => { const r = createRelay({ dataDir: dir(), ...opts }); await new Promise((ok) => r.server.listen(0, ok)); return r; };
const sync = (port, envs, headers = {}) => fetch(`http://127.0.0.1:${port}/sync`, {
  method: 'POST', headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify({ summary: { owner: 'x', ids: [], receipts: [], broadcasts: [] }, envelopes: envs.map((env) => ({ env, copies: 1, hops: 0 })) }),
});
async function envelopes(n, recipient) {
  const sender = await generateIdentity(), now = Date.now(), out = [];
  for (let i = 0; i < n; i++) out.push(await sealMessage({ sender, recipient, body: `m${i}`, priority: 5, ttlS: 3600, now }));
  return out;
}

test('cuota por destinatario: un buzón no puede inundarse más allá de MAX_PER_RECIPIENT', async () => {
  const relay = await start({ maxPerRecipient: 3 });
  const victim = (await generateIdentity()).publicIdentity, other = (await generateIdentity()).publicIdentity;
  const r = await sync(relay.server.address().port, await envelopes(5, victim));
  assert.equal(r.status, 200);
  assert.equal((await r.json()).throttled, 2);
  assert.equal(relay.store.list().filter((i) => i.to === victim.fingerprint).length, 3);
  await sync(relay.server.address().port, await envelopes(1, other));
  assert.equal(relay.store.list().filter((i) => i.to === other.fingerprint).length, 1, 'otro destinatario no se ve afectado');
  await relay.close();
});

test('presupuesto por IP: pasado el límite no se aceptan más sobres de esa IP, pero sí de otra (TRUST_PROXY)', async () => {
  const relay = await start({ trustProxy: true, ingestBytesPerIpHour: 1500 });
  const port = relay.server.address().port, to = (await generateIdentity()).publicIdentity;
  const a = await (await sync(port, await envelopes(4, to), { 'x-forwarded-for': '203.0.113.7' })).json();
  assert.ok(a.throttled >= 1, 'la IP abusadora se frena');
  const b = await (await sync(port, await envelopes(1, to), { 'x-forwarded-for': '198.51.100.9' })).json();
  assert.equal(b.throttled, undefined, 'otra IP tras el mismo proxy no comparte cubo');
  await relay.close();
});

test('pares: con PEER_TOKENS, /nostr-sync sin token o con token falso → 401; con token → 200', async () => {
  const relay = await start({ peerTokens: ['secreto-de-prueba'] });
  const port = relay.server.address().port;
  const call = (auth) => fetch(`http://127.0.0.1:${port}/nostr-sync`, { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) }, body: JSON.stringify({ have: [], events: [] }) });
  assert.equal((await call()).status, 401);
  assert.equal((await call('Bearer otro')).status, 401);
  assert.equal((await call('Bearer secreto-de-prueba')).status, 200);
  const h = await (await fetch(`http://127.0.0.1:${port}/health`)).json();
  assert.equal(h.hardening.peerAuth, true);
  await relay.close();
});
