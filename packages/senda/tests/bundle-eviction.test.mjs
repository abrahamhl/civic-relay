// Auditoría 2026-11-30, SEC-05: un aluvión de sobres poco urgentes no puede expulsar un SOS,
// y un desalojo que no basta no destruye nada. Prioridad: 0 = más urgente.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateIdentity, sealMessage } from '../src/envelope.mjs';
import { createBundleStore } from '../src/bundle.mjs';

const now = Date.UTC(2026, 10, 30, 12);
const sizeOf = (e) => new TextEncoder().encode(JSON.stringify(e)).length;

async function pair() { const a = await generateIdentity(), b = await generateIdentity(); return { a, to: b.publicIdentity }; }

test('cuota llena: un sobre de prioridad 9 no desaloja un SOS de prioridad 0', async () => {
  const { a, to } = await pair();
  const sos = await sealMessage({ sender: a, recipient: to, body: 'SOS', priority: 0, ttlS: 3600, now, kind: 'SOS' });
  const spam = await sealMessage({ sender: a, recipient: to, body: 'abc', priority: 9, ttlS: 3600, now });
  const store = createBundleStore({ owner: 'relay', quotaBytes: Math.round(sizeOf(sos) * 1.5) });
  assert.equal(store.put(sos, { now }).stored, true);
  assert.equal(store.put(spam, { now }).reason, 'QUOTA');
  assert.equal(store.has(sos.header.id), true, 'el SOS sigue');
});

test('cuota llena: un SOS sí desaloja sobres menos urgentes', async () => {
  const { a, to } = await pair();
  const low = await sealMessage({ sender: a, recipient: to, body: 'abc', priority: 9, ttlS: 3600, now });
  const sos = await sealMessage({ sender: a, recipient: to, body: 'SOS', priority: 0, ttlS: 3600, now, kind: 'SOS' });
  const store = createBundleStore({ owner: 'relay', quotaBytes: Math.round(sizeOf(low) * 1.5) });
  assert.equal(store.put(low, { now }).stored, true);
  assert.equal(store.put(sos, { now }).stored, true);
  assert.equal(store.has(low.header.id), false);
});

test('si desalojar lo permitido no basta, no se desaloja nada', async () => {
  const { a, to } = await pair();
  const urgent = await sealMessage({ sender: a, recipient: to, body: 'u', priority: 0, ttlS: 3600, now });
  const low = await sealMessage({ sender: a, recipient: to, body: 'l', priority: 9, ttlS: 3600, now });
  const s = Math.max(sizeOf(urgent), sizeOf(low));
  const store = createBundleStore({ owner: 'relay', quotaBytes: 2 * s + 40 });
  assert.equal(store.put(urgent, { now }).stored, true);
  assert.equal(store.put(low, { now }).stored, true);
  // Mediano (prioridad 5) que solo cabría expulsando también el urgente: se rechaza sin tocar nada.
  let body = 'm';
  let mid = await sealMessage({ sender: a, recipient: to, body, priority: 5, ttlS: 3600, now });
  while (sizeOf(mid) < Math.round(1.5 * s)) { body += 'x'.repeat(16); mid = await sealMessage({ sender: a, recipient: to, body, priority: 5, ttlS: 3600, now }); }
  assert.equal(store.put(mid, { now }).reason, 'QUOTA');
  assert.equal(store.has(urgent.header.id), true);
  assert.equal(store.has(low.header.id), true, 'el poco urgente no se pierde por un intento imposible');
});
