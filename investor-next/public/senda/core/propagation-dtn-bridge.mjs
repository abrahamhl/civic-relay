// @ts-check
/**
 * SENDA · Puente de coherencia DTN ↔ cola de propagación (UF-03.1).
 *
 * Contrato único de persistencia:
 *   - `dtn-durable-store.mjs` es la AUTORIDAD de custodia del payload y de los fragmentos, y
 *     del recibo criptográfico final de entrega.
 *   - `propagation-durable-queue.mjs` es la AUTORIDAD de planificación: prioridad, checkpoints
 *     de nodo/protocolo, historial de segmentos y recibos de transporte.
 *   - El puente NO duplica el payload al encolar: guarda una referencia (`objectRef`) a la
 *     entrada DTN. El runtime hidrata el objeto desde DTN para planificar.
 *   - Un checkpoint posterior sí persiste el objeto derivado (representación transformada) como
 *     estado de ejecución, no como segunda custodia del payload original.
 *
 * Nada de esto declara replicación distribuida: DTN y cola son locales.
 */

import { validateInformationObject } from './information-object.mjs';

export const DTN_PROPAGATION_SCHEMA = 'senda.dtn-propagation/v1';
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v) => Number.isSafeInteger(v) && v > 0;

export function validateDtnPropagationEnvelope(envelope) {
  const errors = [];
  if (!isObj(envelope)) return { ok: false, errors: ['envelope debe ser objeto'] };
  if (envelope.schema !== DTN_PROPAGATION_SCHEMA) errors.push(`schema debe ser ${DTN_PROPAGATION_SCHEMA}`);
  if (!isStr(envelope.objectId)) errors.push('objectId requerido');
  if (!isObj(envelope.object)) errors.push('object requerido');
  else errors.push(...validateInformationObject(envelope.object).errors.map((e) => `object.${e}`));
  if (envelope.objectId !== envelope.object?.id) errors.push('objectId debe coincidir con object.id');
  return { ok: errors.length === 0, errors };
}

/**
 * Deposita el objeto en DTN (custodia) y devuelve una referencia. No lo entrega.
 * @param {{dtnStore:any, object:any, senderKid:string, recipientKid:string, seq:number,
 *          targetId?:string|null, nowSec:number, initialState?:string}} params
 */
export function stagePropagationObject({ dtnStore, object, senderKid, recipientKid, seq, targetId = null, nowSec, initialState = 'QUEUED' }) {
  if (!dtnStore || typeof dtnStore.stageBundle !== 'function') throw new TypeError('dtnStore con stageBundle requerido');
  const check = validateInformationObject(object);
  if (!check.ok) throw new Error(`stagePropagationObject: ${check.errors.join('; ')}`);
  if (!isStr(senderKid) || !isStr(recipientKid)) throw new Error('stagePropagationObject: senderKid/recipientKid requeridos');
  if (!Number.isSafeInteger(seq) || seq < 0) throw new Error('stagePropagationObject: seq entero >= 0 requerido');
  if (!isInt(nowSec)) throw new Error('stagePropagationObject: nowSec requerido');
  if (!Number.isSafeInteger(object.expiresAtMs) || object.expiresAtMs <= 0) throw new Error('stagePropagationObject: expiresAtMs requerido para DTN');
  const expiresAtSec = Math.ceil(object.expiresAtMs / 1000);
  const envelope = {
    schema: DTN_PROPAGATION_SCHEMA,
    objectId: object.id,
    targetId: targetId ?? object.destination?.id ?? null,
    object,
    stagedAtSec: nowSec,
  };
  const result = dtnStore.stageBundle({
    msgId: object.id,
    senderKid,
    recipientKid,
    seq,
    expiresAtSec,
    envelope,
    nowSec,
    initialState,
  });
  const ok = result?.status === 'STAGED' || result?.status === 'DUPLICATE_IDEMPOTENT';
  return {
    ok,
    status: result?.status ?? 'UNKNOWN',
    msgId: object.id,
    objectRef: { store: 'DTN_DURABLE', kind: dtnStore.kind ?? 'DTN', msgId: object.id },
    result,
  };
}

/** Hidrata un objeto desde DTN; valida sobre y objeto. */
export function hydratePropagationObject({ dtnStore, objectRef }) {
  if (!dtnStore || typeof dtnStore.getMessageRecord !== 'function') throw new TypeError('dtnStore con getMessageRecord requerido');
  const msgId = objectRef?.msgId;
  if (!isStr(msgId)) throw new Error('hydratePropagationObject: objectRef.msgId requerido');
  const record = dtnStore.getMessageRecord(msgId);
  if (!record) throw new Error(`hydratePropagationObject: mensaje ${msgId} no encontrado`);
  const envelope = record.envelope;
  const check = validateDtnPropagationEnvelope(envelope);
  if (!check.ok) throw new Error(`hydratePropagationObject: ${check.errors.join('; ')}`);
  return envelope.object;
}

/**
 * Coordinador que mantiene la separación de autoridad.
 * @param {{dtnStore:any, queue:any, now?:() => number}} params
 */
export function createDtnPropagationBridge({ dtnStore, queue, now = () => Date.now() } = /** @type {any} */ ({})) {
  if (!dtnStore || typeof dtnStore.stageBundle !== 'function') throw new TypeError('createDtnPropagationBridge: dtnStore requerido');
  if (!queue || typeof queue.enqueue !== 'function') throw new TypeError('createDtnPropagationBridge: queue requerido');
  const nowFn = typeof now === 'function' ? now : () => now;

  /** @param {any} object @param {{targetId?:string|null, originId?:string|null, senderKid:string, recipientKid:string, seq:number, nowSec?:number, initialState?:string}} [options] */
  function enqueue(object, {
    targetId = null, originId = null, senderKid, recipientKid, seq,
    nowSec = Math.floor(nowFn() / 1000), initialState = 'QUEUED',
  } = /** @type {any} */ ({})) {
    const staged = stagePropagationObject({ dtnStore, object, senderKid, recipientKid, seq, targetId, nowSec, initialState });
    if (!staged.ok) return { ok: false, status: staged.status, staged };
    const queued = queue.enqueue(object, {
      targetId: targetId ?? object.destination?.id ?? null,
      originId: originId ?? object.source?.id ?? null,
      objectRef: staged.objectRef,
      storePayload: false,
    });
    return { ok: true, status: queued.status, key: queued.key, objectRef: staged.objectRef, staged };
  }

  function hydrate(objectRef) {
    return hydratePropagationObject({ dtnStore, objectRef });
  }

  /**
   * Recupera custodia DTN sin entrada de cola (caída entre stageBundle y enqueue).
   * No inventa objetos: solo reencola sobres DTN válidos.
   */
  function recoverOrphans({ nowSec = Math.floor(nowFn() / 1000) } = {}) {
    if (typeof dtnStore.getPendingBundles !== 'function') return { recovered: [], count: 0, unsupported: true };
    const pending = dtnStore.getPendingBundles(nowSec) ?? [];
    const known = new Set(queue.list().map((i) => i.objectRef?.msgId).filter(Boolean));
    const recovered = [];
    for (const bundle of pending) {
      if (known.has(bundle.msgId)) continue;
      const envelope = bundle.envelope;
      const check = validateDtnPropagationEnvelope(envelope);
      if (!check.ok) { recovered.push({ msgId: bundle.msgId, status: 'INVALID_ENVELOPE', errors: check.errors }); continue; }
      const object = envelope.object;
      const targetId = envelope.targetId ?? object.destination?.id ?? null;
      if (!isStr(targetId)) { recovered.push({ msgId: bundle.msgId, status: 'MISSING_TARGET' }); continue; }
      const queued = queue.enqueue(object, {
        targetId,
        originId: object.source?.id ?? null,
        objectRef: { store: 'DTN_DURABLE', kind: dtnStore.kind ?? 'DTN', msgId: bundle.msgId },
        storePayload: false,
      });
      recovered.push({ msgId: bundle.msgId, status: queued.status, key: queued.key });
    }
    return { recovered, count: recovered.length };
  }

  /**
   * Transición final: DTN exige un recibo criptográfico verificado; la cola solo guarda una
   * referencia a esa autoridad y se marca DELIVERED después de que DTN lo acepte.
   */
  function recordFinalDelivery({ key, msgId, verifiedReceipt, nowSec = Math.floor(nowFn() / 1000) }) {
    if (typeof dtnStore.markDeliveredWithReceipt !== 'function') throw new TypeError('dtnStore.markDeliveredWithReceipt requerido');
    const dtn = dtnStore.markDeliveredWithReceipt(msgId, verifiedReceipt, nowSec);
    if (!dtn?.ok) return { ok: false, reason: 'DTN_DELIVERY_REJECTED', dtn };
    const record = typeof dtnStore.getMessageRecord === 'function' ? dtnStore.getMessageRecord(msgId) : null;
    const queueReceipt = {
      id: `dtn:${msgId}:${String(verifiedReceipt?.sigB64 ?? '').slice(0, 12) || 'receipt'}`,
      delivered: true,
      status: 'DELIVERED',
      objectId: record?.envelope?.objectId ?? msgId,
      at: nowSec * 1000,
      authority: 'DTN_VERIFIED_RECEIPT',
      dtnReceipt: verifiedReceipt,
    };
    queue.markDelivered(key, queueReceipt, nowSec * 1000);
    return { ok: true, dtn, queueReceipt };
  }

  /**
   * Recibe un objeto desde DTN (mensaje ya en custodia) y lo encola si aún no está.
   */
  function enqueueFromDtn(msgId, { targetId = null, originId = null } = {}) {
    const object = hydratePropagationObject({ dtnStore, objectRef: { store: 'DTN_DURABLE', kind: dtnStore.kind, msgId } });
    const dest = targetId ?? object.destination?.id ?? null;
    if (!isStr(dest)) return { ok: false, status: 'MISSING_TARGET' };
    const queued = queue.enqueue(object, {
      targetId: dest,
      originId: originId ?? object.source?.id ?? null,
      objectRef: { store: 'DTN_DURABLE', kind: dtnStore.kind ?? 'DTN', msgId },
      storePayload: false,
    });
    return { ok: true, status: queued.status, key: queued.key };
  }

  return Object.freeze({
    schema: DTN_PROPAGATION_SCHEMA,
    ownership: Object.freeze({
      payloadAndShards: 'dtn-durable-store',
      schedulingAndSegments: 'propagation-durable-queue',
      finalCryptographicReceipt: 'dtn-durable-store',
    }),
    enqueue,
    enqueueFromDtn,
    hydrate,
    recoverOrphans,
    recordFinalDelivery,
  });
}
