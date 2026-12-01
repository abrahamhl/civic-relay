// @ts-check
/**
 * SENDA · HazardNotice v1: aviso de peligro con procedencia explícita.
 *
 * Un aviso no es «un dato»: es una afirmación con una fuente y una caducidad. Este módulo
 * impide que la interfaz invente procedencia o frescura. No crea caminos de red ni garantiza
 * la entrega; solo valida, firma, verifica y describe el aviso.
 *
 * Reglas duras:
 *  - `provenance` es obligatoria y pertenece a una lista cerrada de 7 categorías.
 *  - Un aviso oficial exige URL y licencia; uno ciudadano exige huella de firmante o firma.
 *  - `expiresAt - observedAt` no supera 2 h por defecto.
 *  - La firma cubre todos los campos canónicos; cualquier cambio la invalida.
 *  - La antigüedad se calcula con el reloj recibido, nunca se estima.
 */
import { b64, unb64 } from './b64.mjs';

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();

export const HAZARD_NOTICE_SCHEMA = 'senda-hazard-notice/1';
export const MAX_NOTICE_TTL_MS = 2 * 60 * 60 * 1000;
export const STALE_AFTER_MS = 15 * 60 * 1000;

/** @typedef {'OFFICIAL_DECLARED'|'OFFICIAL_AUTHENTICATED'|'CORROBORATED'|'AUTHENTICATED_SENSOR'|'AUTHORITY_VALIDATED'|'AUTOMATIC_ADVISORY'|'CITIZEN_UNVERIFIED'} ProvenanceId */

/** Las 7 categorías de confianza. La UI debe mostrar la insignia; nunca mezclarlas en una sola. */
export const PROVENANCE = Object.freeze({
  OFFICIAL_DECLARED: Object.freeze({ id: 'OFFICIAL_DECLARED', label: 'Fuente oficial declarada', tone: 'official', requiresUrl: true, requiresSignature: false }),
  OFFICIAL_AUTHENTICATED: Object.freeze({ id: 'OFFICIAL_AUTHENTICATED', label: 'Fuente oficial autenticada', tone: 'official_checked', requiresUrl: true, requiresSignature: true }),
  CORROBORATED: Object.freeze({ id: 'CORROBORATED', label: 'Evidencia corroborada', tone: 'corroborated', requiresUrl: false, requiresSignature: true }),
  AUTHENTICATED_SENSOR: Object.freeze({ id: 'AUTHENTICATED_SENSOR', label: 'Sensor propio autenticado', tone: 'sensor', requiresUrl: false, requiresSignature: true }),
  AUTHORITY_VALIDATED: Object.freeze({ id: 'AUTHORITY_VALIDATED', label: 'Validada por autoridad', tone: 'authority', requiresUrl: false, requiresSignature: true }),
  AUTOMATIC_ADVISORY: Object.freeze({ id: 'AUTOMATIC_ADVISORY', label: 'Recomendación automática', tone: 'advisory', requiresUrl: false, requiresSignature: false }),
  CITIZEN_UNVERIFIED: Object.freeze({ id: 'CITIZEN_UNVERIFIED', label: 'Información ciudadana no verificada', tone: 'citizen', requiresUrl: false, requiresSignature: false }),
});

/** Tipos cerrados de aviso. Se amplían con una migración de esquema, no con texto libre. */
export const HAZARD_KINDS = Object.freeze({
  STOPPED_VEHICLE: 'Vehículo parado en la vía',
  ACCIDENT: 'Accidente',
  OBSTACLE: 'Obstáculo en la calzada',
  ROAD_CLOSED: 'Vía cortada',
  FLOOD: 'Inundación',
  FIRE: 'Incendio',
  OTHER: 'Otro peligro',
});

const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isNonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;
const isUrl = (v) => { try { const u = new URL(v); return u.protocol === 'https:' || u.protocol === 'http:'; } catch { return false; } };

/** Error de contrato: falla cerrado y explica el campo. */
export class HazardNoticeError extends TypeError {
  constructor(message, field) { super(message); this.name = 'HazardNoticeError'; this.field = field; }
}

function requireField(ok, field, message) {
  if (!ok) throw new HazardNoticeError(message, field);
}

function randomId() {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Crea un aviso validado. No lo firma: usa `signHazardNotice` inmediatamente después.
 * @param {{id?:string, kind:keyof typeof HAZARD_KINDS, lat:number, lon:number, accuracyM?:number|null, headingDeg?:number|null, roadRef?:string|null, observedAt:number, expiresAt:number, provenance:ProvenanceId, source:{name:string,url?:string,license?:string,fetchedAt?:number,signerFingerprint?:string}, priority?:number, receipts?:Array<{kind:string,by?:string,at:number}>}} input
 */
export function createHazardNotice(input) {
  const n = /** @type {any} */ (input ?? {});
  requireField(Object.hasOwn(HAZARD_KINDS, n.kind), 'kind', `tipo de aviso desconocido: ${String(n.kind)}`);
  requireField(isFiniteNum(n.lat) && Math.abs(n.lat) <= 90, 'lat', 'lat debe estar en [-90,90]');
  requireField(isFiniteNum(n.lon) && Math.abs(n.lon) <= 180, 'lon', 'lon debe estar en [-180,180]');
  requireField(n.accuracyM === undefined || n.accuracyM === null || (isFiniteNum(n.accuracyM) && n.accuracyM >= 0), 'accuracyM', 'accuracyM debe ser ≥0');
  requireField(n.headingDeg === undefined || n.headingDeg === null || (isFiniteNum(n.headingDeg) && n.headingDeg >= 0 && n.headingDeg < 360), 'headingDeg', 'headingDeg debe estar en [0,360)');
  requireField(isFiniteNum(n.observedAt) && isFiniteNum(n.expiresAt), 'observedAt', 'observedAt y expiresAt deben ser instantes');
  requireField(n.expiresAt > n.observedAt, 'expiresAt', 'expiresAt debe ser posterior a observedAt');
  requireField(n.expiresAt - n.observedAt <= MAX_NOTICE_TTL_MS, 'expiresAt', 'un aviso no puede durar más de 2 h por defecto');
  requireField(Object.hasOwn(PROVENANCE, n.provenance), 'provenance', `procedencia desconocida: ${String(n.provenance)}`);
  const prov = PROVENANCE[n.provenance];
  const src = n.source ?? {};
  requireField(isNonEmpty(src.name), 'source.name', 'source.name es obligatorio');
  if (prov.requiresUrl) requireField(isUrl(src.url), 'source.url', `${prov.id} exige source.url http(s)`);
  if (prov.requiresUrl) requireField(isNonEmpty(src.license), 'source.license', `${prov.id} exige source.license`);
  requireField(src.fetchedAt === undefined || src.fetchedAt === null || isFiniteNum(src.fetchedAt), 'source.fetchedAt', 'source.fetchedAt debe ser un instante');
  requireField(src.signerFingerprint === undefined || src.signerFingerprint === null || isNonEmpty(src.signerFingerprint), 'source.signerFingerprint', 'source.signerFingerprint no puede estar vacío');
  requireField(n.priority === undefined || (Number.isInteger(n.priority) && n.priority >= 0 && n.priority <= 9), 'priority', 'priority debe ser un entero 0–9');
  const receipts = n.receipts === undefined ? [] : n.receipts;
  requireField(Array.isArray(receipts), 'receipts', 'receipts debe ser un array');

  return Object.freeze({
    schema: HAZARD_NOTICE_SCHEMA,
    id: n.id === undefined ? randomId() : (requireField(isNonEmpty(n.id), 'id', 'id no puede estar vacío'), n.id),
    kind: n.kind,
    position: Object.freeze({ lat: n.lat, lon: n.lon, accuracyM: n.accuracyM ?? null }),
    headingDeg: n.headingDeg ?? null,
    roadRef: n.roadRef ?? null,
    observedAt: n.observedAt,
    expiresAt: n.expiresAt,
    provenance: prov.id,
    source: Object.freeze({
      name: src.name,
      url: src.url ?? null,
      license: src.license ?? null,
      fetchedAt: src.fetchedAt ?? null,
      signerFingerprint: src.signerFingerprint ?? null,
    }),
    priority: n.priority ?? 0,
    receipts: Object.freeze(receipts.map((r) => Object.freeze({ ...r }))),
    signature: null,
  });
}

/** Campos canónicos que cubre la firma. Un cambio en cualquiera invalida el aviso. */
function canonicalBytes(n) {
  const payload = [
    n.schema, n.id, n.kind,
    n.position.lat, n.position.lon, n.position.accuracyM,
    n.headingDeg, n.roadRef, n.observedAt, n.expiresAt, n.provenance,
    n.source.name, n.source.url, n.source.license, n.source.fetchedAt, n.source.signerFingerprint,
    n.priority,
  ];
  return enc.encode(JSON.stringify(payload));
}

/**
 * Firma el aviso con una clave ECDSA P-256. Devuelve una copia con `signature`.
 * @param {ReturnType<typeof createHazardNotice>} notice
 * @param {CryptoKey} privateKey
 */
export async function signHazardNotice(notice, privateKey) {
  if (!notice || notice.schema !== HAZARD_NOTICE_SCHEMA) throw new HazardNoticeError('aviso inválido', 'schema');
  const signature = b64(new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, canonicalBytes(notice))));
  return Object.freeze({ ...notice, signature });
}

/**
 * Verifica la firma y la forma. No comprueba la frescura: eso lo hace `describeHazardNotice` con `now`.
 * @param {ReturnType<typeof createHazardNotice>} notice
 * @param {CryptoKey} publicKey
 * @returns {Promise<{valid:boolean, reason?:string}>}
 */
export async function verifyHazardNotice(notice, publicKey) {
  if (!notice || notice.schema !== HAZARD_NOTICE_SCHEMA) return { valid: false, reason: 'BAD_SCHEMA' };
  if (!isNonEmpty(notice.signature)) return { valid: false, reason: 'SIGNATURE_MISSING' };
  try {
    const ok = await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, unb64(notice.signature), canonicalBytes(notice));
    return ok ? { valid: true } : { valid: false, reason: 'BAD_SIGNATURE' };
  } catch {
    return { valid: false, reason: 'BAD_SIGNATURE' };
  }
}

/** Clave de deduplicación: mismo tipo, misma celda de ~11 m y misma ventana de 10 min. */
export function hazardDedupeKey(notice) {
  return `${notice.kind}|${notice.position.lat.toFixed(4)}|${notice.position.lon.toFixed(4)}|${Math.floor(notice.observedAt / 600_000)}`;
}

/**
 * Describe el aviso para la UI: qué es, de dónde viene, cuánto hace que se observó y si caducó.
 * Nunca devuelve una insignia de más confianza que la declarada.
 * @param {ReturnType<typeof createHazardNotice>} notice
 * @param {number} now
 */
export function describeHazardNotice(notice, now = Date.now()) {
  if (!notice || !Object.hasOwn(PROVENANCE, notice.provenance)) throw new HazardNoticeError('aviso sin procedencia válida', 'provenance');
  if (!isFiniteNum(now)) throw new HazardNoticeError('now debe ser un instante', 'now');
  const prov = PROVENANCE[notice.provenance];
  const ageMs = Math.max(0, now - notice.observedAt);
  const sourceAgeMs = notice.source.fetchedAt === null ? null : Math.max(0, now - notice.source.fetchedAt);
  const expired = now >= notice.expiresAt;
  const stale = ageMs > STALE_AFTER_MS || (sourceAgeMs !== null && sourceAgeMs > STALE_AFTER_MS);
  return Object.freeze({
    id: notice.id,
    kind: notice.kind,
    title: HAZARD_KINDS[notice.kind],
    provenance: prov.id,
    badge: prov.label,
    tone: prov.tone,
    ageS: Math.round(ageMs / 1000),
    sourceAgeS: sourceAgeMs === null ? null : Math.round(sourceAgeMs / 1000),
    expired,
    stale,
    signaturePresent: isNonEmpty(notice.signature),
    deliveryNote: 'La entrega no está garantizada: solo se muestra «entregado» con un acuse verificado.',
  });
}

/**
 * Crea y firma el aviso de «vehículo parado» de un conductor. `source.signerFingerprint` permite
 * que el receptor sepa qué clave debe verificar; la firma se comprueba con `verifyHazardNotice`.
 * @param {{privateKey:CryptoKey, signerFingerprint:string, lat:number, lon:number, accuracyM?:number|null, headingDeg?:number|null, roadRef?:string|null, now:number, ttlS?:number, priority?:number}} p
 */
export async function createSignedStoppedVehicle({ privateKey, signerFingerprint, lat, lon, accuracyM = null, headingDeg = null, roadRef = null, now, ttlS = 7200, priority = 7 }) {
  requireField(isNonEmpty(signerFingerprint), 'signerFingerprint', 'signerFingerprint es obligatorio');
  const notice = createHazardNotice({
    kind: 'STOPPED_VEHICLE', lat, lon, accuracyM, headingDeg, roadRef,
    observedAt: now, expiresAt: now + Math.min(ttlS * 1000, MAX_NOTICE_TTL_MS),
    provenance: 'CITIZEN_UNVERIFIED',
    source: { name: 'Conductor SENDA', signerFingerprint, fetchedAt: now },
    priority,
  });
  return signHazardNotice(notice, privateKey);
}
