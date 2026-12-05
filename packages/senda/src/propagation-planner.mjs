// @ts-check
/**
 * SENDA · Planificador de propagación sobre conectividad real (senda.runtime-plan/v1).
 *
 * Diferencia de `gateway-fabric.planPropagation` (UF-01, compatibilidad de interfaces):
 *   1. La compatibilidad de protocolos solo decide si un participante PUEDE emitir/recibir.
 *   2. La conectividad se consulta en un `connectivity-graph` con evidencia y estado.
 *   3. Una arista de compatibilidad sin enlace NO es una ruta.
 *   4. El plan produce `steps` ordenados (transformar/reenviar) que el runtime puede ejecutar.
 *
 * El plan sigue siendo un plan: no es una transferencia. Su `basis` distingue SIMULATION,
 * PLANNED, OBSERVED, PROBED y MEASURED.
 */

import {
  CAPABILITY_REASONS,
  findTransformationChain,
  egressInterfaceFor,
  ingressInterfaceFor,
} from './capability-model.mjs';
import { createConnectivityGraph, linkReachability, LINK_POLICIES } from './connectivity-graph.mjs';
import { EVIDENCE_SCHEMA, effectiveProvenance, evidenceToRouteClass } from './evidence-model.mjs';
import { classifyRoute } from './route-class.mjs';

export const RUNTIME_PLAN_SCHEMA = 'senda.runtime-plan/v1';

const BASIS_RANK = Object.freeze({ SIMULATION: 0, PLANNED: 1, OBSERVED: 2, PROBED: 3, MEASURED: 4 });
const worstBasis = (a, b) => ((BASIS_RANK[a] ?? 0) <= (BASIS_RANK[b] ?? 0) ? a : b);
const uniq = (arr) => [...new Set(arr)];
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;

const nodesOf = (registry) => {
  if (Array.isArray(registry)) return registry;
  if (registry && typeof registry.list === 'function') return registry.list();
  return [];
};
const graphOf = (connectivity) => {
  if (!connectivity) return null;
  if (Array.isArray(connectivity)) return createConnectivityGraph(connectivity);
  if (typeof connectivity.list === 'function' && typeof connectivity.outgoing === 'function') return connectivity;
  return null;
};

function classOfEvidence(e, now) {
  if (!e) return { id: 'UNKNOWN', rank: 0, advertisable: false, reason: 'NO_EVIDENCE' };
  if (e.schema === EVIDENCE_SCHEMA) return evidenceToRouteClass(e, now);
  return classifyRoute(e, now);
}

function basisOfClass(cls) {
  if (!cls) return 'PLANNED';
  if (cls.id === 'SIMULATED_MODEL') return 'SIMULATION';
  if (cls.id === 'VERIFIED_LIVE') return 'MEASURED';
  if (cls.id === 'OBSERVED_RECENT' || cls.id === 'OBSERVED_STALE') return 'OBSERVED';
  return 'PLANNED';
}

function capabilityUsable(iface, { privatePayload, now }) {
  if (!iface) return false;
  if (iface.availability !== 'AVAILABLE') return false;
  if (iface.validUntilMs !== undefined && iface.validUntilMs !== null && now > iface.validUntilMs) return false;
  if (privatePayload && !iface.encryptionAllowed) return false;
  return true;
}

function seriesProbability(forwards) {
  if (forwards.length === 0) return { value: 1, basis: 'TRIVIAL', reason: 'ZERO_HOP_PATH' };
  const byDomain = new Map();
  for (const f of forwards) {
    const l = f.link;
    if (!isNum(l.reliability) || !isNum(l.domainAvailability) || !isStr(l.failureDomain)) {
      return { value: null, basis: 'NOT_DECLARED', reason: 'MISSING_LINK_RELIABILITY' };
    }
    const e = byDomain.get(l.failureDomain) ?? { q: l.domainAvailability, ps: [], measured: true };
    if (e.q !== l.domainAvailability) return { value: null, basis: 'NOT_DECLARED', reason: 'INCONSISTENT_DOMAIN_AVAILABILITY' };
    e.ps.push(l.reliability);
    e.measured = e.measured && l.reliabilityBasis === 'MEASURED';
    byDomain.set(l.failureDomain, e);
  }
  let p = 1;
  let measured = true;
  for (const e of byDomain.values()) {
    let cond = 1;
    for (const x of e.ps) cond *= x;
    p *= e.q * cond;
    measured = measured && e.measured;
  }
  return { value: +p.toFixed(6), basis: measured ? 'MEASURED' : 'SIMULATION', reason: 'SERIES_CORRELATED_DOMAINS' };
}

function comparePaths(a, b) {
  if (BASIS_RANK[a.basis] !== BASIS_RANK[b.basis]) return (BASIS_RANK[b.basis] ?? 0) - (BASIS_RANK[a.basis] ?? 0);
  if (a.lossless !== b.lossless) return a.lossless ? -1 : 1;
  if (a.deliveryProbability !== null && b.deliveryProbability === null) return -1;
  if (a.deliveryProbability === null && b.deliveryProbability !== null) return 1;
  if (a.deliveryProbability !== null && b.deliveryProbability !== null && a.deliveryProbability !== b.deliveryProbability) {
    return b.deliveryProbability - a.deliveryProbability;
  }
  if (a.latencyMs !== b.latencyMs) return a.latencyMs - b.latencyMs;
  if (a.costEUR !== b.costEUR) return a.costEUR - b.costEUR;
  if (a.energyJ !== b.energyJ) return a.energyJ - b.energyJ;
  if (a.hops !== b.hops) return a.hops - b.hops;
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

/**
 * Planifica sobre un grafo de conectividad. Sin grafo no hay ruta: la compatibilidad de interfaces
 * no se promociona a conectividad.
 *
 * @param {{registry:any, connectivity:any, originId:string, targetId:string, initialProtocol?:string|null,
 *          targetProtocol?:string|null, payloadBytes?:number, now?:number, maxHops?:number,
 *          maxTransformsPerNode?:number, maxStates?:number, maxPaths?:number, privatePayload?:boolean,
 *          maxTrustTier?:number|null, allowPlaintextTransforms?:boolean, requireLossless?:boolean,
 *          deadlineMs?:number, maxCostEUR?:number, maxEnergyJ?:number, linkPolicy?:object}} params
 */
export function planPropagationOnConnectivity(params) {
  const {
    registry, connectivity, originId, targetId,
    initialProtocol = null, targetProtocol = null,
    payloadBytes = 0, now = Date.now(), maxHops = 6, maxTransformsPerNode = 2, maxStates = 20000,
    maxPaths = 3, privatePayload = true, maxTrustTier = null, allowPlaintextTransforms = false,
    requireLossless = false, deadlineMs = Infinity, maxCostEUR = Infinity, maxEnergyJ = Infinity,
    linkPolicy = LINK_POLICIES.PLANNING,
  } = params ?? {};
  if (!isStr(originId) || !isStr(targetId)) throw new TypeError('originId y targetId requeridos');
  const list = nodesOf(registry);
  const graph = graphOf(connectivity);
  const byId = new Map(list.map((d) => [d.nodeId, d]));
  const origin = byId.get(originId);
  const target = byId.get(targetId);
  const empty = (reason, detail = null) => ({
    schema: RUNTIME_PLAN_SCHEMA, basis: 'SIMULATION', generatedAt: now, feasible: false, reason, detail,
    paths: [], best: null, originId, targetId, initialProtocol, targetProtocol, exploredStates: 0, linkPolicy,
    explanation: [`No hay plan: ${reason}${detail ? ` (${detail})` : ''}.`],
  });
  if (!graph) return empty('CONNECTIVITY_GRAPH_REQUIRED', 'la compatibilidad de interfaces no es conectividad');
  if (!origin) return empty('ORIGIN_NOT_FOUND', originId);
  if (!target) return empty('TARGET_NOT_FOUND', targetId);
  if (origin.availability !== 'AVAILABLE') return empty(CAPABILITY_REASONS.NODE_UNAVAILABLE, origin.availability);
  if (target.availability !== 'AVAILABLE') return empty(CAPABILITY_REASONS.NODE_UNAVAILABLE, target.availability);
  if (maxTrustTier !== null && (origin.trustTier > maxTrustTier || target.trustTier > maxTrustTier)) return empty(CAPABILITY_REASONS.INSUFFICIENT_TRUST);

  const found = [];
  const seen = new Set();
  let explored = 0;
  let budgetExceeded = false;

  const record = (desc, protocol, path) => {
    if (desc.nodeId !== targetId) return;
    if (targetProtocol !== null && protocol !== targetProtocol) return;
    if (requireLossless && !path.lossless) return;
    if (path.latencyMs > deadlineMs || path.costEUR > maxCostEUR || path.energyJ > maxEnergyJ) return;
    const linkClasses = path.forwards.map((f) => f.routeClass);
    const weakest = linkClasses.length ? linkClasses.reduce((a, b) => (a.rank <= b.rank ? a : b)) : { id: 'UNKNOWN', rank: 0, advertisable: false, reason: 'NO_LINKS' };
    const reachabilityBasis = path.forwards.reduce((b, f) => worstBasis(b, f.reachability.basis), 'MEASURED');
    const transformationBasis = path.transforms.reduce((b, t) => worstBasis(b, t.basis), 'MEASURED');
    const basis = worstBasis(reachabilityBasis, transformationBasis);
    const prob = seriesProbability(path.forwards);
    const key = `${path.nodes.join('>')}|${path.protocols.join('>')}|${path.forwards.map((f) => f.link.id).join(',')}`;
    if (seen.has(key)) return;
    seen.add(key);
    found.push({
      nodes: [...path.nodes],
      protocols: [...path.protocols],
      steps: path.steps.map((s) => ({ ...s })),
      forwards: path.forwards.map((f) => ({
        fromNodeId: f.fromNodeId,
        toNodeId: f.toNodeId,
        protocol: f.protocol,
        linkId: f.link.id,
        linkState: f.reachability.state,
        linkProvenance: f.link.provenance,
        linkBasis: f.reachability.basis,
        latencyMs: f.link.latencyMs,
        energyJ: f.link.energyJ,
        costEUR: f.link.costEUR,
        evidenceClass: f.routeClass.id,
      })),
      transforms: path.transforms.map((t) => ({
        nodeId: t.nodeId,
        fromProtocol: t.fromProtocol,
        toProtocol: t.toProtocol,
        chain: t.chain.map((x) => x.id),
        lossless: t.lossless,
        requiresPlaintext: t.requiresPlaintext,
        latencyMs: t.latencyMs,
        energyJ: t.energyJ,
        costEUR: t.costEUR,
        basis: t.basis,
        evidenceClass: t.evidenceClass,
        fieldsPreserved: [...t.fieldsPreserved],
        fieldsLost: [...t.fieldsLost],
      })),
      latencyMs: +path.latencyMs.toFixed(4),
      energyJ: +path.energyJ.toFixed(4),
      costEUR: +path.costEUR.toFixed(4),
      hops: path.forwards.length,
      lossless: path.lossless,
      deliveryProbability: prob.value,
      probabilityBasis: prob.basis,
      probabilityReason: prob.reason,
      reachabilityBasis,
      transformationBasis,
      basis,
      evidenceClass: weakest.id,
      evidenceReason: weakest.reason,
      advertisable: weakest.advertisable,
      linkStates: uniq(path.forwards.map((f) => f.reachability.state)),
      provenance: uniq(path.forwards.map((f) => f.link.provenance)),
      key,
    });
  };

  const chainCache = new Map();
  const chainFor = (desc, from, to) => {
    const k = `${desc.nodeId}|${from}|${to}`;
    if (!chainCache.has(k)) {
      chainCache.set(k, findTransformationChain(desc, from, to, {
        maxTransforms: maxTransformsPerNode, payloadBytes, now, privatePayload,
        requireVerifiedEvidence: false, allowPlaintextTransforms,
      }));
    }
    return chainCache.get(k);
  };

  const expand = (desc, protocol, path) => {
    if (budgetExceeded) return;
    if (++explored > maxStates) { budgetExceeded = true; return; }
    record(desc, protocol, path);
    if (path.forwards.length >= maxHops) return;
    const atTarget = desc.nodeId === targetId;

    // Transformaciones de representación: son compatibilidad, no conectividad.
    const targets = uniq([
      ...(targetProtocol !== null ? [targetProtocol] : []),
      ...desc.transformations.map((t) => t.to),
    ]);
    for (const q of targets) {
      if (q === protocol) continue;
      const chain = chainFor(desc, protocol, q);
      if (!chain.ok) continue;
      if (requireLossless && !chain.lossless) continue;
      const stateKey = `${desc.nodeId}|${q}`;
      if (path.states.includes(stateKey)) continue;
      const latencyMs = path.latencyMs + chain.latencyMs;
      const energyJ = path.energyJ + chain.energyJ;
      const costEUR = path.costEUR + chain.costEUR;
      if (latencyMs > deadlineMs || energyJ > maxEnergyJ || costEUR > maxCostEUR) continue;
      const classList = chain.evidence.map((e) => classOfEvidence(e, now));
      const evidenceClass = classList.length ? classList.reduce((a, b) => (a.rank <= b.rank ? a : b)) : { id: 'DECLARED', rank: -1, advertisable: false, reason: 'NO_EVIDENCE' };
      const transformBasis = classList.length ? classList.reduce((b, c) => worstBasis(b, basisOfClass(c)), 'MEASURED') : 'PLANNED';
      expand(desc, q, {
        nodes: path.nodes,
        states: [...path.states, stateKey],
        protocols: path.protocols[path.protocols.length - 1] === q ? path.protocols : [...path.protocols, q],
        forwards: path.forwards,
        transforms: [...path.transforms, {
          nodeId: desc.nodeId, fromProtocol: protocol, toProtocol: q,
          chain: chain.chain, lossless: chain.lossless, requiresPlaintext: chain.requiresPlaintext,
          latencyMs: chain.latencyMs, energyJ: chain.energyJ, costEUR: chain.costEUR,
          evidenceClass: evidenceClass.id, basis: transformBasis,
          fieldsPreserved: chain.fieldsPreserved, fieldsLost: chain.fieldsLost,
        }],
        steps: [...path.steps, { kind: 'transform', nodeId: desc.nodeId, fromProtocol: protocol, toProtocol: q, chain: chain.chain.map((x) => x.id), lossless: chain.lossless, fieldsPreserved: chain.fieldsPreserved, fieldsLost: chain.fieldsLost }],
        latencyMs, energyJ, costEUR,
        lossless: path.lossless && chain.lossless,
      });
    }

    if (atTarget) return;

    // Reenvío: exige compatibilidad de egreso/ingreso Y un enlace alcanzable en el grafo.
    const egress = egressInterfaceFor(desc, protocol, { payloadBytes });
    if (!capabilityUsable(egress, { privatePayload, now })) return;
    for (const { link, reachability } of graph.outgoing(desc.nodeId, { ...linkPolicy, now })) {
      if (link.protocol !== protocol) continue;
      if (!reachability.reachable) continue;
      const other = byId.get(link.toNodeId);
      if (!other) continue;
      if (path.nodes.includes(other.nodeId)) continue;
      if (other.availability !== 'AVAILABLE') continue;
      if (maxTrustTier !== null && other.trustTier > maxTrustTier) continue;
      const ingress = ingressInterfaceFor(other, protocol, { payloadBytes });
      if (!capabilityUsable(ingress, { privatePayload, now })) continue;
      const stateKey = `${other.nodeId}|${protocol}`;
      if (path.states.includes(stateKey)) continue;
      const latencyMs = path.latencyMs + link.latencyMs;
      const energyJ = path.energyJ + link.energyJ;
      const costEUR = path.costEUR + link.costEUR;
      if (latencyMs > deadlineMs || energyJ > maxEnergyJ || costEUR > maxCostEUR) continue;
      const routeClass = classOfEvidence(link.evidence, now);
      expand(other, protocol, {
        nodes: [...path.nodes, other.nodeId],
        states: [...path.states, stateKey],
        protocols: path.protocols[path.protocols.length - 1] === protocol ? path.protocols : [...path.protocols, protocol],
        forwards: [...path.forwards, {
          fromNodeId: desc.nodeId, toNodeId: other.nodeId, protocol,
          link, reachability, routeClass,
        }],
        transforms: path.transforms,
        steps: [...path.steps, { kind: 'forward', fromNodeId: desc.nodeId, toNodeId: other.nodeId, protocol, linkId: link.id }],
        latencyMs, energyJ, costEUR,
        lossless: path.lossless,
      });
    }
  };

  const startProtocols = initialProtocol !== null
    ? [initialProtocol]
    : uniq(descEgressProtocols(origin, { payloadBytes, privatePayload, now }));
  for (const p of startProtocols) {
    const egress = egressInterfaceFor(origin, p, { payloadBytes });
    if (!capabilityUsable(egress, { privatePayload, now }) && !(originId === targetId && (targetProtocol === null || targetProtocol === p))) continue;
    expand(origin, p, {
      nodes: [origin.nodeId], states: [`${origin.nodeId}|${p}`], protocols: [p],
      forwards: [], transforms: [], steps: [],
      latencyMs: 0, energyJ: 0, costEUR: 0, lossless: true,
    });
  }

  found.sort(comparePaths);
  const paths = found.slice(0, Math.max(0, maxPaths));
  const best = paths[0] ?? null;
  const feasible = Boolean(best);
  const reason = feasible ? null : budgetExceeded ? 'SEARCH_BUDGET_EXCEEDED' : 'NO_ADMISSIBLE_PATH';
  const explanation = feasible
    ? [
      `Plan sobre ${list.length} participantes y ${graph.size()} enlaces; ${explored} estados explorados.`,
      `Ruta: ${best.nodes.join(' → ')} (${best.protocols.join(' → ')}).`,
      `Enlaces: ${best.linkStates.join(', ')}; base de conectividad ${best.reachabilityBasis}; transformaciones ${best.transformationBasis}; base final ${best.basis}.`,
      `Saltos: ${best.hops}; latencia declarada ${best.latencyMs} ms; coste ${best.costEUR}; energía ${best.energyJ} J.`,
      'Un plan no es una transferencia: el runtime debe ejecutar y emitir recibos.',
    ]
    : ['No hay ruta admisible con la conectividad y restricciones dadas.', `Estados explorados: ${explored}.`];

  return {
    schema: RUNTIME_PLAN_SCHEMA,
    basis: feasible ? best.basis : 'SIMULATION',
    generatedAt: now,
    feasible,
    reason,
    originId,
    targetId,
    initialProtocol,
    targetProtocol,
    paths,
    best,
    exploredStates: explored,
    linkPolicy,
    explanation,
  };
}

function descEgressProtocols(desc, options) {
  return uniq(desc.interfaces
    .filter((i) => (i.direction === 'OUT' || i.direction === 'BIDIRECTIONAL') && i.maxPayloadBytes >= options.payloadBytes && capabilityUsable(i, options))
    .map((i) => i.protocol));
}
