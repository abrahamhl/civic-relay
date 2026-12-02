// @ts-check
/**
 * SENDA · B03 — SVBE: sobre verificable de transporte, con validador fail-closed.
 *
 * Esto NO sustituye al sobre cifrado v2 de `envelope.mjs`. Es un marco de bytes compacto
 * y determinista para transportar la CABECERA mínima y una carga ya cifrada por canales
 * de mensaje corto (SMS, LoRa, acústico, QR). No añade criptografía nueva: no firma ni
 * cifra; solo serializa, delimita y valida.
 *
 * Formato (big-endian), 54 bytes de cabecera + carga + CRC-32:
 *   [0..3]   magic "SVB1"
 *   [4]      versión (1)
 *   [5]      flags (bit0 cifrado, bit1 requiere ACK)
 *   [6]      kind (índice de KINDS de envelope.mjs)
 *   [7]      prioridad (0..9)
 *   [8..11]  TTL en segundos (u32)
 *   [12..17] createdAt en ms (u48; seguro en JS)
 *   [18..33] id de mensaje (16 B, base64url sin relleno)
 *   [34..49] destinatario (16 B, base64url sin relleno)
 *   [50..53] longitud de carga (u32)
 *   [54..]   carga (bytes)
 *   [-4..]   CRC-32 de cabecera+carga
 *
 * LÍMITES HONESTOS: el CRC detecta corrupción accidental, no un adversario. La
 * autenticidad sigue dependiendo del sobre v2 (firma ECDSA + AES-GCM). Validar SVBE no
 * prueba que el mensaje sea real ni que el destino lo haya recibido.
 */
import { KINDS, MAX_ENVELOPE_BYTES, MAX_TTL_S, validateEnvelopeShape } from './envelope.mjs';
import { b64, unb64 } from './b64.mjs';

export const SVBE_MAGIC = 'SVB1';
export const SVBE_VERSION = 1;
export const SVBE_HEADER_BYTES = 54;
export const SVBE_MAX_PAYLOAD_BYTES = MAX_ENVELOPE_BYTES;
export const SVBE_MAX_TOTAL_BYTES = SVBE_HEADER_BYTES + SVBE_MAX_PAYLOAD_BYTES + 4;
export const SVBE_FLAGS = Object.freeze({ ENCRYPTED: 0x01, ACK_REQUIRED: 0x02 });
const MAX_PRIORITY = 9;
const MAX_U48 = 2 ** 48 - 1;
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

const fail = (reason) => ({ ok: false, reason });
const ok = (value, extra = {}) => ({ ok: true, value, ...extra });

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const u32be = (v) => [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
const readU32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;

function isB64Url16(v) {
  if (typeof v !== 'string' || v.length === 0 || !/^[A-Za-z0-9_-]+$/.test(v)) return false;
  try { const x = unb64(v); return b64(x) === v && x.length === 16; } catch { return false; }
}

function normalizePayload(payload) {
  if (payload == null) return null;
  if (payload instanceof Uint8Array) return payload;
  if (payload instanceof ArrayBuffer) return new Uint8Array(payload);
  if (typeof payload === 'string') { try { return unb64(payload); } catch { return 'BAD_BASE64'; } }
  return 'BAD_PAYLOAD_TYPE';
}

/**
 * Valida la forma de un objeto SVBE (sin codificar). No lanza.
 * @param {object} obj
 * @param {{now?:number, maxPayloadBytes?:number, maxTtlS?:number}} [opts]
 */
export function validateSvbe(obj, { now = Date.now(), maxPayloadBytes = SVBE_MAX_PAYLOAD_BYTES, maxTtlS = MAX_TTL_S } = {}) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return fail('MALFORMED_SVBE');
  if (obj.version !== SVBE_VERSION) return fail('BAD_VERSION');
  if (!KINDS.includes(obj.kind)) return fail('BAD_KIND');
  if (!Number.isSafeInteger(obj.priority) || obj.priority < 0 || obj.priority > MAX_PRIORITY) return fail('BAD_PRIORITY');
  if (!Number.isSafeInteger(obj.ttlS) || obj.ttlS < 0 || obj.ttlS > maxTtlS) return fail('TTL_TOO_LONG');
  if (!Number.isSafeInteger(obj.createdAt) || obj.createdAt < 0 || obj.createdAt > MAX_U48) return fail('BAD_CREATED_AT');
  if (Number.isFinite(now) && obj.createdAt - now > MAX_CLOCK_SKEW_MS) return fail('CREATED_IN_FUTURE');
  if (!isB64Url16(obj.messageId)) return fail('BAD_MESSAGE_ID');
  if (!isB64Url16(obj.recipient)) return fail('BAD_RECIPIENT');
  const flags = obj.flags ?? 0;
  if (!Number.isSafeInteger(flags) || flags < 0 || flags > 0xff) return fail('BAD_FLAGS');
  const payload = normalizePayload(obj.payload);
  if (payload === 'BAD_BASE64' || payload === 'BAD_PAYLOAD_TYPE') return fail(payload);
  const n = payload ? payload.length : 0;
  if (n > maxPayloadBytes) return fail('PAYLOAD_TOO_LARGE');
  return { ok: true, payloadBytes: n };
}

/**
 * Codifica un objeto SVBE a bytes. Lanza `Error` con código si la forma es inválida
 * (el llamador de escritura debe fallar ruidosamente; el de lectura usa decode).
 */
export function encodeSvbe(obj, opts = {}) {
  const v = validateSvbe(obj, opts);
  if (!v.ok) throw new Error(v.reason);
  const normalized = normalizePayload(obj.payload);
  if (normalized === 'BAD_BASE64' || normalized === 'BAD_PAYLOAD_TYPE') throw new Error(normalized);
  const payload = normalized ?? new Uint8Array(0);
  const out = new Uint8Array(SVBE_HEADER_BYTES + payload.length + 4);
  const write = (s) => { for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff; };
  write(SVBE_MAGIC);
  out[4] = SVBE_VERSION;
  out[5] = obj.flags ?? 0;
  out[6] = KINDS.indexOf(obj.kind);
  out[7] = obj.priority;
  out.set(u32be(obj.ttlS), 8);
  out[12] = Math.floor(obj.createdAt / 2 ** 40) & 0xff;
  out[13] = Math.floor(obj.createdAt / 2 ** 32) & 0xff;
  out.set(u32be(obj.createdAt >>> 0), 14);
  out.set(unb64(obj.messageId), 18);
  out.set(unb64(obj.recipient), 34);
  out.set(u32be(payload.length), 50);
  out.set(payload, SVBE_HEADER_BYTES);
  out.set(u32be(crc32(out.subarray(0, SVBE_HEADER_BYTES + payload.length))), out.length - 4);
  return out;
}

/**
 * Decodifica bytes SVBE. Nunca lanza ante bytes arbitrarios.
 * @param {Uint8Array|ArrayBuffer} input
 */
export function decodeSvbe(input) {
  try {
    const b = input instanceof Uint8Array ? input : input instanceof ArrayBuffer ? new Uint8Array(input) : null;
    if (!b) return fail('BAD_INPUT_TYPE');
    if (b.length < SVBE_HEADER_BYTES + 4) return fail('TRUNCATED');
    if (b.length > SVBE_MAX_TOTAL_BYTES) return fail('TOO_LARGE');
    if (String.fromCharCode(b[0], b[1], b[2], b[3]) !== SVBE_MAGIC) return fail('BAD_MAGIC');
    if (b[4] !== SVBE_VERSION) return fail('BAD_VERSION');
    const payloadLen = readU32(b, 50);
    if (payloadLen > SVBE_MAX_PAYLOAD_BYTES) return fail('PAYLOAD_TOO_LARGE');
    if (b.length !== SVBE_HEADER_BYTES + payloadLen + 4) return fail('BAD_LENGTH');
    const expected = readU32(b, b.length - 4);
    const actual = crc32(b.subarray(0, b.length - 4));
    if (expected !== actual) return fail('BAD_CRC');
    const createdAt = b[12] * 2 ** 40 + b[13] * 2 ** 32 + readU32(b, 14);
    const value = {
      version: b[4],
      flags: b[5],
      kind: KINDS[b[6]] ?? null,
      priority: b[7],
      ttlS: readU32(b, 8),
      createdAt,
      messageId: b64(b.subarray(18, 34)),
      recipient: b64(b.subarray(34, 50)),
      payload: b.slice(SVBE_HEADER_BYTES, b.length - 4),
    };
    const v = validateSvbe(value, { now: Date.now() });
    if (!v.ok) return fail(v.reason);
    return ok(value);
  } catch {
    return fail('DECODE_THREW');
  }
}

/**
 * Compatibilidad: acepta un sobre v2 REAL y devuelve su descripción, sin reescribirlo
 * ni rebajarlo a SVBE. El v2 sigue siendo la fuente de autenticidad.
 * @param {object} envelope
 * @param {{now?:number}} [opts]
 */
export function validateOrMapEnvelopeV2(envelope, { now = Date.now() } = {}) {
  const v = validateEnvelopeShape(envelope, { now });
  if (!v.ok) return fail(v.reason);
  const h = envelope.header;
  return ok({
    format: 'ENVELOPE_V2',
    kind: h.kind,
    priority: h.priority,
    expiresAt: h.expiresAt,
    messageId: h.id,
    recipient: h.to,
    ackHash: h.ackHash,
    ciphertextBytes: unb64(envelope.ct).length,
  });
}

/** Valida un SVBE o, si es un sobre v2, lo acepta y lo describe. */
export function validateSvbeOrEnvelopeV2(obj, opts = {}) {
  if (obj && typeof obj === 'object' && obj.header && obj.header.v === 2) return validateOrMapEnvelopeV2(obj, opts);
  return validateSvbe(obj, opts);
}
