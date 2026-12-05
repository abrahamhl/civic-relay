// @ts-check
/**
 * SENDA · Contrato canónico de recibo de entrega (senda.delivery-receipt/v2).
 *
 * Un cuerpo HTTP `{ok:true, delivered:true}` NO es un recibo. Un PUBACK de MQTT NO es una
 * entrega al extremo. Para confirmar entrega hace falta un recibo con:
 *   receiptId · objectId · endpoint (identidad del destino) · status · deliveredAtMs ·
 *   adapter/transport · executionScope · evidenceProvenance · transfer result.
 *
 * El adaptador construye el recibo canónico combinando lo que declara el extremo remoto
 * (id, objeto, estado, instante, endpoint, transferencia) con su propio contexto local
 * (adaptador, transporte, ámbito). Si falta un campo obligatorio o no coincide el objeto,
 * el recibo se rechaza y NO hay entrega.
 */

import { EVIDENCE_PROVENANCE } from './evidence-model.mjs';

export const DELIVERY_RECEIPT_SCHEMA = 'senda.delivery-receipt/v2';
export const DELIVERY_STATUSES = Object.freeze(['DELIVERED', 'ACCEPTED', 'QUEUED', 'DEFERRED', 'REJECTED', 'FAILED', 'EXPIRED']);
export const DELIVERY_STATUS_SET = new Set(DELIVERY_STATUSES);
export const DELIVERED_STATUS = 'DELIVERED';
const HEX64 = /^[a-f0-9]{64}$/;
const PROVENANCE_SET = new Set(Object.values(EVIDENCE_PROVENANCE));
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isInt = (v) => Number.isSafeInteger(v) && v > 0;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

function endpointIdentity(endpoint) {
  if (!isObj(endpoint)) return null;
  const id = isStr(endpoint.id) ? endpoint.id : null;
  const address = isStr(endpoint.address) ? endpoint.address : null;
  const kind = isStr(endpoint.kind) ? endpoint.kind : null;
  if (!id && !address) return null;
  return Object.freeze({ id, address, kind });
}

/** Valida un recibo canónico ya construido. */
export function validateDeliveryReceipt(receipt, context = {}) {
  const errors = [];
  const now = Number.isSafeInteger(context.now) ? context.now : Date.now();
  if (!isObj(receipt)) return { ok: false, errors: ['recibo debe ser objeto'] };
  if (receipt.schema !== DELIVERY_RECEIPT_SCHEMA) errors.push(`schema debe ser ${DELIVERY_RECEIPT_SCHEMA}`);
  if (!isStr(receipt.receiptId)) errors.push('receiptId requerido');
  if (!HEX64.test(String(receipt.objectId))) errors.push('objectId debe ser BLAKE2b/SHA-256 hexadecimal');
  if (context.objectId !== undefined && receipt.objectId !== context.objectId) errors.push('objectId no coincide con el objeto');
  if (!endpointIdentity(receipt.endpoint)) errors.push('endpoint con id o address requerido');
  if (!DELIVERY_STATUS_SET.has(receipt.status)) errors.push('status de entrega inválido');
  if (typeof receipt.delivered !== 'boolean') errors.push('delivered debe ser booleano');
  if (receipt.delivered !== (receipt.status === DELIVERED_STATUS)) errors.push('delivered debe corresponder a status DELIVERED');
  if (!isInt(receipt.deliveredAtMs)) errors.push('deliveredAtMs inválido');
  else if (receipt.deliveredAtMs > now + CLOCK_SKEW_MS) errors.push('deliveredAtMs en el futuro');
  if (context.notBeforeMs !== undefined && isInt(receipt.deliveredAtMs) && receipt.deliveredAtMs < context.notBeforeMs - CLOCK_SKEW_MS) {
    errors.push('deliveredAtMs anterior al objeto');
  }
  if (!isObj(receipt.adapter) || !isStr(receipt.adapter.id) || !isStr(receipt.adapter.transportType)) errors.push('adapter.id y adapter.transportType requeridos');
  if (!isStr(receipt.executionScope)) errors.push('executionScope requerido');
  if (!isStr(receipt.networkScope)) errors.push('networkScope requerido');
  if (!PROVENANCE_SET.has(receipt.evidenceProvenance)) errors.push('evidenceProvenance inválida');
  if (!isObj(receipt.transfer) || typeof receipt.transfer.ok !== 'boolean' || typeof receipt.transfer.verified !== 'boolean') {
    errors.push('transfer {ok, verified} requerido');
  }
  if (receipt.status === DELIVERED_STATUS && receipt.transfer?.verified !== true) errors.push('DELIVERED exige transfer.verified===true');
  return { ok: errors.length === 0, errors };
}

export function deliveryReceiptId({ objectId, adapterId, status, deliveredAtMs, endpoint }) {
  const endpointKey = endpoint?.id ?? endpoint?.address ?? 'unknown';
  return `${adapterId ?? 'adapter'}:${String(objectId).slice(0, 16)}:${status}:${deliveredAtMs}:${endpointKey}`;
}

/** Construye y congela un recibo canónico. Lanza si no es válido. */
export function createCanonicalDeliveryReceipt(input) {
  const endpoint = endpointIdentity(input.endpoint);
  const receipt = Object.freeze({
    schema: DELIVERY_RECEIPT_SCHEMA,
    receiptId: input.receiptId ?? deliveryReceiptId(input),
    objectId: input.objectId,
    endpoint: endpoint ?? input.endpoint,
    status: input.status,
    delivered: input.status === DELIVERED_STATUS,
    deliveredAtMs: input.deliveredAtMs,
    adapter: Object.freeze({ id: input.adapter?.id, transportType: input.adapter?.transportType }),
    executionScope: input.executionScope,
    networkScope: input.networkScope,
    evidenceProvenance: input.evidenceProvenance,
    transfer: Object.freeze({
      ok: input.transfer?.ok === true,
      verified: input.transfer?.verified === true,
      bytesSent: Number.isSafeInteger(input.transfer?.bytesSent) ? input.transfer.bytesSent : null,
    }),
    remoteReceipt: input.remoteReceipt ?? null,
  });
  const check = validateDeliveryReceipt(receipt, { objectId: input.objectId, now: input.now });
  if (!check.ok) throw new Error(`createCanonicalDeliveryReceipt: ${check.errors.join('; ')}`);
  return receipt;
}

/**
 * Extrae y valida un recibo declarado por el extremo remoto. El cuerpo crudo no cuenta.
 * El adaptador aporta su contexto local (adapter/transport/scope).
 */
export function receiptFromRemote(remoteInput, context) {
  const expectedObjectId = context?.objectId;
  const now = Number.isSafeInteger(context?.now) ? context.now : Date.now();
  const remote = isObj(remoteInput?.receipt) ? remoteInput.receipt
    : isObj(remoteInput) && remoteInput.schema === DELIVERY_RECEIPT_SCHEMA ? remoteInput
      : null;
  if (!remote || Object.keys(remote).length === 0) {
    return { ok: false, reason: 'RECEIPT_REQUIRED', receipt: null };
  }
  const receiptId = isStr(remote.receiptId) ? remote.receiptId : null;
  if (!receiptId) return { ok: false, reason: 'RECEIPT_ID_REQUIRED', receipt: null };
  if (!HEX64.test(String(remote.objectId))) return { ok: false, reason: 'RECEIPT_OBJECT_ID_INVALID', receipt: null };
  if (expectedObjectId !== undefined && remote.objectId !== expectedObjectId) {
    return { ok: false, reason: 'RECEIPT_OBJECT_MISMATCH', receipt: null };
  }
  if (!DELIVERY_STATUS_SET.has(remote.status)) return { ok: false, reason: 'RECEIPT_STATUS_INVALID', receipt: null };
  const endpoint = endpointIdentity(remote.endpoint ?? remote.destination ?? context?.endpointFallback);
  if (!endpoint) return { ok: false, reason: 'RECEIPT_ENDPOINT_REQUIRED', receipt: null };
  const deliveredAtMs = remote.deliveredAtMs ?? remote.atMs ?? remote.at;
  if (!isInt(deliveredAtMs)) return { ok: false, reason: 'RECEIPT_TIMESTAMP_REQUIRED', receipt: null };
  const transferInput = isObj(remote.transfer)
    ? remote.transfer
    : { ok: remote.ok === true, verified: remote.transferVerified === true };
  if (remote.status === DELIVERED_STATUS && transferInput.verified !== true) {
    return { ok: false, reason: 'TRANSFER_NOT_VERIFIED', receipt: null };
  }
  try {
    const receipt = createCanonicalDeliveryReceipt({
      receiptId,
      objectId: remote.objectId,
      endpoint,
      status: remote.status,
      deliveredAtMs,
      adapter: { id: context?.adapterId ?? 'remote', transportType: context?.transportType ?? 'UNKNOWN' },
      executionScope: context?.executionScope ?? 'REMOTE',
      networkScope: context?.networkScope ?? 'EXTERNAL_NETWORK',
      evidenceProvenance: remote.evidenceProvenance ?? (remote.status === DELIVERED_STATUS ? EVIDENCE_PROVENANCE.VERIFIED_TRANSFER : EVIDENCE_PROVENANCE.ACTIVE_PROBE),
      transfer: { ok: transferInput.ok !== false, verified: transferInput.verified === true, bytesSent: context?.bytesSent },
      remoteReceipt: remote,
      now,
    });
    return { ok: true, receipt };
  } catch (error) {
    return { ok: false, reason: `RECEIPT_INVALID:${String(error?.message ?? error)}`, receipt: null };
  }
}

/** Recibo para un handoff de software en proceso. No es una entrega remota. */
export function createInProcessReceipt({ objectId, link, adapterId = 'memory', status = DELIVERED_STATUS, now = Date.now() }) {
  return createCanonicalDeliveryReceipt({
    objectId,
    endpoint: { id: link?.toNodeId ?? 'in-process-target', kind: 'IN_PROCESS' },
    status,
    deliveredAtMs: now,
    adapter: { id: adapterId, transportType: link?.transportType ?? 'IN_PROCESS' },
    executionScope: 'IN_PROCESS_HANDOFF',
    networkScope: 'IN_PROCESS',
    evidenceProvenance: status === DELIVERED_STATUS ? EVIDENCE_PROVENANCE.VERIFIED_TRANSFER : EVIDENCE_PROVENANCE.ACTIVE_PROBE,
    transfer: { ok: true, verified: status === DELIVERED_STATUS },
    now,
  });
}

/** Un recibo canónico solo confirma entrega si es DELIVERED, verificado y del objeto correcto. @param {any} receipt @param {{objectId?:string|null, now?:number}} [context] */
export function isDeliveredReceipt(receipt, { objectId, now = Date.now() } = {}) {
  const check = validateDeliveryReceipt(receipt, { objectId, now });
  return check.ok && receipt.status === DELIVERED_STATUS && receipt.delivered === true;
}
