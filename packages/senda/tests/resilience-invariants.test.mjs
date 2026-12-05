import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createInformationObject } from '../src/information-object.mjs';
import { createDurablePropagationQueue, createFileJournalStore } from '../src/propagation-durable-queue.mjs';
import { createFederationDomain } from '../src/cross-domain-federation.mjs';
import { createContact, createContactGraph, earliestContactArrival } from '../src/opportunistic-contact-graph.mjs';
import {
  auditContactPlan,
  auditDurableSystem,
  auditFederationEnvelopes,
} from '../src/resilience-invariants.mjs';

const NOW = 1_764_750_000_000;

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
    routing: {},
    ...over,
  });
}
const receiptFor = (object, id = 'r1') => ({ id, objectId: object.id, status: 'DELIVERED', delivered: true, at: NOW });

function setup(clock = { now: NOW }) {
  const dir = mkdtempSync(join(tmpdir(), 'senda-uf05-'));
  const file = join(dir, 'queue.ndjson');
  let store = createFileJournalStore(file);
  let queue = createDurablePropagationQueue({ store, now: () => clock.now });
  return {
    dir, file,
    get store() { return store; },
    get queue() { return queue; },
    reopen() { store.close(); store = createFileJournalStore(file); queue = createDurablePropagationQueue({ store, now: () => clock.now }); },
    cleanup() { try { store.close(); } catch { /* noop */ } rmSync(dir, { recursive: true, force: true }); },
  };
}

test('invariantes: sistema sano con entrega y recibo coherente', () => {
  const s = setup();
  try {
    const object = objectFor();
    const { key } = s.queue.enqueue(object, { targetId: 'target', originId: 'phone' });
    s.queue.markSegment(key, { linkId: 'l', toNodeId: 'target', protocol: 'HTTP' }, { id: 'seg-1', delivered: false });
    s.queue.markDelivered(key, receiptFor(object));
    const audit = auditDurableSystem({ store: s.store, queue: s.queue, now: NOW });
    assert.equal(audit.ok, true, JSON.stringify(audit.violations));
    assert.equal(audit.items, 1);
    assert.equal(audit.receipts, 2);
  } finally { s.cleanup(); }
});

test('invariantes: TTL se aplica y EXPIRED no revive', () => {
  const clock = { now: NOW };
  const s = setup(clock);
  try {
    const object = objectFor({ expiresAtMs: NOW + 1000 });
    const { key } = s.queue.enqueue(object, { targetId: 'target', originId: 'phone' });
    clock.now = NOW + 5000;
    const before = auditDurableSystem({ store: s.store, queue: s.queue, now: clock.now });
    assert.equal(before.ok, false);
    assert.ok(before.violations.some((v) => v.invariant === 'TTL_ENFORCED'));
    s.queue.expire(clock.now);
    const after = auditDurableSystem({ store: s.store, queue: s.queue, now: clock.now });
    assert.equal(after.ok, true, JSON.stringify(after.violations));
    assert.throws(() => s.queue.markDelivered(key, receiptFor(object)), /ITEM_EXPIRED/);
  } finally { s.cleanup(); }
});

test('invariantes: DELIVERED es terminal y solo admite recibos adicionales', () => {
  const s = setup();
  try {
    const object = objectFor();
    const { key } = s.queue.enqueue(object, { targetId: 'target', originId: 'phone' });
    s.queue.markDelivered(key, receiptFor(object, 'r1'));
    assert.throws(() => s.queue.checkpoint(key, { currentNodeId: 'x' }), /ITEM_DELIVERED/);
    assert.throws(() => s.queue.markSegment(key, { linkId: 'x' }), /ITEM_DELIVERED/);
    const before = s.queue.receipts().length;
    s.queue.markDelivered(key, receiptFor(object, 'r1'));
    assert.equal(s.queue.receipts().length, before);
    s.queue.markDelivered(key, { ...receiptFor(object, 'dtn-1'), authority: 'DTN_VERIFIED_RECEIPT' });
    assert.equal(s.queue.get(key).status, 'DELIVERED');
    assert.equal(s.queue.receipts().length, before + 1);
    assert.equal(auditDurableSystem({ store: s.store, queue: s.queue, now: NOW }).ok, true);
  } finally { s.cleanup(); }
});

test('invariantes: recibo de otro objeto y transición falsa se detectan', () => {
  const s = setup();
  try {
    const object = objectFor();
    const other = objectFor({ createdAtMs: NOW + 1 });
    const { key } = s.queue.enqueue(object, { targetId: 'target', originId: 'phone' });
    assert.throws(() => s.queue.markDelivered(key, receiptFor(other)), /RECEIPT_OBJECT_MISMATCH/);
    // Manipulación a nivel de journal con hash válido (append legítimo de un recibo ajeno).
    s.store.append({ type: 'RECEIPT', key, data: { receipt: receiptFor(other, 'forged-1') }, atMs: NOW });
    s.reopen();
    const audit = auditDurableSystem({ store: s.store, queue: s.queue, now: NOW });
    assert.equal(audit.ok, false);
    assert.ok(audit.violations.some((v) => v.invariant === 'RECEIPT_COHERENCE'));
  } finally { s.cleanup(); }
});

test('invariantes: corrupción física del journal se reporta como fallo de integridad', () => {
  const s = setup();
  try {
    const object = objectFor();
    s.queue.enqueue(object, { targetId: 'target', originId: 'phone' });
    s.store.close();
    const original = readFileSync(s.file, 'utf8');
    writeFileSync(s.file, original.replace('"ENQUEUE"', '"DELIVERED"'));
    const broken = createFileJournalStore(s.file);
    const audit = auditDurableSystem({ store: broken, queue: s.queue, now: NOW });
    assert.equal(audit.ok, false);
    assert.ok(audit.violations.some((v) => v.invariant === 'JOURNAL_INTEGRITY'));
    broken.close();
  } finally { s.cleanup(); }
});

test('invariantes: federación exige frescura, tipo y no auto-origen', () => {
  const domain = createFederationDomain({ domainId: 'A', nodeId: 'a', now: () => NOW });
  const env = domain.publishAvailability({ subject: 'window', fromMs: NOW + 1, toMs: NOW + 1000, ttlMs: 1000, at: NOW });
  assert.equal(auditFederationEnvelopes([env], { now: NOW }).ok, true);
  const stale = auditFederationEnvelopes([env], { now: NOW + 5000 });
  assert.equal(stale.ok, false);
  assert.ok(stale.violations.some((v) => v.reason === 'EXPIRED'));
  const self = auditFederationEnvelopes([env], { now: NOW, expectedDomainId: 'A' });
  assert.equal(self.ok, false);
  assert.ok(self.violations.some((v) => v.reason === 'SELF_ORIGIN_INGESTED'));
});

test('invariantes: plan temporal coherente y manipulación de llegada detectada', () => {
  const evidence = { kind: 'LIVE_PROBE', observedAt: NOW - 1000, probeVerified: true, verification: { peerIdentityVerified: true, linkConnected: true } };
  const graph = createContactGraph([
    createContact({ id: 'a-m', fromNodeId: 'A', toNodeId: 'M', startMs: NOW, endMs: NOW + 1000, latencyMs: 100, capacityBytes: 1000, energyJ: 0, costEUR: 0, evidence }),
    createContact({ id: 'm-b', fromNodeId: 'M', toNodeId: 'B', startMs: NOW + 2000, endMs: NOW + 3000, latencyMs: 100, capacityBytes: 1000, energyJ: 0, costEUR: 0, evidence }),
  ], { now: () => NOW });
  const plan = earliestContactArrival({ graph, originId: 'A', targetId: 'B', departAtMs: NOW, now: NOW });
  assert.equal(auditContactPlan(plan, { now: NOW }).ok, true);
  const forged = { ...plan, arrivalMs: plan.arrivalMs - 50 };
  const audit = auditContactPlan(forged, { now: NOW });
  assert.equal(audit.ok, false);
  assert.ok(audit.violations.some((v) => v.reason === 'ARRIVAL_MISMATCH'));
});
