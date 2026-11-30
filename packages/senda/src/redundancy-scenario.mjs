// @ts-check
/**
 * SENDA · Escenario vivo de redundancia con plazo (para la web y para pruebas).
 *
 * Une el asignador exacto (`deadline-redundancy.mjs`) con el código Reed-Solomon real
 * (`erasure.mjs`) para que una página pueda:
 *  - calcular en el navegador la asignación exacta, el greedy y el uniforme;
 *  - simular una llegada de fragmentos con semilla fija;
 *  - reconstruir el mensaje con cualquier k fragmentos y decir si se reconstruyó o no.
 *
 * Veracidad: las probabilidades son del modelo declarado; la simulación es una muestra,
 * no una medición de red. Los portadores por defecto son un escenario, no una red real.
 */
import { allocateExact, allocateGreedy, probabilityFor, assignShards } from './deadline-redundancy.mjs';
import { encodeShards, decodeShards } from './erasure.mjs';

export const DEFAULT_TEXT = 'SENDA · mensaje de socorro · reconstruido con k fragmentos';

/** Escenario declarado: no son mediciones de una red real. */
export const BEARERS = Object.freeze([
  { id: 'SAT', label: 'Satélite NTN', q: 0.55, latencyMs: 1800, color: '#91d7e8', kind: 'satellite' },
  { id: 'LTE', label: 'LTE / 5G', q: 0.70, latencyMs: 450, color: '#34d399', kind: 'lte' },
  { id: 'BLE', label: 'Bluetooth', q: 0.40, latencyMs: 120, color: '#fbbf24', kind: 'ble' },
  { id: 'ACU', label: 'Sonido', q: 0.25, latencyMs: 9000, color: '#ff7756', kind: 'acoustic' },
]);

export const DEFAULT_PARAMS = Object.freeze({ k: 3, budget: 7, deadlineMs: 2000, failureModel: 'INDEPENDENT_SHARDS' });

function apiPaths(bearers) {
  return bearers.map((b) => ({ id: b.id, successProbability: b.q, latencyMs: b.latencyMs }));
}
function withBearer(counts, bearers) {
  return counts.map((c) => ({ ...c, bearer: bearers.find((b) => b.id === c.id) ?? null }));
}

/**
 * Calcula el escenario: exacto, greedy y uniforme, con los mismos portadores y plazo.
 * @param {{bearers?:ReadonlyArray<{id:string,label:string,q:number,latencyMs:number,color:string,kind:string}>, k?:number, budget?:number, deadlineMs?:number, failureModel?:string}} [params]
 */
export function buildScenario({ bearers = BEARERS, k = DEFAULT_PARAMS.k, budget = DEFAULT_PARAMS.budget, deadlineMs = DEFAULT_PARAMS.deadlineMs, failureModel = DEFAULT_PARAMS.failureModel } = {}) {
  const paths = apiPaths(bearers);
  const exact = allocateExact({ paths, k, budget, deadlineMs, failureModel });
  const greedy = allocateGreedy({ paths, k, budget, deadlineMs, failureModel });
  const eligible = paths.filter((p) => p.latencyMs <= deadlineMs && p.successProbability > 0);
  const uniformRaw = new Array(eligible.length).fill(0);
  if (eligible.length) for (let i = 0; i < budget; i++) uniformRaw[i % eligible.length]++;
  const uniformProbability = eligible.length ? probabilityFor({ paths: eligible, counts: uniformRaw, k, failureModel }) : 0;
  const uniformCounts = paths.map((p) => {
    const i = eligible.findIndex((x) => x.id === p.id);
    return { id: p.id, count: i >= 0 ? uniformRaw[i] : 0, successProbability: p.successProbability, latencyMs: p.latencyMs, eligible: i >= 0 };
  });
  return {
    input: { k, budget, deadlineMs, failureModel },
    exact: { ...exact, counts: withBearer(exact.counts, bearers) },
    greedy: { ...greedy, counts: withBearer(greedy.counts, bearers) },
    uniform: { probability: uniformProbability, counts: withBearer(uniformCounts, bearers) },
    bars: [
      { id: 'exact', label: 'Exacto (DP FSD)', probability: exact.probability, color: '#34d399' },
      { id: 'greedy', label: 'Greedy', probability: greedy.probability, color: '#fbbf24' },
      { id: 'uniform', label: 'Uniforme', probability: uniformProbability, color: '#93a7b1' },
    ],
    eligible: exact.eligible ?? [],
    excluded: exact.excluded ?? [],
    improvedVsGreedy: exact.probability - greedy.probability,
    improvedVsUniform: exact.probability - uniformProbability,
    truth: 'CALCULATED_BY_DEADLINE_REDUNDANCY_MODEL',
  };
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

/**
 * Una muestra de llegada y reconstrucción real con Reed-Solomon.
 * @param {{scenario:ReturnType<typeof buildScenario>, seed?:number, text?:string}} p
 */
export function simulateRun({ scenario, seed = 20261129, text = DEFAULT_TEXT }) {
  const k = scenario.input.k;
  const counts = scenario.exact.counts.map((c) => c.count);
  const total = counts.reduce((a, b) => a + b, 0);
  if (total < k) return { ok: false, reason: 'NO_BUDGET', received: 0, needed: k, total, arrivals: [], seed, text, decodedText: null };
  const data = new TextEncoder().encode(text);
  const enc = encodeShards(data, k, total);
  const shardPath = assignShards(counts);
  const rand = mulberry32(seed);
  const correlated = scenario.input.failureModel === 'CORRELATED_PATH_OUTAGE';
  const pathOk = correlated ? scenario.exact.counts.map((c) => rand() < c.successProbability) : null;
  const arrivals = [];
  for (let idx = 0; idx < total; idx++) {
    const pathIndex = shardPath[idx];
    const c = scenario.exact.counts[pathIndex];
    const ok = correlated ? pathOk[pathIndex] : rand() < c.successProbability;
    const jitter = Math.floor(rand() * 120);
    arrivals.push({
      shardIndex: idx,
      pathIndex,
      bearerId: c.id,
      bearerLabel: c.bearer?.label ?? c.id,
      color: c.bearer?.color ?? '#eef3f4',
      ok,
      realLatencyMs: c.latencyMs + jitter,
    });
  }
  const received = arrivals.filter((a) => a.ok).map((a) => ({ index: a.shardIndex, data: enc.shards[a.shardIndex] }));
  let decodedText = null, decodeError = null;
  if (received.length >= k) {
    try {
      const out = decodeShards(received.slice(0, k), { k, len: data.length });
      decodedText = new TextDecoder().decode(out);
    } catch (e) {
      decodeError = String(e?.message ?? e);
    }
  }
  return {
    ok: decodedText === text,
    received: received.length,
    needed: k,
    total,
    arrivals,
    seed,
    text,
    decodedText,
    decodeError,
    correlation: scenario.input.failureModel,
    mds: 'Reed-Solomon GF(256)',
    modelProbability: scenario.exact.probability,
  };
}

/** PRNG determinista para botones «nueva muestra» sin inventar resultados. */
export function seedFromNow(now = Date.now()) { return now >>> 0; }
