import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROUTE_CLASSES, classifyRoute, classifyPath, canAdvertise, filterAdvertisableRoutes,
} from '../src/route-class.mjs';
import {
  createExtendedRecord, transitionExtended, checkExtendedInvariants,
} from '../src/delivery-state.mjs';
import { createTransportAdapter, selectAdapters, probeAvailability } from '../src/cla.mjs';

const NOW = 1_700_000_000_000;
const KNOWN = new Set(Object.keys(ROUTE_CLASSES));

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomValue(r, depth = 0) {
  const x = r();
  if (depth > 2) return x < 0.5 ? r() * 1e12 : 'x';
  if (x < 0.12) return null;
  if (x < 0.2) return [];
  if (x < 0.45) return Math.floor(r() * 1e6) - 5e5;
  if (x < 0.6) return ['LIVE_PROBE', 'OBSERVED', 'SIMULATION', 'DECLARED', 'CONTACT'][Math.floor(r() * 5)];
  if (x < 0.7) return { observedAt: NOW - Math.floor(r() * 1e8) };
  if (x < 0.8) return { kind: 'LIVE_PROBE', observedAt: NOW, probeVerified: r() < 0.5, verification: { peerIdentityVerified: r() < 0.5, linkConnected: r() < 0.5 } };
  return { a: randomValue(r, depth + 1), b: randomValue(r, depth + 1), n: Math.floor(r() * 10) };
}

test('fuzz: classifyRoute no lanza y siempre devuelve una clase conocida', () => {
  const r = rng(20261202);
  for (let i = 0; i < 1000; i++) {
    const v = randomValue(r);
    const c = classifyRoute(v, NOW);
    assert.equal(KNOWN.has(c.id), true, JSON.stringify(v));
    assert.equal(typeof c.advertisable, 'boolean');
    assert.equal(canAdvertise(c), c.advertisable && ROUTE_CLASSES[c.id].advertisable);
  }
});

test('fuzz: classifyPath con arreglos arbitrarios no lanza y no promete más que su peor salto', () => {
  const r = rng(7);
  for (let i = 0; i < 500; i++) {
    const arr = Array.from({ length: Math.floor(r() * 6) }, () => randomValue(r));
    const p = classifyPath(arr, NOW);
    assert.equal(KNOWN.has(p.id), true);
    if (p.hops?.length) {
      for (const h of p.hops) assert.ok(h.rank >= p.rank);
      assert.equal(p.advertisable, p.hops.every((h) => h.advertisable));
    }
  }
});

test('fuzz: checkExtendedInvariants no lanza con registros corruptos', () => {
  const r = rng(99);
  for (let i = 0; i < 500; i++) {
    const junk = randomValue(r);
    const report = checkExtendedInvariants(junk);
    assert.equal(typeof report.ok, 'boolean');
    assert.ok(Array.isArray(report.violations));
  }
});

test('transitionExtended rechaza eventos/ids inválidos sin mutar el registro', () => {
  const rec = createExtendedRecord({ messageId: 'm', now: NOW });
  assert.throws(() => transitionExtended(rec, 'NO_EXISTE', { now: NOW + 1 }), /evento extendido desconocido/);
  assert.throws(() => transitionExtended(rec, 'PATH_FOUND', { now: NOW + 1, pathFeasible: true, eventId: '' }), /eventId/);
  const bad = transitionExtended(rec, 'PATH_FOUND', { now: NOW + 1, pathFeasible: false });
  assert.equal(bad.ok, false);
  assert.equal(bad.record, rec);
  assert.equal(rec.history.length, 1);
});

test('CLA: mensajes inválidos y candidatos rotos fallan cerrado', async () => {
  for (const bytes of [0, -1, NaN, Infinity]) {
    assert.throws(() => selectAdapters({ bytes }, {}, []), /BAD_MESSAGE_SIZE/);
  }
  const a = createTransportAdapter({
    id: 'x', capabilities: { maxPayloadBytes: 10, mtuBytes: 10, rateBps: 1, latencyMs: 1, energy: 0, supported: true, availability: 'UNVERIFIED', epistemicClass: 'UNVERIFIED' },
    probe: async () => ({ available: 'sí' }),
  });
  const p = await a.probe();
  assert.equal(p.available, false);
  assert.equal(p.reason, 'PROBE_RESULT_MALFORMED');
  const sel = selectAdapters({ bytes: 5 }, {}, [{ adapter: { id: 'broken' }, probe: { available: true } }]);
  assert.deepEqual(sel.selected, []);
  assert.equal(sel.rejected[0].reason, 'BAD_ADAPTER');
  const filtered = filterAdvertisableRoutes([null, [], {}, { id: 'NOPE' }], NOW);
  assert.deepEqual(filtered, []);
  const probed = await probeAvailability([null, a], { now: NOW });
  assert.equal(probed[0].reason, 'BAD_ADAPTER');
});
