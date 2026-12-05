import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createLink } from '../src/connectivity-graph.mjs';
import { probeEvidence } from '../src/evidence-model.mjs';
import { chooseSemanticSurvivableRoute, semanticProfile } from '../src/semantic-survivability-router.mjs';

const NOW = 1_764_750_000_000;
const evidence = () => probeEvidence({
  observedAt: NOW - 1000, producer: { id: 'probe', kind: 'ADAPTER' }, source: 'probe',
  method: 'ACTIVE_PROBE', peerIdentityVerified: true, linkConnected: true, result: { ok: true }, confidence: 0.9,
});

function mkLink(id, failureDomain, over = {}) {
  return createLink({
    id, fromNodeId: `${id}-a`, toNodeId: `${id}-b`, protocol: 'HTTP', transportType: 'HTTP_JSON',
    direction: 'UNIDIRECTIONAL', latencyMs: 50, energyJ: 1, costEUR: 0.01,
    failureDomain, evidence: evidence(), ...over,
  });
}
function mkPath(key, domains, over = {}) {
  return {
    key,
    nodes: ['origin', ...domains.map((d, i) => `n${i}`), 'target'],
    protocols: ['HTTP'],
    forwards: domains.map((d, i) => ({ linkId: `${key}-l${i}` })),
    transforms: over.transforms ?? [{ fromProtocol: 'HTTP', toProtocol: 'MQTT', lossless: true, fieldsPreserved: ['status', 'location'], fieldsLost: [] }],
    latencyMs: over.latencyMs ?? 100,
    costEUR: over.costEUR ?? 0.1,
    energyJ: over.energyJ ?? 1,
    deliveryProbability: over.deliveryProbability ?? 0.9,
    evidenceClass: over.evidenceClass ?? 'OBSERVED_RECENT',
    // Endpoints redundantes por ruta: un fallo de endpoint de una ruta no elimina las demás.
    endpointRiskDomains: over.endpointRiskDomains ?? [`ENDPOINT:origin:${key}`, `ENDPOINT:target:${key}`],
    ...over,
  };
}
function environment(paths) {
  const links = new Map();
  for (const p of paths) {
    p.forwards.forEach((f, i) => {
      const domain = p.__domains[i];
      links.set(f.linkId, mkLink(f.linkId, domain, p.__linkOverrides?.[i] ?? {}));
    });
  }
  return { links, resolveLink: (id) => links.get(id) ?? null };
}
function withDomains(paths) {
  for (const p of paths) p.__domains = p.__domains ?? [];
  return paths;
}

test('semántica: perfil de transformación preserva/pierde campos declarados', () => {
  const lossless = semanticProfile(mkPath('a', ['BACKBONE']), { requiredFields: ['status'] });
  assert.equal(lossless.complete, true);
  assert.equal(lossless.requiredFieldsPreserved, true);
  assert.equal(lossless.lossRatio, 0);
  const lossy = semanticProfile(mkPath('b', ['BACKBONE'], { transforms: [{ fromProtocol: 'MQTT', toProtocol: 'LORA', lossless: false, fieldsPreserved: ['status'], fieldsLost: ['attachments'] }] }), { requiredFields: ['attachments'] });
  assert.equal(lossy.complete, false);
  assert.deepEqual(lossy.lost, ['attachments']);
  assert.equal(lossy.requiredFieldsPreserved, false);
});

test('supervivencia: selecciona ruta semánticamente completa en un conjunto N-1', () => {
  const good = mkPath('good', ['BACKBONE', 'SUBGHZ_LORA']);
  good.__domains = ['BACKBONE', 'SUBGHZ_LORA'];
  const alt = mkPath('alt', ['SAT_SKY'], { transforms: [{ fromProtocol: 'HTTP', toProtocol: 'MQTT', lossless: false, fieldsPreserved: ['status'], fieldsLost: ['location'] }] });
  alt.__domains = ['SAT_SKY'];
  const spare = mkPath('spare', ['LORA'], { latencyMs: 500 });
  spare.__domains = ['LORA'];
  const paths = [good, alt, spare];
  const env = environment(paths);
  const decision = chooseSemanticSurvivableRoute({
    paths, resolveLink: env.resolveLink, requiredFields: ['status', 'location'],
    linkPolicy: 'N-1', permissionsDeclared: true, requiredSurvivingPaths: 1, now: NOW,
  });
  assert.equal(decision.feasible, true);
  assert.equal(decision.selected.key, 'good');
  assert.equal(decision.selected.declaredSetN1, true);
  assert.equal(decision.failureCuts.status, 'NO_CUT_WITHIN_ENUMERATED_BUDGET');
});

test('supervivencia: un conjunto con un único dominio común falla N-1', () => {
  const a = mkPath('a', ['COMMON']);
  a.__domains = ['COMMON'];
  const b = mkPath('b', ['COMMON']);
  b.__domains = ['COMMON'];
  const paths = [a, b];
  const env = environment(paths);
  const decision = chooseSemanticSurvivableRoute({
    paths, resolveLink: env.resolveLink, requiredFields: ['status'],
    linkPolicy: 'N-1', permissionsDeclared: true, requiredSurvivingPaths: 1, now: NOW,
  });
  assert.equal(decision.feasible, false);
  assert.ok(decision.rejected.some((r) => r.reasons.includes('SURVIVABILITY_N-1_NOT_MET')));
  assert.ok(decision.failureCuts.singleDomainCuts.length >= 1);
});

test('semántica: rechaza campos requeridos perdidos y presupuesto de pérdida excedido', () => {
  const bad = mkPath('bad', ['BACKBONE'], { transforms: [{ fromProtocol: 'HTTP', toProtocol: 'LORA', lossless: false, fieldsPreserved: ['status', 'x'], fieldsLost: ['location', 'attachments'] }] });
  bad.__domains = ['BACKBONE'];
  const env = environment([bad]);
  const missing = chooseSemanticSurvivableRoute({
    paths: [bad], resolveLink: env.resolveLink, requiredFields: ['location'],
    linkPolicy: 'NONE', now: NOW,
  });
  assert.equal(missing.feasible, false);
  assert.ok(missing.rejected[0].reasons.includes('REQUIRED_FIELDS_NOT_PRESERVED'));
  const budget = chooseSemanticSurvivableRoute({
    paths: [bad], resolveLink: env.resolveLink, requiredFields: ['status'],
    maxLossRatio: 0.2, linkPolicy: 'NONE', now: NOW,
  });
  assert.equal(budget.feasible, false);
  assert.ok(budget.rejected[0].reasons.includes('SEMANTIC_LOSS_BUDGET_EXCEEDED'));
});

test('temporal: una ruta fuera de ventana no se selecciona', () => {
  const p = mkPath('p', ['BACKBONE']);
  p.__domains = ['BACKBONE'];
  p.__linkOverrides = [{ availabilityWindow: { from: NOW - 10_000, to: NOW - 5_000 } }];
  const env = environment([p]);
  const decision = chooseSemanticSurvivableRoute({
    paths: [p], resolveLink: env.resolveLink, requiredFields: ['status'],
    linkPolicy: 'NONE', now: NOW,
  });
  assert.equal(decision.feasible, false);
  assert.ok(decision.rejected[0].reasons.includes('LINK_TEMPORALLY_UNAVAILABLE'));
});

test('supervivencia: N-2 exige tolerar dos fallos simultáneos declarados', () => {
  const a = mkPath('a', ['A', 'B']); a.__domains = ['A', 'B'];
  const b = mkPath('b', ['C', 'D']); b.__domains = ['C', 'D'];
  const c = mkPath('c', ['E', 'F']); c.__domains = ['E', 'F'];
  const paths = [a, b, c];
  const env = environment(paths);
  const decision = chooseSemanticSurvivableRoute({
    paths, resolveLink: env.resolveLink, requiredFields: ['status'],
    linkPolicy: 'N-2', permissionsDeclared: true, requiredSurvivingPaths: 1, now: NOW,
  });
  assert.equal(decision.feasible, true);
  assert.equal(decision.selected.declaredSetN2, true);
});
