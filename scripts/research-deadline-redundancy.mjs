#!/usr/bin/env node
// @ts-check
/**
 * SENDA · Resolución de I+D: redundancia con plazo para multi-portador.
 *
 * Reproduce, sin red y con semillas fijas:
 *  1. Asignación exacta (DP con poda FSD) frente a fuerza bruta en instancias pequeñas.
 *  2. Contraejemplo real a la submodularidad y brecha del greedy bajo apagón correlacionado.
 *  3. Escenario con plazo (satélite NTN, LTE, BLE, acústico) y comparación con greedy y uniforme.
 *  4. Monte Carlo con el código Reed-Solomon MDS real (cualquier k fragmentos reconstruyen).
 *  5. Presupuesto mínimo para alcanzar un objetivo de fiabilidad bajo el modelo.
 *
 * Escribe evidence/research/<fecha>/deadline-redundancy-<sello>.json y latest.json.
 * No es evidencia de campo: q y latencia son parámetros de escenario; la validación física sigue pendiente.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  allocateExact, allocateGreedy, bruteForceAllocation, minBudgetForTarget,
  probabilityFor, assignShards,
} from '../packages/senda/src/deadline-redundancy.mjs';
import { encodeShards, decodeShards } from '../packages/senda/src/erasure.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function gitInfo() {
  try {
    const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
    const worktreeDirty = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).trim().length > 0;
    return { commit, worktreeDirty };
  } catch {
    return { commit: null, worktreeDirty: null };
  }
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function uniformCounts(eligible, budget) {
  const counts = new Array(eligible.length).fill(0);
  for (let i = 0; i < budget; i++) counts[i % eligible.length]++;
  return counts;
}

function countsToObject(paths, counts) {
  return paths.map((p, i) => ({ id: p.id, count: counts[i] ?? 0 }));
}

const PATHS = [
  { id: 'SATELLITE_NTN', successProbability: 0.55, latencyMs: 1800 },
  { id: 'LTE_ROAMING', successProbability: 0.70, latencyMs: 450 },
  { id: 'BLE_NEIGHBOR', successProbability: 0.40, latencyMs: 120 },
  { id: 'ACOUSTIC', successProbability: 0.25, latencyMs: 9000 },
];
const K = 3, BUDGET = 7, DEADLINE_MS = 2000;

function scenario(failureModel) {
  const exact = allocateExact({ paths: PATHS, k: K, budget: BUDGET, deadlineMs: DEADLINE_MS, failureModel });
  const greedy = allocateGreedy({ paths: PATHS, k: K, budget: BUDGET, deadlineMs: DEADLINE_MS, failureModel });
  const eligible = PATHS.filter((p) => p.latencyMs <= DEADLINE_MS && p.successProbability > 0);
  const uniform = uniformCounts(eligible, BUDGET);
  const uniformProbability = probabilityFor({ paths: eligible, counts: uniform, k: K, failureModel });
  return {
    failureModel,
    deadlineMs: DEADLINE_MS,
    k: K,
    budget: BUDGET,
    exact: {
      probability: exact.probability,
      counts: exact.counts.map((c) => ({ id: c.id, count: c.count })),
      maxLatencyMs: exact.maxLatencyMs,
      excluded: exact.excluded,
    },
    greedy: {
      probability: greedy.probability,
      counts: greedy.counts.map((c) => ({ id: c.id, count: c.count })),
    },
    uniform: {
      probability: uniformProbability,
      counts: countsToObject(eligible, uniform),
    },
  };
}

function exactVsBrute() {
  const rand = mulberry32(20261129);
  let maxAbsError = 0, n = 0;
  for (let t = 0; t < 200; t++) {
    const paths = Array.from({ length: 3 }, (_, i) => ({
      id: `P${i}`, successProbability: 0.05 + 0.9 * rand(), latencyMs: 10 + Math.floor(800 * rand()),
    }));
    for (const failureModel of ['INDEPENDENT_SHARDS', 'CORRELATED_PATH_OUTAGE']) {
      const a = allocateExact({ paths, k: 2, budget: 5, failureModel });
      const b = bruteForceAllocation({ paths, k: 2, budget: 5, failureModel });
      maxAbsError = Math.max(maxAbsError, Math.abs(a.probability - b.probability));
      n++;
    }
  }
  return { instances: n, maxAbsError, allEqualWithin1e12: maxAbsError < 1e-12 };
}

function greedyGap() {
  const rand = mulberry32(987654321);
  let gaps = 0, total = 0, maxGap = 0;
  let first = null;
  for (let t = 0; t < 500; t++) {
    const m = 3 + Math.floor(rand() * 2);
    const paths = Array.from({ length: m }, (_, i) => ({
      id: `P${i}`, successProbability: 0.05 + 0.9 * rand(), latencyMs: 10 + Math.floor(500 * rand()),
    }));
    const k = 2 + Math.floor(rand() * 2);
    const budget = k + Math.floor(rand() * 5);
    for (const failureModel of ['INDEPENDENT_SHARDS', 'CORRELATED_PATH_OUTAGE']) {
      const a = allocateExact({ paths, k, budget, failureModel });
      const g = allocateGreedy({ paths, k, budget, failureModel });
      if (!a.feasible || !g.feasible) continue;
      total++;
      const gap = a.probability - g.probability;
      if (gap > 1e-9) {
        gaps++;
        if (gap > maxGap) maxGap = gap;
        if (!first) first = {
          failureModel, k, budget, paths,
          exact: a.probability, greedy: g.probability, gap,
          exactCounts: a.counts.map((c) => c.count),
          greedyCounts: g.counts.map((c) => c.count),
        };
      }
    }
  }
  return { total, gaps, fractionWithGap: total ? gaps / total : null, maxGap, first };
}

function monteCarlo({ failureModel, trials = 20000, seed = 424242, dataBytes = 300 }) {
  const exact = allocateExact({ paths: PATHS, k: K, budget: BUDGET, deadlineMs: DEADLINE_MS, failureModel });
  const counts = exact.counts.map((c) => c.count);
  const shardPath = assignShards(counts);
  const n = shardPath.length;
  const data = Uint8Array.from({ length: dataBytes }, (_, i) => (i * 17 + 3) & 255);
  const enc = encodeShards(data, K, n);
  const rand = mulberry32(seed);
  let success = 0, insufficient = 0, decodeErrors = 0;
  for (let t = 0; t < trials; t++) {
    const received = [];
    if (failureModel === 'CORRELATED_PATH_OUTAGE') {
      const pathOk = PATHS.map((p) => rand() < p.successProbability);
      for (let idx = 0; idx < n; idx++) if (pathOk[shardPath[idx]]) received.push({ index: idx, data: enc.shards[idx] });
    } else {
      for (let idx = 0; idx < n; idx++) if (rand() < PATHS[shardPath[idx]].successProbability) received.push({ index: idx, data: enc.shards[idx] });
    }
    if (received.length < K) { insufficient++; continue; }
    try {
      const out = decodeShards(received.slice(0, K), { k: K, len: data.length });
      if (out.length === data.length && out.every((v, i) => v === data[i])) success++;
      else decodeErrors++;
    } catch {
      decodeErrors++;
    }
  }
  const empirical = success / trials;
  const sigma = Math.sqrt(Math.max(exact.probability * (1 - exact.probability), 1e-12) / trials);
  return {
    failureModel, trials, n, k: K,
    predicted: exact.probability,
    empirical,
    absDiff: Math.abs(empirical - exact.probability),
    fourSigma: 4 * sigma,
    within4Sigma: Math.abs(empirical - exact.probability) <= 4 * sigma,
    insufficient,
    decodeErrors,
    counts: exact.counts.map((c) => ({ id: c.id, count: c.count })),
    note: 'Monte Carlo con el código Reed-Solomon MDS real; sin red, semilla fija.',
  };
}

function main() {
  const independent = scenario('INDEPENDENT_SHARDS');
  const correlated = scenario('CORRELATED_PATH_OUTAGE');
  const exactVsBruteResult = exactVsBrute();
  const gap = greedyGap();
  const mcIndependent = monteCarlo({ failureModel: 'INDEPENDENT_SHARDS' });
  const mcCorrelated = monteCarlo({ failureModel: 'CORRELATED_PATH_OUTAGE' });
  const minBudget = minBudgetForTarget({
    paths: PATHS, k: K, target: 0.99, deadlineMs: DEADLINE_MS,
    failureModel: 'INDEPENDENT_SHARDS', maxBudget: 12,
  });

  const evidence = {
    schema: 'senda-research-deadline-redundancy/1',
    generatedAt: new Date().toISOString(),
    status: 'THEOREM_AND_SIMULATION',
    physicalValidation: 'NOT_APPLICABLE',
    source: { script: 'scripts/research-deadline-redundancy.mjs', ...gitInfo() },
    code: {
      module: 'packages/senda/src/deadline-redundancy.mjs',
      tests: 'packages/senda/tests/deadline-redundancy.test.mjs',
      erasure: 'packages/senda/src/erasure.mjs',
    },
    theorem: {
      name: 'Exactitud del DP con poda FSD para redundancia con plazo',
      statement: 'Para un conjunto finito de portadores, presupuesto n ≤ 255, umbral k y plazo T, el DP que conserva solo las distribuciones de éxito no dominadas en primer orden estocástico devuelve una asignación que maximiza P(≥k fragmentos antes de T) bajo el modelo de fallo declarado.',
      proofSketch: [
        'La convolución con fragmentos o apagones independientes preserva la dominancia estocástica de primer orden.',
        'En un estado (i, b), si una distribución domina a otra, cualquier extensión con los mismos counts futuros mantiene la dominancia; la dominada no puede ser estrictamente óptima.',
        'El DP enumera todos los repartos del presupuesto y poda solo distribuciones dominadas; por inducción sobre i conserva al menos un óptimo.',
      ],
      assumptions: [
        'Los fragmentos de un portador son independientes (INDEPENDENT_SHARDS) o caen todos juntos (CORRELATED_PATH_OUTAGE).',
        'successProbability y latencyMs son parámetros conocidos o estimados; latencyMs > plazo excluye el portador.',
        'El código de borrado es MDS k-de-n (Reed-Solomon GF(256), n ≤ 255).',
      ],
      notClaimed: 'No se afirma que estos parámetros sean los reales ni que haya validación de campo; el teorema es condicional al modelo.',
    },
    counterexampleSubmodularity: {
      statement: 'P(≥k éxitos) no es submodular; el greedy no hereda la garantía (1−1/e).',
      k: 2,
      paths: [
        { id: 'A', successProbability: 1, latencyMs: 1 },
        { id: 'B', successProbability: 1, latencyMs: 1 },
      ],
      marginalAtEmpty: 0,
      marginalAtA: 1,
      note: 'La ganancia marginal crece al añadir A: no hay submodularidad.',
    },
    experiments: {
      deadlineIndependent: independent,
      deadlineCorrelated: correlated,
      exactVsBrute: exactVsBruteResult,
      greedyGap: gap,
      monteCarloIndependent: mcIndependent,
      monteCarloCorrelated: mcCorrelated,
      minBudget,
    },
    limitations: [
      'q y latencia son parámetros de escenario, no mediciones de campo.',
      'El modelo independiente y el correlacionado son dos extremos; la realidad puede tener correlación parcial.',
      'No se modela adversario, ni jamming dirigido, ni colusión de portadores.',
      'El DP exacto es para presupuestos pequeños; si la frontera FSD crece demasiado, lanza EXACT_LIMIT_EXCEEDED en vez de aproximar en silencio.',
      'Reed-Solomon GF(256) limita n ≤ 255; no se prueba en radios reales.',
      'No hay certificación ni revisión independiente todavía.',
    ],
  };

  const day = new Date().toISOString().slice(0, 10);
  const dir = join(ROOT, 'evidence', 'research', day);
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = join(dir, `deadline-redundancy-${stamp}.json`);
  writeFileSync(file, `${JSON.stringify(evidence, null, 2)}\n`);
  writeFileSync(join(ROOT, 'evidence', 'research', 'latest.json'), `${JSON.stringify({ ...evidence, evidenceFile: relative(ROOT, file) }, null, 2)}\n`);

  console.log('SENDA · investigación redundancia con plazo');
  console.log(`Teorema: DP exacto con poda FSD (condicional al modelo) · ${exactVsBruteResult.instances} instancias vs fuerza bruta, error máx ${exactVsBruteResult.maxAbsError.toExponential(2)}`);
  console.log(`Plazo ${DEADLINE_MS} ms · independiente: exacto p=${independent.exact.probability.toFixed(4)} ${independent.exact.counts.map((c) => `${c.id}:${c.count}`).join(' ')} · greedy p=${independent.greedy.probability.toFixed(4)} · uniforme p=${independent.uniform.probability.toFixed(4)}`);
  console.log(`Plazo ${DEADLINE_MS} ms · correlacionado: exacto p=${correlated.exact.probability.toFixed(4)} ${correlated.exact.counts.map((c) => `${c.id}:${c.count}`).join(' ')} · greedy p=${correlated.greedy.probability.toFixed(4)} · uniforme p=${correlated.uniform.probability.toFixed(4)}`);
  console.log(`Greedy: brecha en ${gap.gaps}/${gap.total} (${(100 * (gap.fractionWithGap ?? 0)).toFixed(1)} %), máxima ${gap.maxGap.toFixed(4)}; primer contraejemplo ${gap.first ? `${gap.first.failureModel} k=${gap.first.k} B=${gap.first.budget}` : 'no encontrado'}`);
  console.log(`Monte Carlo RS: independiente pred=${mcIndependent.predicted.toFixed(4)} emp=${mcIndependent.empirical.toFixed(4)} (4σ=${mcIndependent.fourSigma.toFixed(4)}, errores=${mcIndependent.decodeErrors}); correlacionado pred=${mcCorrelated.predicted.toFixed(4)} emp=${mcCorrelated.empirical.toFixed(4)} (4σ=${mcCorrelated.fourSigma.toFixed(4)}, errores=${mcCorrelated.decodeErrors})`);
  console.log(`Presupuesto mínimo 99 % (independiente): ${minBudget.feasible ? `${minBudget.totalBlocks} fragmentos p=${minBudget.probability.toFixed(4)}` : minBudget.reason}`);
  console.log(`evidencia: ${relative(ROOT, file)}`);
}

main();
