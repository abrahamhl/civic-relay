// @ts-check
/**
 * SENDA · Contrato de estado de entrega para una UI tipo WhatsApp, sin ticks falsos.
 *
 * El usuario ve como mucho:
 *   0 ticks      → guardado, sin camino, caducado o fallido (no se ha entregado)
 *   1 tick gris  → en cola con camino o custodia aceptada (no es entrega final)
 *   2 ticks azules → SOLO con acuse criptográfico verificado del destinatario
 *
 * Reglas duras:
 *  - No se pasa a DELIVERED sin `ackVerified === true`.
 *  - No se pasa a CUSTODY sin `custodyVerified === true`.
 *  - No se pasa a QUEUED_PATH sin `pathFeasible === true`.
 *  - DELIVERED es terminal; no se rebaja ni se caduca después.
 *
 * Esto no crea caminos: solo impide que la interfaz mienta sobre lo que el motor sabe.
 */

export const DELIVERY_STATES = Object.freeze({
  LOCAL: { id: 'LOCAL', label: 'Guardado en este móvil', tone: 'mute', tick: 'NONE' },
  NO_PATH: { id: 'NO_PATH', label: 'Sin camino ahora', tone: 'warn', tick: 'NONE' },
  QUEUED_PATH: { id: 'QUEUED_PATH', label: 'En cola · hay camino', tone: 'info', tick: 'ONE_GRAY' },
  CUSTODY: { id: 'CUSTODY', label: 'Custodia aceptada', tone: 'info', tick: 'ONE_GRAY' },
  DELIVERED: { id: 'DELIVERED', label: 'Entregado y confirmado', tone: 'ok', tick: 'TWO_BLUE' },
  EXPIRED: { id: 'EXPIRED', label: 'Caducado sin confirmación', tone: 'bad', tick: 'NONE' },
  FAILED: { id: 'FAILED', label: 'Falló', tone: 'bad', tick: 'NONE' },
});

export const DELIVERY_EVENTS = Object.freeze([
  'PATH_FOUND', 'PATH_LOST', 'CUSTODY_RECEIPT', 'DELIVERY_ACK', 'EXPIRE', 'FAIL',
]);

const ACTIVE = new Set(['LOCAL', 'NO_PATH', 'QUEUED_PATH', 'CUSTODY']);
const TERMINAL = new Set(['DELIVERED', 'EXPIRED', 'FAILED']);

function fail(reason) { return { ok: false, reason, record: null }; }

/**
 * @param {{messageId:string, now?:number, sizeBytes?:number}} p
 */
export function createDeliveryRecord({ messageId, now = Date.now(), sizeBytes = null }) {
  if (typeof messageId !== 'string' || !messageId.trim()) throw new TypeError('messageId requerido');
  if (!Number.isFinite(now)) throw new TypeError('now debe ser un instante');
  return {
    messageId,
    sizeBytes,
    state: 'LOCAL',
    createdAt: now,
    updatedAt: now,
    history: [{ at: now, event: 'CREATE', from: null, to: 'LOCAL', reason: null }],
  };
}

/**
 * Aplica un evento. Devuelve `{ok, record, reason}`; si la evidencia no es válida, no cambia el estado.
 * @param {ReturnType<typeof createDeliveryRecord>} record
 * @param {'PATH_FOUND'|'PATH_LOST'|'CUSTODY_RECEIPT'|'DELIVERY_ACK'|'EXPIRE'|'FAIL'} event
 * @param {{now?:number, pathFeasible?:boolean, custodyVerified?:boolean, ackVerified?:boolean, reason?:string|null}} [ctx]
 */
export function transitionDelivery(record, event, { now = Date.now(), pathFeasible = false, custodyVerified = false, ackVerified = false, reason = null } = {}) {
  if (!record || !DELIVERY_STATES[record.state]) throw new TypeError('record inválido');
  if (!DELIVERY_EVENTS.includes(event)) throw new Error(`evento desconocido: ${event}`);
  if (!Number.isFinite(now)) throw new TypeError('now debe ser un instante');
  if (TERMINAL.has(record.state)) return { ok: false, reason: `TERMINAL_${record.state}`, record };

  let next = record.state, why = reason;
  if (event === 'PATH_FOUND') {
    if (pathFeasible !== true) return { ok: false, reason: 'PATH_NOT_FEASIBLE', record };
    next = 'QUEUED_PATH';
  } else if (event === 'PATH_LOST') {
    next = 'NO_PATH';
  } else if (event === 'CUSTODY_RECEIPT') {
    if (custodyVerified !== true) return { ok: false, reason: 'CUSTODY_NOT_VERIFIED', record };
    next = 'CUSTODY';
  } else if (event === 'DELIVERY_ACK') {
    if (ackVerified !== true) return { ok: false, reason: 'ACK_NOT_VERIFIED', record };
    next = 'DELIVERED';
  } else if (event === 'EXPIRE') {
    next = 'EXPIRED';
  } else if (event === 'FAIL') {
    next = 'FAILED';
  }
  if (!ACTIVE.has(record.state) && next === record.state) return { ok: false, reason: 'NO_CHANGE', record };
  const updated = {
    ...record,
    state: next,
    updatedAt: now,
    history: [...record.history, { at: now, event, from: record.state, to: next, reason: why }],
  };
  return { ok: true, reason: null, record: updated };
}

/** Ticks que la UI puede pintar. Solo DELIVERED es azul y doble; todo lo demás es gris o ninguno. */
export function ticksFor(state) {
  const s = DELIVERY_STATES[state];
  if (!s) throw new Error(`estado desconocido: ${state}`);
  if (s.tick === 'TWO_BLUE') return { count: 2, color: 'blue', label: 'Entregado y confirmado' };
  if (s.tick === 'ONE_GRAY') return { count: 1, color: 'gray', label: s.label };
  return { count: 0, color: 'none', label: s.label };
}

export function describeDelivery(record) {
  if (!record || !DELIVERY_STATES[record.state]) throw new TypeError('record inválido');
  const s = DELIVERY_STATES[record.state];
  return {
    messageId: record.messageId,
    state: record.state,
    label: s.label,
    tone: s.tone,
    ticks: ticksFor(record.state),
    terminal: TERMINAL.has(record.state),
    canConfirmDelivery: record.state === 'DELIVERED',
    note: record.state === 'DELIVERED'
      ? 'Acuse criptográfico del destinatario verificado.'
      : 'No es una entrega confirmada; la UI no debe mostrar dos ticks azules.',
  };
}

export function isTerminal(state) { return TERMINAL.has(state); }
