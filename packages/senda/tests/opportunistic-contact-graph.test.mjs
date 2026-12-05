import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  createContact,
  createContactGraph,
  earliestContactArrival,
  validateContact,
} from '../src/opportunistic-contact-graph.mjs';

const NOW = 1_764_750_000_000;
const live = () => ({ kind: 'LIVE_PROBE', observedAt: NOW - 1000, probeVerified: true, verification: { peerIdentityVerified: true, linkConnected: true } });

function contact(id, fromNodeId, toNodeId, startMs, endMs, over = {}) {
  return createContact({
    id, fromNodeId, toNodeId, startMs, endMs, latencyMs: 100,
    capacityBytes: 10_000, energyJ: 1, costEUR: 0.01, failureDomain: 'VEHICLE_MULE',
    transport: 'VEHICLE', evidence: live(), ...over,
  });
}

test('contactos: llegada más temprana con espera store-carry-forward', () => {
  const graph = createContactGraph([
    contact('a-mule', 'A', 'MULE', NOW + 1000, NOW + 2000),
    contact('mule-b', 'MULE', 'B', NOW + 5000, NOW + 6000),
    contact('a-b-direct', 'A', 'B', NOW + 4000, NOW + 5000, { latencyMs: 4000 }),
  ], { now: () => NOW });
  const plan = earliestContactArrival({ graph, originId: 'A', targetId: 'B', departAtMs: NOW, now: NOW });
  assert.equal(plan.feasible, true);
  assert.deepEqual(plan.contacts.map((c) => c.id), ['a-mule', 'mule-b']);
  assert.equal(plan.arrivalMs, NOW + 5100);
  assert.equal(plan.totalLatencyMs, 200);
  assert.ok(plan.waitingMs > 4000);
  assert.equal(plan.basis, 'MEASURED');
});

test('contactos: sin camino temporal, plazo insuperable y capacidad insuficiente', () => {
  const graph = createContactGraph([
    contact('a-mule', 'A', 'MULE', NOW + 1000, NOW + 2000, { capacityBytes: 512 }),
    contact('mule-b', 'MULE', 'B', NOW + 5000, NOW + 6000),
  ], { now: () => NOW });
  assert.equal(earliestContactArrival({ graph, originId: 'A', targetId: 'B', departAtMs: NOW, now: NOW }).feasible, true);
  const deadline = earliestContactArrival({ graph, originId: 'A', targetId: 'B', departAtMs: NOW, deadlineMs: NOW + 2000, now: NOW });
  assert.equal(deadline.feasible, false);
  assert.equal(deadline.reason, 'NO_TEMPORAL_PATH');
  const capacity = earliestContactArrival({ graph, originId: 'A', targetId: 'B', departAtMs: NOW, capacityBytes: 1024, now: NOW });
  assert.equal(capacity.feasible, false);
  const missing = earliestContactArrival({ graph, originId: 'A', targetId: 'Z', departAtMs: NOW, now: NOW });
  assert.equal(missing.feasible, false);
});

test('contactos: ventanas cerradas no se reutilizan y el grafo no inventa contactos', () => {
  const graph = createContactGraph([
    contact('old', 'A', 'B', NOW - 10_000, NOW - 5_000),
  ], { now: () => NOW });
  const plan = earliestContactArrival({ graph, originId: 'A', targetId: 'B', departAtMs: NOW, now: NOW });
  assert.equal(plan.feasible, false);
  assert.equal(graph.contactsAt(NOW).length, 0);
  assert.equal(graph.snapshot(NOW).contacts[0].activeNow, false);
});

test('contactos: validación estricta de ventanas y costes', () => {
  assert.equal(validateContact({ id: 'x', fromNodeId: 'A', toNodeId: 'B', startMs: NOW, endMs: NOW, latencyMs: 1, energyJ: 0, costEUR: 0 }).ok, false);
  assert.throws(() => createContact({ id: 'x', fromNodeId: 'A', toNodeId: 'B', startMs: NOW, endMs: NOW, latencyMs: -1, energyJ: 0, costEUR: 0 }), /endMs|latencyMs/);
});

test('contactos: determinista ante empates', () => {
  const graph = createContactGraph([
    contact('c2', 'A', 'B', NOW, NOW + 1000, { latencyMs: 100 }),
    contact('c1', 'A', 'B', NOW, NOW + 1000, { latencyMs: 100 }),
  ], { now: () => NOW });
  const a = earliestContactArrival({ graph, originId: 'A', targetId: 'B', departAtMs: NOW, now: NOW });
  const b = earliestContactArrival({ graph, originId: 'A', targetId: 'B', departAtMs: NOW, now: NOW });
  assert.deepEqual(a.contacts, b.contacts);
  assert.equal(a.contacts[0].id, 'c1');
});
