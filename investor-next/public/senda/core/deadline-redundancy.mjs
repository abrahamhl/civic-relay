// @ts-check
/**
 * SENDA · Asignación de redundancia con plazo para multi-portador.
 *
 * Problema: un mensaje se codifica con un código de borrado k-de-n (Reed-Solomon MDS de
 * `erasure.mjs`). Cada fragmento viaja por un portador distinto (satélite NTN, LTE, BLE,
 * acústico, SMS…). Cada portador tiene una probabilidad de éxito y una latencia. Con un
 * presupuesto de n fragmentos y un plazo T, ¿cuántos fragmentos mandamos por cada portador
 * para maximizar P(≥ k fragmentos lleguen antes de T)?
 *
 * Resultado principal: para presupuestos pequeños (n ≤ 255 por GF(256)), un DP exacto que
 * conserva solo las distribuciones no dominadas en primer orden estocástico (FSD) resuelve
 * el problema sin aproximación. La poda FSD es segura porque la convolución con variables
 * independientes preserva FSD; si una distribución domina a otra en el mismo estado (i, b),
 * cualquier extensión futura mantiene la dominancia y la dominada no puede ser óptima.
 *
 * Dos modelos de fallo, ambos declarados:
 *  - INDEPENDENT_SHARDS: cada fragmento del mismo portador falla de forma independiente
 *    (útil si se reenvía en el tiempo o se entrelaza).
 *  - CORRELATED_PATH_OUTAGE: si un portador cae, caen todos sus fragmentos (apagón de una
 *    torre, pérdida de un satélite, bloqueo de una ruta). Es el modelo conservador.
 *
 * No se afirma que el modelo sea la realidad: q y latencia son parámetros que hay que
 * estimar; la validación física sigue pendiente. Lo que sí está demostrado es la exactitud
 * del DP bajo estos modelos y la integración con el código MDS real.
 */

export const FAILURE_MODELS = Object.freeze(['INDEPENDENT_SHARDS', 'CORRELATED_PATH_OUTAGE']);
export const MAX_BLOCKS = 255; // GF(256): n ≤ 255 en erasure.mjs
const EPS = 1e-12;
const MAX_FRONTIER_DEFAULT = 4000;

const LOG_FACT = (() => {
  const a = new Float64Array(MAX_BLOCKS + 2);
  for (let i = 1; i < a.length; i++) a[i] = a[i - 1] + Math.log(i);
  return a;
})();
const logChoose = (n, j) => LOG_FACT[n] - LOG_FACT[j] - LOG_FACT[n - j];

const zeros = (k) => new Float64Array(k + 1);
const oneAtZero = (k) => { const v = zeros(k); v[0] = 1; return v; };

function assertInt(name, value, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new RangeError(`${name} debe ser entero en [${min}, ${max}]`);
}
function assertPaths(paths) {
  if (!Array.isArray(paths) || paths.length === 0) throw new TypeError('paths debe ser un array no vacío');
  for (const [i, p] of paths.entries()) {
    if (!p || typeof p.id !== 'string' || p.id.length === 0) throw new TypeError(`paths[${i}].id requerido`);
    if (!Number.isFinite(p.successProbability) || p.successProbability < 0 || p.successProbability > 1) throw new RangeError(`paths[${i}].successProbability debe estar en [0,1]`);
    if (!Number.isFinite(p.latencyMs) || p.latencyMs < 0) throw new RangeError(`paths[${i}].latencyMs debe ser ≥ 0`);
  }
}
function assertModel(failureModel) {
  if (!FAILURE_MODELS.includes(failureModel)) throw new Error(`failureModel inválido: ${failureModel}`);
}

/**
 * PMF de Binomial(c, q) truncada en k: devuelve vector longitud k+1 con la masa de ≥k en [k].
 * Calculada en espacio logarítmico para que q≈1 y c grande no desborden.
 * @returns {Float64Array}
 */
export function binomialCapped(c, q, k) {
  assertInt('c', c, 0, MAX_BLOCKS);
  assertInt('k', k, 1, MAX_BLOCKS);
  if (!(q >= 0 && q <= 1)) throw new RangeError('q debe estar en [0,1]');
  const pmf = zeros(k);
  if (c === 0) { pmf[0] = 1; return pmf; }
  if (q <= 0) { pmf[0] = 1; return pmf; }
  if (q >= 1) { pmf[Math.min(k, c)] = 1; return pmf; }
  const lq = Math.log(q), l1q = Math.log1p(-q);
  const logs = new Float64Array(c + 1);
  let maxLog = -Infinity;
  for (let j = 0; j <= c; j++) {
    const v = logChoose(c, j) + j * lq + (c - j) * l1q;
    logs[j] = v;
    if (v > maxLog) maxLog = v;
  }
  let total = 0;
  const raw = new Float64Array(c + 1);
  for (let j = 0; j <= c; j++) { raw[j] = Math.exp(logs[j] - maxLog); total += raw[j]; }
  for (let j = 0; j <= c; j++) pmf[Math.min(k, j)] += raw[j] / total;
  return pmf;
}

/** Convoluciona una distribución de éxitos con c fragmentos independientes de probabilidad q. */
export function convolveIndependent(v, c, q, k) {
  const pmf = binomialCapped(c, q, k);
  const out = zeros(k);
  for (let i = 0; i <= k; i++) {
    const vi = v[i];
    if (vi === 0) continue;
    for (let j = 0; j <= k; j++) {
      const pj = pmf[j];
      if (pj === 0) continue;
      out[Math.min(k, i + j)] += vi * pj;
    }
  }
  return out;
}

/** Convoluciona con el modelo de apagón correlacionado: el portador aporta c o 0. */
export function convolveCorrelated(v, c, q, k) {
  const out = zeros(k);
  for (let i = 0; i <= k; i++) {
    const vi = v[i];
    if (vi === 0) continue;
    out[i] += vi * (1 - q);
    out[Math.min(k, i + c)] += vi * q;
  }
  return out;
}

export function convolve(v, c, q, k, failureModel = 'INDEPENDENT_SHARDS') {
  return failureModel === 'CORRELATED_PATH_OUTAGE' ? convolveCorrelated(v, c, q, k) : convolveIndependent(v, c, q, k);
}

/** ¿La distribución a domina a b en primer orden estocástico (todas las colas ≥)? */
export function fsdDominates(a, b, k) {
  let ta = 0, tb = 0;
  for (let t = k; t >= 1; t--) {
    ta += a[t]; tb += b[t];
    if (ta + EPS < tb) return false;
  }
  return true;
}

function pruneFrontier(list, k, maxFrontier) {
  if (list.length <= 1) return list;
  list.sort((a, b) => (b.vec[k] - a.vec[k]) || (a.maxLatMs - b.maxLatMs));
  const kept = [];
  for (const cand of list) {
    let dominated = false;
    for (const kp of kept) if (fsdDominates(kp.vec, cand.vec, k)) { dominated = true; break; }
    if (dominated) continue;
    for (let i = kept.length - 1; i >= 0; i--) if (fsdDominates(cand.vec, kept[i].vec, k)) kept.splice(i, 1);
    kept.push(cand);
    if (kept.length > maxFrontier) {
      const err = new Error(`EXACT_LIMIT_EXCEEDED: frontera FSD > ${maxFrontier}`);
      // @ts-ignore
      err.code = 'EXACT_LIMIT_EXCEEDED';
      throw err;
    }
  }
  return kept;
}

/**
 * Probabilidad de ≥k éxitos para unos counts dados (alineados con paths).
 * @param {{paths:Array<{id:string,successProbability:number,latencyMs:number}>, counts:number[], k:number, failureModel?:string, deadlineMs?:number}} p
 */
export function probabilityFor({ paths, counts, k, failureModel = 'INDEPENDENT_SHARDS', deadlineMs = Infinity }) {
  assertPaths(paths); assertInt('k', k, 1, MAX_BLOCKS); assertModel(failureModel);
  if (!Array.isArray(counts) || counts.length !== paths.length) throw new TypeError('counts debe alinearse con paths');
  let v = oneAtZero(k);
  for (let i = 0; i < paths.length; i++) {
    const c = counts[i];
    assertInt(`counts[${i}]`, c, 0, MAX_BLOCKS);
    if (c === 0 || paths[i].latencyMs > deadlineMs) continue;
    v = convolve(v, c, paths[i].successProbability, k, failureModel);
  }
  return v[k];
}

function resultFrom(paths, countsAll, k, budget, failureModel, probability, maxLatencyMs, method, excluded) {
  const totalBlocks = countsAll.reduce((a, b) => a + b, 0);
  const excludedIds = new Set(excluded.map((e) => e.id));
  return {
    feasible: true,
    exact: method === 'EXACT_FSD_DP',
    method,
    failureModel,
    k,
    budget,
    totalBlocks,
    n: totalBlocks,
    probability,
    maxLatencyMs,
    counts: paths.map((p, i) => ({
      id: p.id,
      count: countsAll[i],
      successProbability: p.successProbability,
      latencyMs: p.latencyMs,
      eligible: !excludedIds.has(p.id),
    })),
    excluded,
  };
}

/**
 * DP exacto con poda FSD. Devuelve la asignación de fragmentos por portador que maximiza
 * P(≥k éxitos antes del plazo), bajo el modelo de fallo declarado.
 */
export function allocateExact({ paths, k, budget, deadlineMs = Infinity, failureModel = 'INDEPENDENT_SHARDS', maxFrontier = MAX_FRONTIER_DEFAULT }) {
  assertPaths(paths); assertInt('k', k, 1, MAX_BLOCKS); assertInt('budget', budget, 0, MAX_BLOCKS); assertModel(failureModel);
  if (budget < k) return { feasible: false, reason: 'BUDGET_BELOW_K', k, budget, failureModel, totalBlocks: 0, probability: 0, counts: paths.map((p) => ({ id: p.id, count: 0 })) };
  const eligible = [], excluded = [];
  for (const p of paths) {
    if (p.latencyMs > deadlineMs) excluded.push({ id: p.id, reason: 'LATENCY_OVER_DEADLINE', latencyMs: p.latencyMs });
    else if (p.successProbability <= 0) excluded.push({ id: p.id, reason: 'ZERO_SUCCESS_PROBABILITY' });
    else eligible.push(p);
  }
  if (eligible.length === 0) return { feasible: false, reason: 'NO_PATH_WITHIN_DEADLINE', k, budget, failureModel, totalBlocks: 0, probability: 0, counts: paths.map((p) => ({ id: p.id, count: 0 })), excluded };

  /** @type {Map<number, Array<{vec:Float64Array, counts:number[], maxLatMs:number}>>} */
  let states = new Map([[0, [{ vec: oneAtZero(k), counts: [], maxLatMs: 0 }]]]);
  for (const path of eligible) {
    /** @type {Map<number, Array<{vec:Float64Array, counts:number[], maxLatMs:number}>>} */
    const next = new Map();
    for (const [b, list] of states) {
      for (const st of list) {
        // Bajo apagón correlacionado, un portador que ya aporta k fragmentos satura el umbral:
        // añadir más allá de k no cambia el evento. Capar en k es exacto y reduce el DP.
        const maxC = failureModel === 'CORRELATED_PATH_OUTAGE' ? Math.min(budget - b, k) : budget - b;
        for (let c = 0; c <= maxC; c++) {
          const vec = convolve(st.vec, c, path.successProbability, k, failureModel);
          const counts = [...st.counts, c];
          const maxLatMs = c > 0 ? Math.max(st.maxLatMs, path.latencyMs) : st.maxLatMs;
          const bucket = next.get(b + c);
          if (bucket) bucket.push({ vec, counts, maxLatMs });
          else next.set(b + c, [{ vec, counts, maxLatMs }]);
        }
      }
    }
    for (const [b, list] of next) next.set(b, pruneFrontier(list, k, maxFrontier));
    states = next;
  }

  let best = null;
  for (const [b, list] of states) {
    for (const st of list) {
      const p = st.vec[k];
      if (!best || p > best.p + EPS
        || (Math.abs(p - best.p) <= EPS && (b < best.b
          || (b === best.b && (st.maxLatMs < best.st.maxLatMs
            || (st.maxLatMs === best.st.maxLatMs && st.counts.join(',').localeCompare(best.st.counts.join(',')) < 0)))))) {
        best = { b, p, st };
      }
    }
  }
  if (!best) return { feasible: false, reason: 'NO_ALLOCATION', k, budget, failureModel, totalBlocks: 0, probability: 0, counts: paths.map((p) => ({ id: p.id, count: 0 })), excluded };

  const eligibleIndex = new Map(eligible.map((p, i) => [p.id, i]));
  const countsAll = paths.map((p) => eligibleIndex.has(p.id) ? best.st.counts[eligibleIndex.get(p.id)] : 0);
  const res = resultFrom(paths, countsAll, k, budget, failureModel, best.p, best.st.maxLatMs, 'EXACT_FSD_DP', excluded);
  res.eligible = eligible.map((p) => p.id);
  return res;
}

/** Heurística voraz de referencia: en cada paso añade el fragmento con mayor ganancia marginal. */
export function allocateGreedy({ paths, k, budget, deadlineMs = Infinity, failureModel = 'INDEPENDENT_SHARDS' }) {
  assertPaths(paths); assertInt('k', k, 1, MAX_BLOCKS); assertInt('budget', budget, 0, MAX_BLOCKS); assertModel(failureModel);
  if (budget < k) return { feasible: false, reason: 'BUDGET_BELOW_K', k, budget, failureModel, totalBlocks: 0, probability: 0, counts: paths.map((p) => ({ id: p.id, count: 0 })) };
  const eligible = [], excluded = [];
  for (const p of paths) {
    if (p.latencyMs > deadlineMs) excluded.push({ id: p.id, reason: 'LATENCY_OVER_DEADLINE', latencyMs: p.latencyMs });
    else if (p.successProbability <= 0) excluded.push({ id: p.id, reason: 'ZERO_SUCCESS_PROBABILITY' });
    else eligible.push(p);
  }
  if (eligible.length === 0) return { feasible: false, reason: 'NO_PATH_WITHIN_DEADLINE', k, budget, failureModel, totalBlocks: 0, probability: 0, counts: paths.map((p) => ({ id: p.id, count: 0 })), excluded };
  const counts = new Array(eligible.length).fill(0);
  let current = 0;
  for (let step = 0; step < budget; step++) {
    let best = null;
    for (let i = 0; i < eligible.length; i++) {
      const trial = [...counts]; trial[i]++;
      const p = probabilityFor({ paths: eligible, counts: trial, k, failureModel });
      const gain = p - current;
      if (!best || gain > best.gain + EPS
        || (Math.abs(gain - best.gain) <= EPS && (eligible[i].latencyMs < eligible[best.i].latencyMs
          || (eligible[i].latencyMs === eligible[best.i].latencyMs && eligible[i].id.localeCompare(eligible[best.i].id) < 0)))) {
        best = { i, p, gain };
      }
    }
    counts[best.i]++; current = best.p;
  }
  const eligibleIndex = new Map(eligible.map((p, i) => [p.id, i]));
  const countsAll = paths.map((p) => eligibleIndex.has(p.id) ? counts[eligibleIndex.get(p.id)] : 0);
  const maxLatencyMs = paths.reduce((m, p, i) => countsAll[i] > 0 ? Math.max(m, p.latencyMs) : m, 0);
  const res = resultFrom(paths, countsAll, k, budget, failureModel, current, maxLatencyMs, 'GREEDY', excluded);
  res.eligible = eligible.map((p) => p.id);
  return res;
}

function* compositions(total, parts, prefix = []) {
  if (parts === 1) { yield [...prefix, total]; return; }
  for (let c = 0; c <= total; c++) yield* compositions(total - c, parts - 1, [...prefix, c]);
}

/** Fuerza bruta para instancias pequeñas: enumera todas las composiciones del presupuesto. */
export function bruteForceAllocation({ paths, k, budget, deadlineMs = Infinity, failureModel = 'INDEPENDENT_SHARDS' }) {
  assertPaths(paths); assertInt('k', k, 1, MAX_BLOCKS); assertInt('budget', budget, 0, MAX_BLOCKS); assertModel(failureModel);
  const eligible = [], excluded = [];
  for (const p of paths) {
    if (p.latencyMs > deadlineMs) excluded.push({ id: p.id, reason: 'LATENCY_OVER_DEADLINE', latencyMs: p.latencyMs });
    else if (p.successProbability <= 0) excluded.push({ id: p.id, reason: 'ZERO_SUCCESS_PROBABILITY' });
    else eligible.push(p);
  }
  if (eligible.length === 0) return { feasible: false, reason: 'NO_PATH_WITHIN_DEADLINE', k, budget, failureModel, totalBlocks: 0, probability: 0, counts: paths.map((p) => ({ id: p.id, count: 0 })), excluded };
  if (budget < k) return { feasible: false, reason: 'BUDGET_BELOW_K', k, budget, failureModel, totalBlocks: 0, probability: 0, counts: paths.map((p) => ({ id: p.id, count: 0 })) };
  let best = null;
  for (const counts of compositions(budget, eligible.length)) {
    const p = probabilityFor({ paths: eligible, counts, k, failureModel });
    if (!best || p > best.p + EPS || (Math.abs(p - best.p) <= EPS && counts.join(',').localeCompare(best.counts.join(',')) < 0)) best = { p, counts };
  }
  const eligibleIndex = new Map(eligible.map((p, i) => [p.id, i]));
  const countsAll = paths.map((p) => eligibleIndex.has(p.id) ? best.counts[eligibleIndex.get(p.id)] : 0);
  const maxLatencyMs = paths.reduce((m, p, i) => countsAll[i] > 0 ? Math.max(m, p.latencyMs) : m, 0);
  return resultFrom(paths, countsAll, k, budget, failureModel, best.p, maxLatencyMs, 'BRUTE_FORCE', excluded);
}

/** Presupuesto mínimo (entero) para alcanzar una probabilidad objetivo con el DP exacto. */
export function minBudgetForTarget({ paths, k, target, deadlineMs = Infinity, failureModel = 'INDEPENDENT_SHARDS', maxBudget = Math.min(MAX_BLOCKS, 64) }) {
  assertPaths(paths); assertInt('k', k, 1, MAX_BLOCKS); assertInt('maxBudget', maxBudget, k, MAX_BLOCKS);
  if (!(target >= 0 && target <= 1)) throw new RangeError('target debe estar en [0,1]');
  for (let b = k; b <= maxBudget; b++) {
    const r = allocateExact({ paths, k, budget: b, deadlineMs, failureModel });
    if (r.feasible && r.probability + EPS >= target) return { ...r, target, minBudget: b };
  }
  return { feasible: false, reason: 'TARGET_NOT_REACHED', target, maxBudget, k, failureModel, deadlineMs };
}

/** Frontera plazo→mejor asignación (útil para decidir cuánto se gana al aceptar más latencia). */
export function deadlineFrontier({ paths, k, budget, deadlines, failureModel = 'INDEPENDENT_SHARDS' }) {
  if (!Array.isArray(deadlines) || deadlines.length === 0) throw new TypeError('deadlines debe ser un array no vacío');
  return [...deadlines].sort((a, b) => a - b).map((deadlineMs) => ({ deadlineMs, ...allocateExact({ paths, k, budget, deadlineMs, failureModel }) }));
}

/** Mapa fragmento→índice de portador para repartir los shards del código MDS. */
export function assignShards(counts) {
  if (!Array.isArray(counts)) throw new TypeError('counts debe ser un array');
  const out = [];
  counts.forEach((c, i) => {
    const n = typeof c === 'number' ? c : c?.count;
    assertInt(`counts[${i}]`, n, 0, MAX_BLOCKS);
    for (let j = 0; j < n; j++) out.push(i);
  });
  return out;
}
