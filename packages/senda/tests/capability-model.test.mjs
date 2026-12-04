// Modelo universal de capacidades: descriptores, roles dinámicos, transformaciones y negociación.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  CAPABILITY_SCHEMA,
  CAPABILITY_REASONS,
  createCapabilityDescriptor,
  validateCapabilityDescriptor,
  capabilityFingerprint,
  deriveCapabilityRoles,
  findTransformationChain,
  negotiateCapabilities,
  describeCapability,
} from '../src/capability-model.mjs';

const NOW = 1_764_750_000_000;
const live = (at = NOW - 30_000) => ({
  kind: 'LIVE_PROBE', observedAt: at, probeVerified: true,
  verification: { peerIdentityVerified: true, linkConnected: true },
});
const observed = (at = NOW - 60_000) => ({ kind: 'OBSERVED', observedAt: at });
const simulated = (at = NOW - 10_000) => ({ kind: 'SIMULATION', basis: 'SIMULATION', observedAt: at });

function iface(overrides = {}) {
  return {
    id: 'http0', protocol: 'HTTP', direction: 'BIDIRECTIONAL',
    maxPayloadBytes: 65536, latencyMs: 100, energyJ: 1, costEUR: 0,
    availability: 'AVAILABLE', encryptionAllowed: true, evidence: live(),
    ...overrides,
  };
}
function descriptor(overrides = {}) {
  return {
    nodeId: 'gw-a', nodeClass: 'EXTERNAL_GATEWAY',
    platform: { os: 'Linux', runtime: 'Node.js' },
    interfaces: [iface()],
    availability: 'AVAILABLE', trustTier: 2,
    ...overrides,
  };
}

test('capability: descriptor válido, congelado y con huella determinista', () => {
  const a = createCapabilityDescriptor(descriptor());
  const b = createCapabilityDescriptor(descriptor());
  assert.equal(a.schema, CAPABILITY_SCHEMA);
  assert.equal(a.fingerprint, b.fingerprint);
  assert.equal(a.fingerprint.length, 64);
  assert.equal(Object.isFrozen(a), true);
  assert.equal(Object.isFrozen(a.interfaces[0]), true);
  assert.equal(capabilityFingerprint(a), a.fingerprint);

  const c = createCapabilityDescriptor(descriptor({ interfaces: [iface({ latencyMs: 101 })] }));
  assert.notEqual(c.fingerprint, a.fingerprint);
});

test('capability: validación fail-closed de forma, probabilidad y confianza', () => {
  assert.equal(validateCapabilityDescriptor(descriptor()).ok, true);
  const bad = validateCapabilityDescriptor(descriptor({ nodeId: '' }));
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.includes('nodeId')));

  const noEvidence = validateCapabilityDescriptor(descriptor({ interfaces: [iface({ evidence: undefined })] }));
  assert.equal(noEvidence.ok, true, 'sin evidencia es válido, pero el planificador no lo anuncia');

  const probWithoutDomain = validateCapabilityDescriptor(descriptor({
    interfaces: [iface({ successProbability: 0.9, domainAvailability: 0.8 })],
  }));
  assert.equal(probWithoutDomain.ok, false);
  assert.ok(probWithoutDomain.errors.some((e) => e.includes('failureDomain')));

  const badTrust = validateCapabilityDescriptor(descriptor({ trustTier: 9 }));
  assert.equal(badTrust.ok, false);

  const dup = validateCapabilityDescriptor(descriptor({ interfaces: [iface(), iface()] }));
  assert.equal(dup.ok, false);
  assert.ok(dup.errors.some((e) => e.includes('duplicado')));
});

test('capability: los roles se derivan de capacidades actuales, no son permanentes', () => {
  const gw = createCapabilityDescriptor(descriptor({
    interfaces: [iface(), iface({ id: 'mqtt0', protocol: 'MQTT', direction: 'OUT' })],
    transformations: [{
      id: 'http-to-mqtt', from: 'HTTP', to: 'MQTT', lossless: false,
      latencyMs: 5, energyJ: 0.1, costEUR: 0, evidence: live(),
    }],
  }));
  const roles = deriveCapabilityRoles(gw);
  assert.ok(roles.includes('ENDPOINT'));
  assert.ok(roles.includes('GATEWAY'));
  assert.ok(roles.includes('TRANSLATOR'));

  const storage = createCapabilityDescriptor(descriptor({
    nodeId: 'cache-1', storage: { availableBytes: 1024 }, interfaces: [iface({ direction: 'OUT' })],
  }));
  assert.ok(deriveCapabilityRoles(storage).includes('STORAGE'));

  const offline = createCapabilityDescriptor(descriptor({ nodeId: 'gw-off', availability: 'UNAVAILABLE' }));
  assert.equal(deriveCapabilityRoles(offline).includes('ENDPOINT'), false);
});

test('capability: transformación directa, encadenada y con pérdida', () => {
  const gw = createCapabilityDescriptor(descriptor({
    transformations: [
      { id: 'http-mqtt', from: 'HTTP', to: 'MQTT', lossless: false, latencyMs: 5, energyJ: 0.1, costEUR: 0, evidence: live() },
      { id: 'mqtt-sms', from: 'MQTT', to: 'SMS', lossless: false, latencyMs: 20, energyJ: 0.2, costEUR: 0.01, evidence: observed() },
      { id: 'http-quic', from: 'HTTP', to: 'QUIC', lossless: true, latencyMs: 2, energyJ: 0.05, costEUR: 0, evidence: live() },
    ],
  }));
  const direct = findTransformationChain(gw, 'HTTP', 'QUIC', { now: NOW, requireVerifiedEvidence: true });
  assert.equal(direct.ok, true);
  assert.equal(direct.lossless, true);
  assert.deepEqual(direct.chain.map((t) => t.id), ['http-quic']);

  const chain = findTransformationChain(gw, 'HTTP', 'SMS', { now: NOW, maxTransforms: 2 });
  assert.equal(chain.ok, true);
  assert.deepEqual(chain.chain.map((t) => t.id), ['http-mqtt', 'mqtt-sms']);
  assert.equal(chain.lossless, false);

  const identity = findTransformationChain(gw, 'HTTP', 'HTTP', { now: NOW });
  assert.equal(identity.ok, true);
  assert.equal(identity.chain.length, 0);

  const none = findTransformationChain(gw, 'SMS', 'HTTP', { now: NOW });
  assert.equal(none.ok, false);
  assert.equal(none.reason, CAPABILITY_REASONS.NO_TRANSFORMATION);
});

test('capability: transformación que exige texto plano se rechaza para carga privada', () => {
  const gw = createCapabilityDescriptor(descriptor({
    transformations: [{ id: 'semantic', from: 'HTTP', to: 'SMS', lossless: false, requiresPlaintext: true, evidence: live() }],
  }));
  const blocked = findTransformationChain(gw, 'HTTP', 'SMS', { now: NOW, privatePayload: true });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, CAPABILITY_REASONS.PLAINTEXT_REQUIRED ?? 'PLAINTEXT_REQUIRED');

  const allowed = findTransformationChain(gw, 'HTTP', 'SMS', { now: NOW, privatePayload: true, allowPlaintextTransforms: true });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.requiresPlaintext, true);
});

test('capability: negociación de un salto acepta y explica; rechaza lo que no puede avanzar', () => {
  const source = createCapabilityDescriptor(descriptor({
    nodeId: 'phone', nodeClass: 'SENDA_NATIVE',
    interfaces: [iface({ id: 'wifi', protocol: 'HTTP', direction: 'OUT', evidence: live() })],
  }));
  const gateway = createCapabilityDescriptor(descriptor({
    nodeId: 'broker', interfaces: [iface({ id: 'in-http', protocol: 'HTTP', direction: 'IN' }), iface({ id: 'out-mqtt', protocol: 'MQTT', direction: 'OUT' })],
    transformations: [{ id: 'h2m', from: 'HTTP', to: 'MQTT', lossless: true, latencyMs: 3, evidence: live() }],
  }));
  const ok = negotiateCapabilities(source, gateway, {
    now: NOW, payloadBytes: 100, fromProtocol: 'HTTP', toProtocol: 'MQTT',
    privatePayload: true, maxTrustTier: 2, requireVerifiedEvidence: true,
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.lossless, true);
  assert.equal(ok.evidenceClass, 'VERIFIED_LIVE');

  const lowTrust = negotiateCapabilities(source, gateway, {
    now: NOW, payloadBytes: 100, fromProtocol: 'HTTP', toProtocol: 'MQTT', maxTrustTier: 1,
  });
  assert.equal(lowTrust.ok, false);
  assert.equal(lowTrust.reason, CAPABILITY_REASONS.INSUFFICIENT_TRUST);

  const tooBig = negotiateCapabilities(source, gateway, {
    now: NOW, payloadBytes: 999_999, fromProtocol: 'HTTP', toProtocol: 'MQTT',
  });
  assert.equal(tooBig.ok, false);
  assert.equal(tooBig.reason, CAPABILITY_REASONS.PAYLOAD_TOO_LARGE);

  const simulatedGateway = createCapabilityDescriptor(descriptor({
    nodeId: 'fake', interfaces: [iface({ id: 'in-http', protocol: 'HTTP', direction: 'IN', evidence: simulated() }), iface({ id: 'out-mqtt', protocol: 'MQTT', direction: 'OUT', evidence: simulated() })],
    transformations: [{ id: 'h2m', from: 'HTTP', to: 'MQTT', lossless: true, evidence: simulated() }],
  }));
  const fake = negotiateCapabilities(source, simulatedGateway, {
    now: NOW, payloadBytes: 100, fromProtocol: 'HTTP', toProtocol: 'MQTT',
  });
  assert.equal(fake.ok, false);
  assert.equal(fake.reason, CAPABILITY_REASONS.EVIDENCE_NOT_ADVERTISABLE);
});

test('capability: vista de operador sin inventar disponibilidad', () => {
  const gw = createCapabilityDescriptor(descriptor({
    label: 'Pasarela de barrio',
    interfaces: [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' }), iface({ id: 'out', protocol: 'MQTT', direction: 'OUT' })],
    transformations: [{ id: 'h2m', from: 'HTTP', to: 'MQTT', lossless: true, evidence: live() }],
  }));
  const view = describeCapability(gw, { now: NOW });
  assert.equal(view.nodeId, 'gw-a');
  assert.deepEqual(view.ingressProtocols, ['HTTP']);
  assert.deepEqual(view.egressProtocols, ['MQTT']);
  assert.equal(view.advertisable, true);
  assert.equal(view.evidenceClass, 'VERIFIED_LIVE');
});
