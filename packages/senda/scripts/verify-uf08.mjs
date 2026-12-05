#!/usr/bin/env node
/**
 * Verificación reproducible UF-08: semántica probabilística declarada.
 *
 * Escenarios con probabilidades/cotas DECLARADAS por el escenario. No se inventan
 * distribuciones ni intervalos; la ausencia de datos o de cota falla en cerrado.
 * Base: DECLARED_SCENARIO. Escribe evidence/universal-runtime/uf08-semantic-risk-2026-12-05.json.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { evaluatePathRisk } from '../src/semantic-risk.mjs';
import { chooseSemanticSurvivableRoute } from '../src/semantic-survivability-router.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const outDir = join(root, 'evidence/universal-runtime');
mkdirSync(outDir, { recursive: true });

const NOW = 1_764_750_000_000;
const tr = (fieldPreservation, over = {}) => ({
  fromProtocol: 'HTTP', toProtocol: 'MQTT', fieldsPreserved: ['status', 'location'], fieldsLost: [], fieldPreservation, ...over,
});
const path = (transforms, key = 'p1') => ({
  key, forwards: [{ linkId: 'l0' }], transforms, latencyMs: 100, costEUR: 0.1, energyJ: 1, evidenceClass: 'OBSERVED_RECENT',
});
const resolveLink = () => ({ id: 'l0', failureDomain: 'BACKBONE' });

const accepted = evaluatePathRisk({
  path: path([
    tr({ status: { pPreserve: 0.99, lowerBound: 0.97, confidence: 0.9, basis: 'DECLARED_SCENARIO' } }),
    tr({ status: { pPreserve: 0.98, lowerBound: 0.96, confidence: 0.85, basis: 'DECLARED_SCENARIO' } }),
  ]),
  requiredFields: ['status'],
  minPreservation: 0.9,
});

const belowThreshold = evaluatePathRisk({
  path: path([tr({ status: { pPreserve: 0.99, lowerBound: 0.8, confidence: 0.9, basis: 'DECLARED_SCENARIO' } })]),
  requiredFields: ['status'],
  minPreservation: 0.9,
});

const missingLower = evaluatePathRisk({
  path: path([tr({ status: { pPreserve: 0.999, confidence: 0.99, basis: 'DECLARED_SCENARIO' } })]),
  requiredFields: ['status'],
  minPreservation: 0.9,
});

const missingData = evaluatePathRisk({
  path: path([tr({ status: { pPreserve: 0.99, lowerBound: 0.97, basis: 'DECLARED_SCENARIO' } })]),
  requiredFields: ['location'],
  minPreservation: 0.9,
});

const routerAccept = chooseSemanticSurvivableRoute({
  paths: [path([tr({ status: { pPreserve: 0.99, lowerBound: 0.96, confidence: 0.9, basis: 'DECLARED_SCENARIO' } })], 'accept')],
  resolveLink, requiredFields: ['status'], linkPolicy: 'NONE', minFieldPreservation: 0.9, now: NOW,
});
const routerReject = chooseSemanticSurvivableRoute({
  paths: [path([tr({ status: { pPreserve: 0.99, lowerBound: 0.5, confidence: 0.9, basis: 'DECLARED_SCENARIO' } })], 'reject')],
  resolveLink, requiredFields: ['status'], linkPolicy: 'NONE', minFieldPreservation: 0.9, now: NOW,
});

const summarize = (risk) => ({
  accepted: risk.accepted,
  basis: risk.basis,
  expectedLoss: risk.expectedLoss,
  conservativeLowerBound: risk.conservativeLowerBound,
  confidence: risk.confidence,
  reasons: risk.reasons,
  perField: Object.fromEntries(Object.entries(risk.perField).map(([f, v]) => [f, {
    available: v.available, pPreserve: v.pPreserve, lowerBound: v.lowerBound, confidence: v.confidence, basis: v.basis,
  }])),
});

const evidence = {
  schema: 'senda.uf08-semantic-risk-evidence/v1',
  generatedAt: new Date().toISOString(),
  basis: 'DECLARED_SCENARIO',
  composition: 'INDEPENDENCE_DECLARED',
  environment: { node: process.version, platform: process.platform },
  scenarios: {
    acceptedDeclared: summarize(accepted),
    belowThreshold: summarize(belowThreshold),
    missingLowerBoundFailClosed: summarize(missingLower),
    missingFieldDataFailClosed: summarize(missingData),
    routerAccept: {
      feasible: routerAccept.feasible,
      selected: routerAccept.selected?.key ?? null,
      semanticRisk: routerAccept.selected?.semanticRisk ?? null,
    },
    routerReject: {
      feasible: routerReject.feasible,
      reasons: routerReject.rejected.flatMap((r) => r.reasons),
    },
  },
  limitations: [
    'Probabilidades y cotas son DECLARADAS por el escenario; no se miden ni se infieren.',
    'La composición por transformaciones asume independencia declarada; no es un intervalo estadístico.',
    'Sin lowerBound/basis por campo requerido la decisión falla en cerrado.',
    'No valida el contenido real de los campos ni la red.',
  ],
};

const outPath = join(outDir, 'uf08-semantic-risk-2026-12-05.json');
writeFileSync(outPath, `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({ outPath, scenarios: {
  accepted: accepted.accepted, belowThreshold: belowThreshold.accepted,
  missingLower: missingLower.accepted, missingData: missingData.accepted,
  routerAccept: routerAccept.feasible, routerReject: routerReject.feasible,
} }, null, 2));
