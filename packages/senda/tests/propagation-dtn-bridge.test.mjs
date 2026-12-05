import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createCapabilityRegistry } from '../src/gateway-fabric.mjs';
import { createConnectivityGraph, createLink } from '../src/connectivity-graph.mjs';
import { probeEvidence } from '../src/evidence-model.mjs';
import { createInformationObject } from '../src/information-object.mjs';
import { createMemoryAdapter, createPropagationAdapterRegistry } from '../src/propagation-runtime.mjs';
import { createDurablePropagationQueue, createDurablePropagationRuntime, createFileJournalStore } from '../src/propagation-durable-queue.mjs';
import {
  createDtnPropagationBridge,
  hydratePropagationObject,
  stagePropagationObject,
  validateDtnPropagationEnvelope,
} from '../src/propagation-dtn-bridge.mjs';

const NOW = 1_764_750_000_000;
const NOW_SEC = Math.floor(NOW / 1000);

// Test double con el mismo contrato que el store DTN real. El backend SQLite real se prueba en
// p0-hop-dtn-sandbox-assist.test.mjs (requiere node:sqlite; Node ≥ 22.5).
function createMemoryDtnStore() {
  const messages = new Map();
  return {
    kind: 'MEMORY_TEST_DTN',
    stageBundle(p) {
      const existing = messages.get(p.msgId);
      if (existing) {
        return JSON.stringify(existing.envelope) === JSON.stringify(p.envelope)
          ? { status: 'DUPLICATE_IDEMPOTENT' }
          : { status: 'ID_COLLISION_REJECTED' };
      }
      if (p.nowSec > p.expiresAtSec) return { status: 'EXPIRED_REJECTED' };
      messages.set(p.msgId, { ...p, state: p.initialState ?? 'QUEUED', receipt: null });
      return { status: 'STAGED', state: p.initialState ?? 'QUEUED' };
    },
    getMessageRecord(msgId) { return messages.get(msgId) ?? null; },
    getPendingBundles(nowSec) {
      return [...messages.values()]
        .filter((m) => ['QUEUED', 'CUSTODY'].includes(m.state) && m.expiresAtSec >= nowSec)
        .map((m) => ({ msgId: m.msgId, state: m.state, expiresAtSec: m.expiresAtSec, envelope: m.envelope }));
    },
    markDeliveredWithReceipt(msgId, receipt) {
      if (!receipt || receipt.msgId !== msgId || typeof receipt.sigB64 !== 'string') throw new Error('VERIFIED_CRYPTO_RECEIPT_REQUIRED');
      const m = messages.get(msgId);
      if (!m) return { ok: false, reason: 'UNKNOWN_MESSAGE' };
      if (m.state === 'DELIVERED') return { ok: true, idempotent: true };
      m.state = 'DELIVERED';
      m.receipt = receipt;
      return { ok: true, idempotent: false };
    },
  };
}

const probed = () => probeEvidence({
  observedAt: NOW - 1000, producer: { id: 'probe', kind: 'ADAPTER' }, source: 'probe',
  method: 'ACTIVE_PROBE', peerIdentityVerified: true, linkConnected: true, result: { ok: true }, confidence: 0.9,
});
function iface(o) { return { id: 'i', protocol: 'HTTP', direction: 'BIDIRECTIONAL', maxPayloadBytes: 65536, latencyMs: 1, energyJ: 0, costEUR: 0, availability: 'AVAILABLE', encryptionAllowed: true, ...o }; }
function node(nodeId, interfaces, over = {}) { return { nodeId, nodeClass: 'EXTERNAL_GATEWAY', platform: { os: 'Linux', runtime: 'Node.js' }, interfaces, availability: 'AVAILABLE', trustTier: 2, ...over }; }
function objectFor(over = {}) {
  return createInformationObject({
    semanticType: 'EMERGENCY_STATUS',
    source: { id: 'phone', kind: 'SENDA_NATIVE' },
    destination: { id: 'target' },
    createdAtMs: NOW,
    expiresAtMs: NOW + 3_600_000,
    priority: 'URGENT',
    classification: 'PUBLIC',
    payload: { type: 'json', value: { status: 'TRAPPED' } },
    routing: { targetProtocol: 'HTTP' },
    ...over,
  });
}
function topology() {
  const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
  const target = node('target', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
  const registry = createCapabilityRegistry([origin, target]);
  const graph = createConnectivityGraph([createLink({ id: 'p-t', fromNodeId: 'phone', toNodeId: 'target', protocol: 'HTTP', transportType: 'IN_PROCESS', direction: 'UNIDIRECTIONAL', latencyMs: 10, energyJ: 0.1, costEUR: 0, evidence: probed() })]);
  return { registry, graph };
}

test('DTN/cola: el payload vive en DTN y la cola guarda solo una referencia', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'senda-uf031-dtn-'));
  try {
    const dtnStore = createMemoryDtnStore();
    const store = createFileJournalStore(join(dir, 'queue.ndjson'));
    const queue = createDurablePropagationQueue({ store, now: () => NOW });
    const bridge = createDtnPropagationBridge({ dtnStore, queue, now: () => NOW });
    const object = objectFor();
    const staged = bridge.enqueue(object, { targetId: 'target', originId: 'phone', senderKid: 'kid-a', recipientKid: 'kid-b', seq: 1, nowSec: NOW_SEC });
    assert.equal(staged.ok, true);
    const item = queue.get(staged.key);
    assert.equal(item.object, null);
    assert.equal(item.objectRef.msgId, object.id);
    assert.equal(dtnStore.getMessageRecord(object.id).state, 'QUEUED');
    assert.equal(hydratePropagationObject({ dtnStore, objectRef: item.objectRef }).id, object.id);
    assert.equal(validateDtnPropagationEnvelope(dtnStore.getMessageRecord(object.id).envelope).ok, true);

    const { registry, graph } = topology();
    const durable = createDurablePropagationRuntime({
      store, registry, connectivity: graph,
      adapters: createPropagationAdapterRegistry([createMemoryAdapter()]),
      now: () => NOW, hydrateObject: bridge.hydrate,
    });
    const run = await durable.processNext({ atMs: NOW });
    assert.equal(run.status, 'DELIVERED');
    assert.equal(durable.queue.get(staged.key).status, 'DELIVERED');
    // DTN sigue en custodia: la entrega criptográfica final es una transición aparte.
    assert.equal(dtnStore.getMessageRecord(object.id).state, 'QUEUED');
    store.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('DTN/cola: recupera custodia huérfana tras caída entre stageBundle y enqueue', () => {
  const dtnStore = createMemoryDtnStore();
  const dir = mkdtempSync(join(tmpdir(), 'senda-uf031-orphan-'));
  try {
    const store = createFileJournalStore(join(dir, 'queue.ndjson'));
    const queue = createDurablePropagationQueue({ store, now: () => NOW });
    const bridge = createDtnPropagationBridge({ dtnStore, queue, now: () => NOW });
    const object = objectFor();
    const staged = stagePropagationObject({ dtnStore, object, senderKid: 'a', recipientKid: 'b', seq: 2, nowSec: NOW_SEC });
    assert.equal(staged.ok, true);
    assert.equal(queue.itemCount(), 0);
    const recovered = bridge.recoverOrphans({ nowSec: NOW_SEC });
    assert.equal(recovered.count, 1);
    assert.equal(queue.itemCount(), 1);
    assert.equal(queue.list()[0].objectRef.msgId, object.id);
    store.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('DTN/cola: recibo final criptográfico en DTN y referencia en la cola', () => {
  const dir = mkdtempSync(join(tmpdir(), 'senda-uf031-final-'));
  try {
    const dtnStore = createMemoryDtnStore();
    const store = createFileJournalStore(join(dir, 'queue.ndjson'));
    const queue = createDurablePropagationQueue({ store, now: () => NOW });
    const bridge = createDtnPropagationBridge({ dtnStore, queue, now: () => NOW });
    const object = objectFor();
    const queued = bridge.enqueue(object, { targetId: 'target', originId: 'phone', senderKid: 'a', recipientKid: 'b', seq: 3, nowSec: NOW_SEC });
    const delivered = bridge.recordFinalDelivery({ key: queued.key, msgId: object.id, verifiedReceipt: { msgId: object.id, sigB64: 'sig-verified' }, nowSec: NOW_SEC + 1 });
    assert.equal(delivered.ok, true);
    assert.equal(dtnStore.getMessageRecord(object.id).state, 'DELIVERED');
    const item = queue.get(queued.key);
    assert.equal(item.status, 'DELIVERED');
    assert.equal(item.receiptIds.length, 1);
    const receipt = queue.receipts()[0];
    assert.equal(receipt.authority, 'DTN_VERIFIED_RECEIPT');
    store.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('DTN/cola: interrupción antes de checkpoint, segmento/recibo y transición final', () => {
  const dir = mkdtempSync(join(tmpdir(), 'senda-uf031-crash-'));
  try {
    const file = join(dir, 'queue.ndjson');
    let store = createFileJournalStore(file);
    let queue = createDurablePropagationQueue({ store, now: () => NOW });
    const object = objectFor();
    const { key } = queue.enqueue(object, { targetId: 'target', originId: 'phone' });

    store.armSimulatedCrashBeforeNextAppend();
    assert.throws(() => queue.checkpoint(key, { currentNodeId: 'gw', protocol: 'HTTP' }), /SIMULATED_INTERRUPTED/);
    store.close();
    store = createFileJournalStore(file);
    queue = createDurablePropagationQueue({ store, now: () => NOW });
    assert.equal(queue.get(key).currentNodeId, 'phone');
    assert.equal(queue.get(key).status, 'QUEUED');

    store.armSimulatedCrashBeforeNextAppend();
    assert.throws(() => queue.markSegment(key, { linkId: 'l', toNodeId: 'gw', protocol: 'HTTP' }, { id: 'r1', delivered: false }), /SIMULATED_INTERRUPTED/);
    store.close();
    store = createFileJournalStore(file);
    queue = createDurablePropagationQueue({ store, now: () => NOW });
    assert.equal(queue.get(key).segments.length, 0);
    assert.equal(queue.receipts().length, 0);

    store.armSimulatedCrashBeforeNextAppend();
    assert.throws(() => queue.markDelivered(key, { id: 'r2', delivered: true }), /SIMULATED_INTERRUPTED/);
    store.close();
    store = createFileJournalStore(file);
    queue = createDurablePropagationQueue({ store, now: () => NOW });
    assert.notEqual(queue.get(key).status, 'DELIVERED');
    assert.equal(queue.get(key).receiptIds.length, 0);
    queue.markDelivered(key, { id: 'r3', delivered: true });
    assert.equal(queue.get(key).status, 'DELIVERED');
    store.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('DTN/cola: no deposita en DTN un objeto sin expiración declarada', () => {
  const dtnStore = createMemoryDtnStore();
  const object = objectFor({ expiresAtMs: undefined });
  assert.throws(() => stagePropagationObject({ dtnStore, object, senderKid: 'a', recipientKid: 'b', seq: 4, nowSec: NOW_SEC }), /expiresAtMs/);
});
