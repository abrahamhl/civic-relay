// @ts-check
/**
 * SENDA · Inteligencia de propagación multiobjetivo y temporal (UF-03).
 *
 * No introduce pesos mágicos ni ML. Compara rutas con un orden lexicográfico DECLARADO sobre
 * objetivos medibles/declarados: base epistémica, probabilidad, pérdida semántica, margen de
 * plazo, latencia, coste, energía, saltos y diversidad de dominios de fallo. Expone el frente de
 * Pareto para que el operador vea los compromisos reales.
 *
 * Integra `adaptive-router.mjs`: convierte los enlaces de las rutas candidatas en portadores con
 * dominio de fallo y evidencia, y delega la asignación de fragmentos en el motor existente.
 *
 * Límites honestos:
 *  - Los objetivos provienen de la evidencia y las capacidades declaradas; no se miden radios.
 *  - El orden es una POLÍTICA, no una verdad física. Cambiarla cambia la decisión y así se declara.
 *  - No se usa aprendizaje automático; primero se compara un algoritmo determinista y auditable.
 */

import { planAdaptiveMultiNetwork } from './adaptive-router.mjs';
import { evidenceToRouteClass } from './evidence-model.mjs';

export const PROPAGATION_INTELLIGENCE_SCHEMA = 'senda.propagation-intelligence/v1';

export const DEFAULT_OBJECTIVE_ORDER = Object.freeze([
  'evidenceRank', 'deliveryProbability', 'lossless', 'deadlineMarginMs',
  'latencyMs', 'costEUR', 'energyJ', 'diversity', 'hops',
]);

export const DEFAULT_INTELLIGENCE_POLICY = Object.freeze({
  order: DEFAULT_OBJECTIVE_ORDER,
  maxLatencyMs: Infinity,
  maxCostEUR: Infinity,
  maxEnergyJ: Infinity,
  minDeliveryProbability: null,
  minDiversity: 0,
  requireLossless: false,
  requireAdvertisable: false,
});

const BASIS_RANK = Object.freeze({ SIMULATION: 0, PLANNED: 1, OBSERVED: 2, PROBED: 3, MEASURED: 4 });
const EVIDENCE_RANK = Object.freeze({
  UNKNOWN: 0, SIMULATED_MODEL: 1, UNVERIFIED: 2, OBSERVED_STALE: 3, OBSERVED_RECENT: 4, VERIFIED_LIVE: 5,
});

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Disponibilidad temporal de un enlace en un instante. */
export function temporalAvailability(link, now = Date.now()) {
  if (!link) return { available: false, score: 0, reason: 'NO_LINK' };
  if (link.expiresAt !== null && link.expiresAt !== undefined && now > link.expiresAt) {
    return { available: false, score: 0, reason: 'EXPIRED' };
  }
  const window = link.availabilityWindow ?? null;
  if (window && (now < window.from || now > window.to)) {
    return { available: false, score: 0, reason: 'OUTSIDE_AVAILABILITY_WINDOW', nextFrom: window.from };
  }
  if (window) {
    const remaining = Math.max(0, window.to - now);
    const total = Math.max(1, window.to - window.from);
    return { available: true, score: +(remaining / total).toFixed(4), reason: 'INSIDE_AVAILABILITY_WINDOW', remainingMs: remaining };
  }
  return { available: true, score: 1, reason: 'NO_WINDOW_DECLARED' };
}

/** Extrae objetivos de una ruta del planificador de runtime (o de una estructura compatible). */
export function routeObjectives(path, { now = Date.now() } = {}) {
  const forwards = Array.isArray(path?.forwards) ? path.forwards : [];
  const domains = new Set(forwards.map((f) => f.failureDomain ?? f.domain ?? f.linkId ?? 'UNKNOWN'));
  const evidenceRank = EVIDENCE_RANK[path?.evidenceClass] ?? 0;
  const basisRank = BASIS_RANK[path?.basis] ?? BASIS_RANK[path?.reachabilityBasis] ?? 0;
  const latencyMs = isNum(path?.latencyMs) ? path.latencyMs : Infinity;
  const deadlineMs = isNum(path?.deadlineMs) ? path.deadlineMs : Infinity;
  const transforms = Array.isArray(path?.transforms) ? path.transforms : [];
  const fieldsLost = [...new Set(transforms.flatMap((t) => t.fieldsLost ?? []))];
  return Object.freeze({
    evidenceRank,
    basisRank,
    evidenceClass: path?.evidenceClass ?? 'UNKNOWN',
    deliveryProbability: isNum(path?.deliveryProbability) ? path.deliveryProbability : null,
    lossless: path?.lossless !== false && fieldsLost.length === 0,
    fieldsLost,
    deadlineMarginMs: deadlineMs === Infinity ? Infinity : deadlineMs - latencyMs,
    latencyMs,
    costEUR: isNum(path?.costEUR) ? path.costEUR : Infinity,
    energyJ: isNum(path?.energyJ) ? path.energyJ : Infinity,
    diversity: domains.size,
    domains: [...domains],
    hops: isNum(path?.hops) ? path.hops : forwards.length,
    advertisable: path?.advertisable !== false,
    key: path?.key ?? null,
  });
}

function filterPath(path, objectives, policy, now, resolveLink = null) {
  const reasons = [];
  if (objectives.latencyMs > policy.maxLatencyMs) reasons.push('EXCEEDS_DEADLINE');
  if (objectives.costEUR > policy.maxCostEUR) reasons.push('EXCEEDS_COST');
  if (objectives.energyJ > policy.maxEnergyJ) reasons.push('EXCEEDS_ENERGY');
  if (policy.requireLossless && !objectives.lossless) reasons.push('LOSSY_TRANSFORMATION');
  if (policy.requireAdvertisable && !objectives.advertisable) reasons.push('NOT_ADVERTISABLE');
  if (policy.minDeliveryProbability !== null) {
    if (objectives.deliveryProbability === null) reasons.push('PROBABILITY_NOT_DECLARED');
    else if (objectives.deliveryProbability < policy.minDeliveryProbability) reasons.push('BELOW_MIN_PROBABILITY');
  }
  if (objectives.diversity < policy.minDiversity) reasons.push('INSUFFICIENT_DIVERSITY');
  const links = Array.isArray(path?.links) ? path.links
    : resolveLink && Array.isArray(path?.forwards) ? path.forwards.map((f) => resolveLink(f.linkId)).filter(Boolean) : [];
  for (const link of links) {
    if (!temporalAvailability(link, now).available) reasons.push('LINK_TEMPORALLY_UNAVAILABLE');
  }
  return reasons;
}

const HIGHER_IS_BETTER = new Set(['evidenceRank', 'basisRank', 'deliveryProbability', 'lossless', 'deadlineMarginMs', 'diversity']);

function compareObjective(order, a, b) {
  for (const name of order) {
    let av = a[name];
    let bv = b[name];
    if (av === bv) continue;
    if (av === null && bv === null) continue;
    // Un valor no declarado nunca gana a uno declarado.
    if (av === null) return 1;
    if (bv === null) return -1;
    if (HIGHER_IS_BETTER.has(name)) return av > bv ? -1 : 1;
    return av < bv ? -1 : 1;
  }
  const ak = a.key ?? '';
  const bk = b.key ?? '';
  return ak < bk ? -1 : ak > bk ? 1 : 0;
}

/** Dominancia de Pareto sobre objetivos (maximizar evidencia/probabilidad/diversidad/margen; minimizar resto). */
export function dominates(a, b) {
  const max = ['evidenceRank', 'deliveryProbability', 'deadlineMarginMs', 'diversity'];
  const min = ['latencyMs', 'costEUR', 'energyJ', 'hops'];
  let strictlyBetter = false;
  for (const k of max) {
    const av = a[k] ?? -Infinity;
    const bv = b[k] ?? -Infinity;
    if (av < bv) return false;
    if (av > bv) strictlyBetter = true;
  }
  for (const k of min) {
    const av = a[k] ?? Infinity;
    const bv = b[k] ?? Infinity;
    if (av > bv) return false;
    if (av < bv) strictlyBetter = true;
  }
  if (a.lossless === true && b.lossless === false) strictlyBetter = true;
  if (a.lossless === false && b.lossless === true) return false;
  return strictlyBetter;
}

export function paretoFront(paths, { now = Date.now() } = {}) {
  const entries = paths.map((path) => ({ path, objectives: routeObjectives(path, { now }) }));
  const front = [];
  for (const entry of entries) {
    let dominated = false;
    for (const other of entries) {
      if (other === entry) continue;
      if (dominates(other.objectives, entry.objectives)) { dominated = true; break; }
    }
    if (!dominated) front.push(entry);
  }
  return front;
}

/**
 * Ordena rutas candidatas con una política explícita.
 * @param {any[]} paths
 * @param {{policy?:any, now?:number, resolveLink?:Function|null}} [options]
 */
export function rankRouteCandidates(paths, { policy = DEFAULT_INTELLIGENCE_POLICY, now = Date.now(), resolveLink = null } = {}) {
  if (!Array.isArray(paths)) throw new TypeError('rankRouteCandidates: paths debe ser lista');
  const order = Array.isArray(policy.order) && policy.order.length > 0 ? policy.order : DEFAULT_OBJECTIVE_ORDER;
  const ranked = [];
  const rejected = [];
  for (const path of paths) {
    const objectives = routeObjectives(path, { now });
    const reasons = filterPath(path, objectives, policy, now, resolveLink);
    if (reasons.length > 0) rejected.push({ key: path?.key ?? null, reasons, objectives });
    else ranked.push({ path, objectives });
  }
  ranked.sort((a, b) => compareObjective(order, a.objectives, b.objectives));
  const front = paretoFront(ranked.map((r) => r.path), { now });
  return Object.freeze({
    schema: PROPAGATION_INTELLIGENCE_SCHEMA,
    basis: 'DETERMINISTIC_MULTI_OBJECTIVE',
    policy: Object.freeze({ ...policy, order }),
    ranked: ranked.map((r, i) => Object.freeze({ rank: i + 1, key: r.path?.key ?? null, objectives: r.objectives, path: r.path })),
    best: ranked[0]?.path ?? null,
    pareto: front.map(({ path, objectives }) => Object.freeze({ key: path?.key ?? null, objectives })),
    rejected,
    explanation: [
      `Evaluadas ${paths.length} rutas: ${ranked.length} admisibles, ${rejected.length} rechazadas.`,
      `Orden lexicográfico declarado: ${order.join(' > ')}.`,
      `Frente de Pareto: ${front.length} ruta(s) no dominadas.`,
      'Sin pesos ocultos ni ML: cambiar la política cambia la decisión y queda registrado.',
    ],
  });
}

/**
 * Convierte rutas del planificador en candidatos para `adaptive-router` y delega la asignación.
 * Cada enlace necesita dominio de fallo, fiabilidad y disponibilidad de dominio explícitos; si
 * faltan, el enlace se rechaza en lugar de inventarlos.
 *
 * @param {{paths:any[], resolveLink:(linkId:string)=>any, router:any, now?:number}} params
 */
export function planAdaptiveAllocation({ paths, resolveLink, router = {}, now = Date.now() } = /** @type {any} */ ({})) {
  if (!Array.isArray(paths)) throw new TypeError('planAdaptiveAllocation: paths requerido');
  if (typeof resolveLink !== 'function') throw new TypeError('planAdaptiveAllocation: resolveLink requerido');
  const {
    k = 1, targetProbability = 0.9, maxTotalShards = 8,
    remainingBatteryJ = 1, reserveBatteryJ = 0, maxCostEUR = 1,
    deadlineMs = null, minTrustTier = null, requireVerifiedEvidence = true,
    withinDomainModel = 'INDEPENDENT_SHARDS', maxShardsPerLink = 4,
  } = router;
  const candidates = [];
  /** @type {Record<string, number>} */
  const domainAvailability = {};
  const rejected = [];
  let index = 0;
  for (const path of paths) {
    for (const forward of path?.forwards ?? []) {
      const link = resolveLink(forward.linkId);
      if (!link) { rejected.push({ linkId: forward.linkId, reason: 'LINK_NOT_FOUND' }); continue; }
      if (!link.failureDomain || !isNum(link.domainAvailability)) {
        rejected.push({ linkId: forward.linkId, reason: 'MISSING_FAILURE_DOMAIN_OR_DOMAIN_AVAILABILITY' });
        continue;
      }
      if (!isNum(link.reliability) || link.reliability <= 0 || link.reliability >= 1) {
        rejected.push({ linkId: forward.linkId, reason: 'MISSING_DECLARED_RELIABILITY' });
        continue;
      }
      domainAvailability[link.failureDomain] = link.domainAvailability;
      // `adaptive-router` clasifica evidencia con `route-class`; se traduce la evidencia
      // senda.evidence/v1 a la forma que ese motor entiende, sin subir su clase.
      const routeClass = link.evidence ? evidenceToRouteClass(link.evidence, now) : null;
      const evidenceForRouter = routeClass?.id === 'VERIFIED_LIVE'
        ? { kind: 'LIVE_PROBE', observedAt: link.observedAt, probeVerified: true, verification: { peerIdentityVerified: true, linkConnected: true } }
        : routeClass?.id === 'OBSERVED_RECENT'
          ? { kind: 'OBSERVED', observedAt: link.observedAt }
          : { kind: 'DECLARED', observedAt: link.observedAt };
      index++;
      candidates.push({
        id: `${path.key ?? 'path'}#${forward.linkId}#${index}`,
        domain: link.failureDomain,
        latencyMs: link.latencyMs,
        energyJ: link.energyJ,
        costEUR: link.costEUR,
        maxShards: maxShardsPerLink,
        trustTier: link.trustTier ?? null,
        encryptionAllowed: link.encryptionAllowed !== false,
        evidence: evidenceForRouter,
        declaredP: link.reliability,
      });
    }
  }
  if (candidates.length === 0) {
    return Object.freeze({
      schema: 'senda-adaptive-route-decision/v1', feasible: false, reason: 'NO_CANDIDATES',
      rejected, candidates: 0, allocations: [], router: null,
    });
  }
  const effectiveDeadline = isNum(deadlineMs) && deadlineMs > 0
    ? deadlineMs
    : Math.max(1, ...candidates.map((c) => c.latencyMs));
  const decision = planAdaptiveMultiNetwork({
    candidates, domainAvailability,
    domainAvailabilityBasis: router.domainAvailabilityBasis ?? 'SIMULATION',
    k, targetProbability, deadlineMs: effectiveDeadline,
    maxTotalShards, remainingBatteryJ, reserveBatteryJ, maxCostEUR,
    privatePayload: router.privatePayload !== false,
    minTrustTier, requireVerifiedEvidence, withinDomainModel, now,
  });
  return Object.freeze({
    schema: 'senda.adaptive-route-decision/v1',
    feasible: decision.feasible,
    reason: decision.reason,
    rejected: [...rejected, ...(decision.rejected ?? [])],
    candidates: candidates.length,
    allocations: decision.allocations ?? [],
    router: decision,
  });
}
