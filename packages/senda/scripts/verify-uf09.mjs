#!/usr/bin/env node
/**
 * Verificación reproducible UF-09: router oportunista interdominio.
 *
 * Une federación + contactos temporales + semántica + SRLG sobre un MODELO DECLARADO.
 * No hay red real ni autoridad central. Escribe
 * evidence/universal-runtime/uf09-interdomain-router-2026-12-05.json.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createFederationEnvelope } from '../src/cross-domain-federation.mjs';
import { planInterdomainOpportunisticRoute } from '../src/interdomain-opportunistic-router.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const outDir = join(root, 'evidence/universal-runtime');
mkdirSync(outDir, { recursive: true });

const NOW = 1_764_750_000_000;
const origin = { nodeId: 'node-a', domainId: 'domain-A' };
const target = { nodeId: 'node-b', domainId: 'domain-B' };
const contacts = [
  { id: 'mule-1', fromNodeId: 'node-a', toNodeId: 'relay', startMs: NOW, endMs: NOW + 3_600_000, latencyMs: 600_000, energyJ: 1, costEUR: 0.01, failureDomain: 'MULE', transport: 'VEHICLE' },
  { id: 'sat-1', fromNodeId: 'relay', toNodeId: 'node-b', startMs: NOW + 600_000, endMs: NOW + 1_200_000, latencyMs: 300_000, energyJ: 2, costEUR: 0.02, failureDomain: 'SAT', transport: 'SATELLITE' },
];
const transforms = [{
  fromProtocol: 'HTTP', toProtocol: 'MQTT', lossless: true, fieldsPreserved: ['status', 'location'], fieldsLost: [],
  fieldPreservation: {
    status: { pPreserve: 0.99, lowerBound: 0.97, confidence: 0.9, basis: 'DECLARED_SCENARIO' },
    location: { pPreserve: 0.98, lowerBound: 0.95, confidence: 0.85, basis: 'DECLARED_SCENARIO' },
  },
}];

function opportunity({
  sourceDomainId = 'domain-A', targetDomainId = 'domain-B', links, endpointRiskDomains,
  latencyMs = 500, deliveryProbability = 0.9, transformList = transforms, durationMs,
  generatedAtMs = NOW - 1000, expiresAtMs = NOW + 60_000,
}) {
  const payload = {
    sourceDomainId, targetDomainId, nodes: ['relay'], protocols: ['HTTP', 'MQTT', 'LORA'],
    hops: links.length, latencyMs, costEUR: 0.01, energyJ: 1, deliveryProbability,
    evidenceClass: 'OBSERVED_RECENT', diversity: links.length, links, endpointRiskDomains,
    transforms: transformList, ...(durationMs !== undefined ? { durationMs } : {}),
  };
  return createFederationEnvelope({
    type: 'ROUTE_OPPORTUNITY', fromDomainId: sourceDomainId, generatedAtMs, expiresAtMs, payload,
  });
}

const oppA = () => opportunity({
  links: [{ id: 'a1', failureDomain: 'TERRESTRIAL' }, { id: 'a2', failureDomain: 'SUBGHZ' }],
  endpointRiskDomains: ['EP:o1', 'EP:t1'], deliveryProbability: 0.95,
});
const oppB = () => opportunity({
  links: [{ id: 'b1', failureDomain: 'SAT_UP' }, { id: 'b2', failureDomain: 'SAT_DOWN' }],
  endpointRiskDomains: ['EP:o2', 'EP:t2'], latencyMs: 2000, deliveryProbability: 0.9,
});

const base = {
  origin, target, contacts, requiredFields: ['status', 'location'],
  deadlineMs: NOW + 2_400_000, linkPolicy: 'N-1', requiredSurvivingPaths: 1,
  permissionsDeclared: true, minFieldPreservation: 0.9, now: NOW,
};

const valid = planInterdomainOpportunisticRoute({ ...base, opportunities: [oppA(), oppB()] });
const expired = planInterdomainOpportunisticRoute({
  ...base,
  opportunities: [opportunity({
    links: [{ id: 'x1', failureDomain: 'TERRESTRIAL' }], endpointRiskDomains: ['EP:x'],
    generatedAtMs: NOW - 2000, expiresAtMs: NOW - 1000,
  })],
});
const contactLost = planInterdomainOpportunisticRoute({ ...base, opportunities: [oppA(), oppB()], deadlineMs: NOW + 100_000 });
const semanticLoss = planInterdomainOpportunisticRoute({
  ...base,
  opportunities: [opportunity({
    links: [{ id: 'c1', failureDomain: 'TERRESTRIAL' }, { id: 'c2', failureDomain: 'SUBGHZ' }],
    endpointRiskDomains: ['EP:o3', 'EP:t3'],
    transformList: [{ fromProtocol: 'MQTT', toProtocol: 'LORA', lossless: false, fieldsPreserved: ['status'], fieldsLost: ['location'] }],
  })],
});
const srlgCut = planInterdomainOpportunisticRoute({
  ...base,
  opportunities: [
    opportunity({ links: [{ id: 's1', failureDomain: 'COMMON' }, { id: 's2', failureDomain: 'SUBGHZ' }], endpointRiskDomains: ['EP:sa'] }),
    opportunity({ links: [{ id: 's3', failureDomain: 'COMMON' }, { id: 's4', failureDomain: 'SAT_DOWN' }], endpointRiskDomains: ['EP:sb'] }),
  ],
});

const summary = (r) => ({
  feasible: r.feasible,
  selected: r.selected?.opportunityId ?? null,
  contactArrivalMs: r.contactPlan.arrivalMs,
  contactCount: r.contactPlan.contacts.length,
  contactReason: r.contactPlan.reason,
  domains: r.selected?.domains ?? null,
  lossRatio: r.selected?.semantic.lossRatio ?? null,
  probabilisticLower: r.selected?.semantic.probabilistic?.conservativeLowerBound ?? null,
  declaredSetN1: r.selected?.survival.declaredSetN1 ?? null,
  failureCuts: r.failureCuts,
  rejectedReasons: [...new Set(r.rejected.flatMap((x) => [x.reason, ...(x.reasons ?? [])]))],
});

const evidence = {
  schema: 'senda.uf09-interdomain-router-evidence/v1',
  generatedAt: new Date().toISOString(),
  basis: 'DECLARED_MODEL',
  environment: { node: process.version, platform: process.platform },
  engines: ['cross-domain-federation', 'opportunistic-contact-graph', 'semantic-survivability-router', 'failure-domain-cuts'],
  scenarios: {
    valid: summary(valid),
    expiredOpportunity: summary(expired),
    contactLost: summary(contactLost),
    semanticLoss: summary(semanticLoss),
    srlgCommonDomainCut: summary(srlgCut),
  },
  limitations: [
    'Contactos, dominios, latencias y campos son DECLARADOS; no se mide red ni campo.',
    'No hay red externa ni autoridad central; cada dominio aporta oportunidades.',
    'La independencia SRLG es declarada, no inferida de topología real.',
    'No es una entrega; es un plan determinista bajo modelo.',
  ],
};

const outPath = join(outDir, 'uf09-interdomain-router-2026-12-05.json');
writeFileSync(outPath, `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({ outPath, feasible: {
  valid: valid.feasible, expired: expired.feasible, contactLost: contactLost.feasible,
  semanticLoss: semanticLoss.feasible, srlgCut: srlgCut.feasible,
} }, null, 2));
