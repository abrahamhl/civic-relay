/**
 * Latencia baja real: push-on-ingest + SSE de actividad.
 *
 * - Un relé que recibe un sobre lo empuja a sus pares al instante (no espera PEER_INTERVAL_S).
 * - El SSE solo avisa «hay algo nuevo»; no lleva contenido ni ids.
 * - El cliente que acaba de subir no se despierta a sí mismo (clientId excluido).
 *
 * Los milisegundos son de localhost: demuestran el mecanismo, no la latencia WAN.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { createRelay } from '../server.mjs';
import { generateIdentity, sealMessage } from '../../senda/src/envelope.mjs';
import { createBundleStore } from '../../senda/src/bundle.mjs';
import { syncWithRelay, subscribeRelayEvents } from '../../senda/src/relay-client.mjs';

const listen = (r) => new Promise((ok) => r.server.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${r.server.address().port}`)));
const until = async (fn, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 10)); } return false; };

function openSse(url, onEvent) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buf += chunk;
        let idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const frame = buf.slice(0, idx); buf = buf.slice(idx + 2);
          const data = frame.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n');
          if (data) { try { onEvent(JSON.parse(data)); } catch { /* marco raro */ } }
        }
      });
      resolve({ close: () => { try { req.destroy(); } catch { /* ya cerrado */ } } });
    });
    req.on('error', reject);
  });
}

test('push-on-ingest: el sobre cruza al otro relé y despierta por SSE sin esperar 60 s', async () => {
  const se = createRelay({ dataDir: mkdtempSync(join(tmpdir(), 'push-se-')), peerIntervalMs: 60_000, pushOnIngest: true, pushDebounceMs: 10 });
  const nl = createRelay({ dataDir: mkdtempSync(join(tmpdir(), 'push-nl-')), peerIntervalMs: 60_000, pushOnIngest: true, pushDebounceMs: 10 });
  const [uSE, uNL] = await Promise.all([listen(se), listen(nl)]);
  se.federation.peers.push(uNL);
  nl.federation.peers.push(uSE);
  const events = [];
  const sse = await openSse(`${uNL}/events?clientId=viewer-nl`, (e) => events.push(e));
  try {
    const h = await (await fetch(`${uNL}/health`)).json();
    assert.equal(h.features.includes('sse-activity-v1'), true);
    assert.equal(h.features.includes('push-on-ingest-v1'), true);
    assert.equal(h.features.includes('parallel-federation-v1'), true);
    assert.equal(h.pushOnIngest, true);
    assert.equal(h.sseClients, 1);

    const now = Date.now();
    const [jorge, abraham] = await Promise.all([generateIdentity(), generateIdentity()]);
    const text = 'push-latency SE→NL sin esperar el intervalo';
    const env = await sealMessage({ sender: jorge, recipient: abraham.publicIdentity, body: text, priority: 2, ttlS: 3600, now });
    const s = createBundleStore({ owner: 'gateway-se' });
    s.put(env, { now, copies: 8 });

    const t0 = Date.now();
    const up = await syncWithRelay({ store: s, url: uSE, role: 'gateway', clientId: 'gw-se' });
    assert.equal(up.ok, true, up.error);
    assert.ok(await until(() => nl.store.has(env.header.id), 3000), 'el relé NL debe recibirlo por push');
    const federationLatencyMs = Date.now() - t0;
    assert.ok(federationLatencyMs < 1000, `latencia localhost demasiado alta: ${federationLatencyMs} ms`);
    assert.ok(await until(() => events.some((e) => e.type === 'activity'), 1000), 'el SSE debe despertar');
    assert.equal(JSON.stringify(nl.store.snapshot()).includes(text), false, 'el relé sigue ciego al contenido');
    assert.equal(events.some((e) => JSON.stringify(e).includes(text)), false, 'el SSE no lleva contenido');
    console.log(`  push-on-ingest localhost: ${federationLatencyMs} ms`);
  } finally {
    sse.close();
    await Promise.all([se.close(), nl.close()]);
  }
});

test('SSE no despierta al mismo cliente que acaba de subir', async () => {
  const se = createRelay({ dataDir: mkdtempSync(join(tmpdir(), 'push-self-')), peerIntervalMs: 60_000, pushOnIngest: true, pushDebounceMs: 10 });
  const uSE = await listen(se);
  const events = [];
  const sse = await openSse(`${uSE}/events?clientId=self-se`, (e) => events.push(e));
  try {
    const now = Date.now();
    const [a, b] = await Promise.all([generateIdentity(), generateIdentity()]);
    const env = await sealMessage({ sender: a, recipient: b.publicIdentity, body: 'self', priority: 2, ttlS: 3600, now });
    const s = createBundleStore({ owner: 'self-store' });
    s.put(env, { now, copies: 8 });
    const up = await syncWithRelay({ store: s, url: uSE, role: 'gateway', clientId: 'self-se' });
    assert.equal(up.ok, true, up.error);
    await new Promise((r) => setTimeout(r, 250));
    assert.equal(events.some((e) => e.type === 'activity'), false, 'el mismo cliente no debe recibir su propia actividad');
  } finally {
    sse.close();
    await se.close();
  }
});

test('subscribeRelayEvents: SSE real si hay EventSource, sin fingir si no lo hay', () => {
  const seen = [];
  class FakeES {
    constructor(url) { this.url = url; FakeES.last = this; }
    close() { this.closed = true; }
  }
  const sub = subscribeRelayEvents({
    url: 'http://127.0.0.1:9999/', clientId: 'cliente-1',
    EventSourceImpl: FakeES, onActivity: (e) => seen.push(e),
  });
  assert.equal(sub.supported, true);
  assert.match(FakeES.last.url, /\/events\?clientId=cliente-1$/);
  FakeES.last.onmessage({ data: JSON.stringify({ type: 'activity', source: 'ingest' }) });
  assert.deepEqual(seen, [{ type: 'activity', source: 'ingest' }]);
  sub.close();
  assert.equal(FakeES.last.closed, true);

  const unsupported = subscribeRelayEvents({ url: 'http://127.0.0.1:9999', EventSourceImpl: undefined, onActivity: () => {} });
  assert.equal(unsupported.supported, false);
  unsupported.close();
});

test('capacidad SSE: el relé rechaza conexiones por encima del límite', async () => {
  const r = createRelay({ dataDir: mkdtempSync(join(tmpdir(), 'push-cap-')), maxSseClients: 1 });
  const u = await listen(r);
  const first = await openSse(`${u}/events?clientId=uno`, () => {});
  try {
    assert.ok(await until(async () => (await (await fetch(`${u}/health`)).json()).sseClients === 1, 1000));
    const status = await new Promise((resolve, reject) => {
      http.get(`${u}/events?clientId=dos`, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
    });
    assert.equal(status, 503);
  } finally {
    first.close();
    await r.close();
  }
});
