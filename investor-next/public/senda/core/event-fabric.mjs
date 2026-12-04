// @ts-check
/**
 * SENDA · Event Fabric v1 — contrato común para todo lo que el sistema observa, deriva o recibe.
 *
 * Objetivo de convergencia: que transporte, evidencia, sensores, informes humanos y coordinación
 * intercambien un mismo sobre versionado, con procedencia e integridad explícitas, sin convertir
 * automáticamente una observación en un hecho verificado.
 *
 * Reglas duras:
 *  - `integrity` describe si el sobre conserva su integridad; NO dice si el contenido es cierto.
 *  - `confidence` describe la confianza declarada en el contenido; NO sustituye a la corroboración.
 *  - Un evento recién creado solo puede estar en `RAW` o `INTEGRITY_VERIFIED`. Los estados
 *    `CORROBORATED`, `CONTESTED`, `SOURCE_ANOMALY`, etc. los asigna el motor de confianza.
 *  - `eventId` es determinista sobre el contenido canónico; el mismo contenido produce el mismo id.
 *  - `expiresAtMs` es obligatorio: ningún evento vive para siempre.
 *
 * Sin dependencias externas; funciona en Node y navegador.
 */

import { RELIABILITY, CREDIBILITY } from './intel-core.mjs';

export const EVENT_SCHEMA = 'senda.event/v1';

export const EVENT_CLASSES = Object.freeze([
  'RAW_OBSERVATION',
  'DERIVED',
  'PREDICTION',
  'HUMAN_REPORT',
  'INDEPENDENT_CORROBORATION',
]);

export const EVENT_STATUSES = Object.freeze([
  'RAW',
  'INTEGRITY_VERIFIED',
  'AUTHENTIC_UNVERIFIED',
  'CORROBORATED',
  'CONTESTED',
  'SOURCE_ANOMALY',
  'INTEGRITY_FAILED',
  'REVOKED',
  'EXPIRED',
  'REFUTED',
  'INVALID_EVENT',
]);

export const CLASSIFICATIONS = Object.freeze(['PUBLIC', 'RESTRICTED', 'SENSITIVE', 'SIMULATION']);
export const INTEGRITY_ALGORITHMS = Object.freeze(['NONE', 'SHA-256', 'Ed25519', 'COSE_Sign1']);

const enc = new TextEncoder();
const HEX64 = /^[a-f0-9]{64}$/;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

/** JSON canónico (claves ordenadas) para identidad y sellos. Rechaza valores ambiguos. */
export function canonicalJson(value) {
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'boolean') return value ? 'true' : 'false';
  if (t === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('canonicalJson: número no finito');
    return Object.is(value, -0) ? '0' : JSON.stringify(value);
  }
  if (t === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (t === 'object') {
    if (value instanceof Date || value instanceof Uint8Array) {
      throw new TypeError('canonicalJson: usa cadenas ISO o base64, no Date/Uint8Array');
    }
    const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  throw new TypeError(`canonicalJson: tipo no permitido (${t})`);
}

/** @param {string} text */
async function sha256Hex(text) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', enc.encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** @param {any} v */
const isObject = (v) => v && typeof v === 'object' && !Array.isArray(v);
/** @param {any} v */
const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;
/** @param {any} v */
const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);
/** @param {any} v */
const isSafeInt = (v) => Number.isSafeInteger(v);

function validateSource(source) {
  const errors = [];
  if (!isObject(source)) return ['source debe ser un objeto'];
  if (!isNonEmptyString(source.id)) errors.push('source.id requerido');
  if (source.kind !== undefined && !isNonEmptyString(source.kind)) errors.push('source.kind debe ser cadena no vacía');
  if (source.reliability !== undefined && !(source.reliability in RELIABILITY)) errors.push('source.reliability debe ser A–F');
  if (source.credibility !== undefined && !(String(source.credibility) in CREDIBILITY)) errors.push('source.credibility debe ser 1–6');
  if (source.root !== undefined && !isNonEmptyString(source.root)) errors.push('source.root debe ser cadena no vacía');
  return errors;
}

function validateGeography(geography) {
  if (geography === null || geography === undefined) return [];
  const errors = [];
  if (!isObject(geography)) return ['geography debe ser null u objeto'];
  if (!isFiniteNumber(geography.lat) || geography.lat < -90 || geography.lat > 90) errors.push('geography.lat fuera de rango');
  if (!isFiniteNumber(geography.lon) || geography.lon < -180 || geography.lon > 180) errors.push('geography.lon fuera de rango');
  if (geography.accuracyM !== undefined && (!isFiniteNumber(geography.accuracyM) || geography.accuracyM < 0)) errors.push('geography.accuracyM inválido');
  if (geography.geohash !== undefined && !isNonEmptyString(geography.geohash)) errors.push('geography.geohash inválido');
  return errors;
}

function validateAuthorization(authorization) {
  if (authorization === null || authorization === undefined) return [];
  if (!isObject(authorization)) return ['authorization debe ser null u objeto'];
  const errors = [];
  if (!isNonEmptyString(authorization.requiredRole)) errors.push('authorization.requiredRole requerido');
  if (authorization.capability !== undefined && !isNonEmptyString(authorization.capability)) errors.push('authorization.capability inválido');
  return errors;
}

/**
 * Validación estructural sincronizada con `createEvent`. No recalcula el id (ver `verifyEventId`).
 * @param {any} event
 */
export function validateEvent(event) {
  const errors = [];
  if (!isObject(event)) return { ok: false, errors: ['evento no es un objeto'] };
  if (event.schema !== EVENT_SCHEMA) errors.push(`schema debe ser ${EVENT_SCHEMA}`);
  if (!HEX64.test(String(event.eventId))) errors.push('eventId debe ser SHA-256 hexadecimal');
  if (!isNonEmptyString(event.type)) errors.push('type requerido');
  if (!EVENT_CLASSES.includes(event.eventClass)) errors.push('eventClass no válido');
  if (!isNonEmptyString(event.originSubsystem)) errors.push('originSubsystem requerido');
  errors.push(...validateSource(event.source));
  if (!isSafeInt(event.observedAtMs) || event.observedAtMs <= 0) errors.push('observedAtMs inválido');
  if (!isSafeInt(event.receivedAtMs) || event.receivedAtMs <= 0) errors.push('receivedAtMs inválido');
  if (isSafeInt(event.observedAtMs) && isSafeInt(event.receivedAtMs) && event.receivedAtMs < event.observedAtMs - CLOCK_SKEW_MS) {
    errors.push('receivedAtMs anterior a observedAtMs fuera de la tolerancia de reloj');
  }
  errors.push(...validateGeography(event.geography));
  if (!isFiniteNumber(event.confidence) || event.confidence < 0 || event.confidence > 1) errors.push('confidence debe estar en [0,1]');
  if (!isNonEmptyString(event.confidenceBasis)) errors.push('confidenceBasis requerido (explica la confianza, no la inventa)');
  if (!Array.isArray(event.provenance) || event.provenance.length === 0 || event.provenance.some((p) => !isNonEmptyString(p))) {
    errors.push('provenance debe ser una lista no vacía de cadenas');
  }
  if (!isObject(event.integrity)) {
    errors.push('integrity requerido');
  } else {
    if (!INTEGRITY_ALGORITHMS.includes(event.integrity.algorithm)) errors.push('integrity.algorithm no válido');
    if (event.integrity.algorithm === 'NONE') {
      if (event.integrity.digestHex != null) errors.push('integrity NONE no debe llevar digestHex');
    } else if (event.integrity.algorithm === 'SHA-256') {
      if (!HEX64.test(String(event.integrity.digestHex))) errors.push('integrity.digestHex SHA-256 requerido');
    } else if (!isNonEmptyString(event.integrity.signerKid)) {
      errors.push('integridad firmada requiere signerKid');
    }
    if (typeof event.integrity.verified !== 'boolean') errors.push('integrity.verified debe ser booleano');
  }
  if (!isSafeInt(event.expiresAtMs) || event.expiresAtMs <= event.observedAtMs) errors.push('expiresAtMs debe ser posterior a observedAtMs');
  if (!CLASSIFICATIONS.includes(event.classification)) errors.push('classification no válida');
  errors.push(...validateAuthorization(event.authorization));
  if (!isObject(event.payload)) errors.push('payload debe ser un objeto');
  if (!EVENT_STATUSES.includes(event.status)) errors.push('status no válido');
  return { ok: errors.length === 0, errors };
}

/** Campos que definen el id determinista (todo el sobre, sin el propio id). */
function eventIdentitySubject(base) {
  const { digestHex, ...integrity } = base.integrity ?? {};
  return {
    schema: base.schema,
    type: base.type,
    eventClass: base.eventClass,
    originSubsystem: base.originSubsystem,
    source: base.source,
    observedAtMs: base.observedAtMs,
    receivedAtMs: base.receivedAtMs,
    geography: base.geography,
    confidence: base.confidence,
    confidenceBasis: base.confidenceBasis,
    provenance: base.provenance,
    integrity,
    expiresAtMs: base.expiresAtMs,
    classification: base.classification,
    authorization: base.authorization,
    payload: base.payload,
    status: base.status,
  };
}

/** Sujeto del sello SHA-256: el sobre completo menos el propio digest. */
function integritySubject(event) {
  const { integrity, ...rest } = event;
  const { digestHex, ...withoutDigest } = integrity ?? {};
  return { ...rest, integrity: withoutDigest };
}

/** @param {any} event */
export async function computeEventDigest(event) {
  return sha256Hex(canonicalJson(integritySubject(event)));
}

/** Recalcula el id y comprueba que nadie ha cambiado el contenido sin cambiar el id. */
export async function verifyEventId(event) {
  const expected = await sha256Hex(canonicalJson(eventIdentitySubject(event)));
  return { ok: expected === event?.eventId, expected, actual: event?.eventId ?? null };
}

/** Comprueba el sello SHA-256 del evento (integridad del sobre, no autenticidad). */
export async function verifyEventDigest(event) {
  if (event?.integrity?.algorithm !== 'SHA-256' || !event?.integrity?.digestHex) {
    return { ok: false, reason: 'NO_SHA256_DIGEST' };
  }
  const actual = await computeEventDigest(event);
  return {
    ok: actual === event.integrity.digestHex,
    expected: event.integrity.digestHex,
    actual,
  };
}

/**
 * Crea un evento inmutable y versionado.
 * @param {{
 *   type: string,
 *   eventClass: string,
 *   originSubsystem: string,
 *   source: {id:string, kind?:string, reliability?:string, credibility?:number|string, root?:string},
 *   observedAtMs: number,
 *   receivedAtMs?: number,
 *   geography?: {lat:number, lon:number, accuracyM?:number, geohash?:string}|null,
 *   confidence: number,
 *   confidenceBasis: string,
 *   provenance: string[],
 *   integrity?: {algorithm?:string, digestHex?:string|null, verified?:boolean, signerKid?:string},
 *   expiresAtMs: number,
 *   classification?: string,
 *   authorization?: {requiredRole:string, capability?:string}|null,
 *   payload: Record<string, any>,
 *   status?: 'RAW'|'INTEGRITY_VERIFIED'
 * }} input
 */
export async function createEvent(input) {
  if (!isObject(input)) throw new TypeError('createEvent: entrada requerida');
  const status = input.status ?? 'RAW';
  if (!['RAW', 'INTEGRITY_VERIFIED'].includes(status)) {
    throw new Error('createEvent: un evento nuevo no puede autodeclararse verificado/corroborado');
  }
  const integrityInput = {
    algorithm: input.integrity?.algorithm ?? 'SHA-256',
    digestHex: input.integrity?.digestHex ?? null,
    verified: input.integrity?.verified ?? false,
    ...(input.integrity?.signerKid ? { signerKid: input.integrity.signerKid } : {}),
  };
  if (integrityInput.algorithm === 'SHA-256') {
    integrityInput.verified = true;
    integrityInput.digestHex = null;
  }
  const base = {
    schema: EVENT_SCHEMA,
    type: input.type,
    eventClass: input.eventClass,
    originSubsystem: input.originSubsystem,
    source: { ...input.source },
    observedAtMs: input.observedAtMs,
    receivedAtMs: input.receivedAtMs ?? input.observedAtMs,
    geography: input.geography ?? null,
    confidence: input.confidence,
    confidenceBasis: input.confidenceBasis,
    provenance: [...(input.provenance ?? [])],
    integrity: integrityInput,
    expiresAtMs: input.expiresAtMs,
    classification: input.classification ?? 'RESTRICTED',
    authorization: input.authorization ?? null,
    payload: { ...input.payload },
    status,
  };
  // Valida forma antes de calcular el id, para dar errores claros. El digest real se calcula después.
  const preIntegrity = integrityInput.algorithm === 'SHA-256'
    ? { ...integrityInput, digestHex: '0'.repeat(64) }
    : integrityInput;
  const pre = validateEvent({ ...base, integrity: preIntegrity, eventId: '0'.repeat(64) });
  if (!pre.ok) throw new Error(`createEvent: ${pre.errors.join('; ')}`);
  const eventId = await sha256Hex(canonicalJson(eventIdentitySubject(base)));
  const event = { ...base, eventId };
  if (integrityInput.algorithm === 'SHA-256') {
    event.integrity = { ...integrityInput, digestHex: await computeEventDigest(event), verified: true };
  }
  const check = validateEvent(event);
  if (!check.ok) throw new Error(`createEvent: ${check.errors.join('; ')}`);
  return Object.freeze({
    ...event,
    source: Object.freeze({ ...event.source }),
    geography: event.geography ? Object.freeze({ ...event.geography }) : null,
    provenance: Object.freeze([...event.provenance]),
    integrity: Object.freeze({ ...event.integrity }),
    authorization: event.authorization ? Object.freeze({ ...event.authorization }) : null,
    payload: Object.freeze({ ...event.payload }),
  });
}

/**
 * Vista para operador: qué, dónde, cuándo, con qué integridad y con qué confianza.
 * No decide verdad; solo hace explícitos los campos que un panel debe mostrar.
 * @param {any} event
 */
export function eventToOperatorView(event) {
  const v = validateEvent(event);
  return Object.freeze({
    eventId: event?.eventId ?? null,
    schema: event?.schema ?? null,
    what: event?.payload?.summary ?? event?.type ?? null,
    where: event?.geography ? { lat: event.geography.lat, lon: event.geography.lon, accuracyM: event.geography.accuracyM ?? null } : null,
    whenObserved: isSafeInt(event?.observedAtMs) ? new Date(event.observedAtMs).toISOString() : null,
    whenReceived: isSafeInt(event?.receivedAtMs) ? new Date(event.receivedAtMs).toISOString() : null,
    eventClass: event?.eventClass ?? null,
    source: event?.source ? { id: event.source.id, reliability: event.source.reliability ?? null, credibility: event.source.credibility ?? null } : null,
    integrity: event?.integrity ? { algorithm: event.integrity.algorithm, verified: event.integrity.verified } : null,
    confidence: event?.confidence ?? null,
    confidenceBasis: event?.confidenceBasis ?? null,
    status: event?.status ?? null,
    classification: event?.classification ?? null,
    authorizationRequired: event?.authorization?.requiredRole ?? null,
    provenance: event?.provenance ? [...event.provenance] : [],
    valid: v.ok,
    validationErrors: v.errors,
  });
}
