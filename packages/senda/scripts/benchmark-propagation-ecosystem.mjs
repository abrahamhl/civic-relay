#!/usr/bin/env node
/**
 * Benchmark reproducible del ecosistema de propagación UF-03.
 *
 * Mide SOLO lo que ejecuta en esta máquina:
 *  - cola durable local (journal de fichero con fsync) y recuperación tras reapertura,
 *  - adaptador HTTP/JSON por loopback,
 *  - adaptador MQTT contra un broker local real por TCP loopback.
 *
 * Basis: LOOPBACK_NETWORK_SOFTWARE_EXECUTION. No mide radio, Internet, NAT, operadores ni campo.
 * Escribe evidence/universal-runtime/propagation-ecosystem-benchmark-<fecha>.json.
 */
import http from 'node:http';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

import { createCapabilityRegistry } from '../src/gateway-fabric.mjs';
import { createConnectivityGraph, createLink } from '../src/connectivity-graph.mjs';
import { probeEvidence } from '../src/evidence-model.mjs';
import { createInformationObject } from '../src/information-object.mjs';
import { createMemoryAdapter, createPropagationAdapterRegistry, createHttpJsonAdapter } from '../src/propagation-runtime.mjs';
import { createDurablePropagationRuntime, createFileJournalStore, openDurablePropagationStore } from '../src/propagation-durable-queue.mjs';
import { createMqttAdapter } from '../src/propagation-adapters.mjs';
import { startMqttBroker } from './lib/local-mqtt-broker.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const NOW = 1_764_750_000_000;

const probed = () => probeEvidence({
  observedAt: NOW - 1000, producer: { id: 'probe', kind: 'ADAPTER' }, source: 'probe',
  method: 'ACTIVE_PROBE', peerIdentityVerified: true, linkConnected: true, result: { ok: true }, confidence: 0.9,
});
const iface = (o) => ({ id: 'i', protocol: 'HTTP', direction: 'BIDIRECTIONAL', maxPayloadBytes: 65536, latencyMs: 1, energyJ: 0, costEUR: 0, availability: 'AVAILABLE', encryptionAllowed: true, ...o });
const node = (nodeId, interfaces, over = {}) => ({ nodeId, nodeClass: 'EXTERNAL_GATEWAY', platform: { os: 'Linux', runtime: 'Node.js' }, interfaces, availability: 'AVAILABLE', trustTier: 2, ...over });
const link = (id, fromNodeId, toNodeId, over = {}) => createLink({ id, fromNodeId, toNodeId, protocol: 'HTTP', transportType: 'IN_PROCESS', direction: 'UNIDIRECTIONAL', latencyMs: 10, energyJ: 0.1, costEUR: 0, evidence: probed(), ...over });
const objectFor = (i, destinationId = 'target') => createInformationObject({
  semanticType: 'EMERGENCY_STATUS',
  source: { id: 'phone', kind: 'SENDA_NATIVE' },
  destination: { id: destinationId },
  createdAtMs: NOW + i,
  expiresAtMs: NOW + 3_600_000,
  priority: 'URGENT',
  classification: 'PUBLIC',
  payload: { type: 'json', value: { status: 'TRAPPED', persons: 1, seq: i } },
  routing: { targetProtocol: 'HTTP', maxHops: 6 },
});

function stats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  const sum = sorted.reduce((a, b) => a + b, 0);
  return {
    count: sorted.length,
    totalMs: +sum.toFixed(3),
    meanMs: +(sum / sorted.length).toFixed(3),
    p50Ms: +at(0.5).toFixed(3),
    p95Ms: +at(0.95).toFixed(3),
    minMs: +sorted[0].toFixed(3),
    maxMs: +sorted[sorted.length - 1].toFixed(3),
  };
}

function topology() {
  const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
  const target = node('target', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
  return {
    registry: createCapabilityRegistry([origin, target]),
    connectivity: createConnectivityGraph([link('p-t', 'phone', 'target')]),
  };
}

async function benchmarkDurable(dir, count) {
  const file = join(dir, 'queue.ndjson');
  const store = createFileJournalStore(file);
  const { registry, connectivity } = topology();
  const durable = createDurablePropagationRuntime({
    store, registry, connectivity,
    adapters: createPropagationAdapterRegistry([createMemoryAdapter()]),
    now: () => NOW,
  });
  const enqueueStart = performance.now();
  for (let i = 0; i < count; i++) durable.enqueue(objectFor(i), { targetId: 'target', originId: 'phone' });
  const enqueueMs = performance.now() - enqueueStart;

  const perItem = [];
  const processStart = performance.now();
  for (let i = 0; i < count; i++) {
    const t = performance.now();
    const run = await durable.processNext({ atMs: NOW });
    perItem.push(performance.now() - t);
    if (run?.status !== 'DELIVERED') throw new Error(`benchmark durable: estado inesperado ${run?.status}`);
  }
  const processMs = performance.now() - processStart;
  const receipts = durable.receipts().length;
  store.close();

  const reopenStart = performance.now();
  const reopenedStore = createFileJournalStore(file);
  const reopened = createDurablePropagationRuntime({
    store: reopenedStore, registry, connectivity,
    adapters: createPropagationAdapterRegistry([createMemoryAdapter()]),
    now: () => NOW + 10_000,
  });
  const recoveredReceipts = reopened.receipts().length;
  const recoveredItems = reopened.queue.itemCount();
  const recoverMs = performance.now() - reopenStart;
  reopenedStore.close();
  if (receipts !== count || recoveredReceipts !== count || recoveredItems !== count) {
    throw new Error(`benchmark durable: recuperación incompleta (${receipts}/${recoveredReceipts}/${recoveredItems})`);
  }

  const sqliteStore = openDurablePropagationStore({ filePath: join(dir, 'queue.sqlite'), backend: 'auto' });
  const backendKind = sqliteStore.kind;
  sqliteStore.close();

  return {
    items: count,
    enqueueMs: +enqueueMs.toFixed(3),
    enqueuePerItemMs: +(enqueueMs / count).toFixed(3),
    processMs: +processMs.toFixed(3),
    processPerItem: stats(perItem),
    restartRecoveryMs: +recoverMs.toFixed(3),
    receiptsPersisted: receipts,
    receiptsRecovered: recoveredReceipts,
    itemsRecovered: recoveredItems,
    availableBackend: backendKind,
  };
}

async function benchmarkHttp(count) {
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, delivered: true, receiptId: 'http-bench' }));
    });
  });
  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const { port } = server.address();
  try {
    const adapter = createHttpJsonAdapter({ timeoutMs: 2000 });
    const l = { id: 'h', fromNodeId: 'a', toNodeId: 'b', protocol: 'HTTP', transportType: 'HTTP_JSON', direction: 'UNIDIRECTIONAL', latencyMs: 1, conditions: { url: `http://127.0.0.1:${port}/in` } };
    const samples = [];
    for (let i = 0; i < count; i++) {
      const t = performance.now();
      const result = await adapter.execute({ link: l, object: objectFor(i), representation: null, now: NOW });
      samples.push(performance.now() - t);
      if (!result.delivered) throw new Error(`benchmark http: no entregado ${result.error}`);
    }
    return { requests: count, ...stats(samples), basis: 'LOOPBACK_NETWORK' };
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolveClose) => server.close(resolveClose));
  }
}

async function benchmarkMqtt(count) {
  const broker = await startMqttBroker();
  try {
    const adapter = createMqttAdapter({ timeoutMs: 2000 });
    const l = { id: 'm', fromNodeId: 'a', toNodeId: 'b', protocol: 'MQTT', transportType: 'MQTT', direction: 'UNIDIRECTIONAL', latencyMs: 1, conditions: { mqtt: { host: '127.0.0.1', port: broker.port, topic: 'senda/bench/in', qos: 1, clientId: 'bench' } } };
    const samples = [];
    for (let i = 0; i < count; i++) {
      const t = performance.now();
      const result = await adapter.execute({ link: l, object: objectFor(i), representation: null, now: NOW });
      samples.push(performance.now() - t);
      if (!result.ok || !result.brokerAcknowledged) throw new Error(`benchmark mqtt: ${result.error ?? 'sin PUBACK'}`);
    }
    return { publications: count, ...stats(samples), basis: 'LOOPBACK_NETWORK', deliveredToEndpoint: false, note: 'PUBACK del broker, no entrega al extremo.' };
  } finally {
    await broker.close();
  }
}

const dir = mkdtempSync(join(tmpdir(), 'senda-uf03-bench-'));
try {
  const durable = await benchmarkDurable(dir, 40);
  const httpBench = await benchmarkHttp(30);
  const mqttBench = await benchmarkMqtt(30);
  const report = {
    schema: 'senda.propagation-ecosystem-benchmark/v1',
    generatedAt: new Date().toISOString(),
    basis: 'LOOPBACK_NETWORK_SOFTWARE_EXECUTION',
    environment: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      nodeSqlite: Boolean(process.getBuiltinModule('node:sqlite')?.DatabaseSync),
    },
    measurements: { durable, http: httpBench, mqtt: mqttBench },
    limitations: [
      'Todo se ejecuta en loopback/software en esta máquina; no mide radio, Internet, NAT ni operadores.',
      'El journal de fichero con fsync es la persistencia local; no es replicación distribuida.',
      'MQTT mide CONNECT/PUBLISH/PUBACK contra un broker local mínimo, no entrega al dispositivo final.',
      'Los tiempos incluyen la sobrecarga de Node y del sistema operativo; no son cotas de producción.',
    ],
  };
  const outDir = join(root, 'evidence/universal-runtime');
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, `propagation-ecosystem-benchmark-${new Date().toISOString().slice(0, 10)}.json`);
  writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ outPath, basis: report.basis, durable: durable.processPerItem, http: { p50Ms: httpBench.p50Ms, p95Ms: httpBench.p95Ms }, mqtt: { p50Ms: mqttBench.p50Ms, p95Ms: mqttBench.p95Ms }, backend: durable.availableBackend }, null, 2));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
