// Tejido de pasarelas: registro, descubrimiento y propagación multi-segmento con cambio de protocolo.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  FABRIC_SCHEMA,
  createCapabilityRegistry,
  discoverGatewayCandidates,
  selectAdvancingGateway,
  planPropagation,
  requirementsFromEvent,
} from '../src/gateway-fabric.mjs';
import { createEvent } from '../src/event-fabric.mjs';

const NOW = 1_764_750_000_000;
const live = (at = NOW - 30_000) => ({
  kind: 'LIVE_PROBE', observedAt: at, probeVerified: true,
  verification: { peerIdentityVerified: true, linkConnected: true },
});
const simulated = (at = NOW - 10_000) => ({ kind: 'SIMULATION', basis: 'SIMULATION', observedAt: at });

function iface(overrides = {}) {
  return {
    id: 'i0', protocol: 'HTTP', direction: 'BIDIRECTIONAL',
    maxPayloadBytes: 65536, latencyMs: 50, energyJ: 1, costEUR: 0,
    availability: 'AVAILABLE', encryptionAllowed: true, evidence: live(),
    ...overrides,
  };
}
function node(nodeId, interfaces, overrides = {}) {
  return {
    nodeId, nodeClass: 'EXTERNAL_GATEWAY',
    platform: { os: 'Linux', runtime: 'Node.js' },
    interfaces, availability: 'AVAILABLE', trustTier: 2,
    ...overrides,
  };
}
const transform = (id, from, to, extra = {}) => ({
  id, from, to, lossless: true, latencyMs: 5, energyJ: 0.1, costEUR: 0, evidence: live(), ...extra,
});

function fabric({ prob = false } = {}) {
  const origin = node('phone', [
    iface({
      id: 'wifi', protocol: 'HTTP', direction: 'OUT', latencyMs: 40, evidence: live(),
      ...(prob ? { successProbability: 0.9, domainAvailability: 0.8, failureDomain: 'CELL', successProbabilityBasis: 'MEASURED' } : {}),
    }),
  ], { nodeClass: 'SENDA_NATIVE' });
  const broker = node('broker', [
    iface({ id: 'in-http', protocol: 'HTTP', direction: 'IN' }),
    iface({
      id: 'out-mqtt', protocol: 'MQTT', direction: 'OUT', latencyMs: 30,
      ...(prob ? { successProbability: 0.8, domainAvailability: 0.5, failureDomain: 'LORA', successProbabilityBasis: 'MEASURED' } : {}),
    }),
  ], { transformations: [transform('h2m', 'HTTP', 'MQTT')] });
  const lora = node('lora-gw', [
    iface({ id: 'in-mqtt', protocol: 'MQTT', direction: 'IN' }),
    iface({ id: 'out-lora', protocol: 'LORA', direction: 'OUT', latencyMs: 200, energyJ: 0.5 }),
  ], { transformations: [transform('m2l', 'MQTT', 'LORA', { lossless: false, latencyMs: 10 })] });
  const field = node('field', [
    iface({ id: 'in-lora', protocol: 'LORA', direction: 'IN' }),
  ], { nodeClass: 'SENDA_NATIVE' });
  return { origin, broker, lora, field };
}

test('fabric: registro dinámico actualiza capacidades y roles', () => {
  const { broker } = fabric();
  const registry = createCapabilityRegistry([broker]);
  assert.equal(registry.size(), 1);
  assert.ok(registry.get('broker'));
  const updated = registry.upsert({ ...broker, availability: 'UNAVAILABLE' });
  assert.equal(updated.added, false);
  assert.equal(registry.get('broker').availability, 'UNAVAILABLE');
  assert.equal(registry.snapshot().length, 1);
  assert.equal(registry.remove('broker'), true);
  assert.equal(registry.size(), 0);
});

test('fabric: descubre la pasarela que puede avanzar HTTP→MQTT y rechaza la que no', () => {
  const source = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE' });
  const good = node('good', [
    iface({ id: 'in', protocol: 'HTTP', direction: 'IN' }),
    iface({ id: 'out', protocol: 'MQTT', direction: 'OUT' }),
  ], { transformations: [transform('h2m', 'HTTP', 'MQTT')] });
  const noTransform = node('no-transform', [
    iface({ id: 'in', protocol: 'HTTP', direction: 'IN' }),
    iface({ id: 'out', protocol: 'MQTT', direction: 'OUT' }),
  ]);
  const fake = node('fake', [
    iface({ id: 'in', protocol: 'HTTP', direction: 'IN', evidence: simulated() }),
    iface({ id: 'out', protocol: 'MQTT', direction: 'OUT', evidence: simulated() }),
  ], { transformations: [transform('h2m', 'HTTP', 'MQTT', { evidence: simulated() })] });

  const result = discoverGatewayCandidates({
    registry: createCapabilityRegistry([good, noTransform, fake]),
    sourceId: 'phone', fromProtocol: 'HTTP', toProtocol: 'MQTT',
    payloadBytes: 1024, now: NOW, requireVerifiedEvidence: true, privatePayload: true,
  });
  assert.equal(result.schema, FABRIC_SCHEMA);
  assert.deepEqual(result.accepted.map((c) => c.nodeId), ['good']);
  const reasons = Object.fromEntries(result.rejected.map((r) => [r.nodeId, r.reason]));
  assert.equal(reasons['no-transform'], 'NO_TRANSFORMATION');
  assert.equal(reasons.fake, 'EVIDENCE_NOT_ADVERTISABLE');
  assert.equal(selectAdvancingGateway({
    registry: createCapabilityRegistry([good, noTransform, fake]),
    sourceId: 'phone', fromProtocol: 'HTTP', toProtocol: 'MQTT', now: NOW,
  }).nodeId, 'good');
});

test('fabric: plan multi-segmento HTTP→MQTT→LoRa con transformaciones', () => {
  const { origin, broker, lora, field } = fabric();
  const plan = planPropagation({
    registry: createCapabilityRegistry([origin, broker, lora, field]),
    originId: 'phone', targetId: 'field', targetProtocol: 'LORA',
    payloadBytes: 512, now: NOW, requireVerifiedEvidence: true, privatePayload: true,
  });
  assert.equal(plan.feasible, true);
  assert.equal(plan.best.nodes.join('>'), 'phone>broker>lora-gw>field');
  assert.deepEqual(plan.best.protocols, ['HTTP', 'MQTT', 'LORA']);
  assert.equal(plan.best.hops, 3);
  assert.equal(plan.best.lossless, false);
  assert.equal(plan.best.transforms.length, 2);
  assert.equal(plan.basis, 'SIMULATION');
  assert.equal(plan.best.deliveryProbability, null);
  assert.equal(plan.best.probabilityBasis, 'NOT_DECLARED');
});

test('fabric: el planificador respeta plazo, evidencia, cifrado y tamaño', () => {
  const { origin, broker, lora, field } = fabric();
  const registry = createCapabilityRegistry([origin, broker, lora, field]);
  const base = {
    registry, originId: 'phone', targetId: 'field', targetProtocol: 'LORA',
    payloadBytes: 512, now: NOW, requireVerifiedEvidence: true, privatePayload: true,
  };
  const tooLate = planPropagation({ ...base, deadlineMs: 1 });
  assert.equal(tooLate.feasible, false);
  assert.equal(tooLate.reason, 'NO_ADMISSIBLE_PATH');

  const tooBig = planPropagation({ ...base, payloadBytes: 1_000_000 });
  assert.equal(tooBig.feasible, false);

  const noEvidence = planPropagation({
    ...base,
    registry: createCapabilityRegistry([
      origin,
      { ...broker, interfaces: broker.interfaces.map((i) => ({ ...i, evidence: simulated() })) },
      lora, field,
    ]),
  });
  assert.equal(noEvidence.feasible, false);

  const noEncryption = planPropagation({
    ...base,
    registry: createCapabilityRegistry([
      origin,
      { ...broker, interfaces: broker.interfaces.map((i) => (i.id === 'out-mqtt' ? { ...i, encryptionAllowed: false } : i)) },
      lora, field,
    ]),
  });
  assert.equal(noEncryption.feasible, false);

  const publicPayload = planPropagation({
    ...base,
    privatePayload: false,
    registry: createCapabilityRegistry([
      origin,
      { ...broker, interfaces: broker.interfaces.map((i) => (i.id === 'out-mqtt' ? { ...i, encryptionAllowed: false } : i)) },
      lora, field,
    ]),
  });
  assert.equal(publicPayload.feasible, true);
});

test('fabric: probabilidad de serie con dominios correlacionados y base declarada', () => {
  const { origin, broker, field } = fabric({ prob: true });
  const target = node('target', [iface({ id: 'in-mqtt', protocol: 'MQTT', direction: 'IN' })]);
  const plan = planPropagation({
    registry: createCapabilityRegistry([origin, broker, target]),
    originId: 'phone', targetId: 'target', targetProtocol: 'MQTT',
    payloadBytes: 128, now: NOW, requireVerifiedEvidence: true, privatePayload: false,
    basis: 'MEASURED',
  });
  assert.equal(plan.feasible, true);
  // (0.8 · 0.9) · (0.5 · 0.8) = 0.288
  assert.equal(plan.best.deliveryProbability, 0.288);
  assert.equal(plan.best.probabilityBasis, 'MEASURED');
  assert.equal(plan.best.basis, 'MEASURED');
});

test('fabric: diversidad de rutas y selección determinista', () => {
  const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE' });
  const mk = (id, latency) => node(id, [
    iface({ id: `${id}-in`, protocol: 'HTTP', direction: 'IN' }),
    iface({ id: `${id}-out`, protocol: 'MQTT', direction: 'OUT', latencyMs: latency }),
  ], { transformations: [transform(`${id}-h2m`, 'HTTP', 'MQTT')] });
  const target = node('target', [iface({ id: 'in', protocol: 'MQTT', direction: 'IN' })]);
  const plan = planPropagation({
    registry: createCapabilityRegistry([origin, mk('a-slow', 900), mk('b-fast', 10), target]),
    originId: 'phone', targetId: 'target', targetProtocol: 'MQTT',
    payloadBytes: 64, now: NOW, requireVerifiedEvidence: true, privatePayload: true, maxPaths: 2,
  });
  assert.equal(plan.paths.length, 2);
  assert.equal(plan.best.nodes.join('>'), 'phone>b-fast>target');
  assert.notEqual(plan.paths[0].key, plan.paths[1].key);
});

test('fabric: requisitos derivados de un evento del Event Fabric', async () => {
  const base = {
    type: 'INCIDENT_STATUS', eventClass: 'HUMAN_REPORT', originSubsystem: 'SITUATIONAL_AWARENESS',
    source: { id: 'src-A', reliability: 'B', credibility: 2 },
    observedAtMs: NOW, receivedAtMs: NOW + 50,
    geography: { lat: 39.4699, lon: -0.3763, accuracyM: 25 },
    confidence: 0.7, confidenceBasis: 'declaración de la fuente',
    provenance: ['src-A'], expiresAtMs: NOW + 3_600_000,
    classification: 'RESTRICTED', payload: { summary: 'Agua en calzada' },
  };
  const event = await createEvent(base);
  const req = requirementsFromEvent(event, { now: NOW });
  assert.equal(req.eventId, event.eventId);
  assert.ok(req.payloadBytes > 0);
  assert.equal(req.privatePayload, true);
  assert.equal(req.deadlineMs, 3_600_000);
  assert.equal(req.basis, 'SIMULATION');

  const publicEvent = await createEvent({ ...base, classification: 'PUBLIC' });
  assert.equal(requirementsFromEvent(publicEvent, { now: NOW }).privatePayload, false);
  assert.throws(() => requirementsFromEvent({ ...event, schema: 'otro' }, { now: NOW }), /requirementsFromEvent/);
});
