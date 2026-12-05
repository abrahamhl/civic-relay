import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createConnectivityGraph, createLink } from '../src/connectivity-graph.mjs';
import { probeEvidence } from '../src/evidence-model.mjs';
import {
  DEFAULT_INTELLIGENCE_POLICY,
  dominates,
  paretoFront,
  planAdaptiveAllocation,
  rankRouteCandidates,
  routeObjectives,
  temporalAvailability,
} from '../src/propagation-intelligence.mjs';

const NOW = 1_764_750_000_000;

function path(key, over = {}) {
  return {
    key,
    evidenceClass: 'VERIFIED_LIVE',
    basis: 'MEASURED',
    deliveryProbability: 0.9,
    lossless: true,
    latencyMs: 100,
    costEUR: 0.1,
    energyJ: 1,
    hops: 2,
    transforms: [],
    forwards: [{ linkId: 'l1' }],
    ...over,
  };
}

test('intelligence: dominancia de Pareto elimina rutas dominadas', () => {
  const good = path('good', { deliveryProbability: 0.95, latencyMs: 100, diversity: 2 });
  const dominated = path('dominated', { deliveryProbability: 0.90, latencyMs: 200, diversity: 1 });
  const lossyBetterP = path('lossy', { deliveryProbability: 0.99, lossless: false, fieldsLost: ['attachments'] });
  const front = paretoFront([good, dominated, lossyBetterP], { now: NOW }).map((e) => e.path.key);
  assert.ok(front.includes('good'));
  assert.ok(front.includes('lossy'));
  assert.ok(!front.includes('dominated'));
  assert.equal(dominates(routeObjectives(good), routeObjectives(dominated)), true);
});

test('intelligence: filtros de plazo, pérdida y diversidad son explícitos', () => {
  const good = path('good', { deliveryProbability: 0.95, latencyMs: 100, forwards: [{ linkId: 'l1' }, { linkId: 'l2' }] });
  const late = path('late', { latencyMs: 5000 });
  const lossy = path('lossy', { lossless: false, transforms: [{ fieldsLost: ['attachments'] }] });
  const narrow = path('narrow', { forwards: [{ linkId: 'l1' }, { linkId: 'l1' }] });
  const result = rankRouteCandidates([good, late, lossy, narrow], {
    now: NOW,
    policy: { ...DEFAULT_INTELLIGENCE_POLICY, maxLatencyMs: 1000, requireLossless: true, minDiversity: 2 },
  });
  assert.equal(result.best.key, 'good');
  assert.equal(result.ranked.length, 1);
  assert.ok(result.rejected.some((r) => r.key === 'late' && r.reasons.includes('EXCEEDS_DEADLINE')));
  assert.ok(result.rejected.some((r) => r.key === 'lossy' && r.reasons.includes('LOSSY_TRANSFORMATION')));
  assert.ok(result.rejected.some((r) => r.key === 'narrow' && r.reasons.includes('INSUFFICIENT_DIVERSITY')));
  assert.equal(result.basis, 'DETERMINISTIC_MULTI_OBJECTIVE');
});

test('intelligence: disponibilidad temporal respeta ventana y caducidad', () => {
  const link = { expiresAt: NOW + 10_000, availabilityWindow: { from: NOW - 1000, to: NOW + 1000 } };
  assert.equal(temporalAvailability(link, NOW).available, true);
  assert.equal(temporalAvailability(link, NOW + 2000).reason, 'OUTSIDE_AVAILABILITY_WINDOW');
  assert.equal(temporalAvailability({ expiresAt: NOW - 1, availabilityWindow: null }, NOW).reason, 'EXPIRED');
});

test('intelligence: integra adaptive-router con dominios de fallo y evidencia real', () => {
  const evidence = probeEvidence({
    observedAt: NOW - 1000, producer: { id: 'probe', kind: 'ADAPTER' }, source: 'probe',
    method: 'ACTIVE_PROBE', peerIdentityVerified: true, linkConnected: true, result: { ok: true }, confidence: 0.9,
  });
  const l1 = createLink({
    id: 'l1', fromNodeId: 'a', toNodeId: 'b', protocol: 'HTTP', transportType: 'HTTP_JSON',
    direction: 'UNIDIRECTIONAL', latencyMs: 50, energyJ: 2, costEUR: 0.1,
    reliability: 0.9, domainAvailability: 0.99, failureDomain: 'BACKBONE_IP', evidence,
  });
  const l2 = createLink({
    id: 'l2', fromNodeId: 'c', toNodeId: 'd', protocol: 'LORA', transportType: 'LORA',
    direction: 'UNIDIRECTIONAL', latencyMs: 80, energyJ: 1, costEUR: 0,
    reliability: 0.8, domainAvailability: 0.95, failureDomain: 'SUBGHZ_LORA', evidence,
  });
  const graph = createConnectivityGraph([l1, l2]);
  const decision = planAdaptiveAllocation({
    paths: [path('p1', { forwards: [{ linkId: 'l1' }] }), path('p2', { forwards: [{ linkId: 'l2' }] })],
    resolveLink: (id) => graph.get(id),
    now: NOW,
    router: {
      k: 1, targetProbability: 0.5, maxTotalShards: 4,
      remainingBatteryJ: 100, reserveBatteryJ: 10, maxCostEUR: 10,
      deadlineMs: 10_000, requireVerifiedEvidence: true, domainAvailabilityBasis: 'SIMULATION',
    },
  });
  assert.equal(decision.feasible, true);
  assert.ok(decision.allocations.length >= 1);
  assert.ok(decision.router.pCorrelated > 0);
  assert.ok(decision.allocations.every((a) => ['BACKBONE_IP', 'SUBGHZ_LORA'].includes(a.domain)));
});

test('intelligence: rechaza enlaces sin dominio o fiabilidad en lugar de inventarlos', () => {
  const link = createLink({
    id: 'l1', fromNodeId: 'a', toNodeId: 'b', protocol: 'HTTP', transportType: 'HTTP_JSON',
    direction: 'UNIDIRECTIONAL', latencyMs: 10, energyJ: 0, costEUR: 0,
    evidence: probeEvidence({
      observedAt: NOW, producer: { id: 'p', kind: 'ADAPTER' }, source: 'p',
      method: 'ACTIVE_PROBE', peerIdentityVerified: true, linkConnected: true, result: { ok: true },
    }),
  });
  const graph = createConnectivityGraph([link]);
  const decision = planAdaptiveAllocation({
    paths: [path('p1', { forwards: [{ linkId: 'l1' }] })],
    resolveLink: (id) => graph.get(id),
    now: NOW,
    router: {},
  });
  assert.equal(decision.feasible, false);
  assert.equal(decision.reason, 'NO_CANDIDATES');
  assert.ok(decision.rejected.some((r) => r.reason === 'MISSING_FAILURE_DOMAIN_OR_DOMAIN_AVAILABILITY'));
});
