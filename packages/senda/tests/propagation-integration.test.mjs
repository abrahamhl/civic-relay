import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createEvent } from '../src/event-fabric.mjs';
import { createCapabilityDescriptor } from '../src/capability-model.mjs';
import { createCapabilityRegistry } from '../src/gateway-fabric.mjs';
import { createConnectivityGraph, createLink } from '../src/connectivity-graph.mjs';
import { probeEvidence } from '../src/evidence-model.mjs';
import { createInformationObject } from '../src/information-object.mjs';
import { parseCapXml } from '../src/cap-message.mjs';
import { createMemoryAdapter, createPropagationAdapterRegistry } from '../src/propagation-runtime.mjs';
import { createCapabilityAdvertisement, createFederatedDiscoveryRegistry } from '../src/propagation-discovery.mjs';
import { createDurablePropagationRuntime, createFileJournalStore } from '../src/propagation-durable-queue.mjs';
import {
  anomalySignalsFromExecution,
  assessPropagationEvidence,
  buildOperatorSnapshot,
  capabilityFromDeviceAssist,
  correlateRuntimeAnomalies,
  informationObjectFromEvent,
  sendaBundleDescriptor,
  toSendaBundlePayload,
} from '../src/propagation-integration.mjs';

const NOW = 1_764_750_000_000;

async function eventFor() {
  return await createEvent({
    type: 'FLOOD_WARNING',
    eventClass: 'RAW_OBSERVATION',
    originSubsystem: 'HYDRO_SENSORS',
    source: { id: 'hydro-4', kind: 'SENSOR', reliability: 'B', credibility: 2 },
    observedAtMs: NOW - 500,
    receivedAtMs: NOW - 400,
    geography: { lat: 39.47, lon: -0.376 },
    confidence: 0.8,
    confidenceBasis: 'sensor calibrado; no sustituye corroboración',
    provenance: ['hydro-4'],
    integrity: { algorithm: 'SHA-256' },
    expiresAtMs: NOW + 3_600_000,
    classification: 'PUBLIC',
    payload: { summary: 'Nivel del barranco en ascenso', severity: 'Extreme', reading: 2.4 },
    status: 'RAW',
  });
}

function probed() {
  return probeEvidence({
    observedAt: NOW - 1000, producer: { id: 'probe', kind: 'ADAPTER' }, source: 'probe',
    method: 'ACTIVE_PROBE', peerIdentityVerified: true, linkConnected: true, result: { ok: true }, confidence: 0.9,
  });
}
function iface(o) {
  return { id: 'i', protocol: 'HTTP', direction: 'BIDIRECTIONAL', maxPayloadBytes: 65536, latencyMs: 1, energyJ: 0, costEUR: 0, availability: 'AVAILABLE', encryptionAllowed: true, ...o };
}
function node(nodeId, interfaces, over = {}) {
  return { nodeId, nodeClass: 'EXTERNAL_GATEWAY', platform: { os: 'Linux', runtime: 'Node.js' }, interfaces, availability: 'AVAILABLE', trustTier: 2, ...over };
}
function link(id, fromNodeId, toNodeId, over = {}) {
  return createLink({ id, fromNodeId, toNodeId, protocol: 'HTTP', transportType: 'IN_PROCESS', direction: 'UNIDIRECTIONAL', latencyMs: 10, energyJ: 0.1, costEUR: 0, evidence: probed(), ...over });
}
function objectFor(destinationId = 'target') {
  return createInformationObject({
    semanticType: 'FLOOD_WARNING',
    source: { id: 'hydro-4', kind: 'SENSOR' },
    destination: { id: destinationId },
    createdAtMs: NOW,
    expiresAtMs: NOW + 3_600_000,
    priority: 'URGENT',
    classification: 'PUBLIC',
    payload: { type: 'json', value: { headline: 'Riada', severity: 'Severe', certainty: 'Likely', geography: { lat: 39.47, lon: -0.376 } } },
    routing: { targetProtocol: 'HTTP' },
  });
}

test('integración: Event Fabric → InformationObject conserva integridad, confianza y procedencia', async () => {
  const event = await eventFor();
  const object = informationObjectFromEvent(event, { destination: { id: 'civil-protection' } });
  assert.equal(object.semanticType, 'FLOOD_WARNING');
  assert.equal(object.priority, 'SOS');
  assert.equal(object.classification, 'PUBLIC');
  assert.equal(object.payload.value.eventId, event.eventId);
  assert.equal(object.provenance[0].kind, 'EVENT');
  assert.equal(object.provenance[0].eventId, event.eventId);
  assert.equal(object.provenance[0].integrityVerified, true);
  assert.equal(object.destination.id, 'civil-protection');
});

test('integración: InformationObject → SendaBundle (CAP) y vuelta a objeto', async () => {
  const descriptor = await sendaBundleDescriptor(objectFor());
  assert.equal(descriptor.bundleTypeName, 'CAP_ALERT_FULL');
  assert.match(descriptor.capSha256Hex, /^[a-f0-9]{64}$/);
  assert.match(descriptor.capXml, /urn:oasis:names:tc:emergency:cap:1\.2/);
  const parsed = parseCapXml(descriptor.capXml);
  assert.equal(parsed.identifier, objectFor().id);
  await assert.rejects(() => toSendaBundlePayload(objectFor()), /CAP_COMPRESSION_REQUIRED/);
});

test('integración: Trust & Evidence Engine evalúa evidencia de propagación', async () => {
  const evidence = probed();
  const result = await assessPropagationEvidence(evidence, { nowMs: NOW });
  assert.equal(result.event.type, 'PROPAGATION_EVIDENCE');
  assert.equal(result.assessment.integrity.status, 'VERIFIED');
  assert.equal(result.assessment.integrity.algorithm, 'SHA-256');
  assert.match(result.assessment.operatorSummary, /Integridad VERIFIED/);
});

test('integración: Anomaly Intelligence recibe fallos de ejecución y los correlaciona', async () => {
  const execution = {
    failures: [{ reason: 'TIMEOUT', adapterId: 'http', linkId: 'l1' }, { reason: 'DELIVERY_UNCONFIRMED', adapterId: 'mqtt', linkId: 'l2' }],
    receipts: [{ status: 'DELIVERED', delivered: false, adapterId: 'mqtt', linkId: 'l2', id: 'r1', objectId: 'o1' }],
  };
  const signals = anomalySignalsFromExecution(execution, { atMs: NOW });
  assert.ok(signals.some((s) => s.kind === 'FEED_UNAVAILABLE'));
  assert.ok(signals.some((s) => s.kind === 'DELIVERY_ACK_INVALID'));
  const correlated = await correlateRuntimeAnomalies(execution, {
    nowMs: NOW,
    observations: [{ sourceId: 'hydro-4', incidentId: 'flood-1', status: 'FLOODING', confidence: 0.7 }],
  });
  assert.equal(correlated.anomalyEvents.length, signals.length);
  assert.ok(correlated.correlation);
});

test('integración: Device Assist no declara capacidades remotas en compilación pública', () => {
  const cap = capabilityFromDeviceAssist({ deviceId: 'phone-1', platform: 'Android', actions: ['QUEUE_OFFLINE_STATUS_PING'] });
  assert.equal(cap.deployable, false);
  assert.equal(cap.publicAssistEnabled, false);
  assert.equal(cap.descriptor.nodeId, 'phone-1');
  assert.equal(cap.services[0].classification, 'DISABLED_PUBLIC_BUILD');
  assert.match(cap.limitations[0], /Compilación pública/);
});

test('integración: Operator snapshot usa datos reales del runtime durable y del descubrimiento', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'senda-uf03-integration-'));
  try {
    const store = createFileJournalStore(join(dir, 'queue.ndjson'));
    const origin = node('phone', [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
    const target = node('target', [iface({ id: 'in', protocol: 'HTTP', direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
    const registry = createCapabilityRegistry([origin, target]);
    const graph = createConnectivityGraph([link('p-t', 'phone', 'target')]);
    const durable = createDurablePropagationRuntime({
      store, registry, connectivity: graph,
      adapters: createPropagationAdapterRegistry([createMemoryAdapter()]),
      now: () => NOW,
    });
    const object = objectFor('target');
    durable.enqueue(object, { targetId: 'target', originId: 'phone' });
    const run = await durable.processNext();
    assert.equal(run.status, 'DELIVERED');

    const discovery = createFederatedDiscoveryRegistry({ now: () => NOW });
    const descriptor = createCapabilityDescriptor({
      nodeId: 'gw-remote', nodeClass: 'EXTERNAL_GATEWAY',
      platform: { os: 'Linux', runtime: 'Node.js' },
      interfaces: [iface({ id: 'out', protocol: 'HTTP', direction: 'OUT' })],
      availability: 'AVAILABLE', trustTier: 2,
    });
    discovery.ingest(createCapabilityAdvertisement(descriptor, {
      domain: 'relief-domain-A', ttlMs: 60_000, issuedAtMs: NOW,
      endpoints: [{ transport: 'HTTP_JSON', address: 'http://127.0.0.1:8080/senda' }],
    }));

    const snapshot = buildOperatorSnapshot({ durable, discovery, anomalies: { flags: [] }, now: NOW });
    assert.equal(snapshot.basis, 'RUNTIME_WITH_DURABLE_STATE');
    assert.equal(snapshot.runtime.durability.distributedReplication, false);
    assert.equal(snapshot.health.delivered, 1);
    assert.deepEqual(snapshot.discovery.domains, ['relief-domain-A']);
    assert.equal(snapshot.discovery.advertisements.length, 1);
    assert.ok(snapshot.limitations.some((l) => /no es una vista distribuida global/.test(l)));
    store.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
