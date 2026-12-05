#!/usr/bin/env node
/**
 * Verificación reproducible UF-06: decisión de ruta con presupuesto semántico y supervivencia
 * declarada (SRLG). Modelo determinista sobre topología declarada; no mide red ni campo.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createLink } from '../src/connectivity-graph.mjs';
import { probeEvidence } from '../src/evidence-model.mjs';
import { chooseSemanticSurvivableRoute } from '../src/semantic-survivability-router.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const outDir = join(root, 'evidence/universal-runtime');
mkdirSync(outDir, { recursive: true });
const NOW = 1_764_750_000_000;
const ev = () => probeEvidence({ observedAt: NOW - 1000, producer: { id: 'probe', kind: 'ADAPTER' }, source: 'probe', method: 'ACTIVE_PROBE', peerIdentityVerified: true, linkConnected: true, result: { ok: true } });
const mkLink = (id, failureDomain) => createLink({ id, fromNodeId: `${id}-a`, toNodeId: `${id}-b`, protocol: 'HTTP', transportType: 'HTTP_JSON', direction: 'UNIDIRECTIONAL', latencyMs: 50, energyJ: 1, costEUR: 0.01, failureDomain, evidence: ev() });
const mkPath = (key, domains, over = {}) => ({
  key,
  nodes: ['origin', ...domains, 'target'], protocols: ['HTTP'],
  forwards: domains.map((d, i) => ({ linkId: `${key}-l${i}` })),
  transforms: over.transforms ?? [{ fromProtocol: 'HTTP', toProtocol: 'MQTT', lossless: true, fieldsPreserved: ['status', 'location'], fieldsLost: [] }],
  latencyMs: over.latencyMs ?? 100, costEUR: 0.1, energyJ: 1, deliveryProbability: over.deliveryProbability ?? 0.9,
  evidenceClass: over.evidenceClass ?? 'OBSERVED_RECENT',
  endpointRiskDomains: [`ENDPOINT:origin:${key}`, `ENDPOINT:target:${key}`],
});
function env(paths) {
  const links = new Map();
  for (const p of paths) p.forwards.forEach((f, i) => links.set(f.linkId, mkLink(f.linkId, p.__domains[i])));
  return (id) => links.get(id) ?? null;
}

const good = mkPath('good', ['BACKBONE_IP', 'SUBGHZ_LORA']); good.__domains = ['BACKBONE_IP', 'SUBGHZ_LORA'];
const alt = mkPath('alt', ['SAT_SKY'], { transforms: [{ fromProtocol: 'HTTP', toProtocol: 'MQTT', lossless: false, fieldsPreserved: ['status'], fieldsLost: ['location'] }] }); alt.__domains = ['SAT_SKY'];
const spare = mkPath('spare', ['LORA'], { latencyMs: 500 }); spare.__domains = ['LORA'];
const n1 = chooseSemanticSurvivableRoute({ paths: [good, alt, spare], resolveLink: env([good, alt, spare]), requiredFields: ['status', 'location'], linkPolicy: 'N-1', permissionsDeclared: true, requiredSurvivingPaths: 1, now: NOW });

const a = mkPath('a', ['COMMON']); a.__domains = ['COMMON'];
const b = mkPath('b', ['COMMON']); b.__domains = ['COMMON'];
const failed = chooseSemanticSurvivableRoute({ paths: [a, b], resolveLink: env([a, b]), requiredFields: ['status'], linkPolicy: 'N-1', permissionsDeclared: true, requiredSurvivingPaths: 1, now: NOW });

const lossy = mkPath('lossy', ['BACKBONE'], { transforms: [{ fromProtocol: 'HTTP', toProtocol: 'LORA', lossless: false, fieldsPreserved: ['status'], fieldsLost: ['location'] }] }); lossy.__domains = ['BACKBONE'];
const semanticReject = chooseSemanticSurvivableRoute({ paths: [lossy], resolveLink: env([lossy]), requiredFields: ['location'], linkPolicy: 'NONE', now: NOW });

const evidence = {
  schema: 'senda.uf06-semantic-survivability-evidence/v1',
  generatedAt: new Date().toISOString(),
  basis: 'DETERMINISTIC_DECLARED_MODEL',
  environment: { node: process.version, platform: process.platform },
  scenarios: {
    n1Selection: {
      feasible: n1.feasible,
      selected: n1.selected?.key ?? null,
      selectedLossRatio: n1.selected?.profile.lossRatio ?? null,
      declaredSetN1: n1.selected?.declaredSetN1 ?? null,
      cutStatus: n1.failureCuts?.status ?? null,
    },
    n1CommonDomainFailure: {
      feasible: failed.feasible,
      singleDomainCuts: failed.failureCuts?.singleDomainCuts?.length ?? null,
      reasons: failed.rejected.flatMap((r) => r.reasons),
    },
    semanticRejection: {
      feasible: semanticReject.feasible,
      reasons: semanticReject.rejected.flatMap((r) => r.reasons),
    },
  },
  limitations: [
    'Modelo determinista sobre topología/campos DECLARADOS; no mide red, radio ni campo.',
    'Supervivencia hasta 2 fallos sobre inventario declarado; no infiere independencia real.',
    'No sustituye autorización de operador ni prueba física.',
    'Los endpoints redundantes por ruta son una suposición declarada del escenario.',
  ],
};
const outPath = join(outDir, 'uf06-semantic-survivability-2026-12-05.json');
writeFileSync(outPath, `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({ outPath, scenarios: evidence.scenarios }, null, 2));
