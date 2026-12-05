import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createCapabilityRegistry } from '../src/gateway-fabric.mjs';
import { createConnectivityGraph, createLink } from '../src/connectivity-graph.mjs';
import {
  declaredEvidence,
  observedEvidence,
  probeEvidence,
  simulationEvidence,
  transferEvidence,
} from '../src/evidence-model.mjs';
import { LINK_POLICIES } from '../src/connectivity-graph.mjs';
import { planPropagationOnConnectivity } from '../src/propagation-planner.mjs';

const NOW = 1_764_750_000_000;

const sim = () => simulationEvidence({ observedAt: NOW - 1000, source: 'scenario' });
const observed = () => observedEvidence({ observedAt: NOW - 1000, producer: { id: 'sensor', kind: 'ADAPTER' }, source: 'sensor', method: 'PASSIVE_SCAN', confidence: 0.8 });
const probed = () => probeEvidence({ observedAt: NOW - 1000, producer: { id: 'probe', kind: 'ADAPTER' }, source: 'probe', method: 'ACTIVE_PROBE', peerIdentityVerified: true, linkConnected: true, result: { ok: true }, confidence: 0.9 });
const transferred = () => transferEvidence({ observedAt: NOW - 1000, producer: { id: 'xfer', kind: 'ADAPTER' }, source: 'xfer', method: 'HTTP_POST', result: { ok: true }, confidence: 0.95 });
const declared = () => declaredEvidence({ observedAt: NOW - 1000, producer: { id: 'op', kind: 'OPERATOR' }, source: 'op' });

function iface(o) {
  return { id: 'i', protocol: 'HTTP', direction: 'BIDIRECTIONAL', maxPayloadBytes: 65536, latencyMs: 1, energyJ: 0, costEUR: 0, availability: 'AVAILABLE', encryptionAllowed: true, ...o };
}
function node(nodeId, interfaces, over = {}) {
  return { nodeId, nodeClass: 'EXTERNAL_GATEWAY', platform: { os: 'Linux', runtime: 'Node.js' }, interfaces, availability: 'AVAILABLE', trustTier: 2, ...over };
}
function link(id, fromNodeId, toNodeId, protocol, evidence, over = {}) {
  return createLink({ id, fromNodeId, toNodeId, protocol, transportType: 'IN_PROCESS', direction: 'UNIDIRECTIONAL', latencyMs: 10, energyJ: 0.1, costEUR: 0, evidence, ...over });
}
function fabric() {
  const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
  const broker = node('broker', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' }), iface({ id: 'out', protocol: 'MQTT', direction: 'OUT' })], {
    transformations: [{ id: 'h2m', from: 'HTTP', to: 'MQTT', lossless: true, latencyMs: 2, energyJ: 0, costEUR: 0, evidence: observed() }],
  });
  const lora = node('lora', [iface({ id: 'in', protocol: 'MQTT', direction: 'IN' }), iface({ id: 'out', protocol: 'LORA', direction: 'OUT', maxPayloadBytes: 200 })], {
    transformations: [{ id: 'm2l', from: 'MQTT', to: 'LORA', lossless: false, maxPayloadBytes: 200, latencyMs: 3, energyJ: 0, costEUR: 0, fieldsLost: ['attachments'], evidence: observed() }],
  });
  const field = node('field', [iface({ id: 'in', protocol: 'LORA', direction: 'IN', maxPayloadBytes: 200 })], { nodeClass: 'SENDA_NATIVE' });
  const httpField = node('http-field', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
  return { origin, broker, lora, field, httpField };
}

test('planner: sin grafo de conectividad no hay ruta, aunque las interfaces sean compatibles', () => {
  const { origin, httpField } = fabric();
  const registry = createCapabilityRegistry([origin, httpField]);
  const plan = planPropagationOnConnectivity({ registry, originId: 'phone', targetId: 'http-field', payloadBytes: 100, now: NOW });
  assert.equal(plan.feasible, false);
  assert.equal(plan.reason, 'CONNECTIVITY_GRAPH_REQUIRED');
});

test('planner: interfaces compatibles sin enlace no son conectividad', () => {
  const { origin, httpField } = fabric();
  const registry = createCapabilityRegistry([origin, httpField]);
  const plan = planPropagationOnConnectivity({ registry, connectivity: createConnectivityGraph(), originId: 'phone', targetId: 'http-field', payloadBytes: 100, now: NOW });
  assert.equal(plan.feasible, false);
  assert.equal(plan.reason, 'NO_ADMISSIBLE_PATH');
});

test('planner: simulado no entra con política de planificación; sí con política de simulación', () => {
  const { origin, httpField } = fabric();
  const registry = createCapabilityRegistry([origin, httpField]);
  const graph = createConnectivityGraph([link('p-f', 'phone', 'http-field', 'HTTP', sim())]);
  const strict = planPropagationOnConnectivity({ registry, connectivity: graph, originId: 'phone', targetId: 'http-field', payloadBytes: 100, now: NOW, linkPolicy: LINK_POLICIES.PLANNING });
  assert.equal(strict.feasible, false);
  const simulation = planPropagationOnConnectivity({ registry, connectivity: graph, originId: 'phone', targetId: 'http-field', payloadBytes: 100, now: NOW, linkPolicy: LINK_POLICIES.SIMULATION });
  assert.equal(simulation.feasible, true);
  assert.equal(simulation.basis, 'SIMULATION');
  assert.equal(simulation.best.linkStates[0], 'SIMULATED');
});

test('planner: observado planifica; probado habilita ejecución', () => {
  const { origin, httpField } = fabric();
  const registry = createCapabilityRegistry([origin, httpField]);
  const graph = createConnectivityGraph([link('p-f', 'phone', 'http-field', 'HTTP', observed())]);
  const planned = planPropagationOnConnectivity({ registry, connectivity: graph, originId: 'phone', targetId: 'http-field', payloadBytes: 100, now: NOW, linkPolicy: LINK_POLICIES.PLANNING });
  assert.equal(planned.feasible, true);
  assert.equal(planned.best.reachabilityBasis, 'OBSERVED');
  const executable = planPropagationOnConnectivity({ registry, connectivity: graph, originId: 'phone', targetId: 'http-field', payloadBytes: 100, now: NOW, linkPolicy: LINK_POLICIES.EXECUTABLE });
  assert.equal(executable.feasible, false);

  const graph2 = createConnectivityGraph([link('p-f', 'phone', 'http-field', 'HTTP', probed())]);
  const executable2 = planPropagationOnConnectivity({ registry, connectivity: graph2, originId: 'phone', targetId: 'http-field', payloadBytes: 100, now: NOW, linkPolicy: LINK_POLICIES.EXECUTABLE });
  assert.equal(executable2.feasible, true);
  assert.equal(executable2.best.reachabilityBasis, 'PROBED');

  const graph3 = createConnectivityGraph([link('p-f', 'phone', 'http-field', 'HTTP', transferred())]);
  const executable3 = planPropagationOnConnectivity({ registry, connectivity: graph3, originId: 'phone', targetId: 'http-field', payloadBytes: 100, now: NOW, linkPolicy: LINK_POLICIES.EXECUTABLE });
  assert.equal(executable3.feasible, true);
  assert.equal(executable3.best.reachabilityBasis, 'MEASURED');
});

test('planner: plan multi-segmento con transformaciones y pasos ejecutables', () => {
  const { origin, broker, lora, field } = fabric();
  const registry = createCapabilityRegistry([origin, broker, lora, field]);
  const graph = createConnectivityGraph([
    link('p-b', 'phone', 'broker', 'HTTP', observed()),
    link('b-l', 'broker', 'lora', 'MQTT', observed()),
    link('l-f', 'lora', 'field', 'LORA', observed()),
  ]);
  const plan = planPropagationOnConnectivity({
    registry, connectivity: graph, originId: 'phone', targetId: 'field',
    targetProtocol: 'LORA', payloadBytes: 120, now: NOW, linkPolicy: LINK_POLICIES.PLANNING, maxHops: 6,
  });
  assert.equal(plan.feasible, true);
  assert.equal(plan.best.nodes.join('>'), 'phone>broker>lora>field');
  assert.deepEqual(plan.best.protocols, ['HTTP', 'MQTT', 'LORA']);
  assert.equal(plan.best.hops, 3);
  assert.equal(plan.best.lossless, false);
  assert.deepEqual(plan.best.transforms[0].fieldsLost, []);
  assert.deepEqual(plan.best.transforms[1].fieldsLost, ['attachments']);
  assert.deepEqual(plan.best.steps.map((s) => s.kind), ['forward', 'transform', 'forward', 'transform', 'forward']);
  assert.equal(plan.best.reachabilityBasis, 'OBSERVED');
  assert.equal(plan.best.transformationBasis, 'OBSERVED');
  assert.equal(plan.best.basis, 'OBSERVED');
});

test('planner: enlace caducado o incompatible no produce ruta', () => {
  const { origin, broker, httpField } = fabric();
  const registry = createCapabilityRegistry([origin, broker, httpField]);
  const expired = createConnectivityGraph([link('p-f', 'phone', 'http-field', 'HTTP', transferred(), { expiresAt: NOW - 1 })]);
  assert.equal(planPropagationOnConnectivity({ registry, connectivity: expired, originId: 'phone', targetId: 'http-field', payloadBytes: 100, now: NOW, linkPolicy: LINK_POLICIES.EXECUTABLE }).feasible, false);

  // Hay enlace phone→broker por MQTT, pero phone no puede emitir MQTT y broker no puede recibir HTTP en ese enlace.
  const wrongProtocol = createConnectivityGraph([link('p-b', 'phone', 'broker', 'MQTT', observed())]);
  assert.equal(planPropagationOnConnectivity({ registry, connectivity: wrongProtocol, originId: 'phone', targetId: 'broker', payloadBytes: 100, now: NOW, linkPolicy: LINK_POLICIES.PLANNING }).feasible, false);
});

test('planner: declarado solo cuenta si la política lo permite y se etiqueta', () => {
  const { origin, httpField } = fabric();
  const registry = createCapabilityRegistry([origin, httpField]);
  const graph = createConnectivityGraph([link('p-f', 'phone', 'http-field', 'HTTP', declared())]);
  const strict = planPropagationOnConnectivity({ registry, connectivity: graph, originId: 'phone', targetId: 'http-field', payloadBytes: 100, now: NOW, linkPolicy: LINK_POLICIES.PLANNING });
  assert.equal(strict.feasible, false);
  const allowed = planPropagationOnConnectivity({ registry, connectivity: graph, originId: 'phone', targetId: 'http-field', payloadBytes: 100, now: NOW, linkPolicy: LINK_POLICIES.SIMULATION });
  assert.equal(allowed.feasible, true);
  assert.equal(allowed.best.reachabilityBasis, 'PLANNED');
});
