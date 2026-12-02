// Recibo de entrega firmado por el receptor (senda-delivery-receipt/v1).
//
// Semántica (auditoría P1-2, continuación): un mensaje solo pasa a ACKNOWLEDGED cuando el
// emisor tiene en la mano un recibo que
//   1. nombra el id exacto del sobre (SHA-256 del cuerpo firmado),
//   2. está firmado con Ed25519 por la clave del par fijada al emparejar (no por cualquiera),
//   3. no está fechado en el futuro más allá del margen de reloj.
// El receptor solo emite el recibo después de verificar el sobre con la clave del emisor:
// un recibo nunca certifica bytes alterados ni de un remitente suplantado.
//
// Qué NO dice un recibo: que la persona lo haya leído ni que el contenido sea cierto. Solo que
// el dispositivo del par recibió y verificó ese sobre. Tampoco prueba nada sobre el transporte
// usado (BLE, QR, sonido, relé): eso no está validado en campo.

import { canonicalBytes } from './canonical.mjs';
import { importSigningPublicKey, sha256Hex, signBytes, verifyBytes } from './crypto.mjs';
import { envelopeId, verifyEnvelope } from './envelope.mjs';

export const RECEIPT_SCHEMA = 'senda-delivery-receipt/v1';
const DEFAULT_MAX_SKEW_MS = 5 * 60 * 1000;
const HEX64 = /^[0-9a-f]{64}$/;

function receiptBody(r) {
  return { schema: r.schema, envelopeId: r.envelopeId, receiver: r.receiver, receivedAt: r.receivedAt };
}

/**
 * El receptor firma el acuse. Exige la clave pública del emisor para verificar antes de firmar.
 * @param {{envelope:any, senderPublicKeyRaw:Uint8Array, receiver:{privateKey:CryptoKey, fingerprint:string}, now?:Date}} p
 */
export async function createReceipt({ envelope, senderPublicKeyRaw, receiver, now = new Date() }) {
  if (!senderPublicKeyRaw) throw new TypeError('senderPublicKeyRaw is required');
  if (!receiver?.privateKey || !HEX64.test(receiver?.fingerprint ?? '')) throw new TypeError('receiver identity is required');
  const publicKey = await importSigningPublicKey(senderPublicKeyRaw);
  const check = await verifyEnvelope(envelope, { publicKey, publicKeyRaw: senderPublicKeyRaw, now });
  if (!check.ok) throw new Error(`ENVELOPE_NOT_VERIFIED:${check.reasons.join(',')}`);

  const body = {
    schema: RECEIPT_SCHEMA,
    envelopeId: await envelopeId(envelope),
    receiver: receiver.fingerprint,
    receivedAt: now.toISOString(),
  };
  const signature = await signBytes(receiver.privateKey, canonicalBytes(body));
  return { ...body, sigAlg: 'Ed25519', canonicalization: 'SJSON-1', signature };
}

/**
 * Verifica un recibo contra el id del sobre y la clave del par fijada al emparejar.
 * @returns {Promise<{ok:boolean, reasons:string[]}>}
 */
export async function verifyReceipt(receipt, { envelopeId: expectedId, peerPublicKeyRaw, now = new Date(), maxSkewMs = DEFAULT_MAX_SKEW_MS } = {}) {
  const reasons = [];
  if (!receipt || typeof receipt !== 'object') return { ok: false, reasons: ['MALFORMED'] };
  if (receipt.schema !== RECEIPT_SCHEMA) reasons.push('SCHEMA_INVALID');
  if (receipt.sigAlg !== 'Ed25519' || receipt.canonicalization !== 'SJSON-1') reasons.push('ALG_INVALID');
  if (!HEX64.test(receipt.envelopeId ?? '') || !HEX64.test(receipt.receiver ?? '')) reasons.push('FIELD_INVALID');
  if (typeof receipt.signature !== 'string' || !receipt.signature) reasons.push('FIELD_INVALID:signature');
  const receivedMs = Date.parse(receipt.receivedAt);
  if (!Number.isFinite(receivedMs)) reasons.push('FIELD_INVALID:receivedAt');
  if (reasons.length) return { ok: false, reasons };

  if (receipt.envelopeId !== expectedId) return { ok: false, reasons: ['ENVELOPE_ID_MISMATCH'] };
  if (!peerPublicKeyRaw) return { ok: false, reasons: ['NO_PINNED_PEER_KEY'] };
  if ((await sha256Hex(peerPublicKeyRaw)) !== receipt.receiver) reasons.push('RECEIVER_NOT_PINNED_PEER');
  if (receivedMs > now.getTime() + maxSkewMs) reasons.push('RECEIVED_IN_FUTURE');

  let sigOk = false;
  try {
    sigOk = await verifyBytes(await importSigningPublicKey(peerPublicKeyRaw), receipt.signature, canonicalBytes(receiptBody(receipt)));
  } catch {
    sigOk = false;
  }
  if (!sigOk) reasons.push('SIGNATURE_INVALID');
  return { ok: reasons.length === 0, reasons };
}

/** Verificador listo para `createOutbox({ verifyReceipt })`: async, devuelve true solo si todo pasa. */
export function createReceiptVerifier({ peerPublicKeyRaw, now = () => new Date(), maxSkewMs = DEFAULT_MAX_SKEW_MS }) {
  if (!peerPublicKeyRaw) throw new TypeError('peerPublicKeyRaw is required (clave fijada al emparejar)');
  return async (id, receipt) => (await verifyReceipt(receipt, { envelopeId: id, peerPublicKeyRaw, now: now(), maxSkewMs })).ok === true;
}
