// @ts-check
/**
 * SENDA · Camino ajeno verificado: que un mensaje llegue de un contacto SENDA a otro aunque por el
 * camino NO haya ningún nodo con SENDA (SMS, correo, apps de mensajería, Nostr, Meshtastic de terceros,
 * papel/QR, buzón de voz…) y que cada entrega quede DEMOSTRADA, con la parte del camino que se puede probar.
 *
 * Cuatro piezas:
 *  1. FRAGMENTO SELLADO (SN2): cada fragmento Reed-Solomon (erasure.mjs) viaja cifrado y autenticado con
 *     AES-256-GCM bajo una clave de la pareja (ECDH P-256 + HKDF). Para quien lo transporta es ruido
 *     aleatorio: no ve id de mensaje, índice ni destinatario, así que no puede correlacionar fragmentos
 *     entre canales ni inyectar uno falso. Corrige el envenenamiento del reensamblador sin autenticar
 *     (un fragmento falso bloqueaba la entrega: ver tests/foreign-path.test.mjs).
 *     Texto en base32 de Crockford, robusto a mayúsculas/minúsculas, espacios, guiones y a las
 *     confusiones O/0 e I/L/1 que introducen teclados y correctores.
 *  2. EVIDENCIA DEL CANAL: lo que la red ajena SÍ prueba sin saber nada de SENDA, clasificado:
 *       FIRMADO_POR_INTERMEDIARIO  correo con DKIM (RFC 6376 / RFC 8463): el dominio firmó cabeceras,
 *                                  cuerpo y hora (t=). Verificado aquí con la clave publicada en su DNS.
 *       DECLARADO_POR_LA_RED       sello horario del centro de SMS (TP-SCTS, 3GPP TS 23.040 §9.2.3.11),
 *                                  saltos de Meshtastic (hop_start − hop_limit, mesh.proto). Sin firma:
 *                                  un nodo o un SMSC hostil puede mentir.
 *       OBSERVADO_POR_DESTINATARIO solo la hora de llegada en el móvil del destinatario (QR, papel, pegado).
 *  3. INFORME DE ENTREGA firmado por el destinatario (ECDSA P-256): qué fragmento llegó, por qué canal,
 *     cuándo y con qué clase de evidencia. Vuelve por CUALQUIER canal (es el canal bidireccional) y va
 *     firmado pero NO cifrado, así que también puede volver por bandas donde cifrar está prohibido.
 *  4. TRAZA verificada en el emisor: enviado por X → llegó por Y, latencia, evidencia; y estadística por
 *     canal para alimentar posteriorReliability (delivery-assurance.mjs) con entregas DEMOSTRADAS.
 *
 * «100 % verificado» significa aquí: ningún «entregado» se puede falsificar y cada tramo del camino lleva
 * la clase de prueba que realmente tiene. No significa que todo mensaje llegue: eso es una probabilidad
 * que se calcula con datos medidos (delivery-assurance.mjs).
 */
import { encodeShards, decodeShards } from './erasure.mjs';

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();
const rand = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));

/* =============================== Canales =============================== */

/** Códigos de canal (1 byte, dentro del sobre cifrado y del informe). */
export const FOREIGN_CHANNELS = Object.freeze({
  OTHER: 0, SMS: 1, SAT_SMS: 2, EMAIL: 3, MESSENGER_TEXT: 4, NOSTR: 5, MESHTASTIC: 6, AMATEUR_RADIO: 7, QR_PAPER: 8, VOICEMAIL_AUDIO: 9, NEARBY_SHARE: 10,
});
const CHANNEL_NAME = Object.fromEntries(Object.entries(FOREIGN_CHANNELS).map(([k, v]) => [v, k]));
export const channelName = (code) => CHANNEL_NAME[code] ?? 'OTHER';

/**
 * Qué puede viajar por cada canal. `cipherAllowed:false` es un hecho legal con fuente, no una política:
 * en las bandas de radioaficionado no se pueden cifrar las transmisiones (Reglamento de Radiocomunicaciones
 * de la UIT, art. 25.2A; ya recogido en bearers.mjs — texto no releído en esta sesión).
 */
export const FOREIGN_CHANNEL_RULES = Object.freeze({
  [FOREIGN_CHANNELS.AMATEUR_RADIO]: { cipherAllowed: false, signedCleartextAllowed: true, source: 'UIT RR art. 25.2A' },
});
export const cipherAllowedOn = (code) => FOREIGN_CHANNEL_RULES[code]?.cipherAllowed !== false;

/* ======================== Base32 de Crockford ========================== */

const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const B32_DEC = (() => {
  const m = new Map();
  [...B32].forEach((c, i) => { m.set(c, i); m.set(c.toLowerCase(), i); });
  for (const [c, v] of [['O', 0], ['o', 0], ['I', 1], ['i', 1], ['L', 1], ['l', 1]]) m.set(c, v);
  return m;
})();
export function b32encode(bytes) {
  let out = '', bits = 0, val = 0;
  for (const b of bytes) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } val &= (1 << bits) - 1; }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
/** Tolera espacios, guiones, saltos y U+00A0 que meten las apps; null si hay un carácter que no es base32. */
export function b32decode(text) {
  const clean = String(text).replace(/[\s\- ​]/g, '');
  const out = []; let bits = 0, val = 0;
  for (const c of clean) {
    const v = B32_DEC.get(c); if (v === undefined) return null;
    val = (val << 5) | v; bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; val &= (1 << bits) - 1; }
  }
  return Uint8Array.from(out);
}

/* ====================== 1. Fragmento sellado SN2 ======================= */

export const FRAME_PREFIX = 'SN2';
const FRAME_MAGIC = [0x53, 0x32]; // "S2"
const FRAME_VERSION = 1;
const NONCE = 12, GCM_TAG = 16;
const INNER_HEADER = 8 + 1 + 1 + 1 + 2 + 1 + 4 + 1; // msgId, k, n, idx, len, chan, senderTag, kind
/** Bytes de sobrecarga por fragmento (visibles + cabecera interior). */
export const FRAME_OVERHEAD = FRAME_MAGIC.length + 1 + NONCE + GCM_TAG + INNER_HEADER;
export const FOREIGN_KIND = Object.freeze({ DATA: 0, REPORT: 1 });

/**
 * Clave de camino de la pareja: ECDH P-256 entre las claves de caja de ambos contactos + HKDF-SHA-256.
 * Ambos extremos obtienen la misma clave. `senderTag` (4 B de la huella) evita que un fragmento propio
 * reflejado se acepte como del otro.
 */
export async function deriveForeignKey(myBoxPrivateKey, peerBoxPublicJwk) {
  const pub = await subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: peerBoxPublicJwk.x, y: peerBoxPublicJwk.y }, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const bits = await subtle.deriveBits({ name: 'ECDH', public: pub }, myBoxPrivateKey, 256);
  const hk = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('SENDA-FOREIGN-PATH-v1'), info: enc.encode('frame-key') }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function senderTagOf(fingerprint) {
  return new Uint8Array(await subtle.digest('SHA-256', enc.encode(`senda-sender:${fingerprint}`))).subarray(0, 4);
}

function innerHeader({ msgId, k, n, idx, len, chan, senderTag, kind }) {
  const h = new Uint8Array(INNER_HEADER);
  h.set(msgId, 0); h[8] = k; h[9] = n; h[10] = idx; h[11] = len >> 8; h[12] = len & 255; h[13] = chan; h.set(senderTag, 14); h[18] = kind;
  return h;
}

/**
 * Trocea y sella. `channels[i]` es el canal previsto para el fragmento i (queda autenticado: si llega por
 * otro, el destinatario lo sabe). Devuelve bytes y texto por fragmento.
 * @param {{bytes:Uint8Array, k:number, n:number, key:CryptoKey, senderTag:Uint8Array, channels:number[], msgId?:Uint8Array, kind?:number}} p
 */
export async function sealForeign({ bytes, k, n, key, senderTag, channels, msgId = rand(8), kind = FOREIGN_KIND.DATA }) {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0 || bytes.length > 0xffff) throw new RangeError('1..65535 bytes');
  if (!(Number.isInteger(k) && Number.isInteger(n) && k >= 1 && n >= k && n <= 255)) throw new RangeError('1 ≤ k ≤ n ≤ 255');
  if (!Array.isArray(channels) || channels.length !== n) throw new RangeError('un canal por fragmento');
  if (kind === FOREIGN_KIND.DATA) for (const c of channels) if (!cipherAllowedOn(c)) throw new RangeError(`canal ${channelName(c)}: no se permite contenido cifrado (${FOREIGN_CHANNEL_RULES[c].source})`);
  const { shards } = encodeShards(bytes, k, n);
  const frames = [];
  for (let idx = 0; idx < n; idx++) {
    const nonce = rand(NONCE);
    const plain = new Uint8Array(INNER_HEADER + shards[idx].length);
    plain.set(innerHeader({ msgId, k, n, idx, len: bytes.length, chan: channels[idx], senderTag, kind })); plain.set(shards[idx], INNER_HEADER);
    const aad = Uint8Array.from([...FRAME_MAGIC, FRAME_VERSION]);
    const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad }, key, plain));
    const frame = new Uint8Array(aad.length + NONCE + ct.length);
    frame.set(aad); frame.set(nonce, aad.length); frame.set(ct, aad.length + NONCE);
    frames.push({ idx, channel: channels[idx], bytes: frame, text: `${FRAME_PREFIX}-${b32encode(frame)}.` });
  }
  return { msgId, k, n, len: bytes.length, frames };
}

/**
 * Extrae tramas SN2 de un texto cualquiera (un SMS, un correo, un mensaje pegado con otras palabras).
 * La trama acaba en «.»; si el punto se perdió, se corta en el primer doble espacio o línea en blanco.
 * Una trama mal cortada no pasa la autenticación: nunca produce un mensaje falso, solo un rechazo.
 */
export function extractFrames(text) {
  const out = [];
  for (const m of String(text).matchAll(/SN2[-\s]?([0-9A-Za-z\-\s\u00a0]{40,}?)(?:\.|$|\n\s*\n)/g)) {
    const b = b32decode(m[1].trim());
    if (b && b.length >= FRAME_OVERHEAD && b[0] === FRAME_MAGIC[0] && b[1] === FRAME_MAGIC[1]) out.push(b);
  }
  return out;
}

/**
 * Reensamblador autenticado. Un fragmento que no descifra con la clave de la pareja se descarta y se
 * cuenta (por canal observado): un canal que entrega basura es un dato de inteligencia, no un fallo.
 * Nunca se «cierra» con un fragmento no autenticado.
 */
export function createForeignReceiver({ key, peerSenderTag }) {
  const groups = new Map();
  const rejected = {};
  const peerTagHex = [...peerSenderTag].join(',');
  return {
    /** @param {Uint8Array} frame @param {{channel:number, arrivedAt:number, evidence?:object}} obs */
    async ingest(frame, obs) {
      const bad = (why) => { const c = channelName(obs.channel); rejected[c] = (rejected[c] ?? 0) + 1; return { accepted: false, reason: why }; };
      if (!(frame instanceof Uint8Array) || frame.length < FRAME_OVERHEAD || frame[0] !== FRAME_MAGIC[0] || frame[1] !== FRAME_MAGIC[1]) return bad('NOT_A_FRAME');
      if (frame[2] !== FRAME_VERSION) return bad('VERSION');
      let plain;
      try { plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: frame.slice(3, 3 + NONCE), additionalData: frame.slice(0, 3) }, key, frame.slice(3 + NONCE))); }
      catch { return bad('AUTH_FAILED'); }
      const h = { msgId: plain.subarray(0, 8), k: plain[8], n: plain[9], idx: plain[10], len: (plain[11] << 8) | plain[12], chan: plain[13], senderTag: plain.subarray(14, 18), kind: plain[18] };
      if ([...h.senderTag].join(',') !== peerTagHex) return bad('NOT_FROM_PEER');
      if (!(h.k >= 1 && h.n >= h.k && h.idx < h.n)) return bad('BAD_HEADER');
      const id = hex(h.msgId);
      const g = groups.get(id) ?? { id, msgId: Uint8Array.from(h.msgId), k: h.k, n: h.n, len: h.len, kind: h.kind, got: new Map(), done: false, data: null };
      groups.set(id, g);
      if (g.k !== h.k || g.n !== h.n || g.len !== h.len) return bad('INCONSISTENT');
      const first = !g.got.has(h.idx);
      if (first) g.got.set(h.idx, { idx: h.idx, data: Uint8Array.from(plain.subarray(INNER_HEADER)), intended: h.chan, observed: obs.channel, arrivedAt: obs.arrivedAt, evidence: obs.evidence ?? { class: FOREIGN_EVIDENCE.OBSERVED_BY_RECIPIENT } });
      if (!g.done && g.got.size >= g.k) {
        g.data = decodeShards([...g.got.values()].map((s) => ({ index: s.idx, data: s.data })), { k: g.k, len: g.len });
        g.done = true;
        return { accepted: true, duplicate: !first, complete: true, msgId: id, kind: g.kind, data: g.data };
      }
      return { accepted: true, duplicate: !first, complete: g.done, msgId: id, kind: g.kind, data: g.done ? g.data : null };
    },
    group: (msgIdHex) => groups.get(msgIdHex) ?? null,
    rejected: () => ({ ...rejected }),
  };
}
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

/* ====================== 2. Evidencia del canal ======================== */

export const FOREIGN_EVIDENCE = Object.freeze({
  SIGNED_BY_INTERMEDIARY: 'FIRMADO_POR_INTERMEDIARIO',
  DECLARED_BY_NETWORK: 'DECLARADO_POR_LA_RED',
  OBSERVED_BY_RECIPIENT: 'OBSERVADO_POR_DESTINATARIO',
});
const EVIDENCE_CODE = { [FOREIGN_EVIDENCE.OBSERVED_BY_RECIPIENT]: 0, [FOREIGN_EVIDENCE.DECLARED_BY_NETWORK]: 1, [FOREIGN_EVIDENCE.SIGNED_BY_INTERMEDIARY]: 2 };
const EVIDENCE_BY_CODE = Object.fromEntries(Object.entries(EVIDENCE_CODE).map(([k, v]) => [v, k]));

/* ---- 2a. SMS-DELIVER: sello horario del centro de servicio (3GPP TS 23.040) ---- */

const semi = (o) => { const lo = o & 0x0f, hi = o >> 4; return (lo > 9 ? 0 : lo) * 10 + (hi > 9 ? 0 : hi); }; // dígito no entero → 0 (§9.2.3.11)
/** Decodifica los 7 octetos del TP-SCTS. La zona va en cuartos de hora; el bit 3 del 7.º octeto es el signo. */
export function decodeScts(oct) {
  if (!oct || oct.length !== 7) throw new RangeError('TP-SCTS son 7 octetos');
  const [yy, mo, dd, hh, mi, ss] = Array.from(oct.subarray(0, 6), semi);
  const tzOct = oct[6], sign = tzOct & 0x08 ? -1 : 1, quarters = semi(tzOct & 0xf7);
  const tzMinutes = sign * quarters * 15;
  const year = 2000 + yy; // los dos dígitos del año; SENDA solo maneja mensajes de 2000 en adelante
  const utcMs = Date.UTC(year, mo - 1, dd, hh, mi, ss) - tzMinutes * 60_000;
  return { local: { year, month: mo, day: dd, hour: hh, minute: mi, second: ss }, tzMinutes, utcMs };
}
const swapDigits = (bytes, nDigits) => { let s = ''; for (const b of bytes) { s += (b & 0x0f).toString(16); s += (b >> 4).toString(16); } return s.slice(0, nDigits).toUpperCase(); };
const GSM7 = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\u001bÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
export function unpackGsm7(bytes, septets, skipBits = 0) {
  let s = '';
  for (let i = 0; i < septets; i++) {
    const bit = skipBits + i * 7, byte = bit >> 3, sh = bit & 7;
    const v = ((bytes[byte] >> sh) | ((bytes[byte + 1] ?? 0) << (8 - sh))) & 0x7f;
    s += GSM7[v];
  }
  return s;
}
/**
 * Lee una trama SMS-DELIVER tal como la entrega el módem o Android (SmsMessage.getPdu), con el campo SMSC
 * delante. Devuelve remitente, sello del centro y, si el texto es GSM de 7 bits sin cabecera, el texto.
 * El remitente (TP-OA) NO está autenticado en la red: se puede falsificar.
 */
export function parseSmsDeliverPdu(hexPdu) {
  const b = Uint8Array.from(String(hexPdu).replace(/\s/g, '').match(/../g) ?? [], (x) => parseInt(x, 16));
  let o = 0;
  const smscLen = b[o++]; const smsc = smscLen > 1 ? swapDigits(b.subarray(o + 1, o + smscLen), (smscLen - 1) * 2).replace(/F$/, '') : null; o += smscLen;
  const fo = b[o++]; if ((fo & 0x03) !== 0) throw new RangeError('no es SMS-DELIVER (TP-MTI ≠ 00)');
  const udhi = !!(fo & 0x40);
  const oaDigits = b[o++], toa = b[o++]; const oaBytes = Math.ceil(oaDigits / 2);
  const originator = ((toa & 0x70) === 0x10 ? '+' : '') + swapDigits(b.subarray(o, o + oaBytes), oaDigits); o += oaBytes;
  const pid = b[o++], dcs = b[o++];
  const scts = decodeScts(b.subarray(o, o + 7)); o += 7;
  const udl = b[o++];
  const text = !udhi && (dcs & 0x0c) === 0 ? unpackGsm7(b.subarray(o), udl) : null;
  return { smsc: smsc && `+${smsc}`, originator, pid, dcs, udhi, scts, text, evidence: { class: FOREIGN_EVIDENCE.DECLARED_BY_NETWORK, by: 'SMSC (TP-SCTS)', atMs: scts.utcMs, signed: false, note: 'Hora declarada por el centro de SMS; remitente no autenticado' } };
}

/**
 * TP-Status (§9.2.3.15). Bit 7 a 1 es reservado: se interpreta como «Service rejected» (0x63), como manda el texto.
 * RECIBIDO_POR_EL_MOVIL solo con 0x00 («Short message received by the SME»); 0x01 es «reenviado sin confirmar».
 */
export function classifySmsStatus(st) {
  const v = st & 0x80 ? 0x63 : st;
  if (v === 0x00) return { outcome: 'RECIBIDO_POR_EL_MOVIL', final: true, code: v };
  if (v === 0x01) return { outcome: 'REENVIADO_SIN_CONFIRMAR', final: true, code: v };
  if (v === 0x02) return { outcome: 'SUSTITUIDO_POR_EL_CENTRO', final: true, code: v };
  if (v < 0x20) return { outcome: 'COMPLETADO_RESERVADO', final: true, code: v };
  if (v < 0x40) return { outcome: 'ERROR_TEMPORAL_REINTENTANDO', final: false, code: v };
  if (v < 0x60) return { outcome: 'ERROR_PERMANENTE', final: true, code: v };
  return { outcome: 'ERROR_TEMPORAL_SIN_MAS_INTENTOS', final: true, code: v };
}
/**
 * SMS-STATUS-REPORT (§9.2.2.3): el acuse que la red devuelve al EMISOR. TP-DT (§9.2.3.13) es la hora en que el
 * centro entregó (o dejó de intentar) el SMS al móvil destinatario. Es la única prueba de entrega que da una red
 * móvil sin que el destinatario haga nada; la declara el operador y no va firmada.
 */
export function parseSmsStatusReportPdu(hexPdu) {
  const b = Uint8Array.from(String(hexPdu).replace(/\s/g, '').match(/../g) ?? [], (x) => parseInt(x, 16));
  let o = 0;
  const smscLen = b[o++]; o += smscLen;
  const fo = b[o++]; if ((fo & 0x03) !== 0x02) throw new RangeError('no es SMS-STATUS-REPORT (TP-MTI ≠ 10)');
  const messageRef = b[o++];
  const raDigits = b[o++], toa = b[o++]; const raBytes = Math.ceil(raDigits / 2);
  const recipient = ((toa & 0x70) === 0x10 ? '+' : '') + swapDigits(b.subarray(o, o + raBytes), raDigits); o += raBytes;
  const scts = decodeScts(b.subarray(o, o + 7)); o += 7;
  const dt = decodeScts(b.subarray(o, o + 7)); o += 7;
  if (o >= b.length) throw new RangeError('falta TP-ST');
  const status = classifySmsStatus(b[o]);
  return { messageRef, recipient, submittedAtMs: scts.utcMs, dischargedAtMs: dt.utcMs, status,
    evidence: { class: FOREIGN_EVIDENCE.DECLARED_BY_NETWORK, by: 'SMSC (SMS-STATUS-REPORT, TP-DT)', atMs: dt.utcMs, signed: false, outcome: status.outcome } };
}

/* ---- 2b. Meshtastic: saltos declarados por los nodos (mesh.proto) ---- */

/** hop_start − hop_limit = saltos recorridos. hop_start == 0 sin bitfield confirmado = DESCONOCIDO, no directo. */
export function meshtasticHops({ hopStart, hopLimit, bitfieldPresent = false, viaMqtt = false }) {
  if (!Number.isInteger(hopStart) || !Number.isInteger(hopLimit)) return { hops: null, status: 'DESCONOCIDO' };
  if (hopStart === 0 && !bitfieldPresent) return { hops: null, status: 'DESCONOCIDO', evidence: { class: FOREIGN_EVIDENCE.DECLARED_BY_NETWORK, signed: false } };
  if (hopLimit > hopStart) return { hops: null, status: 'INCOHERENTE', evidence: { class: FOREIGN_EVIDENCE.DECLARED_BY_NETWORK, signed: false } };
  return { hops: hopStart - hopLimit, status: 'DECLARADO', viaMqtt, evidence: { class: FOREIGN_EVIDENCE.DECLARED_BY_NETWORK, by: 'nodos Meshtastic (cabecera sin firmar)', signed: false } };
}

/* ---- 2c. Correo: DKIM (RFC 6376, algoritmos de RFC 8463) ---- */

function splitMessage(raw) {
  const text = String(raw).replace(/\r?\n/g, '\r\n');
  const i = text.indexOf('\r\n\r\n');
  const head = i < 0 ? text : text.slice(0, i + 2), body = i < 0 ? '' : text.slice(i + 4);
  const headers = [];
  for (const line of head.split('\r\n')) {
    if (line === '') continue;
    if (/^[ \t]/.test(line) && headers.length) headers[headers.length - 1].raw += `\r\n${line}`;
    else headers.push({ raw: line, name: line.slice(0, line.indexOf(':')).trim().toLowerCase() });
  }
  return { headers, body };
}
const relaxedHeader = (raw) => {
  const c = raw.indexOf(':');
  const name = raw.slice(0, c).trim().toLowerCase();
  const value = raw.slice(c + 1).replace(/\r\n/g, '').replace(/[ \t]+/g, ' ').trim();
  return `${name}:${value}`;
};
function canonBody(body, mode) {
  let lines = body.split('\r\n');
  if (mode === 'relaxed') lines = lines.map((l) => l.replace(/[ \t]+/g, ' ').replace(/ $/, ''));
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  if (!lines.length) return mode === 'relaxed' ? '' : '\r\n';
  return `${lines.join('\r\n')}\r\n`;
}
function parseTags(v) {
  const t = {};
  for (const part of v.split(';')) { const i = part.indexOf('='); if (i < 0) continue; t[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  return t;
}
const unb64 = (s) => Uint8Array.from(atob(s.replace(/[\s]/g, '')), (c) => c.charCodeAt(0));
const b64 = (u8) => btoa(String.fromCharCode(...u8));

/**
 * Verifica todas las firmas DKIM de un correo. `resolveKey(selector, domain)` devuelve el texto del registro
 * TXT (la consulta DNS la hace quien llama; sin red se puede usar un registro guardado y fechado).
 * Resultado por firma: PASS / FAIL con motivo, dominio, selector y hora firmada t=.
 */
export async function verifyDkim(rawMessage, { resolveKey }) {
  const { headers, body } = splitMessage(rawMessage);
  const out = [];
  for (const sigH of headers.filter((h) => h.name === 'dkim-signature')) {
    const tags = parseTags(sigH.raw.slice(sigH.raw.indexOf(':') + 1).replace(/\r\n/g, ''));
    const r = { domain: tags.d ?? null, selector: tags.s ?? null, algorithm: tags.a ?? null, signedAt: tags.t ? Number(tags.t) * 1000 : null };
    try {
      if (tags.v !== '1' || !tags.d || !tags.s || !tags.h || !tags.b || !tags.bh) { out.push({ ...r, result: 'FAIL', reason: 'TAGS' }); continue; }
      const [hc = 'simple', bc = 'simple'] = (tags.c ?? 'simple/simple').split('/');
      let cb = canonBody(body, bc);
      if (tags.l != null) cb = cb.slice(0, Number(tags.l));
      const bh = b64(new Uint8Array(await subtle.digest('SHA-256', enc.encode(cb))));
      if (bh !== tags.bh.replace(/\s/g, '')) { out.push({ ...r, result: 'FAIL', reason: 'BODY_HASH' }); continue; }
      // Selección de cabeceras de abajo arriba (RFC 6376 §5.4.2); las que no existen no aportan nada.
      const used = new Set();
      let data = '';
      for (const name of tags.h.split(':').map((x) => x.trim().toLowerCase())) {
        for (let i = headers.length - 1; i >= 0; i--) {
          if (headers[i].name === name && !used.has(i) && headers[i] !== sigH) { used.add(i); data += (hc === 'relaxed' ? relaxedHeader(headers[i].raw) : headers[i].raw) + '\r\n'; break; }
        }
      }
      const sigNoB = sigH.raw.replace(/(^|;)([ \t\r\n]*b[ \t\r\n]*=)[^;]*/, '$1$2');
      data += hc === 'relaxed' ? relaxedHeader(sigNoB) : sigNoB;
      const rec = parseTags(String(await resolveKey(tags.s, tags.d) ?? ''));
      if (!rec.p) { out.push({ ...r, result: 'FAIL', reason: 'NO_KEY' }); continue; }
      const sig = unb64(tags.b);
      let ok;
      if (tags.a === 'rsa-sha256' && (rec.k ?? 'rsa') === 'rsa') {
        const key = await subtle.importKey('spki', unb64(rec.p), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
        ok = await subtle.verify('RSASSA-PKCS1-v1_5', key, sig, enc.encode(data));
      } else if (tags.a === 'ed25519-sha256' && rec.k === 'ed25519') {
        const key = await subtle.importKey('raw', unb64(rec.p), { name: 'Ed25519' }, false, ['verify']);
        ok = await subtle.verify('Ed25519', key, sig, new Uint8Array(await subtle.digest('SHA-256', enc.encode(data))));
      } else { out.push({ ...r, result: 'FAIL', reason: 'ALGORITHM' }); continue; }
      out.push({ ...r, result: ok ? 'PASS' : 'FAIL', reason: ok ? null : 'SIGNATURE' });
    } catch { out.push({ ...r, result: 'FAIL', reason: 'MALFORMED' }); }
  }
  return out;
}
/** Evidencia de un correo: firmada por el intermediario si al menos una firma DKIM pasa. */
export async function emailEvidence(rawMessage, opts) {
  const sigs = await verifyDkim(rawMessage, opts);
  const pass = sigs.filter((s) => s.result === 'PASS');
  return pass.length
    ? { class: FOREIGN_EVIDENCE.SIGNED_BY_INTERMEDIARY, by: pass.map((s) => `${s.domain} (DKIM ${s.algorithm})`).join(', '), atMs: Math.min(...pass.map((s) => s.signedAt ?? Infinity)), signed: true, signatures: sigs }
    : { class: FOREIGN_EVIDENCE.OBSERVED_BY_RECIPIENT, signed: false, signatures: sigs, note: sigs.length ? 'DKIM presente pero no verificado' : 'Sin DKIM' };
}

/* ================= 3. Informe de entrega firmado ===================== */

const REPORT_MAGIC = 0x52; // 'R'
const ENTRY = 1 + 1 + 1 + 1 + 4 + 4; // idx, intended, observed, evidence, arrivedAt(s), evidenceDigest

async function evidenceDigest(e) {
  const s = JSON.stringify([e?.class ?? null, e?.by ?? null, e?.atMs ?? null]);
  return new Uint8Array(await subtle.digest('SHA-256', enc.encode(s))).subarray(0, 4);
}

/**
 * El destinatario firma lo que recibió de un mensaje: por fragmento, canal previsto y observado, hora de
 * llegada y clase de evidencia. Binario compacto (≈ 12 + 12·m + 64 B): cabe en dos SMS en base32 y se
 * puede devolver troceado con sealForeign(kind: REPORT) o en claro firmado por radioaficionado.
 */
export async function signDeliveryReport(signPrivateKey, group, { at }) {
  const entries = [...group.got.values()].sort((a, b) => a.idx - b.idx);
  const body = new Uint8Array(1 + 8 + 1 + 1 + 1 + 4 + entries.length * ENTRY);
  let o = 0;
  body[o++] = REPORT_MAGIC; body.set(group.msgId, o); o += 8; body[o++] = group.k; body[o++] = group.done ? 1 : 0; body[o++] = entries.length;
  new DataView(body.buffer).setUint32(o, Math.floor(at / 1000)); o += 4;
  for (const e of entries) {
    body[o++] = e.idx; body[o++] = e.intended; body[o++] = e.observed; body[o++] = EVIDENCE_CODE[e.evidence?.class] ?? 0;
    new DataView(body.buffer).setUint32(o, Math.floor(e.arrivedAt / 1000)); o += 4;
    body.set(await evidenceDigest(e.evidence), o); o += 4;
  }
  const sig = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signPrivateKey, body));
  const out = new Uint8Array(body.length + sig.length); out.set(body); out.set(sig, body.length);
  return out;
}

/**
 * El emisor verifica el informe contra la clave pública de firma del destinatario (la de su tarjeta de
 * contacto) y lo cruza con lo que envió. Sin firma válida no hay traza: nada se presenta como entregado.
 * @param {Uint8Array} report @param {JsonWebKey} recipientSignPub
 * @param {{msgIdHex:string, k:number, sentAt:number, frames:{idx:number, channel:number}[]}} sent
 */
export async function verifyDeliveryReport(report, recipientSignPub, sent) {
  try {
    if (!(report instanceof Uint8Array) || report.length < 16 + 64 || report[0] !== REPORT_MAGIC) return { verified: false, reason: 'MALFORMED' };
    const body = report.slice(0, report.length - 64), sig = report.slice(report.length - 64);
    const key = await subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: recipientSignPub.x, y: recipientSignPub.y }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    if (!(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, body))) return { verified: false, reason: 'BAD_SIGNATURE' };
    const dv = new DataView(body.buffer, body.byteOffset, body.byteLength);
    const msgIdHex = hex(body.subarray(1, 9));
    if (msgIdHex !== sent.msgIdHex) return { verified: false, reason: 'OTHER_MESSAGE' };
    const k = body[9], complete = body[10] === 1, count = body[11], reportAt = dv.getUint32(12) * 1000;
    if (body.length !== 16 + count * ENTRY) return { verified: false, reason: 'MALFORMED' };
    const arrived = new Map();
    for (let i = 0, o = 16; i < count; i++, o += ENTRY) arrived.set(body[o], { intended: body[o + 1], observed: body[o + 2], evidence: EVIDENCE_BY_CODE[body[o + 3]] ?? FOREIGN_EVIDENCE.OBSERVED_BY_RECIPIENT, arrivedAt: dv.getUint32(o + 4) * 1000, evidenceDigest: hex(body.subarray(o + 8, o + 12)) });
    const hops = sent.frames.map((f) => {
      const a = arrived.get(f.idx);
      if (!a) return { idx: f.idx, sentVia: channelName(f.channel), status: 'NO_CONSTA', detail: 'El destinatario no declara haberlo recibido (puede llegar más tarde o haberse perdido)' };
      return { idx: f.idx, sentVia: channelName(f.channel), arrivedVia: channelName(a.observed), rerouted: a.observed !== f.channel, latencyS: Math.round((a.arrivedAt - sent.sentAt) / 1000), evidence: a.evidence, evidenceDigest: a.evidenceDigest, status: 'RECIBIDO' };
    });
    return { verified: true, delivered: complete && count >= k, k, complete, reportAt, hops };
  } catch { return { verified: false, reason: 'MALFORMED' }; }
}

/* ============ 4. Estadística por canal a partir de trazas verificadas ============ */

/**
 * Cuenta, por canal de ENVÍO, fragmentos demostradamente recibidos y no constatados, solo de trazas
 * verificadas. «No consta» no es «perdido»: quien llama decide la ventana tras la que lo trata como fallo.
 */
export function channelStats(traces) {
  const s = {};
  for (const t of traces) {
    if (!t?.verified) continue;
    for (const h of t.hops) {
      const c = (s[h.sentVia] ??= { received: 0, notReported: 0, latenciesS: [], rerouted: 0 });
      if (h.status === 'RECIBIDO') { c.received++; c.latenciesS.push(h.latencyS); if (h.rerouted) c.rerouted++; } else c.notReported++;
    }
  }
  for (const c of Object.values(s)) c.latenciesS.sort((a, b) => a - b);
  return s;
}
