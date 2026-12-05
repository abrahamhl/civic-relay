import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  LINK_POLICIES,
  createConnectivityGraph,
  createLink,
  describeLink,
  effectiveLinkState,
  linkReachability,
} from '../src/connectivity-graph.mjs';
import {
  declaredEvidence,
  observedEvidence,
  probeEvidence,
  simulationEvidence,
  transferEvidence,
} from '../src/evidence-model.mjs';

const NOW = 1_764_750_000_000;
const sim = () => simulationEvidence({ observedAt: NOW - 1000, source: 'scenario' });
const declared = () => declaredEvidence({ observedAt: NOW - 1000, producer: { id: 'operator', kind: 'OPERATOR' }, source: 'operator' });
const observed = () => observedEvidence({ observedAt: NOW - 1000, producer: { id: 'sensor', kind: 'ADAPTER' }, source: 'sensor', method: 'PASSIVE_SCAN', confidence: 0.8 });
const probed = (ok = true) => probeEvidence({
  observedAt: NOW - 1000, producer: { id: 'probe-adapter', kind: 'ADAPTER' }, source: 'probe-adapter',
  method: 'ACTIVE_PROBE', peerIdentityVerified: ok, linkConnected: ok, result: { ok }, confidence: 0.9,
});
const transferred = () => transferEvidence({
  observedAt: NOW - 1000, producer: { id: 'transfer-adapter', kind: 'ADAPTER' }, source: 'transfer-adapter',
  method: 'HTTP_POST', result: { ok: true }, confidence: 0.95,
});

function link(evidence, overrides = {}) {
  return createLink({
    id: 'l1', fromNodeId: 'a', toNodeId: 'b', protocol: 'HTTP', transportType: 'HTTP_JSON',
    direction: 'UNIDIRECTIONAL', latencyMs: 20, energyJ: 0.1, costEUR: 0, evidence,
    ...overrides,
  });
}

test('connectivity: simulado no es real aunque exista compatibilidad', () => {
  const l = link(sim());
  assert.equal(l.state, 'SIMULATED');
  assert.equal(linkReachability(l, { now: NOW, ...LINK_POLICIES.PLANNING }).reachable, false);
  const allowed = linkReachability(l, { now: NOW, ...LINK_POLICIES.SIMULATION });
  assert.equal(allowed.reachable, true);
  assert.equal(allowed.basis, 'SIMULATION');
  assert.equal(allowed.real, false);
});

test('connectivity: declarado y descubierto no son observación', () => {
  const l = link(declared());
  assert.equal(l.state, 'DECLARED');
  assert.equal(linkReachability(l, { now: NOW, ...LINK_POLICIES.PLANNING }).reachable, false);
  assert.equal(linkReachability(l, { now: NOW, ...LINK_POLICIES.SIMULATION }).reachable, true);
  assert.equal(linkReachability(l, { now: NOW, ...LINK_POLICIES.SIMULATION }).real, false);
});

test('connectivity: observado, probado y transferido tienen bases distintas', () => {
  const o = link(observed());
  assert.equal(o.state, 'OBSERVED');
  const or = linkReachability(o, { now: NOW, ...LINK_POLICIES.PLANNING });
  assert.equal(or.reachable, true);
  assert.equal(or.basis, 'OBSERVED');
  assert.equal(linkReachability(o, { now: NOW, ...LINK_POLICIES.EXECUTABLE }).reachable, false);

  const p = link(probed());
  assert.equal(p.state, 'PROBED');
  const pr = linkReachability(p, { now: NOW, ...LINK_POLICIES.EXECUTABLE });
  assert.equal(pr.reachable, true);
  assert.equal(pr.basis, 'PROBED');
  assert.equal(pr.real, true);

  const t = link(transferred());
  assert.equal(t.state, 'CONNECTED');
  const tr = linkReachability(t, { now: NOW, ...LINK_POLICIES.EXECUTABLE });
  assert.equal(tr.reachable, true);
  assert.equal(tr.basis, 'MEASURED');
  assert.equal(tr.real, true);
  assert.equal(tr.transferred, true);
});

test('connectivity: no se puede promocionar un estado por encima de su evidencia', () => {
  assert.throws(() => link(declared(), { state: 'CONNECTED' }), /CONNECTED requiere/);
  assert.throws(() => link(transferred(), { state: 'SIMULATED' }), /SIMULATED requiere/);
  assert.throws(() => link(transferred(), { state: 'EXPIRED' }), /EXPIRED/);
});

test('connectivity: caducidad y ventana de disponibilidad', () => {
  const expired = link(transferred(), { expiresAt: NOW - 1 });
  assert.equal(effectiveLinkState(expired, NOW).state, 'EXPIRED');
  assert.equal(linkReachability(expired, { now: NOW, ...LINK_POLICIES.EXECUTABLE }).reachable, false);

  const window = link(transferred(), { availabilityWindow: { from: NOW + 1000, to: NOW + 2000 } });
  assert.equal(effectiveLinkState(window, NOW).state, 'UNAVAILABLE');
  assert.equal(linkReachability(window, { now: NOW, ...LINK_POLICIES.EXECUTABLE }).reachable, false);
});

test('connectivity: grafo, consultas y snapshot de operador', () => {
  const g = createConnectivityGraph([
    link(transferred(), { id: 'ab', fromNodeId: 'a', toNodeId: 'b' }),
    link(observed(), { id: 'bc', fromNodeId: 'b', toNodeId: 'c' }),
    link(sim(), { id: 'ac', fromNodeId: 'a', toNodeId: 'c' }),
  ]);
  assert.equal(g.size(), 3);
  assert.equal(g.outgoing('a', { now: NOW, ...LINK_POLICIES.PLANNING }).filter((x) => x.reachability.reachable).length, 1);
  assert.equal(g.between('a', 'c', { protocol: 'HTTP', policy: { now: NOW, ...LINK_POLICIES.PLANNING } })[0].reachability.reachable, false);
  const snap = g.snapshot(NOW);
  assert.equal(snap.links.length, 3);
  assert.equal(snap.counts.CONNECTED, 1);
  assert.equal(snap.counts.OBSERVED, 1);
  assert.equal(snap.counts.SIMULATED, 1);
  const d = describeLink(g.get('ac'), NOW);
  assert.equal(d.state, 'SIMULATED');
  assert.equal(d.real, false);
  assert.equal(d.provenanceLabel, 'Simulación declarada');
});
