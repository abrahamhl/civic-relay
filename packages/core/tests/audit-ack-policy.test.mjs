/**
 * Auditoría 7c7f8a9 — P1-2 (semántica de ACK) y P2-1 (hidratación de estados/ACKs).
 * Pruebas sobre transportes SIMULADOS: demuestran la lógica de estados, no entrega física.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Dispatcher } from '../dist/dispatcher.js';
import { MessageStore } from '../dist/store.js';
import { MessageEnvelopeSchema } from '@civic-relay/schemas';

const msg = (o = {}) => MessageEnvelopeSchema.parse({
  id: '22222222-2222-4222-8222-222222222222', incidentId: null, createdAt: new Date(Date.now() - 1000).toISOString(),
  priority: 'CRITICAL', origin: 'test', payloadType: 'SOS', payload: { text: 'sintético' }, approximateLocation: null,
  ttl: 3600, verificationState: 'UNVERIFIED', deliveryHistory: [], ...o,
});

/** Transportes SIMULADOS del propio paquete, con receptor en memoria que devuelve un ACK ligado. */
async function transport(kind, { ack = true } = {}) {
  const T = await import('@civic-relay/transports');
  const t = new ({ ip: T.IPTransport, mesh: T.LocalMeshTransport, cell: T.CellularTransport })[kind]();
  t.setReceiver((m, transportId) => ({ messageId: m.id, transportId, receiverId: 'receptor-sim', receivedAt: new Date().toISOString() }));
  t.setSimulatedState(true);
  if (!ack) t.send = async () => ({ accepted: true });
  return t;
}

test('P1-2: CRITICAL con UNA sola ruta y ACK real → DELIVERED con política degradada declarada (antes: en cola para siempre)', async () => {
  const d = new Dispatcher();
  d.registerTransport(await transport('ip'));
  await d.dispatch(msg());
  const store = d.getStore();
  assert.equal(store.getState(msg().id), 'DELIVERED');
  assert.deepEqual(store.getDeliveryPolicy(msg().id), { target: 3, required: 1, availableRoutes: 1, degraded: true });
  assert.equal(store.getQueued().length, 0, 'ya no está «en cola»');
  assert.equal(store.getUpgradeable().length, 1, 'pero se reintentará por rutas nuevas');
  // Aparecen dos rutas más: la mejora oportunista cubre el objetivo y deja de estar degradado.
  d.registerTransport(await transport('mesh'));
  d.registerTransport(await transport('cell'));
  await d.retryQueued();
  assert.equal(store.getDeliveryPolicy(msg().id).degraded, false);
  assert.equal(store.getAcknowledgedPaths(msg().id).length, 3);
  assert.equal(store.getUpgradeable().length, 0);
});

test('P1-2: CRITICAL con 3 rutas exige las 3 (sin degradar)', async () => {
  const d = new Dispatcher();
  for (const k of ['ip', 'mesh', 'cell']) d.registerTransport(await transport(k));
  await d.dispatch(msg());
  assert.equal(d.getStore().getState(msg().id), 'DELIVERED');
  assert.equal(d.getStore().getDeliveryPolicy(msg().id).degraded, false);
  assert.equal(d.getStore().getAcknowledgedPaths(msg().id).length, 3);
});

test('P1-2: aceptado sin ACK del receptor nunca es DELIVERED; 0 ACK requeridos nunca completa', async () => {
  const d = new Dispatcher();
  d.registerTransport(await transport('ip', { ack: false }));
  await d.dispatch(msg());
  assert.equal(d.getStore().getState(msg().id), 'QUEUED');
  d.getStore().completeDelivery(msg().id, 0);
  assert.equal(d.getStore().getState(msg().id), 'QUEUED');
});

test('P1-2: un ACK sin receiverId (fuera de contrato) no cuenta como recibo', async () => {
  const d = new Dispatcher();
  const t = await transport('ip');
  t.setReceiver((m, transportId) => ({ messageId: m.id, transportId, receivedAt: new Date().toISOString() }));
  d.registerTransport(t);
  await d.dispatch(msg());
  assert.equal(d.getStore().getState(msg().id), 'QUEUED');
});

test('P2-1: la hidratación descarta estados huérfanos/desconocidos y degrada «DELIVERED» sin ACK a QUEUED', async () => {
  const kv = new Map();
  const fakeIdb = { get: async (k) => kv.get(k), set: async (k, v) => { kv.set(k, v); } };
  const m = msg();
  kv.set('snapshot', {
    messages: [m],
    states: [[m.id, 'DELIVERED'], ['otro-id', 'DELIVERED'], [5, 'X']],
    acks: [['otro-id', ['x']], [m.id, 'no-es-array']],
  });
  const store = new MessageStore();
  await loadWith(store, fakeIdb);
  assert.equal(store.getState(m.id), 'QUEUED', 'DELIVERED sin ACK no se cree');
  assert.equal(store.getState('otro-id'), undefined, 'estado huérfano descartado');
  assert.deepEqual(store.getAcknowledgedPaths(m.id), []);
});

async function loadWith(store, kv) {
  const { setKvForTests } = await import('../dist/store.js');
  setKvForTests(kv);
  try { await store.loadFromStorage(); } finally { setKvForTests(null); }
}
