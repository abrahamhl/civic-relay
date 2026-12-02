// @ts-check
/**
 * SENDA · Relé con suelo de supervivencia: ayudar a otros sin poner en riesgo tu propia petición de ayuda.
 *
 * Bloqueo real: una red de móvil a móvil solo funciona si mucha gente deja su móvil hacer de relé, y
 * nadie lo hará si eso le vacía la batería justo cuando la necesita.
 *
 * Reinterpretación: el móvil reserva primero la energía para N peticiones de ayuda propias (con su coste
 * declarado o medido) más un margen de reposo hasta el horizonte declarado. Solo lo que sobra es
 * presupuesto de relé, y se reparte con prioridad: retiradas y alertas oficiales, después mensajes de
 * quien antes te llevó los tuyos (reciprocidad demostrada con acuses), y por último el resto.
 *
 * Invariante (tests/survival-relay.test.mjs, 2000 cargas aleatorias): tras cualquier secuencia de relés,
 * la energía restante ≥ reserva de supervivencia. Hacer de relé nunca te quita la capacidad de pedir ayuda.
 * Sin valores por defecto: los costes en julios los declara quien llama o se miden en el móvil.
 */
function req(v, name, pred) {
  if (!pred(v)) throw new RangeError(`parámetro requerido y válido: ${name}`);
  return v;
}

export const PRIORITY = Object.freeze({ SAFETY: 3, RECIPROCAL: 2, OTHER: 1 });

/**
 * @param {{energyJ:number, sosCostJ:number, sosReserveCount:number, idleW:number, horizonH:number}} p
 */
export function createSurvivalRelay({ energyJ, sosCostJ, sosReserveCount, idleW, horizonH }) {
  let E = req(energyJ, 'energyJ', (v) => Number.isFinite(v) && v >= 0);
  req(sosCostJ, 'sosCostJ (medido o declarado)', (v) => Number.isFinite(v) && v > 0);
  req(sosReserveCount, 'sosReserveCount', (v) => Number.isInteger(v) && v >= 1);
  req(idleW, 'idleW (medido o declarado)', (v) => Number.isFinite(v) && v >= 0);
  req(horizonH, 'horizonH', (v) => Number.isFinite(v) && v > 0);
  const reserve = sosCostJ * sosReserveCount + idleW * horizonH * 3600;
  const helpedMe = new Set();

  const budget = () => Math.max(0, E - reserve);
  function creditReciprocity(peerKey) { helpedMe.add(peerKey); }

  /**
   * Decide qué reenviar en este contacto.
   * @param {{id:string, fromKey:string, kind:'SAFETY'|'MESSAGE', costJ:number}[]} queue
   */
  function selectForContact(queue) {
    const prio = (m) => (m.kind === 'SAFETY' ? PRIORITY.SAFETY : helpedMe.has(m.fromKey) ? PRIORITY.RECIPROCAL : PRIORITY.OTHER);
    const ordered = [...queue].sort((a, b) => prio(b) - prio(a));
    const sent = [], skipped = [];
    for (const m of ordered) {
      req(m.costJ, 'costJ', (v) => Number.isFinite(v) && v > 0);
      if (m.costJ <= budget()) { E -= m.costJ; sent.push({ id: m.id, priority: prio(m) }); }
      else skipped.push({ id: m.id, reason: 'WOULD_BREACH_SURVIVAL_RESERVE' });
    }
    return { sent, skipped, remainingJ: E, reserveJ: reserve };
  }
  /** Tu propia petición de ayuda: siempre se permite mientras quede energía física. */
  function sendOwnSos() { if (E < sosCostJ) return { ok: false, reason: 'NO_ENERGY' }; E -= sosCostJ; return { ok: true, remainingJ: E }; }
  return { selectForContact, sendOwnSos, creditReciprocity, budget, get energyJ() { return E; }, reserveJ: reserve };
}
