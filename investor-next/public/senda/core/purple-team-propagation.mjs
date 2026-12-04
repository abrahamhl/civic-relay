// @ts-check
/**
 * SENDA · Ingeniería Purple Team de Producto y Propagación Adversaria (`purple-team-propagation.mjs`)
 *
 * Propósito:
 *   Evaluar de forma cerrada (Red Team en gemelo digital determinista ↔ Blue Team verificable)
 *   cinco vulnerabilidades estructurales reales tanto DENTRO de los módulos de SENDA como en su
 *   PROPAGACIÓN oportunista, epidémica y multicanal, sin rebautizar algoritmos clásicos como
 *   invenciones propias y sin ejecutar acciones ofensivas sobre redes o espectro real.
 *
 * Reglas de veracidad (CLAUDE.md / AGENTS.md):
 *   - Todas las campañas adversarias en memoria devuelven `basis: 'SIMULATION'` y
 *     `hardwareRfChamberMeasured: false`.
 *   - Cada función cita explícitamente sus ladrillos matemáticos clásicos (`priorArt`).
 *   - Cada detector incorpora puerta explícita contra falsos positivos bajo ruido/partición benigna.
 */

import { encodeShards, decodeShards, gfMul, gfInv } from './erasure.mjs';
import { createSurvivalRelay } from './survival-relay.mjs';
import { marzullo } from './witness-clock.mjs';
import { rng } from './offline-alert-sim.mjs';

/**
 * @template T
 * @param {T} v
 * @param {string} name
 * @param {(x: T) => boolean} pred
 * @returns {T}
 */
function req(v, name, pred) {
  if (!pred(v)) throw new RangeError(`parámetro requerido y válido: ${name}`);
  return v;
}

/** Entropía binaria H_b(p) en bits. */
function binaryEntropyBits(p) {
  if (p <= 0 || p >= 1) return 0;
  return -p * Math.log2(p) - (1 - p) * Math.log2(1 - p);
}

/** Distancia geodésica Haversine en metros. */
function haversineM(lat1, lon1, lat2, lon2) {
  const R = 6_371_000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}


/**
 * Solucionador exacto de asignación bipartita de peso máximo (programación dinámica sobre máscaras).
 * Devuelve la precisión determinista, la precisión MAP invariante a permutación y la entropía
 * condicional media. Es un adversario ESTADÍSTICO declarado: asume que conoce la matriz de
 * verosimilitud y el prior uniforme; no es una garantía de anonimato.
 */
function solveBipartiteAssignment(scoreMatrix) {
  const K = scoreMatrix.length;
  if (K < 1 || scoreMatrix.some((r) => !Array.isArray(r) || r.length !== K)) throw new RangeError('matriz de asignación KxK requerida');
  const sizeMask = 1 << K;
  const dp = new Float64Array(sizeMask).fill(-Infinity);
  const ways = new Float64Array(sizeMask).fill(0);
  const parentCol = new Int16Array(sizeMask).fill(-1);
  dp[0] = 0; ways[0] = 1;
  const EPS_TIE = 1e-9;
  for (let mask = 0; mask < sizeMask - 1; mask++) {
    let row = 0, m = mask;
    while (m) { row += m & 1; m >>= 1; }
    if (row >= K) continue;
    for (let col = 0; col < K; col++) {
      if ((mask & (1 << col)) !== 0) continue;
      const cand = dp[mask] + scoreMatrix[row][col];
      const next = mask | (1 << col);
      if (cand > dp[next] + EPS_TIE) { dp[next] = cand; ways[next] = ways[mask]; parentCol[next] = col; }
      else if (Math.abs(cand - dp[next]) <= EPS_TIE) ways[next] += ways[mask];
    }
  }
  const assignment = new Array(K).fill(0);
  let curMask = sizeMask - 1;
  for (let row = K - 1; row >= 0; row--) {
    const col = parentCol[curMask];
    if (col < 0) break;
    assignment[row] = col;
    curMask ^= 1 << col;
  }
  let correctDeterministic = 0, posteriorEntropySum = 0, posteriorMapAccSum = 0;
  for (let i = 0; i < K; i++) {
    if (assignment[i] === i) correctDeterministic++;
    const colScores = scoreMatrix.map((r) => r[i]);
    const mx = Math.max(...colScores);
    const weights = colScores.map((sc) => Math.exp(sc - mx));
    const Z = weights.reduce((a, b) => a + b, 0);
    let hCol = 0, maxPr = 0;
    for (const w of weights) {
      const pr = w / Z;
      if (pr > maxPr) maxPr = pr;
      if (pr > 1e-12) hCol -= pr * Math.log2(pr);
    }
    posteriorEntropySum += hCol / K;
    posteriorMapAccSum += maxPr / K;
  }
  const tiedOptimalMatchings = ways[sizeMask - 1];
  const precision = tiedOptimalMatchings <= 1.5 ? correctDeterministic / K : posteriorMapAccSum;
  return {
    precision: +precision.toFixed(4),
    deterministicPrecision: +(correctDeterministic / K).toFixed(4),
    mapPrecision: +posteriorMapAccSum.toFixed(4),
    meanConditionalEntropyBits: +(posteriorEntropySum).toFixed(4),
    tiedOptimalMatchings,
  };
}

/** Entropía media por columna (bits) de una matriz de puntuaciones, sin asumir un prior no uniforme. */
function meanConditionalEntropyBits(scoreMatrix) {
  const K = scoreMatrix.length;
  let sum = 0;
  for (let i = 0; i < K; i++) {
    const col = scoreMatrix.map((r) => r[i]);
    const mx = Math.max(...col);
    const w = col.map((x) => Math.exp(x - mx));
    const Z = w.reduce((a, b) => a + b, 0);
    let h = 0;
    for (const x of w) { const pr = x / Z; if (pr > 1e-12) h -= pr * Math.log2(pr); }
    sum += h / K;
  }
  return +sum.toFixed(4);
}

/** Puntación de verosimilitud declarada: tiempo entre llegadas + tamaño de ráfaga (+ tamaño de fragmento si existe). */
function epochLinkScoreMatrix(flows) {
  return flows.map((fi) => flows.map((fjObs) => {
    const lamSec = Math.max(1e-4, fi.ratePerMin / 60);
    const dt = Math.max(0.1, fjObs.nextInterArrivalSec);
    const logTime = Math.log(lamSec) - lamSec * dt;
    const logSize = -1.35 * Math.abs(fi.burstShards - fjObs.nextBurstShards);
    const sizePenalty = Number.isFinite(fi.shardSizeBytes) && Number.isFinite(fjObs.nextShardSizeBytes)
      ? -0.02 * Math.abs(fi.shardSizeBytes - fjObs.nextShardSizeBytes) : 0;
    return logTime + logSize + sizePenalty;
  }));
}

/** Fila i de la matriz generadora sistemática de Cauchy sobre GF(2^8) idéntica a erasure.mjs. */
function cauchyGenRow(i, k) {
  const row = new Uint8Array(k);
  if (i < k) {
    row[i] = 1;
    return row;
  }
  for (let j = 0; j < k; j++) row[j] = gfInv(i ^ j);
  return row;
}

/** Inversión exacta sobre GF(2^8) para proyección de síndrome ligero. */
function invertGf256(M, k) {
  const A = M.map((r) => Uint8Array.from(r));
  const I = Array.from({ length: k }, (_, i) => {
    const r = new Uint8Array(k);
    r[i] = 1;
    return r;
  });
  for (let c = 0; c < k; c++) {
    let p = c;
    while (p < k && A[p][c] === 0) p++;
    if (p === k) throw new Error('submatriz singular en GF(256)');
    [A[c], A[p]] = [A[p], A[c]];
    [I[c], I[p]] = [I[p], I[c]];
    const inv = gfInv(A[c][c]);
    for (let j = 0; j < k; j++) {
      A[c][j] = gfMul(A[c][j], inv);
      I[c][j] = gfMul(I[c][j], inv);
    }
    for (let r = 0; r < k; r++) {
      if (r !== c && A[r][c] !== 0) {
        const f = A[r][c];
        for (let j = 0; j < k; j++) {
          A[r][j] ^= gfMul(f, A[c][j]);
          I[r][j] ^= gfMul(f, I[c][j]);
        }
      }
    }
  }
  return I;
}

/* ============================================================================
 * PT-01 · Descubrimiento Purple 1:
 * Enlace Inter-Época sobre Buzones Rotatorios (rotating-mailbox.mjs)
 * ↔ Defensa de Rejilla Cuantizada + Chaff Acotado por Desigualdad de Fano
 * ========================================================================== */

/**
 * Evalúa cuántas parejas pseudónimas logra re-identificar un relé pasivo al cruzar la frontera
 * de época `e -> e+1` explotando cadencia y tamaño de ráfaga (a pesar del HMAC rotatorio).
 *
 * REMEDIACIÓN PT01 (auditoría científica): NO se afirma que aplicar Fano produzca precisión 1/K.
 * Fano acota el error a partir de la entropía condicional, no la precisión de un adversario concreto.
 * El resultado `blueLinkPrecisionEstimate` es una ESTIMACIÓN HEURÍSTICA bajo el modelo de metadatos
 * declarado; si no se igualan TODOS los metadatos observables (p. ej. tiempos entre llegadas), se
 * declara la fuga residual. La garantía de anonimato es `NONE`.
 *
 * @param {{
 *   flows: Array<{id:string, ratePerMin:number, burstShards:number, nextInterArrivalSec:number,
 *     nextBurstShards:number, shardSizeBytes?:number, nextShardSizeBytes?:number}>,
 *   maxLinkRisk: number,
 *   chaffCostJPerShard: number,
 *   availableChaffBudgetJ: number,
 *   synchronousEpochRelease?: boolean,
 *   batchIntervalSec?: number
 * }} p
 */
export function pt01_auditEpochLinkability(p) {
  const flows = req(p?.flows, 'flows', (v) => {
    if (!Array.isArray(v) || v.length < 2 || v.length > 12) return false;
    const ids = new Set();
    return v.every((f) => {
      if (!f || typeof f !== 'object' || typeof f.id !== 'string' || !f.id.trim() || ids.has(f.id)) return false;
      ids.add(f.id);
      const validShardCount = (n) => Number.isSafeInteger(n) && n >= 0;
      const validOptionalSize = (n) => n === undefined || (Number.isSafeInteger(n) && n > 0);
      return Number.isFinite(f.ratePerMin) && f.ratePerMin > 0
        && Number.isFinite(f.nextInterArrivalSec) && f.nextInterArrivalSec > 0
        && validShardCount(f.burstShards) && validShardCount(f.nextBurstShards)
        && validOptionalSize(f.shardSizeBytes) && validOptionalSize(f.nextShardSizeBytes);
    });
  });
  const maxLinkRisk = req(p.maxLinkRisk, 'maxLinkRisk', (v) => Number.isFinite(v) && v > 0 && v < 1);
  const chaffCostJ = req(p.chaffCostJPerShard, 'chaffCostJPerShard', (v) => Number.isFinite(v) && v > 0);
  const budgetJ = req(p.availableChaffBudgetJ, 'availableChaffBudgetJ', (v) => Number.isFinite(v) && v >= 0);
  const synchronousEpochRelease = p.synchronousEpochRelease !== false;
  if (p.batchIntervalSec !== undefined && !(Number.isFinite(p.batchIntervalSec) && p.batchIntervalSec > 0)) {
    throw new RangeError('parámetro requerido y válido: batchIntervalSec');
  }
  const batchIntervalSec = p.batchIntervalSec !== undefined
    ? p.batchIntervalSec
    : Math.max(...flows.map((f) => f.nextInterArrivalSec));

  const K = flows.length;
  const uniformBaseline = 1 / K;
  const scoreMatrix = epochLinkScoreMatrix(flows);
  const red = solveBipartiteAssignment(scoreMatrix);
  const redLinkPrecision = red.precision;
  const maxEntropyBits = Math.log2(K);
  const leakedBitsBefore = Math.max(0, +(maxEntropyBits - red.meanConditionalEntropyBits).toFixed(4));

  const targetSlotShards = Math.max(...flows.map((f) => Math.max(f.burstShards, f.nextBurstShards)));
  const rawChaffNeeded = flows.reduce((acc, f) => acc + (targetSlotShards - f.nextBurstShards), 0);
  const maxAffordableChaff = Math.floor(budgetJ / chaffCostJ);

  // Metadatos modelados y metadatos que faltan. No se inventa una distribución para los ausentes.
  const metadataCoverage = {
    modeled: ['interArrivalSec', 'burstShards', ...(flows.every((f) => Number.isFinite(f.shardSizeBytes) && Number.isFinite(f.nextShardSizeBytes)) ? ['shardSizeBytes'] : [])],
    missing: [
      ...(flows.every((f) => Number.isFinite(f.shardSizeBytes) && Number.isFinite(f.nextShardSizeBytes)) ? [] : ['shardSizeBytes']),
      'payloadEntropy', 'radioRssi', 'schedulingJitter',
    ],
    note: 'Un adversario con más metadatos puede obtener más precisión que la estimada aquí.',
  };

  const targetErrorProb = Math.max(0, 1 - Math.max(maxLinkRisk, uniformBaseline));
  const fanoRequiredConditionalEntropy = K > 1
    ? binaryEntropyBits(targetErrorProb) + targetErrorProb * Math.log2(Math.max(1, K - 1))
    : 0;

  // Asignación proporcional del presupuesto parcial: cada shard se carga a UN solo flujo.
  // El método de mayores restos conserva la suma exacta y nunca supera el déficit de un flujo.
  let chaffAllocation = flows.map(() => 0);
  let chaffInjectedShards = 0;
  let gate = 'ZERO_CHAFF_HIGH_CROWD_ENTROPY';
  let blue = red;
  let blueLinkPrecisionEstimate = redLinkPrecision;
  let leakedBitsAfter = leakedBitsBefore;

  const alreadyUnlinkable = red.meanConditionalEntropyBits >= fanoRequiredConditionalEntropy
    && redLinkPrecision <= Math.max(maxLinkRisk, uniformBaseline + 0.05);

  if (!alreadyUnlinkable) {
    const affordable = Math.min(maxAffordableChaff, rawChaffNeeded);
    chaffInjectedShards = affordable;
    if (affordable > 0 && rawChaffNeeded > 0) {
      const deficits = flows.map((f) => Math.max(0, targetSlotShards - f.nextBurstShards));
      const exactShares = deficits.map((d) => (affordable * d) / rawChaffNeeded);
      chaffAllocation = exactShares.map((share, i) => Math.min(Math.floor(share), deficits[i]));
      let remainder = affordable - chaffAllocation.reduce((sum, n) => sum + n, 0);
      const priority = exactShares.map((share, i) => ({ i, fraction: share - Math.floor(share), deficit: deficits[i] }))
        .filter((x) => chaffAllocation[x.i] < x.deficit)
        .sort((a, b) => b.fraction - a.fraction || a.i - b.i);
      for (const item of priority) {
        if (remainder <= 0) break;
        chaffAllocation[item.i]++;
        remainder--;
      }
      if (remainder !== 0 || chaffAllocation.reduce((sum, n) => sum + n, 0) !== affordable) {
        throw new Error('PT01 chaff allocation invariant violated');
      }
    }
    // El chaff iguala tamaños. Solo si además se libera en lote síncrono se igualan los tiempos.
    const postFlows = flows.map((f, i) => ({
      ...f,
      nextBurstShards: f.nextBurstShards + chaffAllocation[i],
      nextInterArrivalSec: synchronousEpochRelease && affordable >= rawChaffNeeded ? batchIntervalSec : f.nextInterArrivalSec,
    }));
    blue = solveBipartiteAssignment(epochLinkScoreMatrix(postFlows));
    blueLinkPrecisionEstimate = blue.precision;
    leakedBitsAfter = Math.max(0, +(maxEntropyBits - blue.meanConditionalEntropyBits).toFixed(4));

    if (affordable < rawChaffNeeded) {
      gate = 'PARTIAL_CHAFF_ENERGY_CAPPED';
    } else if (synchronousEpochRelease) {
      gate = blueLinkPrecisionEstimate <= Math.max(maxLinkRisk, uniformBaseline)
        ? 'EPOCH_BATCH_AND_CHAFF_APPLIED'
        : 'PARTIAL_METADATA_RATE_OR_TIMING_LEAK';
    } else {
      gate = 'CHAFF_SIZE_EQUALIZED_BUT_TIMING_LEAK';
    }
  }

  return {
    id: 'PT01',
    basis: 'SIMULATION',
    priorArt: 'Chaum mix-batches (1981) + Kesdogan disclosure model (1998) + Fano inequality (entropy/error bound, not precision) + exact bitmask bipartite assignment',
    anonymitySetSize: K,
    uniformRandomGuess: +uniformBaseline.toFixed(4),
    redLinkPrecision,
    blueLinkPrecisionEstimate,
    // Alias de compatibilidad: NO es una garantía.
    blueLinkPrecision: blueLinkPrecisionEstimate,
    blueLinkPrecisionIsGuarantee: false,
    precisionClaim: 'HEURISTIC_ESTIMATE_FROM_DECLARED_FEATURES_NOT_A_GUARANTEE',
    guarantee: 'NONE',
    adversaryModel: 'MAX_LIKELIHOOD_BIPARTITE_ASSIGNMENT_WITH_UNIFORM_PRIOR',
    statisticalAdversary: {
      method: 'EXACT_ASSIGNMENT_DP',
      deterministicPrecision: red.deterministicPrecision,
      mapPrecision: red.mapPrecision,
      meanConditionalEntropyBits: red.meanConditionalEntropyBits,
      tiedOptimalMatchings: red.tiedOptimalMatchings,
      note: 'Asume conocimiento de la matriz de verosimilitud y prior uniforme; no es una cota universal.',
    },
    metadataCoverage,
    fano: {
      applicableOnlyUnderModel: true,
      requiredConditionalEntropy: +fanoRequiredConditionalEntropy.toFixed(4),
      note: 'Fano liga entropía condicional y error, no demuestra precisión 1/K para un adversario concreto.',
    },
    leakedBitsBefore,
    leakedBitsAfter,
    chaffInjectedShards,
    chaffAllocation: flows.map((f, i) => ({
      flowId: f.id,
      addedShards: chaffAllocation[i],
      resultingBurstShards: f.nextBurstShards + chaffAllocation[i],
      remainingDeficitShards: Math.max(0, targetSlotShards - f.nextBurstShards - chaffAllocation[i]),
    })),
    chaffEnergyUsedJ: +(chaffInjectedShards * chaffCostJ).toFixed(3),
    synchronousEpochRelease,
    batchIntervalSec,
    falsePositivePrevented: alreadyUnlinkable,
    gate,
  };
}

/* ============================================================================
 * PT-02 · Descubrimiento Purple 2:
 * Detección de Túneles Wormhole y Retención Selectiva sobre Paquetes Firmados
 * ↔ Cono de Luz Espacio-Temporal RF + puntuación heurística declarada
 * ========================================================================== */

/**
 * Alcances físicos máximos DECLARADOS (no medidos) para un enlace civil en línea de vista despejada.
 * Se pueden sustituir por `bearerMaxRangeM` medido o por el resultado de una campaña RF.
 */
export const PHY_MAX_RANGE_M = Object.freeze({
  BLE: 450,
  WIFI_DIRECT: 600,
  ACOUSTIC: 120,
  LORA_SUBGHZ: 25_000,
});

/**
 * Audita saltos multi-hop cuyos sobres tienen firmas Ed25519 100 % válidas, pero pueden haber sido
 * teletransportados por un enlace oculto (wormhole) o retenidos selectivamente.
 *
 * REMEDIACIÓN PT02 (auditoría científica): los factores 0.85/2.4/150 NO forman un e-proceso de Ville.
 * Este detector es una PUNTUACIÓN HEURÍSTICA basada en un cono causal físico declarado. Una violación
 * del cono es una imposibilidad bajo el modelo físico declarado (no una prueba estadística de ataque);
 * la retención selectiva es solo una anomalía heurística y NO cuarentena por sí sola. No se afirma
 * ninguna garantía de tasa de falsas alarmas.
 *
 * @param {{
 *   hops: Array<{
 *     hopId: string, relayId: string, bearer: 'BLE'|'WIFI_DIRECT'|'ACOUSTIC'|'LORA_SUBGHZ',
 *     fromLat: number, fromLon: number, toLat: number, toLon: number,
 *     txWitnessIntervals: {lo:number, hi:number}[], rxWitnessIntervals: {lo:number, hi:number}[],
 *     maxFaultyWitnesses: number, maxCarrierSpeedMps?: number,
 *     distanceUncertaintyM?: number, retentionHeuristicSec?: number
 *   }>,
 *   bearerMaxRangeM?: Partial<Record<'BLE'|'WIFI_DIRECT'|'ACOUSTIC'|'LORA_SUBGHZ', number>>,
 *   distanceUncertaintyM?: number
 * }} p
 */
export function pt02_auditWormholeCausalCone(p) {
  const hops = req(p?.hops, 'hops', (v) => Array.isArray(v) && v.length >= 1);
  const maxRange = { ...PHY_MAX_RANGE_M, ...(p.bearerMaxRangeM ?? {}) };
  for (const [k, v] of Object.entries(maxRange)) req(v, `bearerMaxRangeM.${k}`, (x) => Number.isFinite(x) && x > 0);
  const globalDistanceUncertaintyM = Number.isFinite(p.distanceUncertaintyM) ? p.distanceUncertaintyM : 0;
  if (globalDistanceUncertaintyM < 0) throw new RangeError('distanceUncertaintyM >= 0 requerido');

  /** @type {Map<string, number>} */
  const relayHeuristicScore = new Map();
  const quarantinedRelays = new Set();
  const hopAudits = [];

  for (const h of hops) {
    const dMaxPhy = maxRange[h.bearer];
    if (!dMaxPhy) throw new RangeError(`portador desconocido: ${h.bearer}`);
    const vMax = h.maxCarrierSpeedMps ?? 45; // cota conservadora declarada (~162 km/h)
    const distUnc = Number.isFinite(h.distanceUncertaintyM) ? h.distanceUncertaintyM : globalDistanceUncertaintyM;
    const retentionThresholdSec = Number.isFinite(h.retentionHeuristicSec) ? h.retentionHeuristicSec : 7200;

    const mTx = marzullo(h.txWitnessIntervals, h.maxFaultyWitnesses);
    const mRx = marzullo(h.rxWitnessIntervals, h.maxFaultyWitnesses);
    const distM = haversineM(h.fromLat, h.fromLon, h.toLat, h.toLon);

    if (mTx.status !== 'OK' || mRx.status !== 'OK') {
      hopAudits.push({
        hopId: h.hopId, relayId: h.relayId, distM: +distM.toFixed(1),
        verdict: 'ABSTAIN_NO_WITNESS_QUORUM', heuristicStep: 1,
        cumulativeHeuristicScore: +(relayHeuristicScore.get(h.relayId) ?? 1).toFixed(3),
      });
      continue;
    }

    const maxPossibleElapsedSec = Math.max(0, (mRx.hi - mTx.lo) / 1000);
    const minPossibleElapsedSec = (mRx.lo - mTx.hi) / 1000;
    const causalRadiusM = dMaxPhy + vMax * maxPossibleElapsedSec + distUnc;
    const distLowerM = Math.max(0, distM - distUnc);
    const excessRatio = distLowerM / Math.max(1, causalRadiusM);
    const acausalTimeInversion = mRx.hi < mTx.lo;
    const hardCausalViolation = acausalTimeInversion || distLowerM > causalRadiusM + 1e-9;
    const retentionAnomaly = !hardCausalViolation
      && minPossibleElapsedSec > retentionThresholdSec
      && distM < dMaxPhy * 0.5;

    // Puntuación heurística declarada: 1 = sin anomalía; 2 = retención sospechosa; 10 = violación del cono.
    // NO es un e-valor ni un e-proceso: no se usa para afirmar control de falsas alarmas.
    const heuristicStep = hardCausalViolation ? 10 : (retentionAnomaly ? 2 : 1);
    const prevScore = relayHeuristicScore.get(h.relayId) ?? 1;
    const nextScore = Math.min(1e9, prevScore * heuristicStep);
    relayHeuristicScore.set(h.relayId, nextScore);

    // Solo una violación física dura cuarentena; la retención heurística sola no acusa.
    const quarantined = hardCausalViolation;
    if (quarantined) quarantinedRelays.add(h.relayId);

    hopAudits.push({
      hopId: h.hopId,
      relayId: h.relayId,
      distM: +distM.toFixed(1),
      distLowerM: +distLowerM.toFixed(1),
      distanceUncertaintyM: distUnc,
      causalRadiusM: +causalRadiusM.toFixed(1),
      excessRatio: +excessRatio.toFixed(3),
      heuristicStep,
      cumulativeHeuristicScore: +nextScore.toFixed(3),
      verdict: quarantined
        ? (acausalTimeInversion ? 'ACAUSAL_TIME_INVERSION_QUARANTINED' : 'WORMHOLE_OR_ACAUSAL_QUARANTINED')
        : retentionAnomaly
          ? 'SUSPICIOUS_RETENTION_HEURISTIC_NO_QUARANTINE'
          : 'WITHIN_CAUSAL_LIGHT_CONE',
    });
  }

  const maxScore = Math.max(1, ...relayHeuristicScore.values());
  const allBenignClean = quarantinedRelays.size === 0;
  return {
    id: 'PT02',
    basis: 'SIMULATION',
    priorArt: 'Hu-Perrig-Johnson packet leashes (INFOCOM 2003) + Marzullo interval clock (1984) + model-based causal cone',
    detectorType: 'HEURISTIC_PHYSICAL_CONE',
    villeEProcessValid: false,
    falseAlarmGuarantee: 'NONE',
    nullModel: 'H0: propagación dentro de cotas físicas declaradas; una violación es imposibilidad bajo el modelo, no una prueba estadística.',
    physicalBoundsBasis: 'DECLARED_CONSERVATIVE_BOUNDS_NOT_MEASURED',
    bearerMaxRangeM: maxRange,
    maxHeuristicScore: +maxScore.toFixed(3),
    quarantinedRelays: [...quarantinedRelays],
    hopAudits,
    falsePositivePrevented: allBenignClean,
    gate: quarantinedRelays.size > 0
      ? 'WORMHOLE_RELAY_ISOLATED_SENDER_PRESERVED'
      : 'HONEST_STORE_FORWARD_WITHIN_CAUSAL_CONE',
  };
}

/* ============================================================================
 * PT-03 · Descubrimiento Purple 3:
 * Ataque «Vampiro Energético» y Envenenamiento Combinatorio sobre erasure.mjs
 * ↔ Cribado por Síndrome de Subespacio Cauchy GF(2^8) + autenticación HMAC-SHA-256
 * ========================================================================== */

/** HMAC-SHA-256 con WebCrypto (sin dependencias); la clave modela la clave de grupo del sobre. */
async function hmacSha256(keyBytes, data) {
  const key = await globalThis.crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', key, data));
}

function bytesEqual(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array) || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/**
 * Audita el ataque Vampiro y el envenenamiento de fragmentos Reed-Solomon.
 *
 * REMEDIACIÓN PT03 (auditoría científica): la huella de 16 B NO demuestra integridad del fragmento
 * completo. El síndrome Cauchy se conserva como FILTRO PRELIMINAR, pero la decisión final de aceptar
 * un fragmento exige HMAC-SHA-256 sobre TODOS sus bytes. Se añade un ataque que modifica solo bytes
 * posteriores al byte 16: el síndrome no lo ve, la autenticación sí. La clave es de simulación; en
 * producción debe derivarse de la clave de grupo del sobre, nunca viajar con el fragmento.
 *
 * @param {{
 *   payloadBytes: Uint8Array, k: number, n: number,
 *   droppedIndices?: number[], poisonedIndices?: number[], tailPoisonedIndices?: number[],
 *   vampireJunkShards?: number,
 *   batteryConfig: {energyJ:number, sosCostJ:number, sosReserveCount:number, idleW:number, horizonH:number},
 *   perPeerEnergyCapJ: number,
 *   authKey?: Uint8Array
 * }} p
 */
export async function pt03_auditVampireShardSyndrome(p) {
  const payload = req(p?.payloadBytes, 'payloadBytes', (v) => v instanceof Uint8Array && v.length >= 1);
  const k = req(p.k, 'k', (v) => Number.isInteger(v) && v >= 2 && v <= 32);
  const n = req(p.n, 'n', (v) => Number.isInteger(v) && v >= k + 2 && v <= 64);
  const perPeerCapJ = req(p.perPeerEnergyCapJ, 'perPeerEnergyCapJ', (v) => Number.isFinite(v) && v > 0);

  const encoded = encodeShards(payload, k, n);
  const dropped = new Set(p.droppedIndices ?? []);
  const poisoned = new Set(p.poisonedIndices ?? []);
  const tailPoisoned = new Set(p.tailPoisonedIndices ?? []);
  const junkCount = Math.max(0, p.vampireJunkShards ?? 0);
  const authKey = p.authKey instanceof Uint8Array ? p.authKey : globalThis.crypto.getRandomValues(new Uint8Array(32));
  const authKeySource = p.authKey instanceof Uint8Array ? 'PROVIDED_SIMULATION_KEY' : 'EPHEMERAL_SIMULATION_KEY';

  // Etiquetas honestas del emisor: HMAC sobre el fragmento completo.
  const honestTags = new Map();
  for (let i = 0; i < n; i++) honestTags.set(i, await hmacSha256(authKey, encoded.shards[i]));

  // Construir pool recibido en canal oportunista. El atacante no conoce la clave HMAC.
  /** @type {Array<{index:number, data:Uint8Array, peerId:string, authTag:Uint8Array}>} */
  const pool = [];
  const zeroTag = new Uint8Array(32);
  for (let i = 0; i < n; i++) {
    if (dropped.has(i)) continue;
    const copy = Uint8Array.from(encoded.shards[i]);
    const isHead = poisoned.has(i);
    const isTail = tailPoisoned.has(i);
    if (isHead) {
      copy[0] ^= 0xff;
      copy[copy.length - 1] ^= 0x5a;
    }
    // Ataque de cola: modifica SOLO bytes posteriores al byte 16 (la huella de 16 B no lo ve).
    if (isTail) {
      const off = Math.min(copy.length - 1, 16 + 1);
      copy[off] ^= 0xff;
    }
    const attacker = isHead || isTail;
    pool.push({ index: i, data: copy, peerId: attacker ? 'peer-attacker' : `peer-honest-${i % 3}`, authTag: attacker ? zeroTag : honestTags.get(i) });
  }
  for (let j = 0; j < junkCount; j++) {
    const fake = new Uint8Array(encoded.shardSize);
    fake[0] = (j + 17) & 0xff;
    pool.push({ index: (n + j) % 255, data: fake, peerId: 'peer-attacker', authTag: zeroTag });
  }

  const fullDecodeCostJ = 0.045 * (k / 4);
  const sketchScreenCostJ = 0.0012;
  const authVerifyCostJ = 0.0008;
  const attackerTxCostJ = Math.max(1e-4, (poisoned.size + tailPoisoned.size + junkCount) * 0.004);

  let naiveSliceRecovered = false;
  if (pool.length >= k) {
    try {
      const rec = decodeShards(pool.slice(0, k), { k, len: encoded.len });
      naiveSliceRecovered = rec.length === payload.length && rec.every((b, idx) => b === payload[idx]);
    } catch { naiveSliceRecovered = false; }
  }
  const combAttempts = Math.min(2500, Math.max(1, junkCount * 12 + (poisoned.size + tailPoisoned.size) * 18));
  const unmitigatedVictimJ = +(combAttempts * fullDecodeCostJ).toFixed(4);
  const redAmplificationGamma = +(unmitigatedVictimJ / attackerTxCostJ).toFixed(2);

  const survival = createSurvivalRelay(p.batteryConfig);
  /** @type {Map<string, number>} */
  const peerSpentJ = new Map();
  /** @type {Array<{index:number, data:Uint8Array, peerId:string, authTag:Uint8Array}>} */
  const admitted = [];
  const authRejectedIndices = [];
  let rejectedByEnergyCap = 0;
  let blueVictimJ = 0;

  for (const item of pool) {
    const used = peerSpentJ.get(item.peerId) ?? 0;
    if (used + sketchScreenCostJ + authVerifyCostJ > perPeerCapJ || survival.budget() < sketchScreenCostJ + authVerifyCostJ) {
      rejectedByEnergyCap++;
      continue;
    }
    peerSpentJ.set(item.peerId, used + sketchScreenCostJ + authVerifyCostJ);
    blueVictimJ += sketchScreenCostJ + authVerifyCostJ;
    // Autenticación completa: se compara contra el HMAC del fragmento original i (si i < n).
    const expected = item.index < n ? honestTags.get(item.index) : null;
    if (!expected || !bytesEqual(item.authTag, expected)) {
      authRejectedIndices.push(item.index);
      continue;
    }
    admitted.push(item);
  }

  const uniq = [...new Map(admitted.map((x) => [x.index, x])).values()];
  const sketchLen = Math.min(16, encoded.shardSize);
  const sketchExcisedIndices = [];
  let cleanSet = uniq;

  if (uniq.length >= k + 2) {
    const maxTrials = Math.min(uniq.length, k + 3);
    for (let pivotSkip = -1; pivotSkip < maxTrials; pivotSkip++) {
      const basis = [];
      for (let i = 0; i < uniq.length && basis.length < k; i++) if (i !== pivotSkip) basis.push(uniq[i]);
      if (basis.length < k) continue;
      const inv = invertGf256(basis.map((r) => cauchyGenRow(r.index, k)), k);
      const sysSketch = Array.from({ length: k }, () => new Uint8Array(sketchLen));
      for (let j = 0; j < k; j++) {
        for (let r = 0; r < k; r++) {
          const c = inv[j][r];
          if (!c) continue;
          const sh = basis[r].data;
          for (let b = 0; b < sketchLen; b++) sysSketch[j][b] ^= gfMul(c, sh[b]);
        }
      }
      blueVictimJ += sketchScreenCostJ;
      const agreeing = [], disagreeing = [];
      for (const cand of uniq) {
        const row = cauchyGenRow(cand.index, k);
        let match = true;
        for (let b = 0; b < sketchLen; b++) {
          let expected = 0;
          for (let j = 0; j < k; j++) expected ^= gfMul(row[j], sysSketch[j][b]);
          if (expected !== cand.data[b]) { match = false; break; }
        }
        if (match) agreeing.push(cand); else disagreeing.push(cand.index);
      }
      if (agreeing.length >= k + 1) {
        cleanSet = agreeing;
        sketchExcisedIndices.push(...disagreeing);
        break;
      }
    }
  }

  let blueRecovered = false;
  if (cleanSet.length >= k && survival.budget() >= fullDecodeCostJ) {
    const res = survival.selectForContact([{ id: 'rs-decode', fromKey: 'local', kind: 'MESSAGE', costJ: fullDecodeCostJ }]);
    if (res.sent.length === 1) {
      blueVictimJ += fullDecodeCostJ;
      try {
        const decoded = decodeShards(cleanSet.slice(0, k), { k, len: encoded.len });
        blueRecovered = decoded.length === payload.length && decoded.every((b, idx) => b === payload[idx]);
      } catch { blueRecovered = false; }
    }
  }

  const blueAmplificationGamma = +(blueVictimJ / attackerTxCostJ).toFixed(2);
  const pureLossyChannel = poisoned.size === 0 && tailPoisoned.size === 0 && junkCount === 0;
  const tailAttackDetected = tailPoisoned.size > 0 && authRejectedIndices.some((i) => tailPoisoned.has(i));
  const rejectedShardIndices = [...new Set([...sketchExcisedIndices, ...authRejectedIndices])];

  return {
    id: 'PT03',
    basis: 'SIMULATION',
    priorArt: 'Vasserman-Hopper vampire model (IEEE TDSC 2013) + Cauchy MDS syndrome over GF(2^8) as PRELIMINARY filter + HMAC-SHA-256 full-shard authentication + SENDA survival-relay Joule floor',
    naiveSliceRecovered,
    blueRecovered,
    excisedShardIndices: sketchExcisedIndices,
    sketchExcisedShardIndices: sketchExcisedIndices,
    authRejectedShardIndices: authRejectedIndices,
    rejectedShardIndices,
    tailAttackDetected,
    sketchIsAuthentication: false,
    fullAuthentication: true,
    authScheme: 'HMAC-SHA-256 over the complete shard',
    authKeySource,
    authKeyMustBeOutOfBand: true,
    rejectedByEnergyCap,
    redVictimEnergyJ: unmitigatedVictimJ,
    blueVictimEnergyJ: +blueVictimJ.toFixed(4),
    redAmplificationGamma,
    blueAmplificationGamma,
    survivalReserveIntact: survival.energyJ >= survival.reserveJ,
    remainingBatteryJ: +survival.energyJ.toFixed(2),
    reserveFloorJ: +survival.reserveJ.toFixed(2),
    falsePositivePrevented: pureLossyChannel && sketchExcisedIndices.length === 0 && authRejectedIndices.length === 0,
    gate: pureLossyChannel
      ? 'LOSSY_ERASURE_NOT_PENALIZED_AS_VAMPIRE'
      : (authRejectedIndices.length > 0 || sketchExcisedIndices.length > 0)
        ? 'AUTHENTICATED_SHARDS_ONLY_SURVIVAL_FLOOR_INTACT'
        : 'CLEAN_AUTHENTICATED_RECONSTRUCTION',
  };
}

/* ============================================================================
 * PT-04 · Descubrimiento Purple 4:
 * Eclipse Topológico de Lápidas en Difusión Epidémica (offline-alert-sim.mjs)
 * ↔ Conectividad Espectral de Fiedler λ_2(L) + Puentes Ortogonales y Lease-TTL
 * ========================================================================== */

/**
 * Estima la conectividad algebraica de Fiedler λ_2(L) y el vector de Fiedler v_2 del Laplaciano
 * simétrico L = D - A mediante iteración de potencias deflacionada sobre M = (2*d_max)*I - L.
 * Cero dependencias externas, determinista.
 *
 * @param {number} n
 * @param {number[][]} adj
 */
function computeFiedlerSpectralCut(n, adj) {
  const deg = adj.map((row) => row.reduce((a, b) => a + b, 0));
  const dMax = Math.max(1, ...deg);
  const shift = 2 * dMax;

  // Vector constante unitario u0 = (1/sqrt(n)) * 1 (autovector trivial de L con autovalor 0)
  const invSqrtN = 1 / Math.sqrt(n);
  let v = Array.from({ length: n }, (_, i) => ((i * 7 + 3) % 11) - 5);

  const projectOutConstant = (vec) => {
    const mean = vec.reduce((a, b) => a + b, 0) / n;
    for (let i = 0; i < n; i++) vec[i] -= mean;
    const norm = Math.hypot(...vec);
    if (norm < 1e-12) return null;
    for (let i = 0; i < n; i++) vec[i] /= norm;
    return vec;
  };

  if (!projectOutConstant(v)) {
    return { lambda2: 0, fiedlerVector: new Array(n).fill(invSqrtN) };
  }

  // En M = shift*I - L, el mayor autovalor ortogonal a 1 es shift - lambda_2(L)
  for (let it = 0; it < 60; it++) {
    const next = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      let lx = deg[i] * v[i];
      for (let j = 0; j < n; j++) {
        if (adj[i][j] > 0) lx -= adj[i][j] * v[j];
      }
      next[i] = shift * v[i] - lx;
    }
    if (!projectOutConstant(next)) {
      return { lambda2: 0, fiedlerVector: new Array(n).fill(0) };
    }
    v = next;
  }

  // Cociente de Rayleigh v^T L v
  let rayleigh = 0;
  for (let i = 0; i < n; i++) {
    let lv = deg[i] * v[i];
    for (let j = 0; j < n; j++) if (adj[i][j] > 0) lv -= adj[i][j] * v[j];
    rayleigh += v[i] * lv;
  }
  return { lambda2: Math.max(0, +rayleigh.toFixed(5)), fiedlerVector: v };
}

/**
 * Simula el ataque de Eclipse de Lápida (*Tombstone-Drop*): nodos bizantinos situados en un puente
 * topológico reenvían la alerta `A` pero descartan silenciosamente la retirada `R`, derrotando a
 * `PRIORITY_TOMBSTONE` en el subgrafo eclipsado; y demuestra la defensa Blue combinando detección
 * espectral de cuello de botella (Fiedler λ_2), caducidad corta renovable (lease-TTL) y siembra puente.
 *
 * @param {{
 *   n: number,
 *   contacts: Array<{t:number, a:number, b:number, ack?:boolean, start?:number, end?:number}>,
 *   horizonMin: number,
 *   alertSource: number,
 *   alertAtMin: number,
 *   retractionAtMin: number,
 *   alertTtlMin: number,
 *   leaseMin: number,
 *   byzantineTombstoneDroppers: number[],
 *   orthogonalBridgeAvailable: boolean,
 *   bridgeContact?: {t:number, a:number, b:number, ack:boolean, start?:number, end?:number}
 * }} p
 */
export function pt04_auditTombstoneEclipse(p) {
  const n = req(p?.n, 'n', (v) => Number.isInteger(v) && v >= 4 && v <= 120);
  const rawContacts = req(p.contacts, 'contacts', Array.isArray);
  const horizonMin = req(p.horizonMin, 'horizonMin', (v) => Number.isFinite(v) && v > 0);
  const leaseMin = req(p.leaseMin, 'leaseMin', (v) => Number.isFinite(v) && v > 0);
  const droppers = new Set(p.byzantineTombstoneDroppers ?? []);

  const normalized = [];
  let invalidContacts = 0;
  for (const c of rawContacts) {
    if (!c || !Number.isFinite(c.t) || !Number.isInteger(c.a) || !Number.isInteger(c.b) || c.a === c.b
      || c.a < 0 || c.a >= n || c.b < 0 || c.b >= n) { invalidContacts++; continue; }
    const start = Number.isFinite(c.start) ? c.start : c.t;
    const end = Number.isFinite(c.end) ? c.end : c.t;
    if (c.t < start || c.t > end || end < start) { invalidContacts++; continue; }
    normalized.push({ ...c, start, end, ack: c.ack === true });
  }
  const unackedContacts = normalized.filter((c) => !c.ack).length;

  // Grafo de adyacencia agregada solo para el análisis espectral de Fiedler (no como evidencia de entrega).
  const adj = Array.from({ length: n }, () => new Array(n).fill(0));
  for (const c of normalized) { adj[c.a][c.b] = 1; adj[c.b][c.a] = 1; }
  const { lambda2, fiedlerVector } = computeFiedlerSpectralCut(n, adj);

  // Puente ortogonal: debe ser un CONTACTO PROGRAMADO Y CON ACK, no una inyección directa de estado.
  let bridgeContact = null;
  if (p.bridgeContact) {
    const b = p.bridgeContact;
    const start = Number.isFinite(b.start) ? b.start : b.t;
    const end = Number.isFinite(b.end) ? b.end : b.t;
    if (Number.isFinite(b.t) && Number.isInteger(b.a) && Number.isInteger(b.b) && b.a !== b.b
      && b.a >= 0 && b.a < n && b.b >= 0 && b.b < n && b.t >= start && b.t <= end && b.ack === true
      && !droppers.has(b.a) && !droppers.has(b.b)) {
      bridgeContact = { ...b, start, end, ack: true };
    }
  }
  const bridgeSeedScheduled = Boolean(bridgeContact);

  function runTrace({ enableBlueDefense }) {
    const alertArr = new Array(n).fill(Infinity);
    const retractArr = new Array(n).fill(Infinity);
    alertArr[p.alertSource] = p.alertAtMin;
    retractArr[p.alertSource] = p.retractionAtMin;

    // Solo se propaga por contactos con ACK (entrega confirmada) y dentro de su ventana temporal.
    const active = normalized.filter((c) => c.ack && c.t <= horizonMin);
    if (enableBlueDefense && bridgeContact) active.push(bridgeContact);
    active.sort((x, y) => x.t - y.t);

    let retractionEventsAccepted = 0;
    for (const c of active) {
      if (c.t > horizonMin) break;
      // Retirada: solo con ACK y sin nodo bizantino que la descarte.
      if (c.ack && !droppers.has(c.a) && retractArr[c.a] <= c.t && retractArr[c.b] > c.t) {
        retractArr[c.b] = c.t; retractionEventsAccepted++;
      }
      if (c.ack && !droppers.has(c.b) && retractArr[c.b] <= c.t && retractArr[c.a] > c.t) {
        retractArr[c.a] = c.t; retractionEventsAccepted++;
      }
      // Alerta: también exige ACK para no contar un contacto no confirmado como entrega.
      const aActiveAtA = c.ack && alertArr[c.a] <= c.t && retractArr[c.a] > c.t && c.t - p.alertAtMin <= (enableBlueDefense ? leaseMin : p.alertTtlMin);
      const aActiveAtB = c.ack && alertArr[c.b] <= c.t && retractArr[c.b] > c.t && c.t - p.alertAtMin <= (enableBlueDefense ? leaseMin : p.alertTtlMin);
      if (aActiveAtA && retractArr[c.b] > c.t && alertArr[c.b] > c.t) alertArr[c.b] = c.t;
      if (aActiveAtB && retractArr[c.a] > c.t && alertArr[c.a] > c.t) alertArr[c.a] = c.t;
    }

    const effExpiry = p.alertAtMin + (enableBlueDefense ? leaseMin : p.alertTtlMin);
    let stalePersonMin = 0, eclipsedNodes = 0;
    for (let i = 0; i < n; i++) {
      if (droppers.has(i)) continue;
      const start = Math.max(alertArr[i], p.retractionAtMin);
      const end = Math.min(horizonMin, effExpiry, retractArr[i]);
      if (end > start) {
        stalePersonMin += end - start;
        if (retractArr[i] === Infinity) eclipsedNodes++;
      }
    }
    return { stalePersonMin: +stalePersonMin.toFixed(2), eclipsedNodes, retractionEventsAccepted };
  }

  const redOutcome = runTrace({ enableBlueDefense: false });
  const blueOutcome = runTrace({ enableBlueDefense: true });
  const naturalPartitionOnly = droppers.size === 0 && lambda2 < 1e-4;

  return {
    id: 'PT04',
    basis: 'SIMULATION',
    priorArt: 'Fiedler algebraic connectivity λ_2(L) (1973) + Wang-Chakrabarti spectral epidemic threshold (2003) + lease-bounded tombstones + acknowledged contact graph',
    ackRequiredForPropagation: true,
    contactWindowRequired: true,
    retractionDirectInjections: 0,
    unackedContacts,
    invalidContacts,
    bridgeSeedScheduled,
    bridgeReason: bridgeSeedScheduled ? 'SCHEDULED_ACKED_BRIDGE_CONTACT' : (p.orthogonalBridgeAvailable ? 'NO_SCHEDULED_ACKED_BRIDGE_CONTACT' : 'NO_ORTHOGONAL_BRIDGE'),
    bridgeContact: bridgeContact ? { t: bridgeContact.t, a: bridgeContact.a, b: bridgeContact.b, ack: true } : null,
    lambda2Fiedler: lambda2,
    spectralBottleneckDetected: lambda2 < 0.65,
    redStaleExposurePersonMin: redOutcome.stalePersonMin,
    blueStaleExposurePersonMin: blueOutcome.stalePersonMin,
    redEclipsedNodes: redOutcome.eclipsedNodes,
    blueEclipsedNodes: blueOutcome.eclipsedNodes,
    redRetractionEventsAccepted: redOutcome.retractionEventsAccepted,
    blueRetractionEventsAccepted: blueOutcome.retractionEventsAccepted,
    exposureReductionPct: redOutcome.stalePersonMin > 0
      ? +(((redOutcome.stalePersonMin - blueOutcome.stalePersonMin) / redOutcome.stalePersonMin) * 100).toFixed(1)
      : 0,
    falsePositivePrevented: naturalPartitionOnly,
    gate: naturalPartitionOnly
      ? 'NATURAL_PARTITION_SAFE_LEASE_EXPIRY_NO_BYZANTINE_ACCUSATION'
      : (droppers.size > 0 && lambda2 < 0.65 && bridgeSeedScheduled)
        ? 'TOMBSTONE_ECLIPSE_DEFEATED_BY_FIEDLER_BRIDGE_AND_LEASE'
        : 'EPIDEMIC_CONVERGENCE_NOMINAL_OR_BRIDGE_PENDING',
  };
}

/* ============================================================================
 * PT-05 · Descubrimiento Purple 5:
 * Explotación del Router Determinista por Jammer/Censor Selectivo
 * ↔ Equilibrio Minimax Suma-Cero mediante Hedge / Multiplicative Weights
 * ========================================================================== */

function combinations(arr, k) {
  const out = [];
  const rec = (start, pick) => {
    if (pick.length === k) { out.push(pick.slice()); return; }
    for (let i = start; i < arr.length; i++) { pick.push(arr[i]); rec(i + 1, pick); pick.pop(); }
  };
  rec(0, []);
  return out;
}

function solveLinearSystem(A, b) {
  const n = A.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let pivot = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[pivot][c])) pivot = r;
    if (Math.abs(M[pivot][c]) < 1e-12) return null;
    [M[c], M[pivot]] = [M[pivot], M[c]];
    const div = M[c][c];
    for (let j = c; j <= n; j++) M[c][j] /= div;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c];
      if (Math.abs(f) < 1e-15) continue;
      for (let j = c; j <= n; j++) M[r][j] -= f * M[c][j];
    }
  }
  return M.map((r) => r[n]);
}

/**
 * Solucionador LP independiente para juegos suma-cero pequeños por enumeración de soportes.
 * Exacto para matrices m×d con m,d ≤ 8 (suficiente para validar Hedge). No usa el bucle Hedge.
 */
export function solveZeroSumLP(matrix) {
  if (!Array.isArray(matrix)) throw new TypeError('matriz m×d requerida');
  const m = matrix.length;
  if (!m || matrix.some((r) => !Array.isArray(r))) throw new TypeError('matriz m×d requerida');
  const d = matrix[0].length;
  if (!d || matrix.some((r) => r.length !== d)) throw new TypeError('matriz rectangular requerida');
  // La enumeración de soportes es exponencial. El límite es parte del contrato, no una optimización opcional.
  if (m > 8 || d > 8) throw new RangeError('LP_SUPPORT_ENUMERATION_LIMIT: dimensiones máximas 8×8');
  for (const row of matrix) for (const v of row) if (!Number.isFinite(v)) throw new RangeError('pagos finitos requeridos');

  let bestRow = { value: -Infinity, x: null, support: null, tightCols: null };
  const maxK = Math.min(m, d);
  for (let k = 1; k <= maxK; k++) {
    for (const rows of combinations([...Array(m).keys()], k)) {
      for (const cols of combinations([...Array(d).keys()], k)) {
        const A = [new Array(k).fill(1)];
        const b = [1];
        for (let j = 1; j < k; j++) {
          A.push(rows.map((ri) => matrix[ri][cols[j]] - matrix[ri][cols[0]]));
          b.push(0);
        }
        const x = solveLinearSystem(A, b);
        if (!x || x.some((v) => v < -1e-9)) continue;
        const total = x.reduce((a, v) => a + v, 0);
        if (Math.abs(total - 1) > 1e-7) continue;
        let v = Infinity;
        for (let j = 0; j < d; j++) {
          let pay = 0;
          for (let i = 0; i < k; i++) pay += x[i] * matrix[rows[i]][j];
          if (pay < v) v = pay;
        }
        if (v > bestRow.value + 1e-12) bestRow = { value: v, x, support: rows, tightCols: cols };
      }
    }
  }

  let bestCol = { value: Infinity, y: null, support: null, tightRows: null };
  for (let k = 1; k <= maxK; k++) {
    for (const cols of combinations([...Array(d).keys()], k)) {
      for (const rows of combinations([...Array(m).keys()], k)) {
        const A = [new Array(k).fill(1)];
        const b = [1];
        for (let i = 1; i < k; i++) {
          A.push(cols.map((cj) => matrix[rows[i]][cj] - matrix[rows[0]][cj]));
          b.push(0);
        }
        const y = solveLinearSystem(A, b);
        if (!y || y.some((v) => v < -1e-9)) continue;
        const total = y.reduce((a, v) => a + v, 0);
        if (Math.abs(total - 1) > 1e-7) continue;
        let v = -Infinity;
        for (let i = 0; i < m; i++) {
          let pay = 0;
          for (let j = 0; j < k; j++) pay += y[j] * matrix[i][cols[j]];
          if (pay > v) v = pay;
        }
        if (v < bestCol.value - 1e-12) bestCol = { value: v, y, support: cols, tightRows: rows };
      }
    }
  }
  if (!bestRow.x || !bestCol.y) throw new Error('LP sin solución factible');
  const lpGap = Math.abs(bestCol.value - bestRow.value);
  if (lpGap > 1e-5) throw new Error(`LP_DUALITY_MISMATCH: gap=${lpGap}`);
  return {
    method: 'SUPPORT_ENUMERATION_LP',
    rowValue: +bestRow.value.toFixed(6),
    colValue: +bestCol.value.toFixed(6),
    dualityGap: +lpGap.toFixed(6),
    rowStrategy: bestRow.x.map((v, i) => ({ row: bestRow.support[i], weight: +v.toFixed(6) })),
    colStrategy: bestCol.y.map((v, j) => ({ col: bestCol.support[j], weight: +v.toFixed(6) })),
  };
}

/**
 * Demuestra que un selector determinista de portadores es vulnerable a un adversario reactivo
 * que bloquee el dominio elegido; calcula la estrategia mixta con Hedge/Multiplicative Weights.
 *
 * REMEDIACIÓN PT05 (auditoría científica): la implementación anterior se anunciaba como OMWU pero
 * `prevRowPay`/`prevColPay` no participaban en las actualizaciones. Aquí se identifica correctamente
 * como HEDGE/MULTIPLICATIVE WEIGHTS (Freund-Schapire), se eliminan las variables muertas y se compara
 * con un solucionador LP independiente por enumeración de soportes.
 */
export function pt05_solveAdversarialBearerGame(p) {
  const rawBearers = req(p?.bearers, 'bearers', (v) => {
    if (!Array.isArray(v) || v.length < 2) return false;
    const seenIds = new Set();
    return v.every((b) => {
      if (!b || typeof b !== 'object') return false;
      if (typeof b.id !== 'string' || !b.id.trim() || seenIds.has(b.id)) return false;
      seenIds.add(b.id);
      return typeof b.failureDomain === 'string' && b.failureDomain.trim().length > 0
        && Number.isFinite(b.baseSuccessProb) && b.baseSuccessProb >= 0 && b.baseSuccessProb <= 1
        && Number.isFinite(b.energyJ) && b.energyJ >= 0
        && typeof b.verifiedEvidence === 'boolean';
    });
  });
  const jamDrop = req(p.jammerDomainDegradation, 'jammerDomainDegradation', (v) => Number.isFinite(v) && v >= 0 && v <= 1);
  const rounds = p.rounds ?? 300;
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 100_000) throw new RangeError('rounds entero en [1, 100000]');

  const bearers = rawBearers.filter((b) => b.verifiedEvidence);
  if (bearers.length === 0) {
    return {
      id: 'PT05', basis: 'SIMULATION',
      priorArt: 'von Neumann minimax theorem (1928) + Freund-Schapire Hedge / Multiplicative Weights (1997)',
      algorithm: 'HEDGE_MULTIPLICATIVE_WEIGHTS', notOMWU: true,
      deterministicWorstCaseProb: 0, minimaxWorstCaseProb: 0, dualityGap: 0,
      mixedDistribution: [], falsePositivePrevented: true, gate: 'FAIL_CLOSED_NO_VERIFIED_BEARERS',
    };
  }

  const domains = [...new Set(bearers.map((b) => b.failureDomain))];
  const m = bearers.length;
  const d = domains.length;
  if (m > 8 || d > 8) throw new RangeError('PT05_LP_SUPPORT_ENUMERATION_LIMIT: máximo 8 portadores y 8 dominios verificados');
  const M = bearers.map((b) => domains.map((dom) => (b.failureDomain === dom ? b.baseSuccessProb * (1 - jamDrop) : b.baseSuccessProb)));

  let detIdx = 0;
  for (let i = 1; i < m; i++) {
    if (bearers[i].baseSuccessProb > bearers[detIdx].baseSuccessProb
      || (bearers[i].baseSuccessProb === bearers[detIdx].baseSuccessProb && bearers[i].energyJ < bearers[detIdx].energyJ)) detIdx = i;
  }
  const deterministicWorstCaseProb = +Math.min(...M[detIdx]).toFixed(4);

  if (!p.observedCorrelatedBurstLoss) {
    return {
      id: 'PT05', basis: 'SIMULATION',
      priorArt: 'von Neumann minimax theorem (1928) + Freund-Schapire Hedge / Multiplicative Weights (1997)',
      algorithm: 'HEDGE_MULTIPLICATIVE_WEIGHTS', notOMWU: true,
      deterministicChoice: bearers[detIdx].id,
      deterministicWorstCaseProb: +bearers[detIdx].baseSuccessProb.toFixed(4),
      minimaxWorstCaseProb: +bearers[detIdx].baseSuccessProb.toFixed(4),
      minimaxGainPp: 0, dualityGap: 0,
      mixedDistribution: bearers.map((b, i) => ({ id: b.id, weight: i === detIdx ? 1 : 0, domain: b.failureDomain })),
      sampledBearer: bearers[detIdx].id,
      falsePositivePrevented: true,
      gate: 'BENIGN_FADING_NO_PARANOID_RANDOMIZATION_TAX',
      lpReference: solveZeroSumLP(M),
    };
  }

  const eta = 0.45;
  const logRow = new Float64Array(m).fill(0);
  const logCol = new Float64Array(d).fill(0);
  const wRow = new Float64Array(m).fill(1 / m);
  const wCol = new Float64Array(d).fill(1 / d);
  const avgRow = new Float64Array(m);
  const avgCol = new Float64Array(d);

  for (let t = 0; t < rounds; t++) {
    const rowPay = new Float64Array(m);
    for (let i = 0; i < m; i++) { let s = 0; for (let j = 0; j < d; j++) s += M[i][j] * wCol[j]; rowPay[i] = s; }
    const colPay = new Float64Array(d);
    for (let j = 0; j < d; j++) { let s = 0; for (let i = 0; i < m; i++) s += wRow[i] * M[i][j]; colPay[j] = s; }
    for (let i = 0; i < m; i++) { logRow[i] += eta * rowPay[i]; avgRow[i] += wRow[i] / rounds; }
    for (let j = 0; j < d; j++) { logCol[j] -= eta * colPay[j]; avgCol[j] += wCol[j] / rounds; }
    let maxLR = -Infinity;
    for (let i = 0; i < m; i++) maxLR = Math.max(maxLR, logRow[i]);
    let zR = 0;
    for (let i = 0; i < m; i++) { wRow[i] = Math.exp(logRow[i] - maxLR); zR += wRow[i]; }
    for (let i = 0; i < m; i++) wRow[i] /= zR;
    let maxLC = -Infinity;
    for (let j = 0; j < d; j++) maxLC = Math.max(maxLC, logCol[j]);
    let zC = 0;
    for (let j = 0; j < d; j++) { wCol[j] = Math.exp(logCol[j] - maxLC); zC += wCol[j]; }
    for (let j = 0; j < d; j++) wCol[j] /= zC;
  }

  let vLower = Infinity;
  for (let j = 0; j < d; j++) { let s = 0; for (let i = 0; i < m; i++) s += avgRow[i] * M[i][j]; if (s < vLower) vLower = s; }
  let vUpper = -Infinity;
  for (let i = 0; i < m; i++) { let s = 0; for (let j = 0; j < d; j++) s += M[i][j] * avgCol[j]; if (s > vUpper) vUpper = s; }
  const dualityGap = Math.max(0, +(vUpper - vLower).toFixed(5));
  const minimaxWorstCaseProb = +vLower.toFixed(4);
  const lp = solveZeroSumLP(M);

  const prng = rng(p.seed ?? 42);
  let u = prng();
  let chosen = bearers[m - 1].id;
  for (let i = 0; i < m; i++) { u -= avgRow[i]; if (u <= 0) { chosen = bearers[i].id; break; } }

  return {
    id: 'PT05',
    basis: 'SIMULATION',
    priorArt: 'von Neumann minimax theorem (1928) + Freund-Schapire Hedge / Multiplicative Weights (1997)',
    algorithm: 'HEDGE_MULTIPLICATIVE_WEIGHTS',
    notOMWU: true,
    omwuImplemented: false,
    rounds,
    deterministicChoice: bearers[detIdx].id,
    deterministicWorstCaseProb,
    minimaxWorstCaseProb,
    minimaxGainPp: +((minimaxWorstCaseProb - deterministicWorstCaseProb) * 100).toFixed(2),
    dualityGap,
    lpReference: lp,
    lpValue: lp.rowValue,
    gapVsLP: +Math.abs(minimaxWorstCaseProb - lp.rowValue).toFixed(5),
    mixedDistribution: bearers.map((b, i) => ({ id: b.id, domain: b.failureDomain, weight: +avgRow[i].toFixed(4) })),
    adversaryEquilibriumFocus: domains.map((dom, j) => ({ domain: dom, jamWeight: +avgCol[j].toFixed(4) })),
    sampledBearer: chosen,
    falsePositivePrevented: false,
    gate: 'MINIMAX_MIXED_EQUILIBRIUM_DUALITY_VERIFIED',
  };
}

/* ============================================================================
 * Orquestador Maestro de Campaña Purple Team (Producto + Propagación)
 * ========================================================================== */

/**
 * Ejecuta las 5 auditorías cerradas Red-vs-Blue y devuelve el veredicto conjunto de resiliencia
 * con techo explícito de validación física (`hardwareRfChamberMeasured: false`).
 *
 * @param {{
 *   pt01: Parameters<typeof pt01_auditEpochLinkability>[0],
 *   pt02: Parameters<typeof pt02_auditWormholeCausalCone>[0],
 *   pt03: Parameters<typeof pt03_auditVampireShardSyndrome>[0],
 *   pt04: Parameters<typeof pt04_auditTombstoneEclipse>[0],
 *   pt05: Parameters<typeof pt05_solveAdversarialBearerGame>[0]
 * }} campaign
 */
export async function runPurpleTeamCampaign(campaign) {
  const r1 = pt01_auditEpochLinkability(campaign.pt01);
  const r2 = pt02_auditWormholeCausalCone(campaign.pt02);
  const r3 = await pt03_auditVampireShardSyndrome(campaign.pt03);
  const r4 = pt04_auditTombstoneEclipse(campaign.pt04);
  const r5 = pt05_solveAdversarialBearerGame(campaign.pt05);

  const vectors = [r1, r2, r3, r4, r5];
  const benignControlsPreserved = vectors.filter((v) => v.falsePositivePrevented).length;

  return {
    schema: 'senda.purple-team-campaign/v1',
    basis: 'SIMULATION',
    hardwareRfChamberMeasured: false,
    scientificRemediation: {
      pt01: 'HEURISTIC_PRECISION_NO_FANO_1_K_CLAIM',
      pt02: 'HEURISTIC_CAUSAL_CONE_NOT_VILLE_EPROCESS',
      pt03: 'HMAC_FULL_SHARD_AUTH_PLUS_PRELIMINARY_SYNDROME',
      pt04: 'ACKED_TEMPORAL_CONTACTS_NO_DIRECT_INJECTION',
      pt05: 'HEDGE_MW_WITH_INDEPENDENT_LP',
    },
    physicalStatus: 'BLOCKED_RF_CHAMBER_AND_MULTI_NODE_HARDWARE_PENDING',
    vectors,
    summary: {
      epochLeakageReductionBits: +(r1.leakedBitsBefore - r1.leakedBitsAfter).toFixed(4),
      wormholeRelaysQuarantined: r2.quarantinedRelays.length,
      poisonedPayloadRecovered: r3.blueRecovered && !r3.naiveSliceRecovered,
      vampireAmplificationDropRatio:
        r3.blueAmplificationGamma > 0 ? +(r3.redAmplificationGamma / r3.blueAmplificationGamma).toFixed(1) : null,
      tombstoneExposureReductionPct: r4.exposureReductionPct,
      minimaxWorstCaseGainPp: r5.minimaxGainPp,
      benignControlsPreserved,
    },
  };
}
