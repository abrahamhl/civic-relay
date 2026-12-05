import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { createCapabilityRegistry } from '../src/gateway-fabric.mjs';
import { LINK_POLICIES, createConnectivityGraph, createLink } from '../src/connectivity-graph.mjs';
import { probeEvidence } from '../src/evidence-model.mjs';
import { createInformationObject } from '../src/information-object.mjs';
import { createMemoryAdapter, createPropagationAdapterRegistry } from '../src/propagation-runtime.mjs';
import {
  createDurablePropagationQueue,
  createDurablePropagationRuntime,
  createFileJournalStore,
  createSqliteJournalStore,
  openDurablePropagationStore,
} from '../src/propagation-durable-queue.mjs';

const NOW = 1_764_750_000_000;
const probed = () => probeEvidence({
  observedAt: NOW - 1000, producer: { id: 'probe', kind: 'ADAPTER' }, source: 'probe',
  method: 'ACTIVE_PROBE', peerIdentityVerified: true, linkConnected: true, result: { ok: true }, confidence: 0.9,
});

function iface(o) {
  return { id: 'i', protocol: 'HTTP', direction: 'BIDIRECTIONAL', maxPayloadBytes: 65536, latencyMs: 1, energyJ: 0, costEUR: 0, availability: 'AVAILABLE', encryptionAllowed: true, ...o };
}
function node(nodeId, interfaces, over = {}) {
  return { nodeId, nodeClass: 'EXTERNAL_GATEWAY', platform: { os: 'Linux', runtime: 'Node.js' }, interfaces, availability: 'AVAILABLE', trustTier: 2, ...over };
}
function link(id, fromNodeId, toNodeId, over = {}) {
  return createLink({ id, fromNodeId, toNodeId, protocol: 'HTTP', transportType: 'IN_PROCESS', direction: 'UNIDIRECTIONAL', latencyMs: 10, energyJ: 0.1, costEUR: 0, evidence: probed(), ...over });
}
function objectFor(destinationId = 'target', over = {}) {
  return createInformationObject({
    semanticType: 'EMERGENCY_STATUS',
    source: { id: 'phone', kind: 'SENDA_NATIVE' },
    destination: { id: destinationId },
    createdAtMs: NOW,
    expiresAtMs: NOW + 3_600_000,
    priority: 'URGENT',
    classification: 'PUBLIC',
    payload: { type: 'json', value: { status: 'TRAPPED', persons: 3 } },
    routing: { targetProtocol: 'HTTP', maxHops: 6 },
    ...over,
  });
}
function topology() {
  const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
  const target = node('target', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
  const registry = createCapabilityRegistry([origin, target]);
  const graph = createConnectivityGraph([link('p-t', 'phone', 'target')]);
  return { registry, graph, target };
}

async function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'senda-uf03-durable-'));
  try {
    return await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('durable: sobrevive a reinicio de proceso (journal de fichero con fsync)', async () => {
  await withTempDir((dir) => {
    const file = join(dir, 'queue.ndjson');
    const store = createFileJournalStore(file);
    const queue = createDurablePropagationQueue({ store, now: () => NOW });
    const object = objectFor('target');
    const result = queue.enqueue(object, { targetId: 'target', originId: 'phone' });
    assert.equal(result.status, 'ENQUEUED');
    store.close();

    const reopenedStore = createFileJournalStore(file);
    const reopened = createDurablePropagationQueue({ store: reopenedStore, now: () => NOW });
    assert.equal(reopened.itemCount(), 1);
    const item = reopened.get(result.key);
    assert.equal(item.objectId, object.id);
    assert.equal(item.status, 'QUEUED');
    assert.equal(item.currentNodeId, 'phone');
    assert.equal(reopenedStore.verifyIntegrity().ok, true);
    reopenedStore.close();
  });
});

test('durable: recuperación real desde un subproceso que termina abruptamente', async () => {
  await withTempDir((dir) => {
    const file = join(dir, 'queue.ndjson');
    const modulePath = fileURLToPath(new URL('../src/propagation-durable-queue.mjs', import.meta.url));
    const script = `
      import { createFileJournalStore, createDurablePropagationQueue } from ${JSON.stringify(modulePath)};
      const store = createFileJournalStore(${JSON.stringify(file)});
      const queue = createDurablePropagationQueue({ store, now: () => ${NOW} });
      queue.enqueue({
        schema: 'senda.information/v1', id: '${'a'.repeat(64)}', semanticType: 'EMERGENCY_STATUS',
        source: { id: 'phone', kind: 'SENDA_NATIVE' }, destination: { id: 'target' },
        createdAtMs: ${NOW}, expiresAtMs: ${NOW + 100000}, priority: 'SOS', classification: 'PUBLIC',
        routing: {}, delivery: { requireAck: true, requireReceipt: true },
        payload: { type: 'json', value: { status: 'TRAPPED' } },
        attachments: [], representation: null, transformHistory: [], provenance: [], storage: null,
      }, { targetId: 'target', originId: 'phone' });
      process.exit(0);
    `;
    const res = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr);
    const store = createFileJournalStore(file);
    const queue = createDurablePropagationQueue({ store, now: () => NOW });
    assert.equal(queue.itemCount(), 1);
    assert.equal(queue.list()[0].priority, 'SOS');
    store.close();
  });
});

test('durable: enqueue idempotente y no reenvía lo ya entregado', async () => {
  await withTempDir(async (dir) => {
    const file = join(dir, 'queue.ndjson');
    const store = createFileJournalStore(file);
    const { registry, graph, target } = topology();
    const durable = createDurablePropagationRuntime({
      store, registry, connectivity: graph,
      adapters: createPropagationAdapterRegistry([createMemoryAdapter()]),
      now: () => NOW,
    });
    const object = objectFor(target.nodeId);
    assert.equal(durable.enqueue(object, { targetId: 'target', originId: 'phone' }).status, 'ENQUEUED');
    assert.equal(durable.enqueue(object, { targetId: 'target', originId: 'phone' }).status, 'DUPLICATE');
    const run = await durable.processNext();
    assert.equal(run.status, 'DELIVERED');
    assert.equal(durable.queue.itemCount(), 1);
    assert.equal(durable.receipts().length, 1);
    assert.equal(durable.receipts()[0].delivered, true);
    assert.equal(durable.enqueue(object, { targetId: 'target', originId: 'phone' }).status, 'DUPLICATE_DELIVERED');
    assert.equal(durable.queue.pending().length, 0);
    store.close();

    // Reinicio: el recibo y el estado terminal se recuperan; no se reenvía.
    const reopenedStore = createFileJournalStore(file);
    const reopened = createDurablePropagationQueue({ store: reopenedStore, now: () => NOW + 10_000 });
    assert.equal(reopened.get(`${object.id}|target`).status, 'DELIVERED');
    assert.equal(reopened.receipts().length, 1);
    assert.equal(reopened.due(NOW + 20_000).length, 0);
    reopenedStore.close();
  });
});

test('durable: entrega parcial, checkpoint y reanudación desde el nodo alcanzado', async () => {
  await withTempDir(async (dir) => {
    const file = join(dir, 'queue.ndjson');
    const store = createFileJournalStore(file);
    const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
    const gw = node('gw', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' }), iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })]);
    const target = node('target', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
    const graph = createConnectivityGraph([link('p-g', 'phone', 'gw'), link('g-t', 'gw', 'target')]);
    const registry = createCapabilityRegistry([origin, gw, target]);
    let forwardDown = true;
    const memory = createMemoryAdapter({
      handler: ({ link: l, options }) => {
        if (l.id === 'p-g') return { ok: true, status: 'ACCEPTED', delivered: false, linkConnected: true };
        if (l.id === 'g-t' && forwardDown) return { ok: false, status: 'FAILED', error: 'LINK_DOWN', linkConnected: false };
        return { ok: true, delivered: options.isFinalSegment === true, status: options.isFinalSegment ? 'DELIVERED' : 'ACCEPTED', linkConnected: true };
      },
    });
    let clock = NOW;
    const durable = createDurablePropagationRuntime({
      store, registry, connectivity: graph,
      adapters: createPropagationAdapterRegistry([memory]), now: () => clock, retryBaseMs: 100,
    });
    const object = objectFor('target');
    const key = durable.enqueue(object, { targetId: 'target', originId: 'phone' }).key;

    const first = await durable.processNext({ atMs: NOW });
    assert.notEqual(first.status, 'DELIVERED');
    const afterPartial = durable.queue.get(key);
    assert.equal(afterPartial.status, 'DEFERRED');
    assert.equal(afterPartial.currentNodeId, 'gw');
    assert.equal(afterPartial.segments.length, 1);
    assert.equal(afterPartial.segments[0].delivered, false);
    store.close();

    // Reinicio real: se recupera el checkpoint 'gw' y se reintenta solo el tramo pendiente.
    const reopenedStore = createFileJournalStore(file);
    forwardDown = false;
    // El enlace fallido quedó degradado; tras la reparación se vuelve a probar antes de reanudar.
    graph.upsert(link('g-t', 'gw', 'target'));
    clock = NOW + 5_000;
    const resumed = createDurablePropagationRuntime({
      store: reopenedStore, registry, connectivity: graph,
      adapters: createPropagationAdapterRegistry([memory]), now: () => clock, retryBaseMs: 100,
    });
    const second = await resumed.processNext({ atMs: clock });
    assert.equal(second.status, 'DELIVERED');
    const finalItem = resumed.queue.get(key);
    assert.equal(finalItem.status, 'DELIVERED');
    assert.equal(finalItem.currentNodeId, 'target');
    reopenedStore.close();
  });
});

test('durable: TTL expira, prioriza SOS y persistencia de recibos', async () => {
  await withTempDir(async (dir) => {
    const file = join(dir, 'queue.ndjson');
    const store = createFileJournalStore(file);
    let clock = NOW;
    const queue = createDurablePropagationQueue({ store, now: () => clock });
    const bulk = objectFor('target', { priority: 'BULK', createdAtMs: NOW, expiresAtMs: NOW + 10_000 });
    const sos = objectFor('target', { priority: 'SOS', createdAtMs: NOW + 1, expiresAtMs: NOW + 3_600_000 });
    const normal = objectFor('target', { priority: 'NORMAL', createdAtMs: NOW + 2, expiresAtMs: NOW + 3_600_000 });
    queue.enqueue(bulk, { targetId: 'target', originId: 'phone' });
    queue.enqueue(normal, { targetId: 'target', originId: 'phone' });
    queue.enqueue(sos, { targetId: 'target', originId: 'phone' });
    const order = queue.due(NOW + 10).map((i) => i.priority);
    assert.deepEqual(order, ['SOS', 'NORMAL', 'BULK']);
    clock = NOW + 20_000;
    const expired = queue.expire(clock);
    assert.equal(expired.length, 1);
    assert.equal(queue.list().find((i) => i.priority === 'BULK').status, 'EXPIRED');
    store.close();
  });
});

test('durable: detecta corrupción del journal y no la reutiliza', async () => {
  await withTempDir(async (dir) => {
    const file = join(dir, 'queue.ndjson');
    const store = createFileJournalStore(file);
    const queue = createDurablePropagationQueue({ store, now: () => NOW });
    queue.enqueue(objectFor('target'), { targetId: 'target', originId: 'phone' });
    store.close();
    const original = readFileSync(file, 'utf8');
    const tampered = original.replace('"ENQUEUE"', '"DELIVERED"');
    const fs = await import('node:fs');
    fs.writeFileSync(file, tampered);
    const reopened = createFileJournalStore(file);
    const integrity = reopened.verifyIntegrity();
    assert.equal(integrity.ok, false);
    assert.equal(integrity.reason, 'ROW_HASH_MISMATCH');
    assert.throws(() => createDurablePropagationQueue({ store: reopened, now: () => NOW }), /STORAGE_CORRUPTION_DETECTED/);
    reopened.close();
  });
});

test('durable: openDurablePropagationStore declara el backend real (SQLite si existe)', async () => {
  await withTempDir((dir) => {
    const file = join(dir, 'queue.sqlite');
    const store = openDurablePropagationStore({ filePath: file, backend: 'auto' });
    const hasSqlite = Boolean(process.getBuiltinModule('node:sqlite')?.DatabaseSync);
    assert.equal(store.kind, hasSqlite ? 'SQLITE_WAL_DURABLE' : 'FILE_JOURNAL_DURABLE');
    const queue = createDurablePropagationQueue({ store, now: () => NOW });
    queue.enqueue(objectFor('target'), { targetId: 'target', originId: 'phone' });
    assert.equal(queue.itemCount(), 1);
    assert.equal(store.verifyIntegrity().ok, true);
    store.close();
  });
});

test('durable: SQLite WAL rechaza recuperación si el runtime no tiene node:sqlite', async () => {
  const hasSqlite = Boolean(process.getBuiltinModule('node:sqlite')?.DatabaseSync);
  if (hasSqlite) {
    await withTempDir((dir) => {
      const store = createSqliteJournalStore(join(dir, 'q.sqlite'));
      assert.equal(store.kind, 'SQLITE_WAL_DURABLE');
      store.close();
    });
  } else {
    assert.throws(() => createSqliteJournalStore('/tmp/no-sqlite.sqlite'), /NODE_SQLITE_UNAVAILABLE/);
  }
});

test('durable: el snapshot no afirma replicación distribuida', async () => {
  await withTempDir((dir) => {
    const store = createFileJournalStore(join(dir, 'queue.ndjson'));
    const { registry, graph } = topology();
    const durable = createDurablePropagationRuntime({
      store, registry, connectivity: graph,
      adapters: createPropagationAdapterRegistry([createMemoryAdapter()]),
      now: () => NOW,
    });
    const snap = durable.snapshot(NOW);
    assert.equal(snap.durability.localDurable, true);
    assert.equal(snap.durability.distributedReplication, false);
    assert.equal(snap.health.distributedReplication, false);
    assert.equal(snap.durable.backend, 'FILE_JOURNAL_DURABLE');
    store.close();
  });
});

test('journal P0: recupera una cola rota REAL, trunca, fsync y conserva todos los registros válidos', async () => {
  await withTempDir(async (dir) => {
    const file = join(dir, 'journal.ndjson');
    const modulePath = fileURLToPath(new URL('../src/propagation-durable-queue.mjs', import.meta.url));
    // El hijo escribe un registro válido y después deja bytes JSON incompletos sin '\n',
    // simulando una caída real a mitad de escritura (no una excepción fingida).
    const script = `
      import { createFileJournalStore } from ${JSON.stringify(modulePath)};
      import { appendFileSync } from 'node:fs';
      const store = createFileJournalStore(${JSON.stringify(file)});
      store.append({ type: 'ENQUEUE', key: 'k1', data: { objectId: '${'a'.repeat(64)}' }, atMs: 1 });
      appendFileSync(${JSON.stringify(file)}, '{"seq":2,"atMs":2,"type":"SEGMENT","key":"k1","data":{"par');
      process.exit(0);
    `;
    const res = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr);

    const before = readFileSync(file, 'utf8');
    assert.ok(before.endsWith('{"seq":2,"atMs":2,"type":"SEGMENT","key":"k1","data":{"par'));

    const store = createFileJournalStore(file);
    const recovery = store.recover();
    assert.equal(recovery.kind, 'TORN_TAIL_TRUNCATED');
    assert.ok(recovery.tornTailBytes > 0);
    assert.equal(store.replay().length, 1);
    assert.equal(store.replay()[0].seq, 1);
    assert.equal(store.verifyIntegrity().ok, true);
    assert.ok(!readFileSync(file, 'utf8').includes('"seq":2'));

    // Anexar después de recuperar y reabrir: los dos registros válidos sobreviven.
    store.append({ type: 'STATUS', key: 'k1', data: { status: 'QUEUED' }, atMs: 3 });
    store.close();
    const reopened = createFileJournalStore(file);
    const records = reopened.replay();
    assert.equal(records.length, 2);
    assert.deepEqual(records.map((r) => r.seq), [1, 2]);
    assert.equal(reopened.verifyIntegrity().ok, true);
    assert.equal(reopened.verifyIntegrity().recoverableTornTail, false);
    reopened.close();
  });
});

test('journal P0: una línea malformada en medio NO se descarta en silencio', async () => {
  await withTempDir(async (dir) => {
    const file = join(dir, 'journal.ndjson');
    const store = createFileJournalStore(file);
    store.append({ type: 'ENQUEUE', key: 'k1', data: { objectId: 'x' }, atMs: 1 });
    store.close();
    const fs = await import('node:fs');
    const validLine = readFileSync(file, 'utf8');
    fs.writeFileSync(file, `${validLine}{not valid json}\n{"seq":3,"hash":"x"}\n`);
    const reopened = createFileJournalStore(file);
    const integrity = reopened.verifyIntegrity();
    assert.equal(integrity.ok, false);
    assert.equal(integrity.reason, 'MALFORMED_MIDDLE_RECORD');
    assert.throws(() => reopened.replay(), /STORAGE_CORRUPTION_DETECTED:MALFORMED_MIDDLE_RECORD/);
    reopened.close();
  });
});
