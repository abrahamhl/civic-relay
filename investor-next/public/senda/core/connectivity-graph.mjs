// @ts-check
/**
 * SENDA · Grafo de conectividad (senda.link/v1).
 *
 * P0-A de UF-02: la compatibilidad de protocolos NO crea conectividad. Un enlace existe porque
 * hay una observación, una sonda activa o una transferencia verificada; o porque alguien lo
 * declara/simula explícitamente. El planificador de runtime consulta este grafo y no las
 * interfaces de dos participantes.
 *
 * Estados:
 *   DECLARED → DISCOVERED → OBSERVED → PROBED → CONNECTED
 *   DEGRADED · UNAVAILABLE · EXPIRED · SIMULATED
 *
 * Cada enlace conserva la evidencia que lo sostiene (procedencia, productor, método, ámbito,
 * confianza, caducidad) y se puede describir para el operador sin convertir un modelo en una
 * conexión real.
 */

import {
  EVIDENCE_SCHEMA,
  EVIDENCE_PROVENANCE,
  createEvidence,
  effectiveProvenance,
  evidenceLabel,
  evidenceToRouteClass,
  isActiveObservation,
  isRealObservation,
  isTransferObservation,
  validateEvidence,
} from './evidence-model.mjs';

export const LINK_SCHEMA = 'senda.link/v1';

export const LINK_STATES = Object.freeze([
  'DECLARED',
  'DISCOVERED',
  'OBSERVED',
  'PROBED',
  'CONNECTED',
  'DEGRADED',
  'UNAVAILABLE',
  'EXPIRED',
  'SIMULATED',
]);

export const LINK_DIRECTIONS = Object.freeze(['UNIDIRECTIONAL', 'BIDIRECTIONAL']);

export const LINK_STATE_RANK = Object.freeze({
  DECLARED: 1,
  DISCOVERED: 2,
  OBSERVED: 3,
  DEGRADED: 3,
  PROBED: 4,
  CONNECTED: 5,
  UNAVAILABLE: 0,
  EXPIRED: 0,
  SIMULATED: 0,
});

export const LINK_POLICIES = Object.freeze({
  PLANNING: Object.freeze({ minState: 'OBSERVED', allowSimulated: false, allowDeclared: false, allowDegraded: true }),
  DISCOVERY: Object.freeze({ minState: 'DISCOVERED', allowSimulated: false, allowDeclared: true, allowDegraded: true }),
  EXECUTABLE: Object.freeze({ minState: 'PROBED', allowSimulated: false, allowDeclared: false, allowDegraded: false }),
  SIMULATION: Object.freeze({ minState: 'DECLARED', allowSimulated: true, allowDeclared: true, allowDegraded: true }),
});

export const LINK_STATE_PROVENANCE = Object.freeze({
  DECLARED: Object.freeze([EVIDENCE_PROVENANCE.DECLARED_CAPABILITY]),
  DISCOVERED: Object.freeze([EVIDENCE_PROVENANCE.DISCOVERED_CAPABILITY]),
  OBSERVED: Object.freeze([EVIDENCE_PROVENANCE.PASSIVE_OBSERVATION, EVIDENCE_PROVENANCE.EXTERNAL_ATTESTATION]),
  PROBED: Object.freeze([EVIDENCE_PROVENANCE.ACTIVE_PROBE]),
  CONNECTED: Object.freeze([EVIDENCE_PROVENANCE.VERIFIED_TRANSFER]),
  DEGRADED: Object.freeze([
    EVIDENCE_PROVENANCE.PASSIVE_OBSERVATION,
    EVIDENCE_PROVENANCE.ACTIVE_PROBE,
    EVIDENCE_PROVENANCE.VERIFIED_TRANSFER,
    EVIDENCE_PROVENANCE.EXTERNAL_ATTESTATION,
  ]),
  UNAVAILABLE: Object.freeze([
    EVIDENCE_PROVENANCE.PASSIVE_OBSERVATION,
    EVIDENCE_PROVENANCE.ACTIVE_PROBE,
    EVIDENCE_PROVENANCE.VERIFIED_TRANSFER,
    EVIDENCE_PROVENANCE.EXTERNAL_ATTESTATION,
  ]),
  SIMULATED: Object.freeze([EVIDENCE_PROVENANCE.SIMULATION]),
});

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isNonNeg = (v) => isNum(v) && v >= 0;
const isProb = (v) => isNum(v) && v >= 0 && v <= 1;
const isPositive = (v) => isNum(v) && v > 0;

function derivedState(evidence) {
  const prov = effectiveProvenance(evidence);
  if (prov === EVIDENCE_PROVENANCE.SIMULATION) return 'SIMULATED';
  if (prov === EVIDENCE_PROVENANCE.DECLARED_CAPABILITY) return 'DECLARED';
  if (prov === EVIDENCE_PROVENANCE.DISCOVERED_CAPABILITY) return 'DISCOVERED';
  if (prov === EVIDENCE_PROVENANCE.PASSIVE_OBSERVATION) return 'OBSERVED';
  if (prov === EVIDENCE_PROVENANCE.EXTERNAL_ATTESTATION) return 'OBSERVED';
  if (prov === EVIDENCE_PROVENANCE.ACTIVE_PROBE) return evidence.result?.ok === false ? 'UNAVAILABLE' : 'PROBED';
  if (prov === EVIDENCE_PROVENANCE.VERIFIED_TRANSFER) return evidence.result?.ok === false ? 'UNAVAILABLE' : 'CONNECTED';
  return 'UNAVAILABLE';
}

export function validateLink(input) {
  const errors = [];
  if (!isObj(input)) return { ok: false, errors: ['link debe ser un objeto'] };
  if (input.schema !== undefined && input.schema !== LINK_SCHEMA) errors.push(`schema debe ser ${LINK_SCHEMA}`);
  if (!isStr(input.id)) errors.push('id requerido');
  if (!isStr(input.fromNodeId)) errors.push('fromNodeId requerido');
  if (!isStr(input.toNodeId)) errors.push('toNodeId requerido');
  if (!isStr(input.protocol)) errors.push('protocol requerido');
  if (!isStr(input.transportType)) errors.push('transportType requerido');
  if (!LINK_DIRECTIONS.includes(input.direction)) errors.push('direction inválida');
  if (input.state !== undefined && !LINK_STATES.includes(input.state)) errors.push('state inválido');
  if (!isNonNeg(input.latencyMs)) errors.push('latencyMs >= 0 requerido');
  if (!isNonNeg(input.energyJ)) errors.push('energyJ >= 0 requerido');
  if (!isNonNeg(input.costEUR)) errors.push('costEUR >= 0 requerido');
  if (input.bandwidthBps !== undefined && input.bandwidthBps !== null && !isPositive(input.bandwidthBps)) errors.push('bandwidthBps > 0');
  if (input.reliability !== undefined && input.reliability !== null && !isProb(input.reliability)) errors.push('reliability en [0,1]');
  if (input.domainAvailability !== undefined && input.domainAvailability !== null && !isProb(input.domainAvailability)) errors.push('domainAvailability en [0,1]');
  if (((input.reliability !== undefined && input.reliability !== null) || (input.domainAvailability !== undefined && input.domainAvailability !== null)) && !isStr(input.failureDomain)) errors.push('failureDomain requerido si se declara fiabilidad');
  if (input.availabilityWindow !== undefined && input.availabilityWindow !== null) {
    const w = input.availabilityWindow;
    if (!isObj(w) || !Number.isSafeInteger(w.from) || !Number.isSafeInteger(w.to) || w.to <= w.from) errors.push('availabilityWindow inválida');
  }
  if (input.expiresAt !== undefined && input.expiresAt !== null && (!Number.isSafeInteger(input.expiresAt) || input.expiresAt <= 0)) errors.push('expiresAt inválido');
  if (input.conditions !== undefined && input.conditions !== null && !isObj(input.conditions)) errors.push('conditions debe ser objeto');
  const ev = input.evidence;
  const evCheck = ev?.schema === EVIDENCE_SCHEMA ? validateEvidence(ev) : validateEvidence(ev);
  if (!evCheck.ok) errors.push(...evCheck.errors.map((e) => `evidence.${e}`));
  return { ok: errors.length === 0, errors };
}

/**
 * Crea un enlace inmutable. Si `state` no se declara, se deriva de la procedencia.
 * Un estado no puede promocionarse por encima de la evidencia que lo sostiene.
 */
export function createLink(input) {
  const check = validateLink(input);
  if (!check.ok) throw new Error(`createLink: ${check.errors.join('; ')}`);
  const evidence = input.evidence?.schema === EVIDENCE_SCHEMA ? input.evidence : createEvidence(input.evidence);
  const prov = effectiveProvenance(evidence);
  const state = input.state ?? derivedState(evidence);
  if (state === 'EXPIRED') throw new Error('createLink: EXPIRED es un estado derivado, no inicial');
  const allowed = LINK_STATE_PROVENANCE[state];
  if (!allowed || !allowed.includes(prov)) {
    throw new Error(`createLink: ${state} requiere procedencia ${(allowed ?? []).join('/')} y llegó ${prov}`);
  }
  return Object.freeze({
    schema: LINK_SCHEMA,
    id: input.id,
    fromNodeId: input.fromNodeId,
    toNodeId: input.toNodeId,
    protocol: input.protocol,
    transportType: input.transportType,
    direction: input.direction,
    state,
    latencyMs: input.latencyMs,
    energyJ: input.energyJ,
    costEUR: input.costEUR,
    bandwidthBps: input.bandwidthBps ?? null,
    reliability: input.reliability ?? null,
    domainAvailability: input.domainAvailability ?? null,
    failureDomain: input.failureDomain ?? null,
    reliabilityBasis: input.reliabilityBasis ?? null,
    availabilityWindow: input.availabilityWindow ? Object.freeze({ ...input.availabilityWindow }) : null,
    observedAt: evidence.observedAt,
    expiresAt: input.expiresAt ?? evidence.expiresAt ?? null,
    evidence,
    provenance: prov,
    conditions: input.conditions ? Object.freeze({ ...input.conditions }) : null,
    note: isStr(input.note) ? input.note : null,
  });
}

/** Estado efectivo en un instante: caducidad, ventana y observación futura. */
export function effectiveLinkState(link, now = Date.now()) {
  if (!link) return { state: 'UNAVAILABLE', reason: 'NO_LINK' };
  if (now + 60_000 < link.observedAt) return { state: 'UNAVAILABLE', reason: 'FUTURE_OBSERVATION' };
  if (link.availabilityWindow && (now < link.availabilityWindow.from || now > link.availabilityWindow.to)) {
    return { state: 'UNAVAILABLE', reason: 'OUTSIDE_AVAILABILITY_WINDOW' };
  }
  if (link.expiresAt !== null && now > link.expiresAt) return { state: 'EXPIRED', reason: 'EXPIRED' };
  if (link.state === 'UNAVAILABLE') return { state: 'UNAVAILABLE', reason: 'DECLARED_UNAVAILABLE' };
  return { state: link.state, reason: link.state === 'SIMULATED' ? 'SIMULATED_NOT_REAL' : link.state.toLowerCase() };
}

/**
 * Evalúa si un enlace es alcanzable bajo una política. No confunde simulado con real.
 * @param {any} link
 * @param {{now?:number, minState?:string, allowSimulated?:boolean, allowDeclared?:boolean, allowDegraded?:boolean}} [policy]
 */
export function linkReachability(link, policy = {}) {
  const {
    now = Date.now(),
    minState = 'OBSERVED',
    allowSimulated = false,
    allowDeclared = false,
    allowDegraded = true,
  } = policy;
  const eff = effectiveLinkState(link, now);
  const state = eff.state;
  const rank = LINK_STATE_RANK[state] ?? 0;
  const required = LINK_STATE_RANK[minState] ?? LINK_STATE_RANK.OBSERVED;
  const cls = evidenceToRouteClass(link.evidence, now);
  const real = isRealObservation(link.evidence);
  const active = isActiveObservation(link.evidence);
  const transferred = isTransferObservation(link.evidence);

  if (state === 'SIMULATED') {
    return { reachable: allowSimulated, state, rank, required, real: false, active: false, transferred: false, basis: 'SIMULATION', reason: 'SIMULATED_NOT_REAL', provenance: link.provenance, routeClass: cls.id };
  }
  if (state === 'EXPIRED' || state === 'UNAVAILABLE') {
    return { reachable: false, state, rank, required, real, active, transferred, basis: 'UNAVAILABLE', reason: eff.reason, provenance: link.provenance, routeClass: cls.id };
  }
  if (state === 'DECLARED' && !allowDeclared && required > LINK_STATE_RANK.DECLARED) {
    return { reachable: false, state, rank, required, real: false, active: false, transferred: false, basis: 'PLANNED', reason: 'DECLARED_ONLY', provenance: link.provenance, routeClass: cls.id };
  }
  if (state === 'DEGRADED' && !allowDegraded) {
    return { reachable: false, state, rank, required, real, active, transferred, basis: 'DEGRADED', reason: 'DEGRADED_REJECTED', provenance: link.provenance, routeClass: cls.id };
  }
  const reachable = rank >= required;
  const basis = state === 'CONNECTED' ? 'MEASURED'
    : state === 'PROBED' ? 'PROBED'
      : state === 'OBSERVED' ? 'OBSERVED'
        : state === 'DEGRADED' ? 'DEGRADED'
          : state === 'DISCOVERED' ? 'PLANNED' : 'PLANNED';
  return {
    reachable,
    state,
    rank,
    required,
    real,
    active,
    transferred,
    basis,
    reason: reachable ? `REACHABLE_${state}` : `STATE_${state}_BELOW_${minState}`,
    provenance: link.provenance,
    routeClass: cls.id,
  };
}

/** Solo un enlace real, probado o conectado puede ejecutar tráfico. */
export function assertLinkExecutable(link, now = Date.now()) {
  const r = linkReachability(link, { ...LINK_POLICIES.EXECUTABLE, now });
  if (!r.reachable) return { ok: false, reason: r.reason, reachability: r };
  if (!r.real) return { ok: false, reason: 'NOT_REAL', reachability: r };
  return { ok: true, reachability: r };
}

/** Vista de operador: qué enlace es, qué estado efectivo tiene y qué evidencia lo sostiene. */
export function describeLink(link, now = Date.now()) {
  const eff = effectiveLinkState(link, now);
  const reach = linkReachability(link, { now, ...LINK_POLICIES.PLANNING });
  return Object.freeze({
    id: link.id,
    fromNodeId: link.fromNodeId,
    toNodeId: link.toNodeId,
    protocol: link.protocol,
    transportType: link.transportType,
    direction: link.direction,
    state: eff.state,
    declaredState: link.state,
    stateReason: eff.reason,
    provenance: link.provenance,
    provenanceLabel: evidenceLabel(link.provenance),
    real: isRealObservation(link.evidence),
    active: isActiveObservation(link.evidence),
    transferred: isTransferObservation(link.evidence),
    reachable: reach.reachable,
    reachabilityBasis: reach.basis,
    routeClass: reach.routeClass,
    latencyMs: link.latencyMs,
    bandwidthBps: link.bandwidthBps,
    reliability: link.reliability,
    failureDomain: link.failureDomain,
    observedAt: link.observedAt,
    expiresAt: link.expiresAt,
    availabilityWindow: link.availabilityWindow,
    conditions: link.conditions,
    evidence: {
      provenance: link.evidence.provenance,
      effectiveProvenance: effectiveProvenance(link.evidence),
      producer: link.evidence.producer,
      source: link.evidence.source,
      method: link.evidence.method,
      scope: link.evidence.scope,
      confidence: link.evidence.confidence,
      note: link.evidence.note,
    },
  });
}

/** Registro de enlaces. No es un directorio global; es el grafo local de un runtime. */
export function createConnectivityGraph(initial = []) {
  if (!Array.isArray(initial)) throw new TypeError('createConnectivityGraph: initial debe ser una lista');
  const map = new Map();
  const add = (input) => {
    const link = input?.schema === LINK_SCHEMA ? input : createLink(input);
    map.set(link.id, link);
    return link;
  };
  for (const l of initial) add(l);
  return {
    add,
    upsert: add,
    remove(id) { return map.delete(id); },
    get(id) { return map.get(id) ?? null; },
    has(id) { return map.has(id); },
    list() { return [...map.values()]; },
    size() { return map.size; },
    outgoing(nodeId, policy = {}) {
      return [...map.values()]
        .filter((l) => l.fromNodeId === nodeId)
        .map((l) => ({ link: l, reachability: linkReachability(l, policy) }));
    },
    incoming(nodeId, policy = {}) {
      return [...map.values()]
        .filter((l) => l.toNodeId === nodeId)
        .map((l) => ({ link: l, reachability: linkReachability(l, policy) }));
    },
    /** @param {string} fromNodeId @param {string} toNodeId @param {any} [options] */
    between(fromNodeId, toNodeId, { protocol, policy = {} } = {}) {
      return [...map.values()]
        .filter((l) => l.fromNodeId === fromNodeId && l.toNodeId === toNodeId && (protocol === undefined || l.protocol === protocol))
        .map((l) => ({ link: l, reachability: linkReachability(l, policy) }));
    },
    stateCounts(now = Date.now()) {
      const counts = Object.fromEntries(LINK_STATES.map((s) => [s, 0]));
      for (const l of map.values()) {
        const s = effectiveLinkState(l, now).state;
        counts[s] = (counts[s] ?? 0) + 1;
      }
      return counts;
    },
    snapshot(now = Date.now()) {
      return Object.freeze({
        schema: 'senda.connectivity-snapshot/v1',
        generatedAt: now,
        links: [...map.values()].map((l) => describeLink(l, now)),
        counts: this.stateCounts(now),
      });
    },
    pruneExpired(now = Date.now()) {
      let n = 0;
      for (const [id, l] of map.entries()) if (effectiveLinkState(l, now).state === 'EXPIRED') { map.delete(id); n++; }
      return n;
    },
  };
}
