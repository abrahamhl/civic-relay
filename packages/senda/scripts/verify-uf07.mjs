#!/usr/bin/env node
/**
 * Verificación reproducible UF-07: model checker acotado del protocolo cola + recibos.
 *
 * Ejecuta el modelo seguro y varias mutaciones inseguras deliberadas. Escribe evidencia JSON
 * con base `BOUNDED_MODEL_CHECK`. No es una prueba formal completa del código real.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { exploreProtocol, PROTOCOL_INVARIANTS, PROTOCOL_MUTATIONS } from '../src/protocol-model-checker.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const outDir = join(root, 'evidence/universal-runtime');
mkdirSync(outDir, { recursive: true });

const SAFE = { maxSteps: 7, maxObjects: 2, objectLifetimes: [4, null] };
const safe = exploreProtocol(SAFE);

const mutationScenarios = [
  { id: 'foreign_receipt', mutations: ['ALLOW_FOREIGN_RECEIPT'], objectLifetimes: [] },
  { id: 'expired_revival', mutations: ['ALLOW_EXPIRED_REVIVAL'], objectLifetimes: [] },
  { id: 'double_delivered', mutations: ['ALLOW_DOUBLE_DELIVERED'], objectLifetimes: [] },
  { id: 'terminal_mutation', mutations: ['ALLOW_TERMINAL_MUTATION'], objectLifetimes: [] },
  { id: 'skip_receipt', mutations: ['SKIP_RECEIPT'], objectLifetimes: [] },
  { id: 'recover_invents_state', mutations: ['RECOVER_INVENTS_STATE'], objectLifetimes: [] },
  { id: 'disable_ttl', mutations: ['DISABLE_TTL'], objectLifetimes: [2] },
];

const mutations = mutationScenarios.map((scenario) => {
  const result = exploreProtocol({
    maxSteps: 6,
    maxObjects: 1,
    objectLifetimes: scenario.objectLifetimes,
    mutations: scenario.mutations,
  });
  return {
    id: scenario.id,
    mutations: scenario.mutations,
    detected: result.violations.length > 0,
    statesExplored: result.statesExplored,
    transitions: result.transitions,
    violation: result.counterexample?.violation ?? null,
    trace: result.counterexample?.trace?.map((op) => `${op.step}:${op.type}${op.objectId ? `(${op.objectId})` : ''}`) ?? [],
  };
});

const evidence = {
  schema: 'senda.uf07-bounded-model-check-evidence/v1',
  generatedAt: new Date().toISOString(),
  basis: 'BOUNDED_MODEL_CHECK',
  environment: { node: process.version, platform: process.platform },
  bounds: safe.bounds,
  safeModel: {
    statesExplored: safe.statesExplored,
    transitions: safe.transitions,
    violations: safe.violations.length,
    counterexample: safe.counterexample,
  },
  invariantsChecked: PROTOCOL_INVARIANTS.map((i) => i.id),
  mutationCatalog: [...PROTOCOL_MUTATIONS],
  mutations,
  allMutationsDetected: mutations.every((m) => m.detected),
  limitations: [
    'Modelo abstracto finito y determinista; NO es una prueba formal completa del código real.',
    'La cota por defecto explora hasta maxSteps pasos y maxObjects objetos; fuera de la cota no se afirma nada.',
    'No modela memoria, corrupción de disco, red hostil, concurrencia real ni PKI.',
    'Deliver/recibir se reducen a estados y recibos abstractos; la correspondencia con la implementación es manual y documentada.',
  ],
};

const outPath = join(outDir, 'bounded-model-check-2026-12-05.json');
writeFileSync(outPath, `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({
  outPath,
  safeStates: safe.statesExplored,
  safeTransitions: safe.transitions,
  safeViolations: safe.violations.length,
  mutations: mutations.map((m) => ({ id: m.id, detected: m.detected, invariant: m.violation?.invariant ?? null })),
}, null, 2));
