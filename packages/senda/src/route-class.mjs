// @ts-check
/**
 * SENDA · B05 — Clases epistémicas de ruta.
 *
 * Un planificador no puede tratar como conectividad disponible algo que solo está
 * declarado, simulado o medido hace horas. Este módulo clasifica la evidencia de una
 * ruta y decide si se puede ANUNCIAR como camino existente.
 *
 * Regla clave: la clase de una ruta es la de su eslabón MÁS DÉBIL. Sumar rutas débiles
 * no crea una ruta fuerte. Un salto simulado contamina toda la ruta.
 *
 * Esto no mide radio ni sustituye una prueba de campo; solo impide que la UI/planificador
 * presenten un modelo como enlace real. Los umbrales son política declarada, no física.
 */

export const ROUTE_CLASSES = Object.freeze({
  VERIFIED_LIVE: {
    id: 'VERIFIED_LIVE', rank: 5, advertisable: true,
    label: 'Enlace vivo verificado', note: 'Sonda reciente con peer y enlace verificados.',
  },
  OBSERVED_RECENT: {
    id: 'OBSERVED_RECENT', rank: 4, advertisable: true,
    label: 'Contacto observado recientemente', note: 'Observación dentro de la ventana; no es una sonda en vivo.',
  },
  OBSERVED_STALE: {
    id: 'OBSERVED_STALE', rank: 3, advertisable: false,
    label: 'Contacto observado pero caducado', note: 'La observación es demasiado antigua para anunciar el camino.',
  },
  SIMULATED_MODEL: {
    id: 'SIMULATED_MODEL', rank: 2, advertisable: false,
    label: 'Modelo simulado', note: 'Proviene de un simulador o gemelo digital; nunca es una red real.',
  },
  UNVERIFIED: {
    id: 'UNVERIFIED', rank: 1, advertisable: false,
    label: 'Sin verificar', note: 'Declaración sin evidencia suficiente.',
  },
  UNKNOWN: {
    id: 'UNKNOWN', rank: 0, advertisable: false,
    label: 'Desconocido', note: 'No hay evidencia.',
  },
});

/** Ventanas de política (ms). No son resultados de campo. */
export const ROUTE_POLICY = Object.freeze({
  liveMaxAgeMs: 2 * 60 * 1000,
  observedMaxAgeMs: 15 * 60 * 1000,
  staleMaxAgeMs: 24 * 60 * 60 * 1000,
  futureSkewMs: 60 * 1000,
});

const classOf = (id, reason, extra = {}) => ({
  ...ROUTE_CLASSES[id],
  reason,
  advertisable: ROUTE_CLASSES[id].advertisable && extra.advertisable !== false,
  ...extra,
});

const isFresh = (observedAt, now, windowMs) => Number.isFinite(observedAt) && observedAt <= now + ROUTE_POLICY.futureSkewMs && now - observedAt <= windowMs;

/**
 * Clasifica la evidencia de UN eslabón.
 *
 * @param {object|null|undefined} evidence
 * @param {number} [now]
 * @returns {{id:string, rank:number, advertisable:boolean, label:string, reason:string, ageMs:number|null, validUntilMs:number|null}}
 */
export function classifyRoute(evidence, now = Date.now()) {
  if (!Number.isFinite(now)) throw new TypeError('now debe ser un instante');
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) return classOf('UNKNOWN', 'NO_EVIDENCE');
  const observedAt = evidence.observedAt;
  const ageMs = Number.isFinite(observedAt) ? now - observedAt : null;
  const baseExtra = { ageMs, validUntilMs: null };

  if (evidence.kind === 'SIMULATION' || evidence.simulated === true || evidence.basis === 'SIMULATION' || evidence.basis === 'SIMULATED_DIGITAL_TWIN') {
    return classOf('SIMULATED_MODEL', 'SIMULATED_NEVER_COUNTS_AS_LINK', baseExtra);
  }
  if (!Number.isFinite(observedAt)) return classOf('UNVERIFIED', 'NO_TIMESTAMP', baseExtra);
  if (observedAt > now + ROUTE_POLICY.futureSkewMs) return classOf('UNVERIFIED', 'FUTURE_TIMESTAMP', baseExtra);

  const verification = evidence.verification && typeof evidence.verification === 'object' ? evidence.verification : {};
  const liveOk = evidence.kind === 'LIVE_PROBE'
    && evidence.probeVerified === true
    && verification.peerIdentityVerified === true
    && verification.linkConnected === true;
  if (liveOk) {
    if (now - observedAt <= ROUTE_POLICY.liveMaxAgeMs) {
      return classOf('VERIFIED_LIVE', 'FRESH_LIVE_PROBE', { ...baseExtra, validUntilMs: observedAt + ROUTE_POLICY.liveMaxAgeMs });
    }
    if (now - observedAt <= ROUTE_POLICY.observedMaxAgeMs) {
      return classOf('OBSERVED_RECENT', 'LIVE_PROBE_AGED_TO_OBSERVATION', { ...baseExtra, validUntilMs: observedAt + ROUTE_POLICY.observedMaxAgeMs });
    }
    if (now - observedAt <= ROUTE_POLICY.staleMaxAgeMs) {
      return classOf('OBSERVED_STALE', 'LIVE_PROBE_TOO_OLD', { ...baseExtra, validUntilMs: observedAt + ROUTE_POLICY.observedMaxAgeMs });
    }
    return classOf('UNVERIFIED', 'LIVE_PROBE_EXPIRED', baseExtra);
  }

  const observedOk = evidence.kind === 'OBSERVED' || evidence.kind === 'CONTACT';
  if (observedOk) {
    if (now - observedAt <= ROUTE_POLICY.observedMaxAgeMs) {
      return classOf('OBSERVED_RECENT', 'RECENT_OBSERVATION', { ...baseExtra, validUntilMs: observedAt + ROUTE_POLICY.observedMaxAgeMs });
    }
    if (now - observedAt <= ROUTE_POLICY.staleMaxAgeMs) {
      return classOf('OBSERVED_STALE', 'OBSERVATION_TOO_OLD', { ...baseExtra, validUntilMs: observedAt + ROUTE_POLICY.observedMaxAgeMs });
    }
    return classOf('UNVERIFIED', 'OBSERVATION_EXPIRED', baseExtra);
  }

  // Una sonda que no pudo verificar peer/enlace NO se degrada a "observación reciente":
  // eso la haría anunciable sin prueba. Se queda sin verificar.
  if (evidence.kind === 'LIVE_PROBE') return classOf('UNVERIFIED', 'LIVE_PROBE_UNVERIFIED', baseExtra);

  if (evidence.kind === 'DECLARED' || evidence.declared === true) return classOf('UNVERIFIED', 'DECLARED_NOT_MEASURED', baseExtra);
  return classOf('UNVERIFIED', 'UNRECOGNIZED_EVIDENCE_KIND', baseExtra);
}

/**
 * Clasifica una RUTA completa. El resultado es la clase del eslabón más débil:
 * una cadena no es más fuerte que su peor enlace.
 *
 * @param {Array<object>} hopEvidence
 * @param {number} [now]
 */
export function classifyPath(hopEvidence, now = Date.now()) {
  if (!Array.isArray(hopEvidence) || hopEvidence.length === 0) {
    return { ...classOf('UNKNOWN', 'EMPTY_PATH'), hops: [], weakestIndex: null };
  }
  const hops = hopEvidence.map((e) => classifyRoute(e, now));
  let weakestIndex = 0;
  for (let i = 1; i < hops.length; i++) if (hops[i].rank < hops[weakestIndex].rank) weakestIndex = i;
  const weakest = hops[weakestIndex];
  return {
    ...weakest,
    reason: `WEAKEST_HOP_${weakestIndex}:${weakest.reason}`,
    hops,
    weakestIndex,
    advertisable: hops.every((h) => h.advertisable),
  };
}

/** Solo se anuncia lo que es fresco y verificable; simulado/caducado se rechaza. */
export function canAdvertise(routeClass) {
  return Boolean(routeClass && routeClass.advertisable === true && ROUTE_CLASSES[routeClass.id]?.advertisable === true);
}

/**
 * Filtra rutas para publicidad. `routes` puede ser array de clases o de evidencias por salto.
 * @param {Array<any>} routes
 * @param {number} [now]
 */
export function filterAdvertisableRoutes(routes, now = Date.now()) {
  if (!Array.isArray(routes)) throw new TypeError('routes debe ser un array');
  const out = [];
  for (const r of routes) {
    const cls = Array.isArray(r) ? classifyPath(r, now) : (r && ROUTE_CLASSES[r.id] ? r : classifyRoute(r, now));
    if (canAdvertise(cls)) out.push(cls);
  }
  return out;
}

/**
 * Peor clase de un conjunto de rutas (para un resumen de conectividad S→T).
 * No promociona por agregación: devuelve la más débil de las rutas presentes.
 */
export function aggregateRouteClass(routeClasses) {
  if (!Array.isArray(routeClasses) || routeClasses.length === 0) return classOf('UNKNOWN', 'NO_ROUTES');
  let weakest = routeClasses[0];
  for (const c of routeClasses) if ((c?.rank ?? -1) < (weakest?.rank ?? -1)) weakest = c;
  return weakest;
}

/** Explicación corta para la UI; nunca dice "conectado" si la clase no lo permite. */
export function explainRouteClass(routeClass) {
  if (!routeClass) return 'Sin datos de ruta.';
  if (canAdvertise(routeClass)) return `${routeClass.label}: se puede anunciar.`;
  if (routeClass.id === 'SIMULATED_MODEL') return `${routeClass.label}: NO es una red real; no se anuncia.`;
  return `${routeClass.label}: no se anuncia (${routeClass.reason}).`;
}
