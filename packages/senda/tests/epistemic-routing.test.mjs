import test from 'node:test';
import assert from 'node:assert/strict';
import { gateContactsByEvidence, planEpistemicRoute, compareEpistemicGate } from '../src/epistemic-routing.mjs';

const NOW = 1_700_000_000_000;
const liveEvidence = (ageMs = 1000) => ({
  kind: 'LIVE_PROBE', observedAt: NOW - ageMs, probeVerified: true,
  verification: { peerIdentityVerified: true, linkConnected: true },
});
const observedEvidence = (ageMs = 60 * 1000) => ({ kind: 'OBSERVED', observedAt: NOW - ageMs });
const simEvidence = { kind: 'SIMULATION', observedAt: NOW };
const c = (id, from, to, start, end, evidence, confidence = 1) => ({ id, from, to, start, end, channel: 'BLE', evidence, confidence });

function scenario() {
  return [
    c('m1', 'S', 'A', 0, 40, simEvidence),
    c('m2', 'A', 'T', 100, 140, simEvidence),
    c('r1', 'S', 'B', 60, 100, observedEvidence()),
    c('r2', 'B', 'T', 200, 240, observedEvidence()),
  ];
}

test('la puerta separa contactos simulados de observados y no promociona el modelo', () => {
  const gate = gateContactsByEvidence(scenario(), { now: NOW });
  assert.deepEqual(gate.allowed.map((x) => x.id), ['r1', 'r2']);
  assert.deepEqual(gate.blocked.map((x) => x.id), ['m1', 'm2']);
  assert.equal(gate.blocked[0].routeClass, 'SIMULATED_MODEL');
});

test('CGR puro elige la ruta simulada más rápida; la puerta epistémica elige la observada', () => {
  const out = compareEpistemicGate({ contacts: scenario(), source: 'S', dest: 'T', t0: 0, now: NOW });
  assert.equal(out.classification, 'EVIDENCE_REJECTS_FASTER_MODEL_ROUTE');
  assert.equal(out.ungatedRoute, 'S>A>T');
  assert.equal(out.gatedRoute, 'S>B>T');
  assert.ok(out.gated.eta > out.ungated.eta, 'la ruta real es más lenta: se declara, no se esconde');
  assert.equal(out.modelIsNotConnectivity, true);
  assert.equal(out.pathClass.id, 'OBSERVED_RECENT');
});

test('si TODO es simulado, el baseline CGR y el de confianza dan ruta, la puerta dice que no', () => {
  const allSim = [c('s1', 'S', 'A', 0, 40, simEvidence), c('s2', 'A', 'T', 100, 140, simEvidence)];
  const out = compareEpistemicGate({ contacts: allSim, source: 'S', dest: 'T', t0: 0, now: NOW });
  assert.equal(out.classification, 'MODEL_ROUTE_NOT_ADVERTISABLE');
  assert.notEqual(out.ungated, null);
  assert.notEqual(out.confidenceGated, null);
  assert.equal(out.confidenceBaselineCanBeFooled, true);
  assert.equal(out.gated, null);
  assert.equal(out.modelIsNotConnectivity, true);
});

test('con evidencia viva en todos los saltos, modelo y evidencia coinciden', () => {
  const allLive = [
    c('l1', 'S', 'A', 0, 40, liveEvidence()),
    c('l2', 'A', 'T', 100, 140, liveEvidence()),
  ];
  const out = compareEpistemicGate({ contacts: allLive, source: 'S', dest: 'T', t0: 0, now: NOW });
  assert.equal(out.classification, 'MODEL_AND_EVIDENCE_AGREE');
  assert.equal(out.ungatedRoute, out.gatedRoute);
  assert.equal(out.gated.confidence, 1);
  assert.equal(out.pathClass.id, 'VERIFIED_LIVE');
  assert.equal(out.modelIsNotConnectivity, false);
});

test('un solo salto caducado invalida la ruta anunciable', () => {
  const stale = [
    c('l1', 'S', 'A', 0, 40, liveEvidence()),
    c('l2', 'A', 'T', 100, 140, observedEvidence(2 * 60 * 60 * 1000)),
  ];
  const plan = planEpistemicRoute({ contacts: stale, source: 'S', dest: 'T', t0: 0, now: NOW });
  assert.equal(plan.status, 'NO_ADVERTISABLE_ROUTE');
  assert.equal(plan.gate.blocked.length, 1);
  assert.equal(plan.gate.blocked[0].routeClass, 'OBSERVED_STALE');
});
