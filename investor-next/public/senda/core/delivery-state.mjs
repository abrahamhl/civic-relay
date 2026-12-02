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
// Una vez que un portador ha firmado la custodia, perder la ruta NO borra la prueba de
// custodia. Sin este guard, PATH_LOST rebajaba CUSTODY→NO_PATH y la UI olvidaba que el
// mensaje estaba en manos de alguien. La entrega final sigue exigiendo acuse del destino.
const DURABLE = new Set(['CUSTODY']);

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
    if (DURABLE.has(record.state)) return { ok: false, reason: 'CUSTODY_IS_DURABLE', record };
    if (pathFeasible !== true) return { ok: false, reason: 'PATH_NOT_FEASIBLE', record };
    next = 'QUEUED_PATH';
  } else if (event === 'PATH_LOST') {
    if (DURABLE.has(record.state)) return { ok: false, reason: 'CUSTODY_IS_DURABLE', record };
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

/* =====================================================================================
 * B04 · Ciclo de vida extendido (aditivo, sin cambiar la máquina de 7 estados).
 *
 * La máquina base responde a la UI de chat. Esta extensión añade los estados que un
 * portador/relé/pasarela necesita para no confundir:
 *   aceptación de un peer ≠ guardado durable ≠ recibido por pasarela ≠ enviado a la red
 *   ≠ recibido por el destino (esto último SOLO con acuse remoto verificado).
 *
 * Reglas duras (ver `checkExtendedInvariants`):
 *   1. Ningún estado posterior a HOP_* sin recibo de custodia verificado.
 *   2. GATEWAY_RECEIVED exige firma de la pasarela verificada.
 *   3. NETWORK_SUBMITTED exige acuse de red verificado, y NO equivale a entrega.
 *   4. DESTINATION_RECEIVED exige acuse verificado con alcance de destino (remoto),
 *      nunca una aceptación del driver ni un ACK local.
 *   5. Una vez hay custodia/almacenamiento durable, perder la ruta no rebaja el estado.
 *   6. Los estados terminales no salen; el reloj no retrocede; los eventId no se repiten.
 *   7. Una llamada al 112 no es una entrega SENDA y no cambia el estado.
 * ===================================================================================== */

export const EXTENDED_DELIVERY_STATES = Object.freeze({
  ...DELIVERY_STATES,
  HOP_ACCEPTED: { id: 'HOP_ACCEPTED', label: 'Aceptado por el siguiente portador', tone: 'info', tick: 'ONE_GRAY' },
  HOP_STORED: { id: 'HOP_STORED', label: 'Guardado durable en el portador', tone: 'info', tick: 'ONE_GRAY' },
  GATEWAY_RECEIVED: { id: 'GATEWAY_RECEIVED', label: 'Pasarela lo recibió y firmó', tone: 'info', tick: 'ONE_GRAY' },
  NETWORK_SUBMITTED: { id: 'NETWORK_SUBMITTED', label: 'Enviado aguas arriba (no entregado)', tone: 'info', tick: 'ONE_GRAY' },
  DESTINATION_RECEIVED: { id: 'DESTINATION_RECEIVED', label: 'Entregado y confirmado por el destino', tone: 'ok', tick: 'TWO_BLUE' },
});

export const EXTENDED_DELIVERY_EVENTS = Object.freeze([
  ...DELIVERY_EVENTS, 'HOP_ACCEPTED', 'HOP_STORED', 'GATEWAY_RECEIVED', 'NETWORK_SUBMITTED', 'CALL_112',
]);

const EXTENDED_ACTIVE = new Set([
  'LOCAL', 'NO_PATH', 'QUEUED_PATH', 'CUSTODY',
  'HOP_ACCEPTED', 'HOP_STORED', 'GATEWAY_RECEIVED', 'NETWORK_SUBMITTED',
]);
const EXTENDED_TERMINAL = new Set(['DELIVERED', 'DESTINATION_RECEIVED', 'EXPIRED', 'FAILED']);
const EXTENDED_DURABLE = new Set(['CUSTODY', 'HOP_ACCEPTED', 'HOP_STORED', 'GATEWAY_RECEIVED', 'NETWORK_SUBMITTED']);
const EXTENDED_RANK = Object.freeze({
  LOCAL: 0, NO_PATH: 1, QUEUED_PATH: 2, CUSTODY: 3, HOP_ACCEPTED: 3,
  HOP_STORED: 4, GATEWAY_RECEIVED: 5, NETWORK_SUBMITTED: 6, DELIVERED: 7, DESTINATION_RECEIVED: 7,
  EXPIRED: 7, FAILED: 7,
});
const MAX_APPLIED_EVENT_IDS = 256;

const EXTENDED_EVIDENCE_KEYS = Object.freeze([
  'pathFeasible', 'custodyVerified', 'peerAcceptedVerified', 'storageAckVerified',
  'gatewaySignatureVerified', 'networkAckVerified', 'ackVerified', 'remoteAckVerified',
]);

const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;

/** @param {{messageId:string, now?:number, sizeBytes?:number|null}} p */
export function createExtendedRecord({ messageId, now = Date.now(), sizeBytes = null } = {}) {
  if (!isNonEmptyString(messageId)) throw new TypeError('messageId requerido');
  if (!Number.isFinite(now)) throw new TypeError('now debe ser un instante');
  return {
    messageId,
    sizeBytes,
    state: 'LOCAL',
    createdAt: now,
    updatedAt: now,
    appliedEventIds: [],
    history: [{ at: now, event: 'CREATE', from: null, to: 'LOCAL', reason: null, evidence: null }],
  };
}

function evidenceSnapshot(evidence) {
  const out = {};
  for (const k of EXTENDED_EVIDENCE_KEYS) out[k] = evidence[k] === true;
  out.ackScope = evidence.ackScope === 'DESTINATION' ? 'DESTINATION' : evidence.ackScope === 'LOCAL' ? 'LOCAL' : evidence.ackScope === 'NETWORK' ? 'NETWORK' : null;
  out.reason = typeof evidence.reason === 'string' ? evidence.reason : null;
  return out;
}

function extFail(reason, record) { return { ok: false, reason, record, replayed: false }; }
function extOk(record, replayed = false) { return { ok: true, reason: null, record, replayed }; }

/**
 * Aplica un evento extendido. Devuelve siempre `{ok, reason, record, replayed}`.
 * En caso de rechazo, `record` es el registro original sin tocar.
 *
 * @param {ReturnType<typeof createExtendedRecord>} record
 * @param {string} event
 * @param {object} [evidence]
 */
export function transitionExtended(record, event, evidence = {}) {
  if (!record || !EXTENDED_DELIVERY_STATES[record.state]) throw new TypeError('record inválido');
  if (!EXTENDED_DELIVERY_EVENTS.includes(event)) throw new Error(`evento extendido desconocido: ${event}`);
  const now = evidence.now ?? Date.now();
  if (!Number.isFinite(now)) throw new TypeError('now debe ser un instante');
  if (now < record.updatedAt) return extFail('CLOCK_ROLLBACK', record);
  if (EXTENDED_TERMINAL.has(record.state)) return extFail(`TERMINAL_${record.state}`, record);

  // Replay idempotente por eventId (si el llamador lo aporta).
  const eventId = evidence.eventId;
  if (eventId != null) {
    if (!isNonEmptyString(eventId) || eventId.length > 128) throw new TypeError('eventId inválido');
    const applied = Array.isArray(record.appliedEventIds) ? record.appliedEventIds : [];
    if (applied.includes(eventId)) return extOk(record, true);
  }

  // Una llamada al 112 nunca es una entrega SENDA: se rechaza de forma explícita.
  if (event === 'CALL_112') return extFail('CALL_112_NOT_A_SENDA_DELIVERY', record);

  const ev = evidenceSnapshot(evidence);
  const durable = EXTENDED_DURABLE.has(record.state);
  let next = record.state;

  if (event === 'PATH_FOUND') {
    if (durable) return extFail('CUSTODY_IS_DURABLE', record);
    if (evidence.pathFeasible !== true) return extFail('PATH_NOT_FEASIBLE', record);
    next = 'QUEUED_PATH';
  } else if (event === 'PATH_LOST') {
    if (durable) return extFail('CUSTODY_IS_DURABLE', record);
    next = 'NO_PATH';
  } else if (event === 'CUSTODY_RECEIPT') {
    if (evidence.custodyVerified !== true) return extFail('CUSTODY_NOT_VERIFIED', record);
    if (EXTENDED_RANK[next] > EXTENDED_RANK[record.state]) next = 'CUSTODY';
    // Si ya estamos más arriba (p. ej. NETWORK_SUBMITTED), se registra la evidencia sin bajar.
  } else if (event === 'HOP_ACCEPTED') {
    if (evidence.custodyVerified !== true) return extFail('CUSTODY_NOT_VERIFIED', record);
    if (evidence.peerAcceptedVerified !== true) return extFail('PEER_ACCEPTANCE_NOT_VERIFIED', record);
    next = 'HOP_ACCEPTED';
  } else if (event === 'HOP_STORED') {
    if (!['HOP_ACCEPTED', 'HOP_STORED'].includes(record.state)) return extFail('HOP_STORED_REQUIRES_ACCEPTANCE', record);
    if (evidence.custodyVerified !== true) return extFail('CUSTODY_NOT_VERIFIED', record);
    if (evidence.storageAckVerified !== true) return extFail('STORAGE_NOT_CONFIRMED', record);
    next = 'HOP_STORED';
  } else if (event === 'GATEWAY_RECEIVED') {
    if (!['HOP_ACCEPTED', 'HOP_STORED', 'GATEWAY_RECEIVED'].includes(record.state)) return extFail('GATEWAY_REQUIRES_CUSTODY', record);
    if (evidence.gatewaySignatureVerified !== true) return extFail('GATEWAY_SIGNATURE_NOT_VERIFIED', record);
    next = 'GATEWAY_RECEIVED';
  } else if (event === 'NETWORK_SUBMITTED') {
    if (!['GATEWAY_RECEIVED', 'NETWORK_SUBMITTED'].includes(record.state)) return extFail('NETWORK_SUBMIT_REQUIRES_GATEWAY', record);
    if (evidence.networkAckVerified !== true) return extFail('NETWORK_ACK_NOT_VERIFIED', record);
    next = 'NETWORK_SUBMITTED';
  } else if (event === 'DELIVERY_ACK') {
    if (evidence.ackVerified !== true) return extFail('ACK_NOT_VERIFIED', record);
    // Un ACK local/driver/NETWORK no es entrega remota. Solo vale el alcance DESTINATION
    // o una marca explícita de acuse remoto verificado.
    if (evidence.remoteAckVerified !== true && evidence.ackScope !== 'DESTINATION') return extFail('ACK_NOT_REMOTE', record);
    next = 'DESTINATION_RECEIVED';
  } else if (event === 'EXPIRE') {
    next = 'EXPIRED';
  } else if (event === 'FAIL') {
    next = 'FAILED';
  } else {
    return extFail(`UNSUPPORTED_EVENT_${event}`, record);
  }

  if (!EXTENDED_ACTIVE.has(record.state) || !EXTENDED_DELIVERY_STATES[next]) return extFail('INVALID_STATE', record);

  const updated = {
    ...record,
    state: next,
    updatedAt: now,
    appliedEventIds: eventId == null
      ? (record.appliedEventIds ?? [])
      : [...(record.appliedEventIds ?? []), eventId].slice(-MAX_APPLIED_EVENT_IDS),
    history: [...record.history, { at: now, event, from: record.state, to: next, reason: ev.reason, evidence: ev }],
  };
  return extOk(updated);
}

/** Ticks que la UI puede pintar para un estado extendido. Solo el destino confirmado es azul/doble. */
export function ticksForExtended(state) {
  const s = EXTENDED_DELIVERY_STATES[state];
  if (!s) throw new Error(`estado extendido desconocido: ${state}`);
  if (s.tick === 'TWO_BLUE') return { count: 2, color: 'blue', label: s.label };
  if (s.tick === 'ONE_GRAY') return { count: 1, color: 'gray', label: s.label };
  return { count: 0, color: 'none', label: s.label };
}

export function isExtendedTerminal(state) { return EXTENDED_TERMINAL.has(state); }

export function describeExtended(record) {
  if (!record || !EXTENDED_DELIVERY_STATES[record.state]) throw new TypeError('record extendido inválido');
  const s = EXTENDED_DELIVERY_STATES[record.state];
  return {
    messageId: record.messageId,
    state: record.state,
    label: s.label,
    tone: s.tone,
    ticks: ticksForExtended(record.state),
    terminal: EXTENDED_TERMINAL.has(record.state),
    canConfirmDelivery: record.state === 'DESTINATION_RECEIVED',
    note: record.state === 'DESTINATION_RECEIVED'
      ? 'Acuse remoto verificado del destinatario.'
      : record.state === 'NETWORK_SUBMITTED'
        ? 'Enviado aguas arriba; NO es entrega final.'
        : 'No es una entrega confirmada; la UI no debe mostrar dos ticks azules.',
  };
}

/**
 * Comprueba las invariantes del registro extendido. Devuelve `{ok, violations}`.
 * No lanza: un registro corrupto debe poder auditarse.
 */
export function checkExtendedInvariants(record) {
  const violations = [];
  const push = (code, at) => violations.push({ code, at });
  if (!record || typeof record !== 'object') return { ok: false, violations: [{ code: 'NOT_AN_OBJECT', at: null }] };
  if (!EXTENDED_DELIVERY_STATES[record.state]) push('UNKNOWN_STATE', null);
  if (!Array.isArray(record.history) || record.history.length === 0) {
    push('EMPTY_HISTORY', null);
    return { ok: false, violations };
  }
  const h = record.history;
  if (h[0].event !== 'CREATE' || h[0].to !== 'LOCAL') push('BAD_CREATE', 0);
  let prevAt = -Infinity;
  for (let i = 0; i < h.length; i++) {
    const e = h[i];
    if (!Number.isFinite(e?.at)) push('BAD_TIMESTAMP', i);
    else if (e.at < prevAt) push('TIME_REGRESSION', i);
    else prevAt = e.at;
    if (i > 0 && e.from !== h[i - 1].to) push('HISTORY_DISCONTINUITY', i);
  }
  if (h[h.length - 1].to !== record.state) push('LAST_EVENT_MISMATCH', h.length - 1);
  if (Number.isFinite(record.updatedAt) && h[h.length - 1].at !== record.updatedAt) push('UPDATED_AT_MISMATCH', h.length - 1);

  const hasVerified = (eventName) => h.some((e) => e.event === eventName && e.evidence);
  if (['CUSTODY', 'HOP_ACCEPTED', 'HOP_STORED', 'GATEWAY_RECEIVED', 'NETWORK_SUBMITTED'].includes(record.state)) {
    const custodyProof = h.some((e) => (e.event === 'CUSTODY_RECEIPT' || e.event === 'HOP_ACCEPTED') && e.evidence?.custodyVerified === true);
    if (!custodyProof) push('NO_CUSTODY_PROOF', h.length - 1);
  }
  if (['GATEWAY_RECEIVED', 'NETWORK_SUBMITTED'].includes(record.state)) {
    if (!hasVerified('GATEWAY_RECEIVED')) push('NO_GATEWAY_PROOF', h.length - 1);
  }
  if (record.state === 'NETWORK_SUBMITTED') {
    if (!hasVerified('NETWORK_SUBMITTED')) push('NO_NETWORK_SUBMIT_PROOF', h.length - 1);
  }
  if (record.state === 'DESTINATION_RECEIVED') {
    const ack = [...h].reverse().find((e) => e.event === 'DELIVERY_ACK');
    if (!ack || ack.evidence?.ackVerified !== true) push('NO_VERIFIED_ACK', h.length - 1);
    else if (ack.evidence?.remoteAckVerified !== true && ack.evidence?.ackScope !== 'DESTINATION') push('ACK_NOT_REMOTE', h.length - 1);
  }
  if (EXTENDED_TERMINAL.has(record.state) && h[h.length - 1].to !== record.state) push('TERMINAL_NOT_LAST', h.length - 1);
  return { ok: violations.length === 0, violations };
}
