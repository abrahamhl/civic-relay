// @ts-check
/**
 * SENDA · Recibo de custodia firmado y verificable sin red.
 *
 * Un móvil limpio puede entregar un sobre a un vecino, una mula o un Punto SENDA. El receptor de
 * la custodia firma un recibo que dice: «yo, portador X, acepté el mensaje M en el instante T,
 * con vínculo al emisor E y al destinatario D». Eso NO es una prueba de entrega final; es una
 * prueba de CUSTODIA. La entrega final se confirma con el acuse cifrado del destinatario.
 *
 * Propiedades:
 *  - Firma ECDSA P-256 sobre una serialización canónica (sin ambigüedad de claves/orden).
 *  - Une el recibo al mensaje, al emisor, al destinatario, al portador y al salto.
 *  - Caducidad y límite de saltos.
 *  - Verificación con la tarjeta de contacto esperada (fail-closed); sin tarjeta, se declara
 *    `UNPINNED_CARRIER` y no se presenta como identidad verificada.
 *
 * LÍMITE HONESTO: una firma prueba quién firmó, no que el portador no haya perdido el sobre
 * después. Para la entrega final hace falta el acuse del destinatario. No hay garantía de entrega
 * sin un contacto físico o un enlace; la custodia sí se puede demostrar.
 */
import { fingerprint, generateIdentity } from './envelope.mjs';
import { b64, unb64 } from './b64.mjs';

const enc = new TextEncoder();
const KIND = 'SENDA_CUSTODY_RECEIPT';
const VERSION = 1;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

const nonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;
const isInt = (v) => Number.isSafeInteger(v);

/** Serialización canónica: un array fijo, sin objetos con orden ambiguo. */
export function canonicalCustody(p) {
  return JSON.stringify([
    p.v, p.kind, p.messageId, p.senderFingerprint, p.recipientFingerprint,
    p.carrierFingerprint, p.carrierSignFingerprint, p.acceptedAt, p.expiresAt, p.hop, p.planId ?? null,
  ]);
}

function validatePayload(p) {
  if (!p || typeof p !== 'object') return 'PAYLOAD_MISSING';
  if (p.v !== VERSION || p.kind !== KIND) return 'BAD_KIND';
  if (!nonEmpty(p.messageId) || p.messageId.length > 128) return 'BAD_MESSAGE_ID';
  if (!nonEmpty(p.senderFingerprint) || !nonEmpty(p.recipientFingerprint)) return 'BAD_PARTIES';
  if (!nonEmpty(p.carrierFingerprint) || !nonEmpty(p.carrierSignFingerprint)) return 'BAD_CARRIER';
  if (!isInt(p.acceptedAt) || !isInt(p.expiresAt) || p.expiresAt <= p.acceptedAt) return 'BAD_TIME';
  if (!isInt(p.hop) || p.hop < 1) return 'BAD_HOP';
  if (p.planId !== null && p.planId !== undefined && !nonEmpty(p.planId)) return 'BAD_PLAN';
  return null;
}

/**
 * Emite un recibo de custodia firmado por el portador.
 * @param {{carrier:object, messageId:string, senderFingerprint:string, recipientFingerprint:string, acceptedAt?:number, expiresAt?:number, hop?:number, planId?:string|null}} p
 */
export async function issueCustodyReceipt({
  carrier, messageId, senderFingerprint, recipientFingerprint,
  acceptedAt = Date.now(), expiresAt = acceptedAt + 7 * 86400_000, hop = 1, planId = null,
}) {
  if (!carrier?.sign?.privateKey || !carrier?.publicIdentity) throw new TypeError('carrier debe ser una identidad con clave de firma');
  if (!nonEmpty(messageId) || messageId.length > 128) throw new TypeError('messageId requerido');
  if (!nonEmpty(senderFingerprint) || !nonEmpty(recipientFingerprint)) throw new TypeError('senderFingerprint y recipientFingerprint requeridos');
  if (!isInt(acceptedAt) || !isInt(expiresAt) || expiresAt <= acceptedAt) throw new RangeError('acceptedAt/expiresAt inválidos');
  if (!isInt(hop) || hop < 1) throw new RangeError('hop debe ser entero ≥ 1');
  const carrierFingerprint = carrier.publicIdentity.fingerprint;
  const carrierSignFingerprint = await fingerprint(carrier.publicIdentity.signPub);
  const payload = { v: VERSION, kind: KIND, messageId, senderFingerprint, recipientFingerprint, carrierFingerprint, carrierSignFingerprint, acceptedAt, expiresAt, hop, planId: planId ?? null };
  const bad = validatePayload(payload);
  if (bad) throw new Error(bad);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, carrier.sign.privateKey, enc.encode(canonicalCustody(payload)));
  return {
    v: VERSION,
    kind: KIND,
    payload,
    sig: b64(new Uint8Array(sig)),
    carrier: {
      fingerprint: carrier.publicIdentity.fingerprint,
      signPub: carrier.publicIdentity.signPub,
      boxPub: carrier.publicIdentity.boxPub,
    },
  };
}

function sameKey(a, b) {
  return !!a && !!b && a.kty === b.kty && a.crv === b.crv && a.x === b.x && a.y === b.y;
}

/**
 * Verifica un recibo. `requirePinned` (por defecto true) exige la tarjeta de contacto esperada;
 * sin ella devuelve UNPINNED_CARRIER y no se presenta como identidad verificada.
 * @param {{receipt:object, now?:number, expectedCarrier?:object|null, expectedMessageId?:string|null, maxHop?:number, requirePinned?:boolean}} p
 */
export async function verifyCustodyReceipt({
  receipt, now = Date.now(), expectedCarrier = null, expectedMessageId = null, maxHop = 64, requirePinned = true,
}) {
  const p = receipt?.payload;
  const bad = validatePayload(p);
  if (bad) return { ok: false, reason: bad, binding: 'NONE' };
  if (!receipt?.carrier?.signPub || !receipt?.carrier?.boxPub || !nonEmpty(receipt?.sig)) return { ok: false, reason: 'RECEIPT_SHAPE', binding: 'NONE' };
  if (!isInt(maxHop) || maxHop < 1) return { ok: false, reason: 'BAD_MAX_HOP', binding: 'NONE' };
  if (p.hop > maxHop) return { ok: false, reason: 'HOP_LIMIT', binding: 'NONE' };
  if (now > p.expiresAt) return { ok: false, reason: 'EXPIRED', binding: 'NONE' };
  if (now + CLOCK_SKEW_MS < p.acceptedAt) return { ok: false, reason: 'ACCEPTED_IN_FUTURE', binding: 'NONE' };
  if (expectedMessageId && p.messageId !== expectedMessageId) return { ok: false, reason: 'MESSAGE_MISMATCH', binding: 'NONE' };

  const carrierBoxFp = await fingerprint(receipt.carrier.boxPub);
  const carrierSignFp = await fingerprint(receipt.carrier.signPub);
  if (carrierBoxFp !== p.carrierFingerprint || carrierSignFp !== p.carrierSignFingerprint) return { ok: false, reason: 'CARRIER_FINGERPRINT_MISMATCH', binding: 'NONE' };
  if (receipt.carrier.fingerprint !== p.carrierFingerprint) return { ok: false, reason: 'CARRIER_FIELD_MISMATCH', binding: 'NONE' };

  const exp = expectedCarrier?.publicIdentity ?? expectedCarrier;
  if (exp) {
    if (exp.fingerprint !== p.carrierFingerprint) return { ok: false, reason: 'CARRIER_NOT_PINNED', binding: 'NONE' };
    if (!sameKey(exp.signPub, receipt.carrier.signPub)) return { ok: false, reason: 'CARRIER_SIGN_KEY_MISMATCH', binding: 'NONE' };
  } else if (requirePinned) {
    return { ok: false, reason: 'UNPINNED_CARRIER', binding: 'UNPINNED' };
  }

  const key = await crypto.subtle.importKey('jwk', { ...receipt.carrier.signPub, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64(receipt.sig), enc.encode(canonicalCustody(p)));
  if (!ok) return { ok: false, reason: 'BAD_SIGNATURE', binding: exp ? 'PINNED' : 'UNPINNED' };
  return { ok: true, reason: null, binding: exp ? 'PINNED' : 'UNPINNED', payload: p };
}

/**
 * Verifica una cadena de custodia: mismo mensaje, mismas partes, saltos crecientes y cada
 * portador contra su tarjeta esperada. No sustituye al acuse final del destinatario.
 * @param {{receipts:object[], contactsById:Map<string,object>|Record<string,object>, senderFingerprint:string, recipientFingerprint:string, now?:number}} p
 */
export async function verifyCustodyChain({ receipts, contactsById, senderFingerprint, recipientFingerprint, now = Date.now() }) {
  if (!Array.isArray(receipts) || receipts.length === 0) return { ok: false, reason: 'EMPTY_CHAIN', results: [] };
  const results = [];
  let prevHop = 0, prevAt = -Infinity, messageId = null;
  for (const [i, receipt] of receipts.entries()) {
    const p = receipt?.payload;
    const expectedCarrier = contactsById instanceof Map ? contactsById.get(p?.carrierFingerprint) : contactsById?.[p?.carrierFingerprint];
    const v = await verifyCustodyReceipt({ receipt, now, expectedCarrier, maxHop: 64, requirePinned: true });
    results.push(v);
    if (!v.ok) return { ok: false, reason: `HOP_${i + 1}_${v.reason}`, results };
    if (messageId === null) messageId = p.messageId;
    else if (p.messageId !== messageId) return { ok: false, reason: 'MESSAGE_CHANGED', results };
    if (p.senderFingerprint !== senderFingerprint || p.recipientFingerprint !== recipientFingerprint) return { ok: false, reason: 'PARTIES_CHANGED', results };
    if (p.hop !== prevHop + 1) return { ok: false, reason: 'HOP_GAP', results };
    if (p.acceptedAt < prevAt) return { ok: false, reason: 'TIME_REVERSED', results };
    prevHop = p.hop; prevAt = p.acceptedAt;
  }
  return { ok: true, reason: null, messageId, hops: prevHop, results };
}

export { generateIdentity };
