// @ts-check
/**
 * SENDA · Enrutado con puerta epistémica sobre CGR (diferencial, no campo).
 *
 * El enrutador CGR de `router.mjs` elige la llegada más temprana. Si los contactos vienen
 * de un simulador, CGR devuelve una ruta perfectamente válida *para el modelo* — y sería
 * un error presentarla como conectividad real. Este módulo compara:
 *
 *   BASELINE 1 · earliest        → CGR puro, no mira la procedencia del contacto.
 *   BASELINE 2 · confidence      → filtra por `confidence` declarada; una simulación con
 *                                  confidence=1 pasa igual.
 *   PROPUESTA · epistemic-gate   → cada salto debe ser `VERIFIED_LIVE` u `OBSERVED_RECENT`
 *                                  según `route-class.mjs`; si no, el salto no existe para
 *                                  el planificador. La ruta es tan fuerte como su peor salto.
 *
 * No es un protocolo nuevo ni una medición: es una política de admisión verificable que
 * impide que lo simulado se cuele como ruta. Las ventanas de frescura son política
 * declarada (`ROUTE_POLICY`), no física medida.
 */
import { earliestArrival, normalizeContacts } from './router.mjs';
import { classifyRoute, classifyPath, ROUTE_CLASSES } from './route-class.mjs';

const isNum = (v) => Number.isFinite(v);

function contactEvidence(contact) {
  return contact?.evidence ?? contact?.provenance ?? null;
}

/**
 * Separa contactos anunciables de bloqueados.
 * @param {Array<object>} contacts
 * @param {{now?:number}} [opts]
 */
export function gateContactsByEvidence(contacts, { now = Date.now() } = {}) {
  if (!Array.isArray(contacts)) throw new TypeError('contacts debe ser un array');
  if (!isNum(now)) throw new TypeError('now debe ser un instante');
  const allowed = [], blocked = [];
  for (const c of contacts) {
    const cls = classifyRoute(contactEvidence(c), now);
    if (cls.advertisable) allowed.push({ ...c, routeClass: cls.id });
    else blocked.push({ id: c?.id ?? null, from: c?.from ?? null, to: c?.to ?? null, routeClass: cls.id, reason: cls.reason });
  }
  return { allowed, blocked };
}

/**
 * Enrutado con puerta epistémica. Devuelve la ruta y el detalle del filtro.
 * @param {{contacts:Array<object>, source:string, dest:string, t0?:number,
 *          sizeBytes?:number, now?:number, minConfidence?:number}} p
 */
export function planEpistemicRoute({ contacts, source, dest, t0 = 0, sizeBytes = 512, now = Date.now(), minConfidence = 0 } = {}) {
  if (!source || !dest) throw new Error('source/dest requeridos');
  if (!isNum(t0) || !isNum(sizeBytes) || sizeBytes <= 0) throw new RangeError('t0/sizeBytes inválidos');
  const normalized = normalizeContacts(contacts);
  const gate = gateContactsByEvidence(normalized, { now });
  const route = earliestArrival({ contacts: gate.allowed, source, dest, t0, sizeBytes, minConfidence });
  const hopClasses = route ? route.hops.map((h) => classifyRoute(contactEvidence(h.contact), now)) : [];
  const pathClass = route ? classifyPath(route.hops.map((h) => contactEvidence(h.contact)), now) : null;
  return {
    route,
    gate,
    pathClass,
    hopClasses,
    status: route ? 'ROUTE_ADVERTISABLE' : gate.blocked.length ? 'NO_ADVERTISABLE_ROUTE' : 'NO_ROUTE',
    note: route
      ? 'Ruta compuesta solo por contactos frescos y verificables según la política.'
      : gate.blocked.length
        ? 'Existe al menos un contacto, pero ninguno es anunciable; no se presenta como conectividad.'
        : 'No hay contactos en absoluto.',
  };
}

/**
 * Compara los dos baselines con la puerta epistémica sobre los MISMOS contactos.
 * `ungated` responde a "¿qué pasaría si nos creyéramos el modelo?"; `gated`, a
 * "¿qué podemos anunciar?". La diferencia es la deuda de verificación.
 *
 * @param {{contacts:Array<object>, source:string, dest:string, t0?:number,
 *          sizeBytes?:number, now?:number, minConfidence?:number}} p
 */
export function compareEpistemicGate({ contacts, source, dest, t0 = 0, sizeBytes = 512, now = Date.now(), minConfidence = 0 } = {}) {
  if (!source || !dest) throw new Error('source/dest requeridos');
  const normalized = normalizeContacts(contacts);
  const ungated = earliestArrival({ contacts: normalized, source, dest, t0, sizeBytes });
  const confidenceGated = earliestArrival({ contacts: normalized, source, dest, t0, sizeBytes, minConfidence });
  const epistemic = planEpistemicRoute({ contacts: normalized, source, dest, t0, sizeBytes, now, minConfidence });
  const routeKey = (r) => (r ? [source, ...r.hops.map((h) => h.contact.to)].join('>') : null);
  const ungatedKey = routeKey(ungated), gatedKey = routeKey(epistemic.route);
  let classification;
  if (!ungated) classification = 'NO_MODEL_ROUTE';
  else if (!epistemic.route) classification = 'MODEL_ROUTE_NOT_ADVERTISABLE';
  else if (ungatedKey === gatedKey) classification = 'MODEL_AND_EVIDENCE_AGREE';
  else classification = 'EVIDENCE_REJECTS_FASTER_MODEL_ROUTE';
  return {
    ungated,
    confidenceGated,
    gated: epistemic.route,
    pathClass: epistemic.pathClass,
    blockedContacts: epistemic.gate.blocked,
    classification,
    ungatedRoute: ungatedKey,
    gatedRoute: gatedKey,
    confidenceBaselineCanBeFooled: Boolean(ungated && confidenceGated && !epistemic.route),
    modelIsNotConnectivity: Boolean(ungated && (!epistemic.route || ungatedKey !== gatedKey)),
    policy: { advertisableClasses: Object.values(ROUTE_CLASSES).filter((c) => c.advertisable).map((c) => c.id) },
  };
}
