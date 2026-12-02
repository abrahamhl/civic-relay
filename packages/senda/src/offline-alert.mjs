// @ts-check
/**
 * SENDA · Alertas oficiales sin red (OAL1): recibir, verificar, retransmitir y RETIRAR una alerta
 * oficial sin Internet, sin cobertura, sin SIM y sin servidor.
 *
 * Problema real: los sistemas de alerta a la población por el móvil (ES-Alert / EU-Alert, cell
 * broadcast) dependen de que las antenas funcionen. Si caen, la alerta no llega. Y si una alerta se
 * difunde de móvil a móvil, el riesgo contrario es que una alerta RETIRADA (error, falsa alarma)
 * siga circulando: falsa seguridad o falso pánico.
 *
 * Qué garantiza este módulo (cada punto tiene prueba en tests/offline-alert.test.mjs):
 *  G1 Autenticidad sin red: solo se acepta una trama firmada (ECDSA P-256) por una clave de organismo
 *     ANCLADA de antemano en el móvil. La retirada también va firmada: nadie puede tumbar una alerta
 *     real con una retirada falsa.
 *  G2 Lápida: un móvil que conoce la retirada de una alerta no la vuelve a aceptar ni la reenvía.
 *  G3 Prioridad de seguridad: en cada contacto, retiradas y alertas salen antes que cualquier otro
 *     tráfico (y la retirada antes que la alerta). Con al menos una trama por contacto, la retirada
 *     llega a cada móvil en el instante del «viaje más temprano» (foremost journey) del grafo temporal
 *     de contactos: el mínimo físicamente posible. (Inducción en el orden de los contactos; ver
 *     docs/research/ALERTAS_SIN_RED.md.) Matiz medido en simulación: con lápida, un móvil nunca tiene a
 *     la vez alerta y retirada, así que lo decisivo es no quedar detrás del tráfico ordinario.
 *     Lo que NO hace G3: que la retirada alcance a una alerta que salió antes. Con mezcla homogénea
 *     ambas avanzan igual de rápido (modelo SI); la palanca es sembrar la retirada desde k puntos
 *     (ahorro ≈ ln(k)/β) y, como suelo, la caducidad G4.
 *  G4 Caducidad obligatoria y acotada: aunque la retirada no llegue NUNCA a un móvil aislado, la
 *     alerta deja de mostrarse como vigente al caducar. Exposición máxima a una alerta retirada =
 *     ttl. Es una cota determinista, no una probabilidad.
 *  G5 Reloj de suelo verificado: si el reloj del móvil va atrasado (batería agotada, sin red), las
 *     caducidades se comprueban contra max(reloj local, última emisión firmada vista).
 *
 * Qué NO garantiza: que la alerta llegue (depende de que haya contactos entre móviles); que la retirada
 * gane siempre a la alerta (si un móvil solo se cruza con portadores de la alerta, no hay retirada que
 * recibir: por eso existe G4); el alcance real de Bluetooth o sonido (no medido aquí).
 *
 * Trama (big-endian):
 *   ver=1 | kind (1=ALERTA, 2=RETIRADA) | kid 8 | alertId 8 | version 2 | issuedMin 4 | ttlMin 2 |
 *   severity 1 | urgency 1 | lat 4 (1e-7 °) | lon 4 | radio 2 (unidades de 50 m) | len 1 | texto UTF-8 |
 *   firma 64 (P-256, r||s)
 *   Cabecera 39 B + texto ≤ 120 B + firma 64 B ≤ 223 B: cabe en un anuncio extendido de Bluetooth 5
 *   (hasta 254 B de datos por PDU según la especificación Core 5.0; no medido aquí), en un QR o en una
 *   ráfaga del módem acústico.
 */

const subtle = globalThis.crypto.subtle;
const te = new TextEncoder();
const td = new TextDecoder();

export const OAL_VERSION = 1;
export const KIND = Object.freeze({ ALERT: 1, RETRACT: 2 });
export const SEVERITIES = Object.freeze(['UNKNOWN', 'MINOR', 'MODERATE', 'SEVERE', 'EXTREME']);
export const URGENCIES = Object.freeze(['UNKNOWN', 'PAST', 'FUTURE', 'EXPECTED', 'IMMEDIATE']);
export const HEADER_BYTES = 39;
export const SIG_BYTES = 64;
export const MAX_TEXT_BYTES = 120;
/** Decisión de diseño (no un dato medido): una alerta sin red no puede pretender vigencia de más de 6 h. */
export const MAX_TTL_MIN = 360;

const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');

/** kid = primeros 8 bytes de SHA-256 de la clave pública sin comprimir (65 B). */
export async function keyIdOf(publicKeyRaw) {
  return new Uint8Array(await subtle.digest('SHA-256', publicKeyRaw)).subarray(0, 8);
}

/** Genera la clave de un organismo emisor (en producción: HSM del organismo, nunca en el móvil). */
export async function createIssuerKey() {
  const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKeyRaw = new Uint8Array(await subtle.exportKey('raw', kp.publicKey));
  return { privateKey: kp.privateKey, publicKeyRaw, kid: await keyIdOf(publicKeyRaw) };
}

/**
 * Ancla de confianza del móvil: qué organismos puede creer y en qué zona.
 * @param {{name:string, publicKeyRaw:Uint8Array}[]} issuers
 */
export async function createAnchorSet(issuers) {
  const map = new Map();
  for (const it of issuers) {
    if (!(it.publicKeyRaw instanceof Uint8Array) || it.publicKeyRaw.length !== 65) throw new TypeError('clave pública P-256 sin comprimir (65 B) requerida');
    const key = await subtle.importKey('raw', new Uint8Array(it.publicKeyRaw), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']); // copia defensiva (y BufferSource estricto)
    map.set(hex(await keyIdOf(it.publicKeyRaw)), { name: it.name, key });
  }
  return map;
}

function clampInt(v, lo, hi, field) {
  if (!Number.isInteger(v) || v < lo || v > hi) throw new RangeError(`${field} fuera de rango [${lo}, ${hi}]`);
  return v;
}

/**
 * Firma una trama. `issuedAtMs` lo pone el emisor; el móvil nunca lo inventa.
 * @param {{kind:number, issuer:{privateKey:CryptoKey, kid:Uint8Array}, alertId:Uint8Array, version?:number,
 *  issuedAtMs:number, ttlMin:number, severity?:number, urgency?:number, lat:number, lon:number, radiusM:number, text:string}} p
 */
export async function sealFrame(p) {
  const textBytes = te.encode(p.text ?? '');
  if (textBytes.length > MAX_TEXT_BYTES) throw new RangeError(`texto > ${MAX_TEXT_BYTES} B`);
  if (!(p.alertId instanceof Uint8Array) || p.alertId.length !== 8) throw new TypeError('alertId de 8 B requerido');
  if (p.kind !== KIND.ALERT && p.kind !== KIND.RETRACT) throw new TypeError('kind inválido');
  const head = new Uint8Array(HEADER_BYTES + textBytes.length);
  const dv = new DataView(head.buffer);
  head[0] = OAL_VERSION; head[1] = p.kind; head.set(p.issuer.kid, 2); head.set(p.alertId, 10);
  dv.setUint16(18, clampInt(p.version ?? 1, 1, 0xffff, 'version'));
  dv.setUint32(20, clampInt(Math.floor(p.issuedAtMs / 60000), 0, 0xffffffff, 'issuedAt'));
  dv.setUint16(24, clampInt(p.ttlMin, 1, MAX_TTL_MIN, 'ttlMin'));
  head[26] = clampInt(p.severity ?? 0, 0, SEVERITIES.length - 1, 'severity');
  head[27] = clampInt(p.urgency ?? 0, 0, URGENCIES.length - 1, 'urgency');
  dv.setInt32(28, clampInt(Math.round(p.lat * 1e7), -900000000, 900000000, 'lat'));
  dv.setInt32(32, clampInt(Math.round(p.lon * 1e7), -1800000000, 1800000000, 'lon'));
  dv.setUint16(36, clampInt(Math.ceil(p.radiusM / 50), 1, 0xffff, 'radio'));
  head[38] = textBytes.length;
  head.set(textBytes, HEADER_BYTES);
  const sig = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, p.issuer.privateKey, head));
  const out = new Uint8Array(head.length + SIG_BYTES); out.set(head); out.set(sig, head.length);
  return out;
}

/** Lee una trama SIN verificar (solo forma). */
export function parseFrame(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < HEADER_BYTES + SIG_BYTES) return { ok: false, reason: 'MALFORMED' };
  if (bytes[0] !== OAL_VERSION) return { ok: false, reason: 'UNSUPPORTED_VERSION' };
  const len = bytes[38];
  if (len > MAX_TEXT_BYTES || bytes.length !== HEADER_BYTES + len + SIG_BYTES) return { ok: false, reason: 'MALFORMED' };
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const kind = bytes[1];
  if (kind !== KIND.ALERT && kind !== KIND.RETRACT) return { ok: false, reason: 'MALFORMED' };
  if (bytes[26] >= SEVERITIES.length || bytes[27] >= URGENCIES.length) return { ok: false, reason: 'MALFORMED' };
  const ttlMin = dv.getUint16(24);
  if (ttlMin < 1 || ttlMin > MAX_TTL_MIN) return { ok: false, reason: 'TTL_OUT_OF_RANGE' };
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(HEADER_BYTES, HEADER_BYTES + len)); } catch { return { ok: false, reason: 'MALFORMED' }; }
  const issuedAtMs = dv.getUint32(20) * 60000;
  return {
    ok: true,
    frame: {
      kind, kid: hex(bytes.subarray(2, 10)), alertId: hex(bytes.subarray(10, 18)), version: dv.getUint16(18),
      issuedAtMs, ttlMin, expiresAtMs: issuedAtMs + ttlMin * 60000,
      severity: SEVERITIES[bytes[26]], urgency: URGENCIES[bytes[27]],
      lat: dv.getInt32(28) / 1e7, lon: dv.getInt32(32) / 1e7, radiusM: dv.getUint16(36) * 50, text,
      bytes,
    },
  };
}

/** Prioridad de envío en un contacto (G3): retiradas primero; luego gravedad, urgencia y frescura. */
export function forwardPriority(f) {
  if (f.kind === KIND.RETRACT) return 1e12 + f.issuedAtMs / 60000;
  return SEVERITIES.indexOf(f.severity) * 1e10 + URGENCIES.indexOf(f.urgency) * 1e9 + f.issuedAtMs / 60000;
}

/**
 * Almacén de alertas de UN móvil. Hace de receptor, relé y portador.
 * @param {{anchors: Map<string, {name:string, key:CryptoKey}>}} p
 */
export function createAlertStore({ anchors }) {
  /** alertId → trama vigente (la versión más alta) */
  const alerts = new Map();
  /** alertId → retirada verificada (lápida) */
  const tombstones = new Map();
  let timeFloorMs = 0;
  let lastContactAtMs = null;

  let maxLocalMs = 0;
  /** Reloj efectivo (G5): nunca por detrás de la emisión firmada más reciente vista ni de la hora
   *  local más alta ya observada (si el reloj salta hacia atrás, no resucita alertas caducadas). */
  const clock = (localNowMs) => { maxLocalMs = Math.max(maxLocalMs, localNowMs); return Math.max(maxLocalMs, timeFloorMs); };

  /**
   * Recibe bytes de cualquier vía (BLE, sonido, QR, LoRa…).
   * @returns {Promise<{status:string, frame?:any}>}
   */
  async function ingest(bytes, { localNowMs }) {
    const parsed = parseFrame(bytes);
    if (!parsed.ok) return { status: parsed.reason };
    const f = parsed.frame;
    const anchor = anchors.get(f.kid);
    if (!anchor) return { status: 'UNKNOWN_ISSUER' };
    const signed = bytes.subarray(0, bytes.length - SIG_BYTES);
    let ok = false;
    try { ok = await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, anchor.key, bytes.subarray(bytes.length - SIG_BYTES), signed); } catch { ok = false; }
    if (!ok) return { status: 'BAD_SIGNATURE' };
    f.issuer = anchor.name;
    // Suelo de reloj: solo con tramas verificadas y con un margen (el emisor también puede ir algo adelantado).
    timeFloorMs = Math.max(timeFloorMs, f.issuedAtMs - 5 * 60000);
    const now = clock(localNowMs);
    if (f.kind === KIND.RETRACT) {
      const prev = tombstones.get(f.alertId);
      if (prev && prev.version >= f.version) return { status: 'DUPLICATE', frame: f };
      tombstones.set(f.alertId, f);
      const had = alerts.get(f.alertId);
      if (had && had.version <= f.version) alerts.delete(f.alertId);
      return { status: 'RETRACTION_ACCEPTED', frame: f };
    }
    const tomb = tombstones.get(f.alertId);
    if (tomb && tomb.version >= f.version) return { status: 'BLOCKED_BY_RETRACTION', frame: f }; // G2
    if (now >= f.expiresAtMs) return { status: 'EXPIRED', frame: f };
    const cur = alerts.get(f.alertId);
    if (cur && cur.version >= f.version) return { status: 'DUPLICATE', frame: f };
    alerts.set(f.alertId, f);
    return { status: cur ? 'UPDATED' : 'NEW', frame: f };
  }

  /** Resumen compacto de lo que tengo (para que el otro no me reenvíe lo mismo). */
  function summary() {
    const s = new Set();
    for (const f of alerts.values()) s.add(`${f.alertId}:${f.kind}:${f.version}`);
    for (const f of tombstones.values()) s.add(`${f.alertId}:${f.kind}:${f.version}`);
    return s;
  }

  /**
   * Qué enviar a un móvil cercano en este contacto (G3): retiradas primero, sin pasar de `maxFrames`
   * ni de `maxBytes`. No se reenvía lo caducado ni lo que el otro ya tiene.
   */
  function outbox({ peerSummary = new Set(), maxFrames, maxBytes = Infinity, localNowMs }) {
    if (!Number.isInteger(maxFrames) || maxFrames < 1) throw new RangeError('maxFrames ≥ 1 requerido (capacidad del contacto declarada)');
    const now = clock(localNowMs);
    const all = [...tombstones.values(), ...[...alerts.values()].filter((f) => now < f.expiresAtMs)]
      .filter((f) => !(f.kind === KIND.RETRACT && now >= f.expiresAtMs + MAX_TTL_MIN * 60000))
      .filter((f) => !peerSummary.has(`${f.alertId}:${f.kind}:${f.version}`))
      .sort((a, b) => forwardPriority(b) - forwardPriority(a));
    const out = []; let bytes = 0;
    for (const f of all) {
      if (out.length >= maxFrames || bytes + f.bytes.length > maxBytes) break;
      out.push(f.bytes); bytes += f.bytes.length;
    }
    lastContactAtMs = localNowMs;
    return out;
  }

  /** Lo que ve la persona, sin falsa seguridad. */
  function view({ localNowMs }) {
    const now = clock(localNowMs);
    const items = [];
    for (const f of alerts.values()) {
      const expired = now >= f.expiresAtMs;
      items.push({
        alertId: f.alertId, issuer: f.issuer, severity: f.severity, urgency: f.urgency, text: f.text,
        area: { lat: f.lat, lon: f.lon, radiusM: f.radiusM },
        state: expired ? 'EXPIRED' : 'ACTIVE_AS_OF_LAST_CONTACT',
        issuedAtMs: f.issuedAtMs, expiresAtMs: f.expiresAtMs, ageMin: Math.max(0, Math.round((now - f.issuedAtMs) / 60000)),
        // Honestidad: sin red no se puede saber si se ha retirado después del último contacto.
        caveat: 'Sin red no podemos confirmar que siga vigente: se retiraría al cruzarte con alguien que tenga la retirada, y deja de mostrarse al caducar.',
      });
    }
    for (const f of tombstones.values()) items.push({ alertId: f.alertId, issuer: f.issuer, state: 'RETRACTED', text: f.text, issuedAtMs: f.issuedAtMs });
    return { now, timeFloorMs, clockBehind: localNowMs < now, lastContactAtMs, items: items.sort((a, b) => (b.issuedAtMs ?? 0) - (a.issuedAtMs ?? 0)) };
  }

  return { ingest, outbox, summary, view, clock };
}
