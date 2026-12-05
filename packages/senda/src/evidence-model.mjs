// @ts-check
/**
 * SENDA · Modelo de evidencia y procedencia (senda.evidence/v1).
 *
 * P0-B de UF-02: ninguna observación sintética puede presentarse como una sonda activa real.
 * Una capacidad declarada no es una observación; una observación pasiva no es una transferencia;
 * solo un adaptador que ejecuta de verdad una operación puede producir ACTIVE_PROBE o
 * VERIFIED_TRANSFER. El productor `TEST` se degrada siempre a SIMULATION para que las pruebas no
 * puedan reutilizar evidencia sintética como si fuera campo.
 *
 * Se apoya en `route-class.mjs` para la clasificación epistémica de rutas, pero conserva la
 * procedencia original para que el operador y el runtime puedan distinguir:
 *   planificado · simulado · descubierto · observado · probado · transferido.
 */

import { classifyRoute } from './route-class.mjs';

export const EVIDENCE_SCHEMA = 'senda.evidence/v1';

export const EVIDENCE_PROVENANCE = Object.freeze({
  SIMULATION: 'SIMULATION',
  DECLARED_CAPABILITY: 'DECLARED_CAPABILITY',
  DISCOVERED_CAPABILITY: 'DISCOVERED_CAPABILITY',
  PASSIVE_OBSERVATION: 'PASSIVE_OBSERVATION',
  ACTIVE_PROBE: 'ACTIVE_PROBE',
  VERIFIED_TRANSFER: 'VERIFIED_TRANSFER',
  EXTERNAL_ATTESTATION: 'EXTERNAL_ATTESTATION',
});

export const EVIDENCE_PRODUCER_KINDS = Object.freeze(['ADAPTER', 'OPERATOR', 'EXTERNAL', 'TEST']);

const PROVENANCE = new Set(Object.values(EVIDENCE_PROVENANCE));
const REAL = new Set([
  EVIDENCE_PROVENANCE.PASSIVE_OBSERVATION,
  EVIDENCE_PROVENANCE.ACTIVE_PROBE,
  EVIDENCE_PROVENANCE.VERIFIED_TRANSFER,
  EVIDENCE_PROVENANCE.EXTERNAL_ATTESTATION,
]);
const ACTIVE = new Set([EVIDENCE_PROVENANCE.ACTIVE_PROBE, EVIDENCE_PROVENANCE.VERIFIED_TRANSFER]);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isProb = (v) => isNum(v) && v >= 0 && v <= 1;

/** Procedencia efectiva: un productor TEST nunca produce evidencia real. */
export function effectiveProvenance(evidence) {
  if (!evidence || !PROVENANCE.has(evidence.provenance)) return null;
  if (evidence.producer?.kind === 'TEST') return EVIDENCE_PROVENANCE.SIMULATION;
  return evidence.provenance;
}

export function isRealObservation(evidence) {
  return REAL.has(effectiveProvenance(evidence));
}

export function isActiveObservation(evidence) {
  return ACTIVE.has(effectiveProvenance(evidence));
}

export function isTransferObservation(evidence) {
  return effectiveProvenance(evidence) === EVIDENCE_PROVENANCE.VERIFIED_TRANSFER;
}

function normalizeScope(scope) {
  if (scope === undefined || scope === null) return Object.freeze({});
  if (typeof scope === 'string') return Object.freeze({ operation: scope });
  if (!isObj(scope)) return null;
  const out = {};
  for (const k of ['fromNodeId', 'toNodeId', 'protocol', 'linkId', 'operation', 'domain', 'networkScope', 'executionScope']) {
    if (scope[k] !== undefined) {
      if (!isStr(scope[k])) return null;
      out[k] = scope[k];
    }
  }
  return Object.freeze(out);
}

/** Valida la forma de una observación sin interpretar si es verdadera. */
export function validateEvidence(input) {
  const errors = [];
  if (!isObj(input)) return { ok: false, errors: ['evidence debe ser un objeto'] };
  if (input.schema !== undefined && input.schema !== EVIDENCE_SCHEMA) errors.push(`schema debe ser ${EVIDENCE_SCHEMA}`);
  if (!PROVENANCE.has(input.provenance)) errors.push('provenance inválida');
  if (!isObj(input.producer) || !isStr(input.producer.id) || !EVIDENCE_PRODUCER_KINDS.includes(input.producer.kind)) {
    errors.push('producer.id y producer.kind requeridos');
  }
  if (!isStr(input.source)) errors.push('source requerido');
  if (!Number.isSafeInteger(input.observedAt) || input.observedAt <= 0) errors.push('observedAt inválido');
  if (!isStr(input.method)) errors.push('method requerido');
  if (normalizeScope(input.scope) === null) errors.push('scope inválido');
  if (!isProb(input.confidence)) errors.push('confidence debe estar en [0,1]');
  if (input.expiresAt !== undefined && input.expiresAt !== null && (!Number.isSafeInteger(input.expiresAt) || input.expiresAt <= input.observedAt)) errors.push('expiresAt debe ser posterior a observedAt');
  for (const k of ['peerIdentityVerified', 'linkConnected', 'transferVerified']) {
    if (input[k] !== undefined && typeof input[k] !== 'boolean') errors.push(`${k} debe ser booleano`);
  }
  if (input.identityStatus !== undefined && !['IDENTITY_CLAIMED', 'IDENTITY_VERIFIED', 'IDENTITY_UNKNOWN'].includes(input.identityStatus)) {
    errors.push('identityStatus inválido');
  }
  if (input.result !== undefined && input.result !== null && !isObj(input.result)) errors.push('result debe ser objeto');
  if (input.attestation !== undefined && input.attestation !== null && !isObj(input.attestation)) errors.push('attestation debe ser objeto');
  return { ok: errors.length === 0, errors };
}

/** Construye y congela una observación. La procedencia efectiva puede degradarse por productor TEST. @param {any} input */
export function createEvidence(input) {
  const check = validateEvidence(input);
  if (!check.ok) throw new Error(`createEvidence: ${check.errors.join('; ')}`);
  const scope = normalizeScope(input.scope);
  const evidence = {
    schema: EVIDENCE_SCHEMA,
    provenance: input.provenance,
    producer: Object.freeze({ id: input.producer.id, kind: input.producer.kind }),
    source: input.source,
    observedAt: input.observedAt,
    method: input.method,
    scope,
    confidence: input.confidence,
    expiresAt: input.expiresAt ?? null,
    peerIdentityVerified: input.peerIdentityVerified === true,
    identityStatus: input.identityStatus ?? 'IDENTITY_UNKNOWN',
    linkConnected: input.linkConnected === true,
    transferVerified: input.transferVerified === true,
    result: input.result ? Object.freeze({ ...input.result }) : null,
    attestation: input.attestation ? Object.freeze({ ...input.attestation }) : null,
    note: isStr(input.note) ? input.note : null,
  };
  return Object.freeze(evidence);
}

const base = (overrides) => ({
  producer: { id: 'scenario', kind: 'TEST' },
  source: 'scenario',
  method: 'SCENARIO',
  scope: {},
  confidence: 1,
  ...overrides,
});

/** Observación de escenario. Nunca se presenta como sonda real. */
/** @param {any} [options] */
export function simulationEvidence({ observedAt = Date.now(), ...rest } = {}) {
  return createEvidence({ ...base({ observedAt }), provenance: EVIDENCE_PROVENANCE.SIMULATION, ...rest });
}

/** Capacidad declarada por un operador o por un catálogo; no es conectividad observada. */
/** @param {any} [options] */
export function declaredEvidence({ observedAt = Date.now(), producer = { id: 'operator', kind: 'OPERATOR' }, ...rest } = {}) {
  return createEvidence({ ...base({ observedAt, producer }), provenance: EVIDENCE_PROVENANCE.DECLARED_CAPABILITY, ...rest });
}

/** Descubrimiento de capacidad (servicio, vecino, catálogo). No es una prueba de enlace. */
/** @param {any} [options] */
export function discoveredEvidence({ observedAt = Date.now(), producer = { id: 'discovery', kind: 'ADAPTER' }, ...rest } = {}) {
  return createEvidence({ ...base({ observedAt, producer }), provenance: EVIDENCE_PROVENANCE.DISCOVERED_CAPABILITY, ...rest });
}

/** Observación pasiva real (escucha, log, sensor). Un TEST no puede producirla como real. */
/** @param {any} [options] */
export function observedEvidence({ observedAt = Date.now(), producer = { id: 'adapter', kind: 'ADAPTER' }, ...rest } = {}) {
  if (producer?.kind === 'TEST') throw new Error('observedEvidence: un productor TEST no puede producir observación real');
  return createEvidence({ ...base({ observedAt, producer }), provenance: EVIDENCE_PROVENANCE.PASSIVE_OBSERVATION, ...rest });
}

/** Sonda activa: solo un adaptador real debe llamarla. */
/** @param {any} [options] */
export function probeEvidence({ observedAt = Date.now(), producer, peerIdentityVerified, linkConnected, result, ...rest } = {}) {
  if (producer?.kind !== 'ADAPTER') throw new Error('probeEvidence: solo un productor ADAPTER puede ejecutar una sonda activa');
  if (typeof peerIdentityVerified !== 'boolean' || typeof linkConnected !== 'boolean') {
    throw new Error('probeEvidence: peerIdentityVerified y linkConnected deben ser booleanos');
  }
  return createEvidence({
    ...base({ observedAt, producer }),
    provenance: EVIDENCE_PROVENANCE.ACTIVE_PROBE,
    peerIdentityVerified,
    linkConnected,
    result,
    ...rest,
  });
}

/** Transferencia verificada: solo un adaptador que ejecutó la operación debe llamarla. */
/** @param {any} [options] */
export function transferEvidence({ observedAt = Date.now(), producer, result, ...rest } = {}) {
  if (producer?.kind !== 'ADAPTER') throw new Error('transferEvidence: solo un productor ADAPTER puede declarar una transferencia verificada');
  return createEvidence({
    ...base({ observedAt, producer }),
    provenance: EVIDENCE_PROVENANCE.VERIFIED_TRANSFER,
    transferVerified: true,
    // Helper histórico: asume identidad de par al haber transferencia. El runtime de UF-03
    // usa `verifiedTransferEvidence`, que exige atestación explícita.
    peerIdentityVerified: true,
    linkConnected: true,
    result,
    ...rest,
  });
}

/**
 * Transferencia verificada con identidad de par EXPLÍCITA. A diferencia del helper histórico
 * `transferEvidence`, NO declara identidad verificada si el adaptador no ejecutó una
 * verificación de identidad real. Es el helper que usa el runtime de UF-03.
 */
/** @param {any} [args] */
export function verifiedTransferEvidence({ observedAt = Date.now(), producer, result, peerIdentityVerified = false, remoteIdentity = null, ...rest } = {}) {
  if (producer?.kind !== 'ADAPTER') throw new Error('verifiedTransferEvidence: solo un productor ADAPTER puede declarar una transferencia verificada');
  return createEvidence({
    ...base({ observedAt, producer }),
    provenance: EVIDENCE_PROVENANCE.VERIFIED_TRANSFER,
    transferVerified: true,
    peerIdentityVerified: peerIdentityVerified === true,
    linkConnected: true,
    result: remoteIdentity ? { ...(result ?? {}), remoteIdentity } : result,
    ...rest,
  });
}

/**
 * Traduce la procedencia a una clase de ruta de `route-class.mjs`.
 * La clase de ruta sigue siendo la del eslabón más débil para una ruta completa.
 */
export function evidenceToRouteClass(evidence, now = Date.now()) {
  const prov = effectiveProvenance(evidence);
  if (prov === null) return classifyRoute(null, now);
  if (prov === EVIDENCE_PROVENANCE.SIMULATION) {
    return { ...classifyRoute({ kind: 'SIMULATION', basis: 'SIMULATION', observedAt: evidence.observedAt }, now), provenance: prov };
  }
  if (prov === EVIDENCE_PROVENANCE.DECLARED_CAPABILITY || prov === EVIDENCE_PROVENANCE.DISCOVERED_CAPABILITY) {
    return { ...classifyRoute({ kind: 'DECLARED', observedAt: evidence.observedAt }, now), provenance: prov };
  }
  if (prov === EVIDENCE_PROVENANCE.PASSIVE_OBSERVATION) {
    return { ...classifyRoute({ kind: 'OBSERVED', observedAt: evidence.observedAt }, now), provenance: prov };
  }
  if (prov === EVIDENCE_PROVENANCE.EXTERNAL_ATTESTATION) {
    const attested = evidence.attestation?.verifiesLink !== false;
    return {
      ...classifyRoute({ kind: attested ? 'OBSERVED' : 'DECLARED', observedAt: evidence.observedAt }, now),
      provenance: prov,
    };
  }
  if (prov === EVIDENCE_PROVENANCE.ACTIVE_PROBE) {
    const ok = evidence.result?.ok !== false;
    const verified = evidence.peerIdentityVerified === true && evidence.linkConnected === true && ok;
    return {
      ...classifyRoute({
        kind: 'LIVE_PROBE',
        observedAt: evidence.observedAt,
        probeVerified: verified,
        verification: { peerIdentityVerified: evidence.peerIdentityVerified === true, linkConnected: evidence.linkConnected === true },
      }, now),
      provenance: prov,
    };
  }
  if (prov === EVIDENCE_PROVENANCE.VERIFIED_TRANSFER) {
    const ok = evidence.result?.ok !== false && evidence.transferVerified === true;
    const peer = evidence.peerIdentityVerified === true;
    return {
      ...classifyRoute({
        kind: 'LIVE_PROBE',
        observedAt: evidence.observedAt,
        probeVerified: ok && peer,
        verification: { peerIdentityVerified: peer, linkConnected: ok },
      }, now),
      provenance: prov,
    };
  }
  return classifyRoute(null, now);
}

/** Vista explicable para operador; no decide verdad, solo muestra procedencia y clase. */
export function describeEvidence(evidence, now = Date.now()) {
  const cls = evidenceToRouteClass(evidence, now);
  return Object.freeze({
    provenance: effectiveProvenance(evidence),
    declaredProvenance: evidence?.provenance ?? null,
    producer: evidence?.producer ?? null,
    source: evidence?.source ?? null,
    observedAt: evidence?.observedAt ?? null,
    method: evidence?.method ?? null,
    scope: evidence?.scope ?? null,
    confidence: evidence?.confidence ?? null,
    real: isRealObservation(evidence),
    active: isActiveObservation(evidence),
    transferred: isTransferObservation(evidence),
    identityStatus: evidence?.identityStatus ?? 'IDENTITY_UNKNOWN',
    routeClass: cls.id,
    routeReason: cls.reason,
    advertisable: cls.advertisable,
    label: evidenceLabel(effectiveProvenance(evidence)),
  });
}

export function evidenceLabel(provenance) {
  switch (provenance) {
    case EVIDENCE_PROVENANCE.SIMULATION: return 'Simulación declarada';
    case EVIDENCE_PROVENANCE.DECLARED_CAPABILITY: return 'Capacidad declarada';
    case EVIDENCE_PROVENANCE.DISCOVERED_CAPABILITY: return 'Capacidad descubierta';
    case EVIDENCE_PROVENANCE.PASSIVE_OBSERVATION: return 'Observación pasiva';
    case EVIDENCE_PROVENANCE.ACTIVE_PROBE: return 'Sonda activa';
    case EVIDENCE_PROVENANCE.VERIFIED_TRANSFER: return 'Transferencia verificada';
    case EVIDENCE_PROVENANCE.EXTERNAL_ATTESTATION: return 'Atestación externa';
    default: return 'Sin procedencia';
  }
}
