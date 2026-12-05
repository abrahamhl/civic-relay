import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createFederationEnvelope } from '../src/cross-domain-federation.mjs';
import { planInterdomainOpportunisticRoute } from '../src/interdomain-opportunistic-router.mjs';

const NOW = 1_764_750_000_000;
const origin = { nodeId: 'node-a', domainId: 'domain-A' };
const target = { nodeId: 'node-b', domainId: 'domain-B' };

const contacts = [
  { id: 'mule-1', fromNodeId: 'node-a', toNodeId: 'relay', startMs: NOW, endMs: NOW + 3_600_000, latencyMs: 600_000, energyJ: 1, costEUR: 0.01, failureDomain: 'MULE', transport: 'VEHICLE' },
  { id: 'sat-1', fromNodeId: 'relay', toNodeId: 'node-b', startMs: NOW + 600_000, endMs: NOW + 1_200_000, latencyMs: 300_000, energyJ: 2, costEUR: 0.02, failureDomain: 'SAT', transport: 'SATELLITE' },
];

const transforms = [
  { fromProtocol: 'HTTP', toProtocol: 'MQTT', lossless: true, fieldsPreserved: ['status', 'location'], fieldsLost: [] },
];

function opportunity({
  sourceDomainId = 'domain-A', targetDomainId = 'domain-B', links, endpointRiskDomains,
  latencyMs = 500, deliveryProbability = 0.9, transformList = transforms, durationMs,
  generatedAtMs = NOW - 1000, expiresAtMs = NOW + 60_000,
}) {
  const payload = {
    sourceDomainId, targetDomainId,
    nodes: ['relay'], protocols: ['HTTP', 'MQTT', 'LORA'],
    hops: links.length, latencyMs, costEUR: 0.01, energyJ: 1,
    deliveryProbability, evidenceClass: 'OBSERVED_RECENT', diversity: links.length,
    links, endpointRiskDomains, transforms: transformList,
    ...(durationMs !== undefined ? { durationMs } : {}),
  };
  return createFederationEnvelope({
    type: 'ROUTE_OPPORTUNITY', fromDomainId: sourceDomainId,
    generatedAtMs, expiresAtMs, payload,
  });
}

const oppA = () => opportunity({
  links: [{ id: 'a1', failureDomain: 'TERRESTRIAL' }, { id: 'a2', failureDomain: 'SUBGHZ' }],
  endpointRiskDomains: ['EP:o1', 'EP:t1'], latencyMs: 500, deliveryProbability: 0.95,
});
const oppB = () => opportunity({
  links: [{ id: 'b1', failureDomain: 'SAT_UP' }, { id: 'b2', failureDomain: 'SAT_DOWN' }],
  endpointRiskDomains: ['EP:o2', 'EP:t2'], latencyMs: 2000, deliveryProbability: 0.9,
});

function plan(over = {}) {
  return planInterdomainOpportunisticRoute({
    origin, target, contacts, requiredFields: ['status', 'location'],
    deadlineMs: NOW + 2_400_000, linkPolicy: 'N-1', requiredSurvivingPaths: 1,
    permissionsDeclared: true, now: NOW, ...over,
  });
}

test('interdominio: ruta válida con mula + ventana satelital y N-1 declarado', () => {
  const result = plan({ opportunities: [oppA(), oppB()] });
  assert.equal(result.feasible, true);
  assert.equal(result.basis, 'DECLARED_MODEL');
  assert.equal(result.selected.opportunityId, oppA().envelopeId);
  assert.equal(result.contactPlan.feasible, true);
  assert.equal(result.contactPlan.contacts.length, 2);
  assert.equal(result.contactPlan.arrivalMs, NOW + 900_000);
  assert.ok(result.selected.domains.includes('TERRESTRIAL'));
  assert.equal(result.selected.survival.declaredSetN1, true);
  assert.equal(result.selected.semantic.lossRatio, 0);
  assert.deepEqual(result.selected.semantic.preserved, ['location', 'status']);
});

test('interdominio: una oportunidad caducada se rechaza', () => {
  const expired = opportunity({
    links: [{ id: 'x1', failureDomain: 'TERRESTRIAL' }],
    endpointRiskDomains: ['EP:x'],
    generatedAtMs: NOW - 2000, expiresAtMs: NOW - 1000,
  });
  const result = plan({ opportunities: [expired] });
  assert.equal(result.feasible, false);
  assert.ok(result.rejected.some((r) => r.reason === 'OPPORTUNITY_EXPIRED'));
});

test('interdominio: sin contacto en ventana no hay plan', () => {
  const result = plan({ opportunities: [oppA(), oppB()], deadlineMs: NOW + 100_000 });
  assert.equal(result.feasible, false);
  assert.equal(result.contactPlan.feasible, false);
  assert.equal(result.contactPlan.reason, 'NO_TEMPORAL_PATH');
});

test('interdominio: rechaza una ruta que pierde un campo requerido', () => {
  const lossy = opportunity({
    links: [{ id: 'c1', failureDomain: 'TERRESTRIAL' }, { id: 'c2', failureDomain: 'SUBGHZ' }],
    endpointRiskDomains: ['EP:o3', 'EP:t3'],
    transformList: [{ fromProtocol: 'MQTT', toProtocol: 'LORA', lossless: false, fieldsPreserved: ['status'], fieldsLost: ['location'] }],
  });
  const result = plan({ opportunities: [lossy] });
  assert.equal(result.feasible, false);
  assert.ok(result.rejected.some((r) => (r.reasons ?? []).includes('REQUIRED_FIELDS_NOT_PRESERVED')));
});

test('interdominio: un dominio SRLG común corta N-1 y rechaza', () => {
  const sharedA = opportunity({
    links: [{ id: 's1', failureDomain: 'COMMON' }, { id: 's2', failureDomain: 'SUBGHZ' }],
    endpointRiskDomains: ['EP:sa'],
  });
  const sharedB = opportunity({
    links: [{ id: 's3', failureDomain: 'COMMON' }, { id: 's4', failureDomain: 'SAT_DOWN' }],
    endpointRiskDomains: ['EP:sb'],
  });
  const result = plan({ opportunities: [sharedA, sharedB] });
  assert.equal(result.feasible, false);
  assert.ok((result.failureCuts?.singleDomainCuts ?? 0) >= 1);
  assert.ok(result.rejected.some((r) => (r.reasons ?? []).some((x) => x.startsWith('SURVIVABILITY_N-1'))));
});

test('interdominio: oportunidad que incumple el plazo se rechaza', () => {
  const slow = opportunity({
    links: [{ id: 'd1', failureDomain: 'TERRESTRIAL' }, { id: 'd2', failureDomain: 'SUBGHZ' }],
    endpointRiskDomains: ['EP:o4', 'EP:t4'], durationMs: 2_000_000,
  });
  const result = plan({ opportunities: [slow], deadlineMs: NOW + 2_000_000 });
  assert.equal(result.feasible, false);
  assert.ok(result.rejected.some((r) => r.reason === 'OPPORTUNITY_MISSES_DEADLINE'));
});

test('interdominio: dominio destino distinto se rechaza', () => {
  const wrong = opportunity({
    targetDomainId: 'domain-C',
    links: [{ id: 'w1', failureDomain: 'TERRESTRIAL' }],
    endpointRiskDomains: ['EP:w'],
  });
  const result = plan({ opportunities: [wrong] });
  assert.equal(result.feasible, false);
  assert.ok(result.rejected.some((r) => r.reason === 'TARGET_DOMAIN_MISMATCH'));
});

test('interdominio: sin enlaces declarados no se afirma SRLG', () => {
  const noLinks = opportunity({
    links: [], endpointRiskDomains: ['EP:n'],
  });
  const result = plan({ opportunities: [noLinks] });
  assert.equal(result.feasible, false);
  assert.ok(result.rejected.some((r) => r.reason === 'MISSING_DECLARED_LINKS'));
});
