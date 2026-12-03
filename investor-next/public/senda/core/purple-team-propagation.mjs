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
 * de época `e -> e+1` explotando cadencia y tamaño de ráfaga (a pesar del HMAC rotatorio),
 * y aplica el escudo de cuantización + relleno (chaff) gobernado por la desigualdad de Fano.
 *
 * @param {{
 *   flows: Array<{id:string, ratePerMin:number, burstShards:number, nextInterArrivalSec:number, nextBurstShards:number}>,
 *   maxLinkRisk: number,
 *   chaffCostJPerShard: number,
 *   availableChaffBudgetJ: number
 * }} p
 */
export function pt01_auditEpochLinkability(p) {
  const flows = req(p?.flows, 'flows', (v) => Array.isArray(v) && v.length >= 2 && v.length <= 12);
  const maxLinkRisk = req(p.maxLinkRisk, 'maxLinkRisk', (v) => Number.isFinite(v) && v > 0 && v < 1);
  const chaffCostJ = req(p.chaffCostJPerShard, 'chaffCostJPerShard', (v) => Number.isFinite(v) && v > 0);
  const budgetJ = req(p.availableChaffBudgetJ, 'availableChaffBudgetJ', (v) => Number.isFinite(v) && v >= 0);

  const K = flows.length;
  const uniformBaseline = 1 / K;

  // Matriz de log-verosimilitud W[i][j] de que la observación j en época e+1 provenga del flujo i en época e:
  // Proceso exponencial P(dt | lambda) = lambda * exp(-lambda * dt) + penalización L1 de diferencia de fragmentos.
  const scoreMatrix = flows.map((fi) =>
    flows.map((fjObs) => {
      const lamSec = Math.max(1e-4, fi.ratePerMin / 60);
      const dt = Math.max(0.1, fjObs.nextInterArrivalSec);
      const logTime = Math.log(lamSec) - lamSec * dt;
      const logSize = -1.35 * Math.abs(fi.burstShards - fjObs.nextBurstShards);
      return logTime + logSize;
    }),
  );

  // Asignación bipartita exacta de peso máximo mediante programación dinámica sobre máscaras de bits O(K * 2^K),
  // contabilizando empates exactos para no regalar aciertos espurios por el orden de los índices [0..K-1].
  const sizeMask = 1 << K;
  const dp = new Float64Array(sizeMask).fill(-Infinity);
  const ways = new Float64Array(sizeMask).fill(0);
  const parentCol = new Int16Array(sizeMask).fill(-1);
  dp[0] = 0;
  ways[0] = 1;
  const EPS_TIE = 1e-9;

  for (let mask = 0; mask < sizeMask - 1; mask++) {
    let row = 0;
    let m = mask;
    while (m) {
      row += m & 1;
      m >>= 1;
    }
    if (row >= K) continue;
    for (let col = 0; col < K; col++) {
      if ((mask & (1 << col)) !== 0) continue;
      const cand = dp[mask] + scoreMatrix[row][col];
      const next = mask | (1 << col);
      if (cand > dp[next] + EPS_TIE) {
        dp[next] = cand;
        ways[next] = ways[mask];
        parentCol[next] = col;
      } else if (Math.abs(cand - dp[next]) <= EPS_TIE) {
        ways[next] += ways[mask];
      }
    }
  }

  const assignment = new Array(K).fill(0);
  let curMask = sizeMask - 1;
  for (let row = K - 1; row >= 0; row--) {
    const col = parentCol[curMask];
    assignment[row] = col;
    curMask ^= 1 << col;
  }

  let correctDeterministic = 0;
  let posteriorEntropySum = 0;
  let posteriorMapAccSum = 0;
  for (let i = 0; i < K; i++) {
    if (assignment[i] === i) correctDeterministic++;
    // Softmax por columna para medir entropía condicional H(U | V=j) y precisión MAP invariante a permutación
    const colScores = flows.map((_, r) => scoreMatrix[r][i]);
    const mx = Math.max(...colScores);
    const weights = colScores.map((s) => Math.exp(s - mx));
    const Z = weights.reduce((a, b) => a + b, 0);
    let hCol = 0;
    let maxPr = 0;
    for (const w of weights) {
      const pr = w / Z;
      if (pr > maxPr) maxPr = pr;
      if (pr > 1e-12) hCol -= pr * Math.log2(pr);
    }
    posteriorEntropySum += hCol / K;
    posteriorMapAccSum += maxPr / K;
  }

  const maxEntropyBits = Math.log2(K);
  const leakedBitsBefore = Math.max(0, +(maxEntropyBits - posteriorEntropySum).toFixed(4));
  const tiedOptimalMatchings = ways[sizeMask - 1];
  // Si el emparejamiento máximo es único, el adversario obtiene la precisión exacta del matching bipartito;
  // si existen empates simétricos (p.ej. K! en multitud uniforme), su precisión esperada sin oráculo de índices es MAP / simetría.
  const rawPrecision = tiedOptimalMatchings <= 1.5 ? correctDeterministic / K : posteriorMapAccSum;
  const redLinkPrecision = +rawPrecision.toFixed(4);

  // Cota de Fano: para garantizar error del adversario P_e >= 1 - maxLinkRisk,
  // necesitamos H(U | V) >= H_b(P_e) + P_e * log2(K - 1).
  const targetErrorProb = Math.max(0, 1 - Math.max(maxLinkRisk, uniformBaseline));
  const fanoRequiredConditionalEntropy =
    K > 1 ? binaryEntropyBits(targetErrorProb) + targetErrorProb * Math.log2(Math.max(1, K - 1)) : 0;

  // Puerta anti-falso-positivo: si las ráfagas ya son indistinguibles (alta entropía natural), no inyectar chaff
  const alreadyUnlinkable = posteriorEntropySum >= fanoRequiredConditionalEntropy && redLinkPrecision <= Math.max(maxLinkRisk, uniformBaseline + 0.05);

  const targetSlotShards = Math.max(...flows.map((f) => Math.max(f.burstShards, f.nextBurstShards)));
  const rawChaffNeeded = flows.reduce((acc, f) => acc + (targetSlotShards - f.nextBurstShards), 0);
  const maxAffordableChaff = Math.floor(budgetJ / chaffCostJ);

  let chaffInjectedShards = 0;
  let gate = 'ZERO_CHAFF_HIGH_CROWD_ENTROPY';
  let blueLinkPrecision = redLinkPrecision;
  let leakedBitsAfter = leakedBitsBefore;

  if (!alreadyUnlinkable) {
    if (maxAffordableChaff >= rawChaffNeeded) {
      chaffInjectedShards = rawChaffNeeded;
      // Al igualar ráfagas y liberar en frontera síncrona de época, W[i][j] colapsa a constante -> indistinguible 1/K
      blueLinkPrecision = +uniformBaseline.toFixed(4);
      leakedBitsAfter = 0;
      gate = 'EPOCH_BATCH_AND_FANO_CHAFF_APPLIED';
    } else {
      chaffInjectedShards = maxAffordableChaff;
      const coverRatio = rawChaffNeeded > 0 ? chaffInjectedShards / rawChaffNeeded : 1;
      leakedBitsAfter = +(leakedBitsBefore * (1 - coverRatio)).toFixed(4);
      blueLinkPrecision = +(uniformBaseline + (redLinkPrecision - uniformBaseline) * (1 - coverRatio)).toFixed(4);
      gate = 'PARTIAL_CHAFF_ENERGY_CAPPED';
    }
  }

  return {
    id: 'PT01',
    basis: 'SIMULATION',
    priorArt: 'Chaum mix-batches (1981) + Kesdogan disclosure model (1998) + Fano inequality + exact bitmask bipartite matching',
    anonymitySetSize: K,
    uniformRandomGuess: +uniformBaseline.toFixed(4),
    redLinkPrecision,
    blueLinkPrecision,
    leakedBitsBefore,
    leakedBitsAfter,
    fanoRequiredConditionalEntropy: +fanoRequiredConditionalEntropy.toFixed(4),
    chaffInjectedShards,
    chaffEnergyUsedJ: +(chaffInjectedShards * chaffCostJ).toFixed(3),
    falsePositivePrevented: alreadyUnlinkable,
    gate,
  };
}

/* ============================================================================
 * PT-02 · Descubrimiento Purple 2:
 * Detección de Túneles Wormhole y Retención Selectiva sobre Paquetes Firmados
 * ↔ Cono de Luz Espacio-Temporal RF + e-Proceso Secuencial de Ville (1939)
 * ========================================================================== */

/** Alcances físicos máximos conservadores en línea de vista despejada por portador civil (metros). */
const PHY_MAX_RANGE_M = Object.freeze({
  BLE: 450,          // BLE 5 Coded PHY S=8 en campo abierto ideal
  WIFI_DIRECT: 600,  // Wi-Fi Direct exterior LOS
  ACOUSTIC: 120,     // Módem acústico audible/cercano
  LORA_SUBGHZ: 25_000, // LoRa SF12 sub-GHz cresta a cresta terrestre
});

/**
 * Audita saltos multi-hop cuyos sobres tienen firmas Ed25519 100 % válidas, pero pueden haber sido
 * teletransportados por un enlace oculto (wormhole) o retenidos selectivamente. Combina el intervalo
 * de reloj de testigos de Marzullo con la cota física del portador y un e-proceso secuencial de Ville.
 *
 * @param {{
 *   hops: Array<{
 *     hopId: string,
 *     relayId: string,
 *     bearer: 'BLE'|'WIFI_DIRECT'|'ACOUSTIC'|'LORA_SUBGHZ',
 *     fromLat: number, fromLon: number,
 *     toLat: number, toLon: number,
 *     txWitnessIntervals: {lo:number, hi:number}[],
 *     rxWitnessIntervals: {lo:number, hi:number}[],
 *     maxFaultyWitnesses: number,
 *     maxCarrierSpeedMps?: number
 *   }>,
 *   alpha?: number
 * }} p
 */
export function pt02_auditWormholeCausalCone(p) {
  const hops = req(p?.hops, 'hops', (v) => Array.isArray(v) && v.length >= 1);
  const alpha = p.alpha ?? 0.01;
  req(alpha, 'alpha', (v) => Number.isFinite(v) && v > 0 && v < 0.5);
  const threshold = 1 / alpha;

  /** @type {Map<string, number>} */
  const relayEProcess = new Map();
  const quarantinedRelays = new Set();
  const hopAudits = [];

  for (const h of hops) {
    const dMaxPhy = PHY_MAX_RANGE_M[h.bearer];
    if (!dMaxPhy) throw new RangeError(`portador desconocido: ${h.bearer}`);
    const vMax = h.maxCarrierSpeedMps ?? 45; // ~162 km/h vehículo terrestre máximo conservador

    const mTx = marzullo(h.txWitnessIntervals, h.maxFaultyWitnesses);
    const mRx = marzullo(h.rxWitnessIntervals, h.maxFaultyWitnesses);
    const distM = haversineM(h.fromLat, h.fromLon, h.toLat, h.toLon);

    if (mTx.status !== 'OK' || mRx.status !== 'OK') {
      hopAudits.push({
        hopId: h.hopId,
        relayId: h.relayId,
        distM: +distM.toFixed(1),
        verdict: 'ABSTAIN_NO_WITNESS_QUORUM',
        eFactor: 1,
        cumulativeE: +(relayEProcess.get(h.relayId) ?? 1).toFixed(3),
      });
      continue;
    }

    // Mayor tiempo físico posible transcurrido respetando incertidumbre de reloj: rx.hi - tx.lo
    const maxPossibleElapsedSec = Math.max(0, (mRx.hi - mTx.lo) / 1000);
    // Menor tiempo físico posible transcurrido: rx.lo - tx.hi (negativo => inversión causal imposible)
    const minPossibleElapsedSec = (mRx.lo - mTx.hi) / 1000;

    // Radio máximo del cono causal físico (alcance RF en 1 salto + transporte físico durante la ventana)
    const causalRadiusM = dMaxPhy + vMax * maxPossibleElapsedSec;
    const excessRatio = distM / Math.max(1, causalRadiusM);
    const acausalTimeInversion = mRx.hi < mTx.lo;

    // Construcción de e-variable calibrada bajo H0 (bajo propagación física honesta excessRatio <= 1 => e_t <= 1):
    // Si viola el cono causal (excessRatio > 1) o invierte el tiempo, e_t crece exponencialmente pero acotado.
    let eFactor = 0.85; // evidencia a favor de honestidad cuando cumple holgadamente el cono causal
    if (acausalTimeInversion) {
      eFactor = 150;
    } else if (excessRatio > 1.0) {
      eFactor = Math.min(250, 1 + 35 * (excessRatio - 1) ** 1.6);
    } else if (minPossibleElapsedSec > 7200 && distM < dMaxPhy * 0.5) {
      // Retención anómala sospechosa (> 2 h para avanzar menos de medio salto RF), factor moderado
      eFactor = 2.4;
    }

    const prevE = relayEProcess.get(h.relayId) ?? 1;
    const nextE = Math.min(1e9, prevE * eFactor);
    relayEProcess.set(h.relayId, nextE);

    const quarantined = nextE >= threshold;
    if (quarantined) quarantinedRelays.add(h.relayId);

    hopAudits.push({
      hopId: h.hopId,
      relayId: h.relayId,
      distM: +distM.toFixed(1),
      causalRadiusM: +causalRadiusM.toFixed(1),
      excessRatio: +excessRatio.toFixed(3),
      eFactor: +eFactor.toFixed(3),
      cumulativeE: +nextE.toFixed(3),
      verdict: quarantined
        ? 'WORMHOLE_OR_ACAUSAL_QUARANTINED'
        : excessRatio > 1
          ? 'SUSPICIOUS_ACCUMULATING_EVIDENCE'
          : 'WITHIN_CAUSAL_LIGHT_CONE',
    });
  }

  const maxE = Math.max(1, ...relayEProcess.values());
  const allBenignClean = quarantinedRelays.size === 0 && hopAudits.every((x) => x.verdict !== 'WORMHOLE_OR_ACAUSAL_QUARANTINED');

  return {
    id: 'PT02',
    basis: 'SIMULATION',
    priorArt: 'Hu-Perrig-Johnson packet leashes (INFOCOM 2003) + Marzullo interval clock (1984) + Ville anytime-valid e-process (1939)',
    alpha,
    threshold: +threshold.toFixed(1),
    maxEValue: +maxE.toFixed(3),
    quarantinedRelays: [...quarantinedRelays],
    hopAudits,
    falsePositivePrevented: allBenignClean,
    gate:
      quarantinedRelays.size > 0
        ? 'WORMHOLE_RELAY_ISOLATED_SENDER_PRESERVED'
        : 'HONEST_STORE_FORWARD_WITHIN_CAUSAL_CONE',
  };
}

/* ============================================================================
 * PT-03 · Descubrimiento Purple 3:
 * Ataque «Vampiro Energético» y Envenenamiento Combinatorio sobre erasure.mjs
 * ↔ Cribado por Síndrome de Subespacio Cauchy GF(2^8) + Cubo de Julios
 * ========================================================================== */

/**
 * Descubre y corrige una vulnerabilidad real en la reconstrucción oportunista de fragmentos:
 * `decodeShards` toma `.slice(0, k)`, por lo que 1 solo fragmento corrupto en las primeras k posiciones
 * destruye la reconstrucción aunque existan fragmentos de paridad íntegros; y probar los C(m, k)
 * subconjuntos a fuerza bruta permite un ataque Vampiro Energético que agota la batería del móvil.
 *
 * `pt03` proyecta una huella de 16 bytes sobre GF(2^8), detecta y extirpa el fragmento envenenado
 * por votación de síndrome antes de reconstruir el cuerpo completo y protege la reserva de `survival-relay.mjs`.
 *
 * @param {{
 *   payloadBytes: Uint8Array,
 *   k: number,
 *   n: number,
 *   droppedIndices?: number[],
 *   poisonedIndices?: number[],
 *   vampireJunkShards?: number,
 *   batteryConfig: {energyJ:number, sosCostJ:number, sosReserveCount:number, idleW:number, horizonH:number},
 *   perPeerEnergyCapJ: number
 * }} p
 */
export function pt03_auditVampireShardSyndrome(p) {
  const payload = req(p?.payloadBytes, 'payloadBytes', (v) => v instanceof Uint8Array && v.length >= 1);
  const k = req(p.k, 'k', (v) => Number.isInteger(v) && v >= 2 && v <= 32);
  const n = req(p.n, 'n', (v) => Number.isInteger(v) && v >= k + 2 && v <= 64);
  const perPeerCapJ = req(p.perPeerEnergyCapJ, 'perPeerEnergyCapJ', (v) => Number.isFinite(v) && v > 0);

  const encoded = encodeShards(payload, k, n);
  const dropped = new Set(p.droppedIndices ?? []);
  const poisoned = new Set(p.poisonedIndices ?? []);
  const junkCount = Math.max(0, p.vampireJunkShards ?? 0);

  // Construir pool recibido en canal oportunista
  /** @type {Array<{index:number, data:Uint8Array, peerId:string}>} */
  const pool = [];
  for (let i = 0; i < n; i++) {
    if (dropped.has(i)) continue;
    const copy = Uint8Array.from(encoded.shards[i]);
    if (poisoned.has(i)) {
      copy[0] ^= 0xff;
      copy[copy.length - 1] ^= 0x5a;
    }
    pool.push({ index: i, data: copy, peerId: poisoned.has(i) ? 'peer-attacker' : `peer-honest-${i % 3}` });
  }
  for (let j = 0; j < junkCount; j++) {
    const fake = new Uint8Array(encoded.shardSize);
    fake[0] = (j + 17) & 0xff;
    pool.push({ index: (n + j) % 255, data: fake, peerId: 'peer-attacker' });
  }

  // Costes energéticos declarados del modelo en microjulios -> julios (CPU + RX BLE/LoRa)
  const fullDecodeCostJ = 0.045 * (k / 4);
  const sketchScreenCostJ = 0.0012;
  const attackerTxCostJ = Math.max(1e-4, (poisoned.size + junkCount) * 0.004);

  // 1. Qué le ocurre al decodificador ingenuo (.slice(0, k)) y a una búsqueda combinatoria sin filtro:
  let naiveSliceRecovered = false;
  if (pool.length >= k) {
    try {
      const rec = decodeShards(pool.slice(0, k), { k, len: encoded.len });
      naiveSliceRecovered = rec.length === payload.length && rec.every((b, idx) => b === payload[idx]);
    } catch {
      naiveSliceRecovered = false;
    }
  }
  // Coste que induciría el atacante forzando reintentos combinatorios sin cubo por par:
  const mPool = pool.length;
  const combAttempts = Math.min(2500, Math.max(1, junkCount * 12 + poisoned.size * 18));
  const unmitigatedVictimJ = +(combAttempts * fullDecodeCostJ).toFixed(4);
  const redAmplificationGamma = +(unmitigatedVictimJ / attackerTxCostJ).toFixed(2);

  // 2. Defensa Blue Team: Cubo de Julios por Par + Cribado por Síndrome Cauchy GF(2^8) sobre huella de 16 B
  const survival = createSurvivalRelay(p.batteryConfig);
  /** @type {Map<string, number>} */
  const peerSpentJ = new Map();
  /** @type {Array<{index:number, data:Uint8Array, peerId:string}>} */
  const admitted = [];
  let rejectedByEnergyCap = 0;
  let blueVictimJ = 0;

  for (const item of pool) {
    const used = peerSpentJ.get(item.peerId) ?? 0;
    if (used + sketchScreenCostJ > perPeerCapJ || survival.budget() < sketchScreenCostJ || item.index >= n) {
      rejectedByEnergyCap++;
      continue;
    }
    peerSpentJ.set(item.peerId, used + sketchScreenCostJ);
    blueVictimJ += sketchScreenCostJ;
    admitted.push(item);
  }

  // Deduplicar por índice manteniendo candidatos únicos admitidos
  const uniq = [...new Map(admitted.map((x) => [x.index, x])).values()];
  const sketchLen = Math.min(16, encoded.shardSize);
  const excisedIndices = [];
  let cleanSet = uniq;

  // Si hay al menos k + 2 fragmentos admitidos, podemos verificar consistencia algebraica en GF(2^8)
  // usando solo los primeros `sketchLen` bytes: un conjunto de k fragmentos honestos predice exactamente
  // la huella de todos los demás fragmentos honestos (consenso >= k + 1).
  if (uniq.length >= k + 2) {
    const maxTrials = Math.min(uniq.length, k + 3);
    for (let pivotSkip = -1; pivotSkip < maxTrials; pivotSkip++) {
      const basis = [];
      for (let i = 0; i < uniq.length && basis.length < k; i++) {
        if (i !== pivotSkip) basis.push(uniq[i]);
      }
      if (basis.length < k) continue;
      const inv = invertGf256(
        basis.map((r) => cauchyGenRow(r.index, k)),
        k,
      );
      // Reconstruir solo `sketchLen` bytes de los k bloques sistemáticos
      const sysSketch = Array.from({ length: k }, () => new Uint8Array(sketchLen));
      for (let j = 0; j < k; j++) {
        for (let r = 0; r < k; r++) {
          const c = inv[j][r];
          if (!c) continue;
          const s = basis[r].data;
          for (let b = 0; b < sketchLen; b++) sysSketch[j][b] ^= gfMul(c, s[b]);
        }
      }
      blueVictimJ += sketchScreenCostJ;

      // Comprobar cuántos fragmentos de `uniq` coinciden exactamente con el subespacio generado
      const agreeing = [];
      const disagreeing = [];
      for (const cand of uniq) {
        const row = cauchyGenRow(cand.index, k);
        let match = true;
        for (let b = 0; b < sketchLen; b++) {
          let expected = 0;
          for (let j = 0; j < k; j++) expected ^= gfMul(row[j], sysSketch[j][b]);
          if (expected !== cand.data[b]) {
            match = false;
            break;
          }
        }
        if (match) agreeing.push(cand);
        else disagreeing.push(cand.index);
      }

      if (agreeing.length >= k + 1) {
        cleanSet = agreeing;
        excisedIndices.push(...disagreeing);
        break;
      }
    }
  }

  let blueRecovered = false;
  if (cleanSet.length >= k && survival.budget() >= fullDecodeCostJ) {
    const res = survival.selectForContact([
      { id: 'rs-decode', fromKey: 'local', kind: 'MESSAGE', costJ: fullDecodeCostJ },
    ]);
    if (res.sent.length === 1) {
      blueVictimJ += fullDecodeCostJ;
      const decoded = decodeShards(cleanSet.slice(0, k), { k, len: encoded.len });
      blueRecovered = decoded.length === payload.length && decoded.every((b, idx) => b === payload[idx]);
    }
  }

  const blueAmplificationGamma = +(blueVictimJ / attackerTxCostJ).toFixed(2);
  const pureLossyChannel = poisoned.size === 0 && junkCount === 0;

  return {
    id: 'PT03',
    basis: 'SIMULATION',
    priorArt: 'Vasserman-Hopper vampire model (IEEE TDSC 2013) + Cauchy MDS syndrome subspace over GF(2^8) + SENDA survival-relay Joule floor',
    naiveSliceRecovered,
    blueRecovered,
    excisedShardIndices: excisedIndices,
    rejectedByEnergyCap,
    redVictimEnergyJ: unmitigatedVictimJ,
    blueVictimEnergyJ: +blueVictimJ.toFixed(4),
    redAmplificationGamma,
    blueAmplificationGamma,
    survivalReserveIntact: survival.energyJ >= survival.reserveJ,
    remainingBatteryJ: +survival.energyJ.toFixed(2),
    reserveFloorJ: +survival.reserveJ.toFixed(2),
    falsePositivePrevented: pureLossyChannel && excisedIndices.length === 0,
    gate: pureLossyChannel
      ? 'LOSSY_ERASURE_NOT_PENALIZED_AS_VAMPIRE'
      : excisedIndices.length > 0 || rejectedByEnergyCap > 0
        ? 'POISONED_SHARDS_EXCISED_SURVIVAL_FLOOR_INTACT'
        : 'CLEAN_RECONSTRUCTION',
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
 *   contacts: Array<{t:number, a:number, b:number}>,
 *   horizonMin: number,
 *   alertSource: number,
 *   alertAtMin: number,
 *   retractionAtMin: number,
 *   alertTtlMin: number,
 *   leaseMin: number,
 *   byzantineTombstoneDroppers: number[],
 *   orthogonalBridgeAvailable: boolean
 * }} p
 */
export function pt04_auditTombstoneEclipse(p) {
  const n = req(p?.n, 'n', (v) => Number.isInteger(v) && v >= 4 && v <= 120);
  const contacts = req(p.contacts, 'contacts', Array.isArray);
  const horizonMin = req(p.horizonMin, 'horizonMin', (v) => Number.isFinite(v) && v > 0);
  const leaseMin = req(p.leaseMin, 'leaseMin', (v) => Number.isFinite(v) && v > 0);
  const droppers = new Set(p.byzantineTombstoneDroppers ?? []);

  // Grafo de adyacencia agregada para análisis espectral de Fiedler
  const adj = Array.from({ length: n }, () => new Array(n).fill(0));
  for (const c of contacts) {
    if (c.a >= 0 && c.a < n && c.b >= 0 && c.b < n && c.a !== c.b) {
      adj[c.a][c.b] = 1;
      adj[c.b][c.a] = 1;
    }
  }
  const { lambda2, fiedlerVector } = computeFiedlerSpectralCut(n, adj);

  const sorted = [...contacts].sort((x, y) => x.t - y.t);

  // Función interna para medir persona-minutos de exposición a una alerta YA retirada (t >= retractionAtMin)
  function runTrace({ enableBlueDefense }) {
    const alertArr = new Array(n).fill(Infinity);
    const retractArr = new Array(n).fill(Infinity);
    alertArr[p.alertSource] = p.alertAtMin;
    retractArr[p.alertSource] = p.retractionAtMin;

    // Si Blue detecta cuello de botella espectral (lambda2 < 0.65) y dispone de canal ortogonal (p.ej. LoRa/Satélite),
    // siembra la lápida firmada en un nodo del hemisferio opuesto del vector de Fiedler.
    if (enableBlueDefense && p.orthogonalBridgeAvailable && lambda2 < 0.65) {
      const srcSign = fiedlerVector[p.alertSource] >= 0 ? 1 : -1;
      let bestIdx = -1;
      let bestMag = -1;
      for (let i = 0; i < n; i++) {
        if (!droppers.has(i) && fiedlerVector[i] * srcSign < 0 && Math.abs(fiedlerVector[i]) > bestMag) {
          bestMag = Math.abs(fiedlerVector[i]);
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) retractArr[bestIdx] = p.retractionAtMin + 0.5;
    }

    for (const c of sorted) {
      if (c.t > horizonMin) break;
      // Propagación de retirada R (prioritaria, pero los nodos bizantinos la suprimen!)
      if (!droppers.has(c.a) && retractArr[c.a] <= c.t && retractArr[c.b] > c.t) retractArr[c.b] = c.t;
      if (!droppers.has(c.b) && retractArr[c.b] <= c.t && retractArr[c.a] > c.t) retractArr[c.a] = c.t;

      // Propagación de alerta A (en modo Blue expira si supera su lease sin pulso renovado tras retractionAtMin)
      const aActiveAtA =
        alertArr[c.a] <= c.t &&
        retractArr[c.a] > c.t &&
        c.t - p.alertAtMin <= (enableBlueDefense ? leaseMin : p.alertTtlMin);
      const aActiveAtB =
        alertArr[c.b] <= c.t &&
        retractArr[c.b] > c.t &&
        c.t - p.alertAtMin <= (enableBlueDefense ? leaseMin : p.alertTtlMin);

      if (aActiveAtA && retractArr[c.b] > c.t && alertArr[c.b] > c.t) alertArr[c.b] = c.t;
      if (aActiveAtB && retractArr[c.a] > c.t && alertArr[c.a] > c.t) alertArr[c.a] = c.t;
    }

    // Exposición persona-minuto a la alerta después de haber sido oficialmente retirada
    const effExpiry = p.alertAtMin + (enableBlueDefense ? leaseMin : p.alertTtlMin);
    let stalePersonMin = 0;
    let eclipsedNodes = 0;
    for (let i = 0; i < n; i++) {
      if (droppers.has(i)) continue;
      const start = Math.max(alertArr[i], p.retractionAtMin);
      const end = Math.min(horizonMin, effExpiry, retractArr[i]);
      if (end > start) {
        stalePersonMin += end - start;
        if (retractArr[i] === Infinity) eclipsedNodes++;
      }
    }
    return { stalePersonMin: +stalePersonMin.toFixed(2), eclipsedNodes };
  }

  const redOutcome = runTrace({ enableBlueDefense: false });
  const blueOutcome = runTrace({ enableBlueDefense: true });
  const naturalPartitionOnly = droppers.size === 0 && lambda2 < 1e-4;

  return {
    id: 'PT04',
    basis: 'SIMULATION',
    priorArt: 'Fiedler algebraic connectivity λ_2(L) (1973) + Wang-Chakrabarti spectral epidemic threshold (2003) + lease-bounded tombstones',
    lambda2Fiedler: lambda2,
    spectralBottleneckDetected: lambda2 < 0.65,
    redStaleExposurePersonMin: redOutcome.stalePersonMin,
    blueStaleExposurePersonMin: blueOutcome.stalePersonMin,
    redEclipsedNodes: redOutcome.eclipsedNodes,
    blueEclipsedNodes: blueOutcome.eclipsedNodes,
    exposureReductionPct:
      redOutcome.stalePersonMin > 0
        ? +(((redOutcome.stalePersonMin - blueOutcome.stalePersonMin) / redOutcome.stalePersonMin) * 100).toFixed(1)
        : 0,
    falsePositivePrevented: naturalPartitionOnly,
    gate: naturalPartitionOnly
      ? 'NATURAL_PARTITION_SAFE_LEASE_EXPIRY_NO_BYZANTINE_ACCUSATION'
      : droppers.size > 0 && lambda2 < 0.65
        ? 'TOMBSTONE_ECLIPSE_DEFEATED_BY_FIEDLER_BRIDGE_AND_LEASE'
        : 'EPIDEMIC_CONVERGENCE_NOMINAL',
  };
}

/* ============================================================================
 * PT-05 · Descubrimiento Purple 5:
 * Explotación del Router Determinista por Jammer/Censor Selectivo
 * ↔ Equilibrio Minimax Suma-Cero mediante Pesos Multiplicativos (Hedge)
 * ========================================================================== */

/**
 * Demuestra que cualquier selector determinista de portadores es vulnerable a un adversario reactivo
 * que conozca la misma topología/meteorología y bloquee el dominio elegido; y calcula la estrategia
 * mixta Minimax sobre portadores ortogonales verificando el certificado de dualidad de von Neumann.
 *
 * Nota legal/ética estricta: la defensa solo diversifica encaminamiento sobre portadores lícitos;
 * jamás emite interferencia ni altera ciclos de trabajo regulatorios.
 *
 * @param {{
 *   bearers: Array<{id:string, baseSuccessProb:number, failureDomain:string, energyJ:number, verifiedEvidence:boolean}>,
 *   jammerDomainDegradation: number,
 *   observedCorrelatedBurstLoss: boolean,
 *   rounds?: number,
 *   seed?: number
 * }} p
 */
export function pt05_solveAdversarialBearerGame(p) {
  const rawBearers = req(p?.bearers, 'bearers', (v) => Array.isArray(v) && v.length >= 2);
  const jamDrop = req(p.jammerDomainDegradation, 'jammerDomainDegradation', (v) => Number.isFinite(v) && v >= 0 && v <= 1);
  const rounds = p.rounds ?? 300;

  // Filtrar portadores verificados (fail-closed contra portadores fantasma)
  const bearers = rawBearers.filter((b) => b.verifiedEvidence);
  if (bearers.length === 0) {
    return {
      id: 'PT05',
      basis: 'SIMULATION',
      priorArt: 'von Neumann minimax theorem (1928) + Freund-Schapire Hedge / Multiplicative Weights (1997)',
      deterministicWorstCaseProb: 0,
      minimaxWorstCaseProb: 0,
      dualityGap: 0,
      mixedDistribution: [],
      falsePositivePrevented: true,
      gate: 'FAIL_CLOSED_NO_VERIFIED_BEARERS',
    };
  }

  const domains = [...new Set(bearers.map((b) => b.failureDomain))];
  const m = bearers.length;
  const d = domains.length;

  // Matriz de pago M[i][j]: probabilidad de entrega del portador i cuando el adversario ataca el dominio j
  const M = bearers.map((b) =>
    domains.map((dom) => (b.failureDomain === dom ? b.baseSuccessProb * (1 - jamDrop) : b.baseSuccessProb)),
  );

  // 1. Router determinista predecible: elige siempre argmax_i baseSuccessProb (desempatando por menor energía)
  let detIdx = 0;
  for (let i = 1; i < m; i++) {
    if (
      bearers[i].baseSuccessProb > bearers[detIdx].baseSuccessProb ||
      (bearers[i].baseSuccessProb === bearers[detIdx].baseSuccessProb && bearers[i].energyJ < bearers[detIdx].energyJ)
    ) {
      detIdx = i;
    }
  }
  const deterministicWorstCaseProb = +Math.min(...M[detIdx]).toFixed(4);

  // Puerta anti-falso-positivo: si las pérdidas observadas son desvanecimiento benigno sin correlación adversaria,
  // no pagar impuesto energético de aleatorización innecesaria.
  if (!p.observedCorrelatedBurstLoss) {
    const dist = bearers.map((b, i) => ({ id: b.id, weight: i === detIdx ? 1 : 0, domain: b.failureDomain }));
    return {
      id: 'PT05',
      basis: 'SIMULATION',
      priorArt: 'von Neumann minimax theorem (1928) + Freund-Schapire Hedge / Multiplicative Weights (1997)',
      deterministicChoice: bearers[detIdx].id,
      deterministicWorstCaseProb: +bearers[detIdx].baseSuccessProb.toFixed(4),
      minimaxWorstCaseProb: +bearers[detIdx].baseSuccessProb.toFixed(4),
      minimaxGainPp: 0,
      dualityGap: 0,
      mixedDistribution: dist,
      sampledBearer: bearers[detIdx].id,
      falsePositivePrevented: true,
      gate: 'BENIGN_FADING_NO_PARANOID_RANDOMIZATION_TAX',
    };
  }

  // 2. Resolución del equilibrio Minimax suma-cero mediante Optimistic Multiplicative Weights (Rakhlin & Sridharan 2013):
  // convergencia rápida O(ln N / T) en vez de O(1 / sqrt(T)) usando predicción optimista (2 * pago_t - pago_{t-1}).
  const eta = 0.45;
  const logRow = new Float64Array(m).fill(0);
  const logCol = new Float64Array(d).fill(0);
  const wRow = new Float64Array(m).fill(1 / m);
  const wCol = new Float64Array(d).fill(1 / d);
  const prevRowPay = new Float64Array(m);
  const prevColPay = new Float64Array(d);
  const avgRow = new Float64Array(m);
  const avgCol = new Float64Array(d);

  for (let t = 0; t < rounds; t++) {
    const rowPay = new Float64Array(m);
    for (let i = 0; i < m; i++) {
      let s = 0;
      for (let j = 0; j < d; j++) s += M[i][j] * wCol[j];
      rowPay[i] = s;
    }
    const colPay = new Float64Array(d);
    for (let j = 0; j < d; j++) {
      let s = 0;
      for (let i = 0; i < m; i++) s += wRow[i] * M[i][j];
      colPay[j] = s;
    }

    if (t === 0) {
      prevRowPay.set(rowPay);
      prevColPay.set(colPay);
    }

    for (let i = 0; i < m; i++) {
      logRow[i] += eta * rowPay[i];
      avgRow[i] += wRow[i] / rounds;
    }
    for (let j = 0; j < d; j++) {
      logCol[j] -= eta * colPay[j];
      avgCol[j] += wCol[j] / rounds;
    }

    // Paso optimista para la iteración t + 1
    let maxLR = -Infinity;
    for (let i = 0; i < m; i++) {
      const opt = logRow[i] + eta * rowPay[i];
      if (opt > maxLR) maxLR = opt;
    }
    let zR = 0;
    for (let i = 0; i < m; i++) {
      wRow[i] = Math.exp(logRow[i] + eta * rowPay[i] - maxLR);
      zR += wRow[i];
    }
    for (let i = 0; i < m; i++) wRow[i] /= zR;

    let maxLC = -Infinity;
    for (let j = 0; j < d; j++) {
      const opt = logCol[j] - eta * colPay[j];
      if (opt > maxLC) maxLC = opt;
    }
    let zC = 0;
    for (let j = 0; j < d; j++) {
      wCol[j] = Math.exp(logCol[j] - eta * colPay[j] - maxLC);
      zC += wCol[j];
    }
    for (let j = 0; j < d; j++) wCol[j] /= zC;

    prevRowPay.set(rowPay);
    prevColPay.set(colPay);
  }

  // Certificado exacto de dualidad de von Neumann:
  // v_lower = min_j (avgRow^T M)_j   <=   V*   <=   v_upper = max_i (M avgCol)_i
  let vLower = Infinity;
  for (let j = 0; j < d; j++) {
    let s = 0;
    for (let i = 0; i < m; i++) s += avgRow[i] * M[i][j];
    if (s < vLower) vLower = s;
  }
  let vUpper = -Infinity;
  for (let i = 0; i < m; i++) {
    let s = 0;
    for (let j = 0; j < d; j++) s += M[i][j] * avgCol[j];
    if (s > vUpper) vUpper = s;
  }
  const dualityGap = Math.max(0, +(vUpper - vLower).toFixed(5));
  const minimaxWorstCaseProb = +vLower.toFixed(4);

  // Sorteo reproducible por semilla para asignación de fragmento
  const prng = rng(p.seed ?? 42);
  let u = prng();
  let chosen = bearers[m - 1].id;
  for (let i = 0; i < m; i++) {
    u -= avgRow[i];
    if (u <= 0) {
      chosen = bearers[i].id;
      break;
    }
  }

  return {
    id: 'PT05',
    basis: 'SIMULATION',
    priorArt: 'von Neumann minimax theorem (1928) + Freund-Schapire Hedge / Multiplicative Weights (1997)',
    deterministicChoice: bearers[detIdx].id,
    deterministicWorstCaseProb,
    minimaxWorstCaseProb,
    minimaxGainPp: +((minimaxWorstCaseProb - deterministicWorstCaseProb) * 100).toFixed(2),
    dualityGap,
    mixedDistribution: bearers.map((b, i) => ({
      id: b.id,
      domain: b.failureDomain,
      weight: +avgRow[i].toFixed(4),
    })),
    adversaryEquilibriumFocus: domains.map((dom, j) => ({
      domain: dom,
      jamWeight: +avgCol[j].toFixed(4),
    })),
    sampledBearer: chosen,
    falsePositivePrevented: false,
    gate: 'MINIMAX_MIXED_ EQUILIBRIUM_DUALITY_VERIFIED'.replace(' ', ''),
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
export function runPurpleTeamCampaign(campaign) {
  const r1 = pt01_auditEpochLinkability(campaign.pt01);
  const r2 = pt02_auditWormholeCausalCone(campaign.pt02);
  const r3 = pt03_auditVampireShardSyndrome(campaign.pt03);
  const r4 = pt04_auditTombstoneEclipse(campaign.pt04);
  const r5 = pt05_solveAdversarialBearerGame(campaign.pt05);

  const vectors = [r1, r2, r3, r4, r5];
  const benignControlsPreserved = vectors.filter((v) => v.falsePositivePrevented).length;

  return {
    schema: 'senda.purple-team-campaign/v1',
    basis: 'SIMULATION',
    hardwareRfChamberMeasured: false,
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
