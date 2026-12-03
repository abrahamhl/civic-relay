// @ts-check
/**
 * SENDA · Motor de Enrutamiento Adaptativo Multi-Red con Dominios de Fallo Correlacionados
 * (ADAPT-01 — Correlated-Domain, Multi-Objective, Epistemically-Gated Adaptive Router).
 *
 * Qué resuelve frente a `bearers.mjs` (heurística voraz con independencia y constantes mágicas) y
 * `deadline-redundancy.mjs` (DP exacto sin dominios de fallo compartidos ni presupuestos de energía/coste):
 *  1. Puerta epistémica y de capacidad (fail-closed): exige evidencia fresca verificable (`route-class.mjs`)
 *     y disponibilidad de transporte (`cla.mjs`). Un enlace simulado, caducado o sin hardware nunca se anuncia
 *     como conectividad real; los escenarios declarados se etiquetan explícitamente `basis: 'SIMULATION'`.
 *  2. Modelo jerárquico exacto de dominios de fallo correlacionados (Ley de Probabilidad Total):
 *       - Cada portador b pertenece a un dominio físico d ∈ D (p. ej. TERRESTRIAL_CELL, SATELLITE_SKYVIEW,
 *         PROXIMITY_SHORT_RANGE, SUBGHZ_LORA, BACKBONE_IP, PHYSICAL_MULE, AMATEUR_RADIO).
 *       - El dominio d está operativo con probabilidad q_d ∈ [0, 1] (sin valores inventados por defecto).
 *       - Condicionado a d operativo, los portadores de d se convolucionan exactamente (`deadline-redundancy.mjs`).
 *       - Marginal de d: PMF_d[0] = (1 - q_d) + q_d·v_d[0]; PMF_d[j] = q_d·v_d[j] (j = 1..k).
 *       - Dominios independientes se convolucionan en O(|D|·k²), sin ruido Monte Carlo.
 *     Expone además la brecha de optimismo por independencia: Δ_opt = P_indep(≥k) − P_corr(≥k).
 *  3. Incertidumbre bayesiana conservadora: cuando existen observaciones reales (acuses/pérdidas), usa el
 *     cuantil inferior creíble del posterior Beta-Binomial (`delivery-assurance.mjs`), nunca la media.
 *  4. Optimización multi-objetivo bajo restricciones duras: plazo T, reserva de batería (`remainingBatteryJ -
 *     reserveBatteryJ`), presupuesto de coste EUR, política de privacidad/cifrado (ITU RR art. 25.2A) y nivel
 *     mínimo de confianza. Sin coeficientes arbitrarios: ganancia marginal exacta + búsqueda local 1-swap.
 *  5. Registro de decisión explicable (`senda-adaptive-route-decision/v1`) para auditoría.
 *
 * LÍMITES HONESTOS:
 *  - No sustituye la validación física con radios reales; las probabilidades de dominio q_d son parámetros
 *    declarados salvo que provengan de telemetría medida.
 *  - Los algoritmos base (convolución Poisson-binomial, posterior Beta-Binomial, optimización voraz + 1-swap)
 *    son técnicas conocidas; el aporte es su integración determinista, epistémica y auditable.
 */
import { classifyRoute, canAdvertise } from './route-class.mjs';
import { posteriorReliability } from './delivery-assurance.mjs';
import { convolve } from './deadline-redundancy.mjs';

export const ADAPTIVE_ROUTER_SCHEMA = 'senda-adaptive-route-decision/v1';

export const FAILURE_DOMAINS = Object.freeze({
  TERRESTRIAL_CELL: 'TERRESTRIAL_CELL',
  SATELLITE_SKYVIEW: 'SATELLITE_SKYVIEW',
  PROXIMITY_SHORT_RANGE: 'PROXIMITY_SHORT_RANGE',
  SUBGHZ_LORA: 'SUBGHZ_LORA',
  BACKBONE_IP: 'BACKBONE_IP',
  PHYSICAL_MULE: 'PHYSICAL_MULE',
  AMATEUR_RADIO: 'AMATEUR_RADIO',
});

export const WITHIN_DOMAIN_MODELS = Object.freeze(['INDEPENDENT_SHARDS', 'CORRELATED_PATH_OUTAGE']);

const UNAVAILABLE_STATES = new Set(['UNAVAILABLE', 'PERMISSION_REQUIRED', 'HARDWARE_ABSENT', 'UNVERIFIED']);
const MAX_RS_SHARDS = 255;
const EPS = 1e-12;

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isProb = (x) => isNum(x) && x >= 0 && x <= 1;

/** Convoluciona dos PMFs truncadas en k (longitud k+1). */
function convolvePmfs(a, b, k) {
  const out = new Float64Array(k + 1);
  for (let i = 0; i <= k; i++) {
    const ai = a[i];
    if (ai === 0) continue;
    for (let j = 0; j <= k; j++) {
      const bj = b[j];
      if (bj === 0) continue;
      out[Math.min(k, i + j)] += ai * bj;
    }
  }
  return out;
}

/**
 * Probabilidad EXACTA de recibir ≥ k fragmentos bajo dominios de fallo correlacionados.
 *
 * @param {Array<{bearerId:string, domain:string, shards:number, pGivenDomainUp:number}>} allocations
 * @param {Record<string, number>} domainAvailability  q_d ∈ [0, 1] explícito por cada dominio usado
 * @param {number} k  umbral Reed-Solomon (1 ≤ k ≤ 255)
 * @param {{withinDomainModel?: 'INDEPENDENT_SHARDS'|'CORRELATED_PATH_OUTAGE'}} [opts]
 * @returns {{probability:number, independentNaiveProbability:number, correlationOptimismGap:number, distribution:Float64Array}}
 */
export function correlatedDomainDeliveryProbability(
  allocations,
  domainAvailability,
  k,
  { withinDomainModel = 'INDEPENDENT_SHARDS' } = {},
) {
  if (!Array.isArray(allocations)) throw new TypeError('allocations debe ser un array');
  if (!domainAvailability || typeof domainAvailability !== 'object') throw new TypeError('domainAvailability requerido');
  if (!Number.isSafeInteger(k) || k < 1 || k > MAX_RS_SHARDS) throw new RangeError('k debe ser entero en [1, 255]');
  if (!WITHIN_DOMAIN_MODELS.includes(withinDomainModel)) throw new Error(`withinDomainModel inválido: ${withinDomainModel}`);

  /** @type {Map<string, Array<{shards:number, p:number}>>} */
  const byDomain = new Map();
  let totalShards = 0;
  for (const a of allocations) {
    if (!a || !Number.isSafeInteger(a.shards) || a.shards < 0) throw new RangeError('shards debe ser entero ≥ 0');
    if (a.shards === 0) continue;
    if (!isProb(a.pGivenDomainUp)) throw new RangeError(`pGivenDomainUp inválido en ${a.bearerId}`);
    if (typeof a.domain !== 'string' || !a.domain.trim()) throw new TypeError(`domain requerido en ${a.bearerId}`);
    totalShards += a.shards;
    const list = byDomain.get(a.domain) ?? [];
    list.push({ shards: a.shards, p: a.pGivenDomainUp });
    byDomain.set(a.domain, list);
  }

  const zeroDist = new Float64Array(k + 1);
  zeroDist[0] = 1;
  if (totalShards < k) {
    return { probability: 0, independentNaiveProbability: 0, correlationOptimismGap: 0, distribution: zeroDist };
  }

  let globalCorr = new Float64Array(k + 1);
  globalCorr[0] = 1;
  let globalIndep = new Float64Array(k + 1);
  globalIndep[0] = 1;

  for (const [domain, items] of byDomain.entries()) {
    const qd = domainAvailability[domain];
    if (!isProb(qd)) throw new RangeError(`domainAvailability["${domain}"] obligatorio en [0, 1] (sin valor por defecto)`);

    let cond = new Float64Array(k + 1);
    cond[0] = 1;
    for (const it of items) {
      cond = convolve(cond, it.shards, it.p, k, withinDomainModel);
    }

    // Marginal de dominio con fallo correlacionado: (1 - q_d)·δ_0 + q_d·cond
    const marg = new Float64Array(k + 1);
    marg[0] = (1 - qd) + qd * cond[0];
    for (let j = 1; j <= k; j++) marg[j] = qd * cond[j];

    globalCorr = convolvePmfs(globalCorr, marg, k);

    // Baseline ingenuo que ignora la correlación de dominio (asume cada portador independiente con p_marginal = q_d * p)
    for (const it of items) {
      globalIndep = convolve(globalIndep, it.shards, qd * it.p, k, withinDomainModel);
    }
  }

  const probability = Math.min(1, Math.max(0, globalCorr[k]));
  const independentNaiveProbability = Math.min(1, Math.max(0, globalIndep[k]));
  return {
    probability,
    independentNaiveProbability,
    correlationOptimismGap: +(independentNaiveProbability - probability).toFixed(6),
    distribution: globalCorr,
  };
}

/**
 * Puerta epistémica, de capacidad y de política para portadores candidatos.
 *
 * @param {Array<object>} candidates
 * @param {{
 *   now: number,
 *   deadlineMs: number,
 *   privatePayload?: boolean,
 *   minTrustTier?: number | null,
 *   requireVerifiedEvidence?: boolean,
 * }} policy
 */
export function evaluateCandidateBearers(
  candidates,
  { now, deadlineMs, privatePayload = true, minTrustTier = null, requireVerifiedEvidence = true },
) {
  if (!Array.isArray(candidates)) throw new TypeError('candidates debe ser un array');
  if (!isNum(now)) throw new TypeError('now debe ser un instante finito');
  if (!isNum(deadlineMs) || deadlineMs <= 0) throw new RangeError('deadlineMs debe ser > 0');

  const accepted = [];
  const rejected = [];

  for (const c of candidates) {
    if (!c || typeof c.id !== 'string' || !c.id.trim()) {
      rejected.push({ id: null, reason: 'BAD_BEARER_ENTRY' });
      continue;
    }
    if (typeof c.domain !== 'string' || !c.domain.trim()) {
      rejected.push({ id: c.id, reason: 'MISSING_FAILURE_DOMAIN' });
      continue;
    }
    if (c.availability && UNAVAILABLE_STATES.has(c.availability)) {
      rejected.push({ id: c.id, reason: `AVAILABILITY_${c.availability}` });
      continue;
    }
    if (!isNum(c.latencyMs) || c.latencyMs < 0) {
      rejected.push({ id: c.id, reason: 'INVALID_LATENCY' });
      continue;
    }
    if (c.latencyMs > deadlineMs) {
      rejected.push({ id: c.id, reason: 'EXCEEDS_DEADLINE', latencyMs: c.latencyMs, deadlineMs });
      continue;
    }
    if (privatePayload && c.encryptionAllowed === false) {
      rejected.push({ id: c.id, reason: 'ENCRYPTION_PROHIBITED_BY_REGULATION' });
      continue;
    }
    if (minTrustTier != null && (!isNum(c.trustTier) || c.trustTier > minTrustTier)) {
      rejected.push({ id: c.id, reason: 'INSUFFICIENT_TRUST_TIER', trustTier: c.trustTier ?? null, minTrustTier });
      continue;
    }
    if (!isNum(c.energyJ) || c.energyJ < 0 || !isNum(c.costEUR) || c.costEUR < 0) {
      rejected.push({ id: c.id, reason: 'INVALID_RESOURCE_COST' });
      continue;
    }
    const maxShards = c.maxShards;
    if (!Number.isSafeInteger(maxShards) || maxShards < 1 || maxShards > MAX_RS_SHARDS) {
      rejected.push({ id: c.id, reason: 'INVALID_MAX_SHARDS' });
      continue;
    }

    let routeClass = 'SIMULATION_DECLARED';
    let evidenceMeasured = false;
    if (requireVerifiedEvidence) {
      const cls = classifyRoute(c.evidence ?? null, now);
      if (!canAdvertise(cls)) {
        rejected.push({ id: c.id, reason: `EPISTEMIC_${cls.id}`, detail: cls.reason });
        continue;
      }
      routeClass = cls.id;
      evidenceMeasured = true;
    }

    let pUsed = null;
    let pSource = null;
    let posterior = null;
    if (c.observations && typeof c.observations === 'object') {
      const o = c.observations;
      const post = posteriorReliability({
        p0: o.priorP0,
        successes: o.successes,
        failures: o.failures,
        priorStrength: o.priorStrength,
        credibility: o.credibility,
      });
      pUsed = post.lower;
      pSource = 'BETA_BINOMIAL_LOWER_QUANTILE';
      posterior = post;
    } else if (isProb(c.declaredP) && c.declaredP > 0 && c.declaredP < 1) {
      pUsed = c.declaredP;
      pSource = 'DECLARED_SCENARIO_PRIOR';
    } else {
      rejected.push({ id: c.id, reason: 'NO_RELIABILITY_DATA' });
      continue;
    }

    accepted.push({
      id: c.id,
      domain: c.domain,
      latencyMs: c.latencyMs,
      energyJ: c.energyJ,
      costEUR: c.costEUR,
      maxShards,
      trustTier: c.trustTier ?? null,
      encryptionAllowed: c.encryptionAllowed !== false,
      pUsed,
      pSource,
      posterior,
      routeClass,
      evidenceMeasured: evidenceMeasured && pSource === 'BETA_BINOMIAL_LOWER_QUANTILE' && (posterior?.observations ?? 0) > 0,
    });
  }

  return { accepted, rejected };
}

/**
 * Planificador adaptativo multi-red bajo dominios correlacionados y restricciones duras.
 *
 * @param {{
 *   candidates: Array<object>,
 *   domainAvailability: Record<string, number>,
 *   domainAvailabilityBasis?: 'MEASURED' | 'SIMULATION',
 *   k: number,
 *   targetProbability: number,
 *   deadlineMs: number,
 *   maxTotalShards: number,
 *   remainingBatteryJ: number,
 *   reserveBatteryJ: number,
 *   maxCostEUR: number,
 *   privatePayload?: boolean,
 *   minTrustTier?: number | null,
 *   requireVerifiedEvidence?: boolean,
 *   withinDomainModel?: 'INDEPENDENT_SHARDS' | 'CORRELATED_PATH_OUTAGE',
 *   stopAtTarget?: boolean,
 *   now?: number,
 * }} params
 */
export function planAdaptiveMultiNetwork(params) {
  const {
    candidates,
    domainAvailability,
    domainAvailabilityBasis = 'SIMULATION',
    k,
    targetProbability,
    deadlineMs,
    maxTotalShards,
    remainingBatteryJ,
    reserveBatteryJ,
    maxCostEUR,
    privatePayload = true,
    minTrustTier = null,
    requireVerifiedEvidence = true,
    withinDomainModel = 'INDEPENDENT_SHARDS',
    stopAtTarget = true,
    now = Date.now(),
  } = params ?? {};

  if (!Number.isSafeInteger(k) || k < 1 || k > MAX_RS_SHARDS) throw new RangeError('k debe ser entero en [1, 255]');
  if (!isProb(targetProbability) || targetProbability <= 0) throw new RangeError('targetProbability ∈ (0, 1]');
  if (!Number.isSafeInteger(maxTotalShards) || maxTotalShards < k || maxTotalShards > MAX_RS_SHARDS) {
    throw new RangeError('maxTotalShards debe ser entero en [k, 255]');
  }
  if (!isNum(remainingBatteryJ) || remainingBatteryJ < 0 || !isNum(reserveBatteryJ) || reserveBatteryJ < 0) {
    throw new RangeError('remainingBatteryJ y reserveBatteryJ deben ser finitos ≥ 0');
  }
  if (!isNum(maxCostEUR) || maxCostEUR < 0) throw new RangeError('maxCostEUR debe ser ≥ 0');

  const energyBudgetJ = remainingBatteryJ - reserveBatteryJ;
  const gate = evaluateCandidateBearers(candidates, {
    now, deadlineMs, privatePayload, minTrustTier, requireVerifiedEvidence,
  });

  const makeEmpty = (reason) => ({
    schema: ADAPTIVE_ROUTER_SCHEMA,
    basis: 'SIMULATION',
    feasible: false,
    reason,
    k,
    targetProbability,
    pCorrelated: 0,
    pIndependentNaive: 0,
    correlationOptimismGap: 0,
    allocations: [],
    activeDomains: [],
    totals: { shards: 0, energyJ: 0, costEUR: 0, maxLatencyMs: 0 },
    rejected: gate.rejected,
    constraints: { deadlineMs, energyBudgetJ: Math.max(0, energyBudgetJ), maxCostEUR, maxTotalShards, privatePayload, minTrustTier, requireVerifiedEvidence, withinDomainModel },
    explanation: [reason],
  });

  if (energyBudgetJ <= 0) return makeEmpty('BATTERY_RESERVE_PROTECTED');
  if (gate.accepted.length === 0) return makeEmpty('NO_ELIGIBLE_BEARER');

  // Validar q_d explícito para todos los dominios aceptados
  for (const b of gate.accepted) {
    if (!isProb(domainAvailability?.[b.domain])) {
      throw new RangeError(`domainAvailability["${b.domain}"] obligatorio en [0, 1]`);
    }
  }

  const evalCounts = (arr) => {
    const allocs = [];
    for (let i = 0; i < gate.accepted.length; i++) {
      if (arr[i] > 0) {
        allocs.push({
          bearerId: gate.accepted[i].id,
          domain: gate.accepted[i].domain,
          shards: arr[i],
          pGivenDomainUp: gate.accepted[i].pUsed,
        });
      }
    }
    return correlatedDomainDeliveryProbability(allocs, domainAvailability, k, { withinDomainModel });
  };

  /**
   * Ejecuta asignación constructiva + búsqueda local 1-swap desde una semilla inicial.
   * Multi-arranque (todos los dominios, dejar-un-dominio-fuera, y semilla round-robin por dominios)
   * escapa a óptimos locales no submodulares cuando un único dominio domina en pasos de 1 fragmento.
   */
  function runFromSeed(seedCounts, restrictSet = null) {
    const arr = Int32Array.from(seedCounts);
    let tot = 0, eUsed = 0, cUsed = 0;
    for (let i = 0; i < gate.accepted.length; i++) {
      tot += arr[i];
      eUsed += arr[i] * gate.accepted[i].energyJ;
      cUsed += arr[i] * gate.accepted[i].costEUR;
    }
    if (eUsed > energyBudgetJ + EPS || cUsed > maxCostEUR + EPS || tot > maxTotalShards) return null;

    while (tot < maxTotalShards) {
      const cur = evalCounts(arr);
      if (stopAtTarget && tot >= k && cur.probability + EPS >= targetProbability) break;

      let bestIdx = -1;
      let bestGain = -Infinity;
      let bestScorePreK = -Infinity;

      for (let i = 0; i < gate.accepted.length; i++) {
        if (restrictSet && !restrictSet.has(i)) continue;
        const b = gate.accepted[i];
        if (arr[i] >= b.maxShards) continue;
        if (eUsed + b.energyJ > energyBudgetJ + EPS) continue;
        if (cUsed + b.costEUR > maxCostEUR + EPS) continue;

        if (tot + 1 < k) {
          let domainLoad = 0;
          for (let j = 0; j < gate.accepted.length; j++) {
            if (gate.accepted[j].domain === b.domain) domainLoad += arr[j];
          }
          const effP = domainAvailability[b.domain] * b.pUsed;
          const preScore = effP / (1 + domainLoad);
          if (
            preScore > bestScorePreK + EPS
            || (Math.abs(preScore - bestScorePreK) <= EPS && bestIdx >= 0 && b.energyJ < gate.accepted[bestIdx].energyJ)
          ) {
            bestScorePreK = preScore;
            bestIdx = i;
          }
        } else {
          arr[i]++;
          const next = evalCounts(arr);
          arr[i]--;
          const gain = next.probability - cur.probability;
          const better = gain > bestGain + EPS
            || (Math.abs(gain - bestGain) <= EPS && bestIdx >= 0 && (
              b.energyJ < gate.accepted[bestIdx].energyJ - EPS
              || (Math.abs(b.energyJ - gate.accepted[bestIdx].energyJ) <= EPS && b.costEUR < gate.accepted[bestIdx].costEUR - EPS)
              || (Math.abs(b.energyJ - gate.accepted[bestIdx].energyJ) <= EPS && Math.abs(b.costEUR - gate.accepted[bestIdx].costEUR) <= EPS && b.latencyMs < gate.accepted[bestIdx].latencyMs)
            ));
          if (better) {
            bestGain = gain;
            bestIdx = i;
          }
        }
      }

      if (bestIdx < 0) break;
      if (tot >= k && bestGain <= EPS) break;

      arr[bestIdx]++;
      tot++;
      eUsed += gate.accepted[bestIdx].energyJ;
      cUsed += gate.accepted[bestIdx].costEUR;
    }

    if (tot >= k) {
      for (let pass = 0; pass < 32; pass++) {
        const base = evalCounts(arr);
        let improved = false;
        for (let i = 0; i < gate.accepted.length && !improved; i++) {
          if (arr[i] <= 0) continue;
          const bi = gate.accepted[i];
          for (let j = 0; j < gate.accepted.length; j++) {
            if (i === j) continue;
            const bj = gate.accepted[j];
            if (arr[j] >= bj.maxShards) continue;
            const newEnergy = eUsed - bi.energyJ + bj.energyJ;
            const newCost = cUsed - bi.costEUR + bj.costEUR;
            if (newEnergy > energyBudgetJ + EPS || newCost > maxCostEUR + EPS) continue;

            arr[i]--; arr[j]++;
            const cand = evalCounts(arr);
            const strictlyBetterP = cand.probability > base.probability + 1e-9;
            const samePBetterRes = Math.abs(cand.probability - base.probability) <= 1e-9
              && (newEnergy < eUsed - EPS || (Math.abs(newEnergy - eUsed) <= EPS && newCost < cUsed - EPS));
            if (strictlyBetterP || samePBetterRes) {
              eUsed = newEnergy;
              cUsed = newCost;
              improved = true;
              break;
            }
            arr[j]--; arr[i]++;
          }
        }
        if (!improved) break;
      }
    }

    return { arr, tot, eUsed, cUsed, eval: evalCounts(arr) };
  }

  const uniqueDomains = [...new Set(gate.accepted.map((b) => b.domain))];
  const candidatesSol = [];

  // Arranque 1: estándar sobre todos los portadores
  candidatesSol.push(runFromSeed(new Int32Array(gate.accepted.length)));

  // Arranque 2: semilla equilibrada entre dominios (reparte hasta maxTotalShards en round-robin por mejor portador de cada dominio)
  if (uniqueDomains.length >= 2) {
    const rr = new Int32Array(gate.accepted.length);
    const bestPerDomain = uniqueDomains
      .map((d) => {
        let bestI = -1, bestVal = -1;
        for (let i = 0; i < gate.accepted.length; i++) {
          if (gate.accepted[i].domain !== d) continue;
          const val = domainAvailability[d] * gate.accepted[i].pUsed;
          if (val > bestVal) { bestVal = val; bestI = i; }
        }
        return bestI;
      })
      .filter((i) => i >= 0)
      .sort((a, b) => (domainAvailability[gate.accepted[b].domain] * gate.accepted[b].pUsed) - (domainAvailability[gate.accepted[a].domain] * gate.accepted[a].pUsed));
    let eTmp = 0, cTmp = 0, tTmp = 0;
    for (let step = 0; step < Math.min(k, maxTotalShards); step++) {
      const idx = bestPerDomain[step % bestPerDomain.length];
      const b = gate.accepted[idx];
      if (rr[idx] < b.maxShards && eTmp + b.energyJ <= energyBudgetJ + EPS && cTmp + b.costEUR <= maxCostEUR + EPS) {
        rr[idx]++; eTmp += b.energyJ; cTmp += b.costEUR; tTmp++;
      }
    }
    if (tTmp > 0) candidatesSol.push(runFromSeed(rr));

    // Arranques 3+: excluir cada dominio individual en la fase constructiva (1-swap puede reintroducirlo después)
    for (const dropDomain of uniqueDomains) {
      const keepSet = new Set();
      for (let i = 0; i < gate.accepted.length; i++) {
        if (gate.accepted[i].domain !== dropDomain) keepSet.add(i);
      }
      if (keepSet.size > 0) candidatesSol.push(runFromSeed(new Int32Array(gate.accepted.length), keepSet));
    }
  }

  let bestSol = null;
  for (const sol of candidatesSol) {
    if (!sol) continue;
    if (!bestSol) { bestSol = sol; continue; }
    const pDiff = sol.eval.probability - bestSol.eval.probability;
    if (
      pDiff > 1e-9
      || (Math.abs(pDiff) <= 1e-9 && sol.eUsed < bestSol.eUsed - EPS)
      || (Math.abs(pDiff) <= 1e-9 && Math.abs(sol.eUsed - bestSol.eUsed) <= EPS && sol.cUsed < bestSol.cUsed - EPS)
    ) {
      bestSol = sol;
    }
  }

  const counts = bestSol ? bestSol.arr : new Int32Array(gate.accepted.length);
  const totalShards = bestSol ? bestSol.tot : 0;
  const usedEnergyJ = bestSol ? bestSol.eUsed : 0;
  const usedCostEUR = bestSol ? bestSol.cUsed : 0;
  const finalEval = bestSol ? bestSol.eval : evalCounts(counts);
  const allocations = [];
  /** @type {Map<string, number>} */
  const domainCounts = new Map();
  let maxLatencyMs = 0;

  for (let i = 0; i < gate.accepted.length; i++) {
    if (counts[i] <= 0) continue;
    const b = gate.accepted[i];
    allocations.push({
      bearerId: b.id,
      domain: b.domain,
      shards: counts[i],
      pUsed: +b.pUsed.toFixed(6),
      pSource: b.pSource,
      routeClass: b.routeClass,
      latencyMs: b.latencyMs,
      energyJ: +(b.energyJ * counts[i]).toFixed(4),
      costEUR: +(b.costEUR * counts[i]).toFixed(4),
    });
    domainCounts.set(b.domain, (domainCounts.get(b.domain) ?? 0) + counts[i]);
    if (b.latencyMs > maxLatencyMs) maxLatencyMs = b.latencyMs;
  }

  const activeDomains = [...domainCounts.entries()].map(([domain, shards]) => ({
    domain,
    availability: domainAvailability[domain],
    totalShards: shards,
    shareOfShards: totalShards > 0 ? +(shards / totalShards).toFixed(4) : 0,
  }));

  const allUsedMeasured = allocations.length > 0
    && domainAvailabilityBasis === 'MEASURED'
    && gate.accepted.every((b, idx) => counts[idx] === 0 || b.evidenceMeasured);
  const basis = allUsedMeasured ? 'MEASURED' : 'SIMULATION';
  const feasible = totalShards >= k && finalEval.probability + EPS >= targetProbability;

  const explanation = [
    `Evaluados ${candidates.length} portadores: ${gate.accepted.length} admitidos, ${gate.rejected.length} rechazados.`,
    `Asignados ${totalShards} fragmentos (k=${k}) en ${activeDomains.length} dominio(s) de fallo: ${activeDomains.map((d) => `${d.domain}=${d.totalShards} (q=${d.availability})`).join(', ') || 'ninguno'}.`,
    `Probabilidad exacta correlacionada P(≥${k})=${finalEval.probability.toFixed(4)} frente a baseline ingenuo independiente ${finalEval.independentNaiveProbability.toFixed(4)} (brecha de optimismo ${finalEval.correlationOptimismGap >= 0 ? '+' : ''}${finalEval.correlationOptimismGap.toFixed(4)}).`,
    `Recursos: energía ${usedEnergyJ.toFixed(2)}/${energyBudgetJ.toFixed(2)} J (reserva protegida ${reserveBatteryJ.toFixed(2)} J), coste ${usedCostEUR.toFixed(2)}/${maxCostEUR.toFixed(2)} EUR, latencia máx ${maxLatencyMs} ms.`,
    `Base epistémica: ${basis}. Estado: ${feasible ? 'FEASIBLE' : 'INFEASIBLE'}.`,
  ];

  return {
    schema: ADAPTIVE_ROUTER_SCHEMA,
    basis,
    feasible,
    reason: feasible ? null : (totalShards < k ? 'INSUFFICIENT_CAPACITY_OR_BUDGET' : 'TARGET_NOT_REACHED'),
    k,
    targetProbability,
    pCorrelated: +finalEval.probability.toFixed(6),
    pIndependentNaive: +finalEval.independentNaiveProbability.toFixed(6),
    correlationOptimismGap: finalEval.correlationOptimismGap,
    allocations,
    activeDomains,
    totals: {
      shards: totalShards,
      energyJ: +usedEnergyJ.toFixed(4),
      costEUR: +usedCostEUR.toFixed(4),
      maxLatencyMs,
    },
    rejected: gate.rejected,
    constraints: {
      deadlineMs,
      energyBudgetJ: +energyBudgetJ.toFixed(4),
      maxCostEUR,
      maxTotalShards,
      privatePayload,
      minTrustTier,
      requireVerifiedEvidence,
      withinDomainModel,
    },
    explanation,
  };
}
