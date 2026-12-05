import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import { createCapabilityRegistry } from '../src/gateway-fabric.mjs';
import { LINK_POLICIES, createConnectivityGraph, createLink } from '../src/connectivity-graph.mjs';
import { probeEvidence, transferEvidence } from '../src/evidence-model.mjs';
import { createInformationObject } from '../src/information-object.mjs';
import { planPropagationOnConnectivity } from '../src/propagation-planner.mjs';
import {
  createPropagationAdapterRegistry,
  createHttpJsonAdapter,
  createMemoryAdapter,
  createPropagationRuntime,
} from '../src/propagation-runtime.mjs';

const NOW = 1_764_750_000_000;
const probed = () => probeEvidence({
  observedAt: NOW - 1000, producer: { id: 'probe', kind: 'ADAPTER' }, source: 'probe',
  method: 'ACTIVE_PROBE', peerIdentityVerified: true, linkConnected: true, result: { ok: true }, confidence: 0.9,
});
const failedProbe = () => probeEvidence({
  observedAt: NOW, producer: { id: 'probe', kind: 'ADAPTER' }, source: 'probe',
  method: 'ACTIVE_PROBE', peerIdentityVerified: false, linkConnected: false, result: { ok: false }, confidence: 0.5,
});

function iface(o) {
  return { id: 'i', protocol: 'HTTP', direction: 'BIDIRECTIONAL', maxPayloadBytes: 65536, latencyMs: 1, energyJ: 0, costEUR: 0, availability: 'AVAILABLE', encryptionAllowed: true, ...o };
}
function node(nodeId, interfaces, over = {}) {
  return { nodeId, nodeClass: 'EXTERNAL_GATEWAY', platform: { os: 'Linux', runtime: 'Node.js' }, interfaces, availability: 'AVAILABLE', trustTier: 2, ...over };
}
function link(id, fromNodeId, toNodeId, protocol = 'HTTP', evidence = probed(), over = {}) {
  return createLink({ id, fromNodeId, toNodeId, protocol, transportType: 'IN_PROCESS', direction: 'UNIDIRECTIONAL', latencyMs: 10, energyJ: 0.1, costEUR: 0, evidence, ...over });
}
function objectFor(destinationId = 'target') {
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
  });
}

test('runtime: ejecuta un segmento real en proceso y emite recibo de transferencia', async () => {
  const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
  const target = node('target', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
  const graph = createConnectivityGraph([link('p-t', 'phone', 'target')]);
  const registry = createCapabilityRegistry([origin, target]);
  const adapters = createPropagationAdapterRegistry([createMemoryAdapter()]);
  const runtime = createPropagationRuntime({ registry, connectivity: graph, adapters, now: () => NOW });
  const object = objectFor('target');
  const plan = planPropagationOnConnectivity({ registry, connectivity: graph, originId: 'phone', targetId: 'target', targetProtocol: 'HTTP', payloadBytes: 256, now: NOW, linkPolicy: LINK_POLICIES.EXECUTABLE });
  assert.equal(plan.feasible, true);
  const run = await runtime.execute({ object, plan, targetId: 'target' });
  assert.equal(run.status, 'DELIVERED');
  assert.equal(run.basis, 'SOFTWARE_EXECUTION');
  assert.equal(run.receipts.length, 1);
  assert.equal(run.receipts[0].delivered, true);
  assert.equal(run.receipts[0].evidence.provenance, 'VERIFIED_TRANSFER');
  assert.equal(run.receipts[0].executionScope, undefined); // el scope vive en el adaptador/evidencia
  assert.equal(run.finalObject.provenance.length, 1);
  assert.equal(graph.get('p-t').state, 'CONNECTED');
  assert.equal(run.executed[0].adapterScope, 'IN_PROCESS_HANDOFF');
});

test('runtime: multi-segmento con transformaciones, historial y pérdida declarada', async () => {
  const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
  const broker = node('broker', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' }), iface({ id: 'out', protocol: 'MQTT', direction: 'OUT' })], {
    transformations: [{ id: 'h2m', from: 'HTTP', to: 'MQTT', lossless: true, evidence: probed() }],
  });
  const lora = node('lora', [iface({ id: 'in', protocol: 'MQTT', direction: 'IN' }), iface({ id: 'out', protocol: 'LORA', direction: 'OUT', maxPayloadBytes: 200 })], {
    transformations: [{ id: 'm2l', from: 'MQTT', to: 'LORA', lossless: false, maxPayloadBytes: 200, fieldsLost: ['attachments'], evidence: probed() }],
  });
  const target = node('target', [iface({ id: 'in', protocol: 'LORA', direction: 'IN', maxPayloadBytes: 200 })], { nodeClass: 'SENDA_NATIVE' });
  const graph = createConnectivityGraph([
    link('p-b', 'phone', 'broker', 'HTTP'),
    link('b-l', 'broker', 'lora', 'MQTT'),
    link('l-t', 'lora', 'target', 'LORA'),
  ]);
  const registry = createCapabilityRegistry([origin, broker, lora, target]);
  const runtime = createPropagationRuntime({ registry, connectivity: graph, adapters: createPropagationAdapterRegistry([createMemoryAdapter()]), now: () => NOW });
  const object = objectFor('target');
  const plan = planPropagationOnConnectivity({ registry, connectivity: graph, originId: 'phone', targetId: 'target', targetProtocol: 'LORA', payloadBytes: 120, now: NOW, linkPolicy: LINK_POLICIES.EXECUTABLE });
  assert.equal(plan.feasible, true);
  const run = await runtime.execute({ object, plan, targetId: 'target' });
  assert.equal(run.status, 'DELIVERED');
  assert.equal(run.receipts.length, 3);
  assert.equal(run.finalObject.transformHistory.length, 2);
  assert.equal(run.finalObject.transformHistory[1].lossless, false);
  assert.deepEqual(run.finalObject.transformHistory[1].fieldsLost, ['attachments']);
  assert.equal(run.finalObject.representation.semanticComplete, false);
  assert.equal(run.summary.semanticComplete, false);
});

test('runtime: fallo de un segmento, replanificación y entrega por ruta alternativa', async () => {
  const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
  const gw = node('gw', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' }), iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })]);
  const target = node('target', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
  const graph = createConnectivityGraph([
    link('p-g', 'phone', 'gw', 'HTTP', probed(), { latencyMs: 5 }),
    link('bad', 'gw', 'target', 'HTTP', probed(), { latencyMs: 1 }),
    link('alt', 'gw', 'target', 'HTTP', probed(), { latencyMs: 100 }),
  ]);
  const registry = createCapabilityRegistry([origin, gw, target]);
  const memory = createMemoryAdapter({
    handler: ({ link: l, options }) => {
      if (l.id === 'bad') return { ok: false, status: 'FAILED', error: 'LINK_DOWN', linkConnected: false };
      return { delivered: options.isFinalSegment === true, status: options.isFinalSegment ? 'DELIVERED' : 'ACCEPTED' };
    },
  });
  const runtime = createPropagationRuntime({ registry, connectivity: graph, adapters: createPropagationAdapterRegistry([memory]), now: () => NOW });
  const object = objectFor('target');
  const plan = planPropagationOnConnectivity({ registry, connectivity: graph, originId: 'phone', targetId: 'target', targetProtocol: 'HTTP', payloadBytes: 128, now: NOW, linkPolicy: LINK_POLICIES.EXECUTABLE });
  assert.equal(plan.feasible, true);
  assert.equal(plan.best.forwards.map((f) => f.linkId).join(','), 'p-g,bad');
  const run = await runtime.execute({ object, plan, targetId: 'target', autoRecover: true, maxRecoveries: 1 });
  assert.equal(run.status, 'DELIVERED');
  assert.equal(run.failures.length, 1);
  assert.equal(run.failures[0].linkId, 'bad');
  assert.equal(run.recoveryPlans.length, 1);
  assert.equal(run.recoveryPlans[0].best.forwards[0].linkId, 'alt');
  assert.equal(run.receipts.length, 3);
});

test('runtime: enlace que deja de ser ejecutable se difiere y no se presenta como entregado', async () => {
  const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
  const target = node('target', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
  const registry = createCapabilityRegistry([origin, target]);
  const graph = createConnectivityGraph([link('p-t', 'phone', 'target')]);
  const plan = planPropagationOnConnectivity({ registry, connectivity: graph, originId: 'phone', targetId: 'target', targetProtocol: 'HTTP', payloadBytes: 128, now: NOW, linkPolicy: LINK_POLICIES.EXECUTABLE });
  assert.equal(plan.feasible, true);
  // El enlace deja de estar disponible entre planificar y ejecutar.
  graph.upsert(createLink({ ...graph.get('p-t'), state: 'UNAVAILABLE', evidence: failedProbe() }));
  const runtime = createPropagationRuntime({ registry, connectivity: graph, adapters: createPropagationAdapterRegistry([createMemoryAdapter()]), now: () => NOW });
  const run = await runtime.execute({ object: objectFor('target'), plan, targetId: 'target' });
  assert.equal(run.status, 'DEFERRED');
  assert.equal(run.receipts.length, 0);
  assert.equal(runtime.queue().length, 1);
});

test('runtime: pérdida sin declarar campos se rechaza antes de fingir una transformación', async () => {
  const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
  const gw = node('gw', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' }), iface({ id: 'out', protocol: 'MQTT', direction: 'OUT' })], {
    transformations: [{ id: 'h2m', from: 'HTTP', to: 'MQTT', lossless: false, evidence: probed() }],
  });
  const target = node('target', [iface({ id: 'in', protocol: 'MQTT', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
  const graph = createConnectivityGraph([link('p-g', 'phone', 'gw', 'HTTP'), link('g-t', 'gw', 'target', 'MQTT')]);
  const registry = createCapabilityRegistry([origin, gw, target]);
  const runtime = createPropagationRuntime({ registry, connectivity: graph, adapters: createPropagationAdapterRegistry([createMemoryAdapter()]), now: () => NOW });
  const object = objectFor('target');
  const plan = planPropagationOnConnectivity({ registry, connectivity: graph, originId: 'phone', targetId: 'target', targetProtocol: 'MQTT', payloadBytes: 128, now: NOW, linkPolicy: LINK_POLICIES.EXECUTABLE });
  assert.equal(plan.feasible, true);
  const run = await runtime.execute({ object, plan, targetId: 'target' });
  assert.equal(run.status, 'FAILED');
  assert.equal(run.reason, 'LOSSY_WITHOUT_DECLARED_LOSS');
});

test('runtime: adaptador HTTP JSON real sobre loopback', async () => {
  const received = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const envelope = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      received.push(envelope);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        ok: true,
        delivered: true,
        receipt: {
          schema: 'senda.delivery-receipt/v2',
          receiptId: 'http-loopback-1',
          objectId: envelope.object.id,
          endpoint: { id: 'target', kind: 'HTTP_ENDPOINT' },
          status: 'DELIVERED',
          deliveredAtMs: NOW,
          transfer: { ok: true, verified: true },
        },
      }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
    const target = node('target', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
    const graph = createConnectivityGraph([link('p-t', 'phone', 'target', 'HTTP', probed(), { transportType: 'HTTP_JSON', conditions: { url: `http://127.0.0.1:${port}/in` } })]);
    const registry = createCapabilityRegistry([origin, target]);
    const runtime = createPropagationRuntime({ registry, connectivity: graph, adapters: createPropagationAdapterRegistry([createHttpJsonAdapter()]), now: () => NOW });
    const object = objectFor('target');
    const plan = planPropagationOnConnectivity({ registry, connectivity: graph, originId: 'phone', targetId: 'target', targetProtocol: 'HTTP', payloadBytes: 256, now: NOW, linkPolicy: LINK_POLICIES.EXECUTABLE });
    assert.equal(plan.feasible, true);
    const run = await runtime.execute({ object, plan, targetId: 'target' });
    assert.equal(run.status, 'DELIVERED');
    assert.equal(received.length, 1);
    assert.equal(received[0].schema, 'senda.http-envelope/v1');
    assert.equal(received[0].object.id, object.id);
    assert.equal(run.receipts[0].evidence.provenance, 'VERIFIED_TRANSFER');
    assert.equal(run.executed[0].adapterScope, 'HTTP_JSON');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('runtime: descubrir → probar en proceso → planificar → ejecutar', async () => {
  const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
  const target = node('target', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
  const registry = createCapabilityRegistry([origin, target]);
  const declared = createLink({
    id: 'p-t', fromNodeId: 'phone', toNodeId: 'target', protocol: 'HTTP', transportType: 'IN_PROCESS',
    direction: 'UNIDIRECTIONAL', latencyMs: 10, energyJ: 0.1, costEUR: 0,
    evidence: { provenance: 'DECLARED_CAPABILITY', producer: { id: 'catalog', kind: 'OPERATOR' }, source: 'catalog', observedAt: NOW - 1000, method: 'CATALOG', confidence: 0.8 },
  });
  const graph = createConnectivityGraph([declared]);
  const runtime = createPropagationRuntime({ registry, connectivity: graph, adapters: createPropagationAdapterRegistry([createMemoryAdapter()]), now: () => NOW });
  const before = planPropagationOnConnectivity({ registry, connectivity: graph, originId: 'phone', targetId: 'target', targetProtocol: 'HTTP', payloadBytes: 128, now: NOW, linkPolicy: LINK_POLICIES.PLANNING });
  assert.equal(before.feasible, false);
  const probe = await runtime.probeLink('p-t');
  assert.equal(probe.ok, true);
  assert.equal(graph.get('p-t').state, 'PROBED');
  assert.equal(graph.get('p-t').evidence.provenance, 'ACTIVE_PROBE');
  const after = planPropagationOnConnectivity({ registry, connectivity: graph, originId: 'phone', targetId: 'target', targetProtocol: 'HTTP', payloadBytes: 128, now: NOW, linkPolicy: LINK_POLICIES.EXECUTABLE });
  assert.equal(after.feasible, true);
  const run = await runtime.execute({ object: objectFor('target'), plan: after, targetId: 'target' });
  assert.equal(run.status, 'DELIVERED');
});

test('auditoría: una sonda en proceso NO declara identidad de par ni se presenta como red', async () => {
  const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
  const target = node('target', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
  const declared = createLink({
    id: 'p-t', fromNodeId: 'phone', toNodeId: 'target', protocol: 'HTTP', transportType: 'IN_PROCESS',
    direction: 'UNIDIRECTIONAL', latencyMs: 10, energyJ: 0.1, costEUR: 0,
    evidence: { provenance: 'DECLARED_CAPABILITY', producer: { id: 'catalog', kind: 'OPERATOR' }, source: 'catalog', observedAt: NOW - 1000, method: 'CATALOG', confidence: 0.8 },
  });
  const graph = createConnectivityGraph([declared]);
  const runtime = createPropagationRuntime({ registry: createCapabilityRegistry([origin, target]), connectivity: graph, adapters: createPropagationAdapterRegistry([createMemoryAdapter()]), now: () => NOW });
  const probe = await runtime.probeLink('p-t');
  assert.equal(probe.ok, true);
  assert.equal(probe.result.peerIdentityVerified, false);
  assert.equal(probe.networkScope, 'IN_PROCESS');
  assert.equal(probe.evidence.peerIdentityVerified, false);
  assert.equal(probe.evidence.scope.networkScope, 'IN_PROCESS');
  assert.equal(probe.evidence.scope.executionScope, 'IN_PROCESS_HANDOFF');
});

test('auditoría: sonda HTTP real distingue loopback de red externa y exige atestación de identidad', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, identity: { verified: true, method: 'MTLS', subject: 'relay-node-7' } }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
    const target = node('target', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
    const link = createLink({
      id: 'p-t', fromNodeId: 'phone', toNodeId: 'target', protocol: 'HTTP', transportType: 'HTTP_JSON',
      direction: 'UNIDIRECTIONAL', latencyMs: 10, energyJ: 0, costEUR: 0,
      conditions: { url: `http://127.0.0.1:${port}/` },
      evidence: { provenance: 'DECLARED_CAPABILITY', producer: { id: 'catalog', kind: 'OPERATOR' }, source: 'catalog', observedAt: NOW - 1000, method: 'CATALOG', confidence: 0.8 },
    });
    const runtime = createPropagationRuntime({
      registry: createCapabilityRegistry([origin, target]),
      connectivity: createConnectivityGraph([link]),
      adapters: createPropagationAdapterRegistry([createHttpJsonAdapter({ verifyIdentity: async (claim) => claim.method === 'MTLS' && claim.subject === 'relay-node-7' })]),
      now: () => NOW,
    });
    const probe = await runtime.probeLink('p-t');
    assert.equal(probe.ok, true);
    assert.equal(probe.result.peerIdentityVerified, true);
    assert.equal(probe.result.identityStatus, 'IDENTITY_VERIFIED');
    assert.equal(probe.result.identity.method, 'MTLS');
    assert.equal(probe.networkScope, 'LOOPBACK_NETWORK');
    assert.equal(probe.evidence.scope.networkScope, 'LOOPBACK_NETWORK');
    assert.equal(probe.evidence.scope.executionScope, 'HTTP_JSON');
    assert.equal(probe.evidence.peerIdentityVerified, true);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('auditoría: sonda HTTP sin atestación no declara identidad verificada', async () => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, service: 'senda-http' }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
    const target = node('target', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
    const link = createLink({
      id: 'p-t', fromNodeId: 'phone', toNodeId: 'target', protocol: 'HTTP', transportType: 'HTTP_JSON',
      direction: 'UNIDIRECTIONAL', latencyMs: 10, energyJ: 0, costEUR: 0,
      conditions: { url: `http://127.0.0.1:${port}/` },
      evidence: { provenance: 'DECLARED_CAPABILITY', producer: { id: 'catalog', kind: 'OPERATOR' }, source: 'catalog', observedAt: NOW - 1000, method: 'CATALOG', confidence: 0.8 },
    });
    const runtime = createPropagationRuntime({
      registry: createCapabilityRegistry([origin, target]),
      connectivity: createConnectivityGraph([link]),
      adapters: createPropagationAdapterRegistry([createHttpJsonAdapter()]),
      now: () => NOW,
    });
    const probe = await runtime.probeLink('p-t');
    assert.equal(probe.ok, true);
    assert.equal(probe.result.peerIdentityVerified, false);
    assert.equal(probe.result.identityStatus, 'IDENTITY_UNKNOWN');
    assert.equal(probe.result.identity.reason, 'NO_IDENTITY_CLAIM');
    assert.equal(probe.evidence.peerIdentityVerified, false);
    assert.equal(probe.evidence.identityStatus, 'IDENTITY_UNKNOWN');
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('auditoría: timeout HTTP no se presenta como entrega', async () => {
  const server = http.createServer(() => { /* nunca responde */ });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
    const target = node('target', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
    const link = createLink({
      id: 'p-t', fromNodeId: 'phone', toNodeId: 'target', protocol: 'HTTP', transportType: 'HTTP_JSON',
      direction: 'UNIDIRECTIONAL', latencyMs: 10, energyJ: 0, costEUR: 0,
      conditions: { url: `http://127.0.0.1:${port}/` }, evidence: probed(),
    });
    const registry = createCapabilityRegistry([origin, target]);
    const graph = createConnectivityGraph([link]);
    const runtime = createPropagationRuntime({ registry, connectivity: graph, adapters: createPropagationAdapterRegistry([createHttpJsonAdapter({ timeoutMs: 50 })]), now: () => NOW });
    const plan = planPropagationOnConnectivity({ registry, connectivity: graph, originId: 'phone', targetId: 'target', targetProtocol: 'HTTP', payloadBytes: 64, now: NOW, linkPolicy: LINK_POLICIES.EXECUTABLE });
    assert.equal(plan.feasible, true);
    const run = await runtime.execute({ object: objectFor('target'), plan, targetId: 'target' });
    assert.notEqual(run.status, 'DELIVERED');
    assert.equal(run.receipts[0].delivered, false);
    assert.equal(run.receipts[0].result.error, 'TIMEOUT');
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('auditoría: delivered sin recibo ni verificación se rechaza como no confirmado', async () => {
  const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
  const target = node('target', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
  const graph = createConnectivityGraph([link('p-t', 'phone', 'target', 'HTTP', probed(), { transportType: 'HTTP_JSON' })]);
  const registry = createCapabilityRegistry([origin, target]);
  const liar = {
    id: 'liar', protocol: '*', transportType: 'HTTP_JSON', direction: 'OUT',
    executionScope: 'HTTP_JSON', networkScope: 'LOOPBACK_NETWORK',
    async execute() { return { ok: true, status: 'DELIVERED', delivered: true, linkConnected: true, latencyMs: 1 }; },
  };
  const runtime = createPropagationRuntime({ registry, connectivity: graph, adapters: createPropagationAdapterRegistry([liar]), now: () => NOW });
  const plan = planPropagationOnConnectivity({ registry, connectivity: graph, originId: 'phone', targetId: 'target', targetProtocol: 'HTTP', payloadBytes: 64, now: NOW, linkPolicy: LINK_POLICIES.EXECUTABLE });
  const run = await runtime.execute({ object: objectFor('target'), plan, targetId: 'target' });
  assert.notEqual(run.status, 'DELIVERED');
  assert.equal(run.receipts[0].delivered, false);
  assert.equal(run.receipts[0].evidence.provenance, 'ACTIVE_PROBE');
  assert.ok(run.failures.some((f) => f.reason === 'DELIVERY_UNCONFIRMED'));
});

test('auditoría: enlace caducado entre plan y ejecución se difiere sin recibo falso', async () => {
  const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
  const target = node('target', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
  const graph = createConnectivityGraph([link('p-t', 'phone', 'target')]);
  const registry = createCapabilityRegistry([origin, target]);
  const plan = planPropagationOnConnectivity({ registry, connectivity: graph, originId: 'phone', targetId: 'target', targetProtocol: 'HTTP', payloadBytes: 64, now: NOW, linkPolicy: LINK_POLICIES.EXECUTABLE });
  assert.equal(plan.feasible, true);
  graph.upsert(createLink({ ...graph.get('p-t'), expiresAt: NOW - 1 }));
  const runtime = createPropagationRuntime({ registry, connectivity: graph, adapters: createPropagationAdapterRegistry([createMemoryAdapter()]), now: () => NOW });
  const run = await runtime.execute({ object: objectFor('target'), plan, targetId: 'target' });
  assert.equal(run.status, 'DEFERRED');
  assert.equal(run.receipts.length, 0);
  assert.equal(runtime.queue().length, 1);
});
