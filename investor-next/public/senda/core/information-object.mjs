// @ts-check
/**
 * SENDA · Objeto de información universal (senda.information/v1).
 *
 * Identidad semántica separada de la representación de transporte. Un objeto puede cambiar de
 * protocolo (HTTP → MQTT → LoRa → SMS) sin cambiar de id lógico, y cada transformación queda en
 * `transformHistory` con lo que se conservó y lo que se perdió. Una transformación con pérdida
 * DEBE declarar los campos perdidos; no se descarta información en silencio.
 *
 * El objeto no pertenece a MQTT ni a SendaBundle: es el contrato semántico que el runtime y los
 * adaptadores representan. La integración con Event Fabric y SendaBundle se hace por adaptadores y
 * por el runtime, no acoplando la identidad a un sobre concreto.
 */

import { canonicalJson } from './event-fabric.mjs';
import { blake2b } from './blake2b.mjs';

export const INFORMATION_SCHEMA = 'senda.information/v1';
export const INFORMATION_CLASSIFICATIONS = Object.freeze(['PUBLIC', 'RESTRICTED', 'SENSITIVE', 'SIMULATION']);
export const INFORMATION_PRIORITIES = Object.freeze(['SOS', 'URGENT', 'NORMAL', 'BULK']);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const enc = new TextEncoder();
const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');

function identitySubject(input) {
  return {
    schema: INFORMATION_SCHEMA,
    semanticType: input.semanticType,
    source: input.source,
    destination: input.destination ?? null,
    createdAtMs: input.createdAtMs,
    classification: input.classification,
    payload: input.payload,
  };
}

export function informationIdentity(input) {
  return hex(blake2b(enc.encode(canonicalJson(identitySubject(input))), 32));
}

function validatePayload(payload) {
  if (!isObj(payload)) return ['payload debe ser objeto'];
  if (!['json', 'reference'].includes(payload.type)) return ['payload.type debe ser json o reference'];
  if (payload.type === 'json' && !isObj(payload.value)) return ['payload.value debe ser objeto'];
  if (payload.type === 'reference' && (!isStr(payload.uri) || !isStr(payload.hash))) return ['payload reference requiere uri y hash'];
  return [];
}

export function validateInformationObject(input) {
  const errors = [];
  if (!isObj(input)) return { ok: false, errors: ['objeto debe ser un objeto'] };
  if (input.schema !== undefined && input.schema !== INFORMATION_SCHEMA) errors.push(`schema debe ser ${INFORMATION_SCHEMA}`);
  if (input.id !== undefined && (!/^[a-f0-9]{64}$/.test(String(input.id)))) errors.push('id debe ser BLAKE2b-256 hexadecimal');
  if (!isStr(input.semanticType)) errors.push('semanticType requerido');
  if (!isObj(input.source) || !isStr(input.source.id)) errors.push('source.id requerido');
  if (input.destination !== null && input.destination !== undefined) {
    if (!isObj(input.destination) || (!isStr(input.destination.id) && !isStr(input.destination.service))) errors.push('destination requiere id o service');
  }
  if (!Number.isSafeInteger(input.createdAtMs) || input.createdAtMs <= 0) errors.push('createdAtMs inválido');
  if (input.expiresAtMs !== undefined && (!Number.isSafeInteger(input.expiresAtMs) || input.expiresAtMs <= input.createdAtMs)) errors.push('expiresAtMs debe ser posterior a createdAtMs');
  if (!INFORMATION_CLASSIFICATIONS.includes(input.classification)) errors.push('classification inválida');
  if (!INFORMATION_PRIORITIES.includes(input.priority)) errors.push('priority inválida');
  errors.push(...validatePayload(input.payload));
  if (input.routing !== undefined && !isObj(input.routing)) errors.push('routing debe ser objeto');
  if (input.delivery !== undefined && !isObj(input.delivery)) errors.push('delivery debe ser objeto');
  if (input.attachments !== undefined && !Array.isArray(input.attachments)) errors.push('attachments debe ser lista');
  if (input.transformHistory !== undefined && !Array.isArray(input.transformHistory)) errors.push('transformHistory debe ser lista');
  if (input.provenance !== undefined && !Array.isArray(input.provenance)) errors.push('provenance debe ser lista');
  return { ok: errors.length === 0, errors };
}

/**
 * Crea el objeto inmutable. Si se aporta `id`, se verifica que coincide con la identidad
 * semántica; no se acepta una identidad inventada.
 */
export function createInformationObject(input) {
  const check = validateInformationObject(input);
  if (!check.ok) throw new Error(`createInformationObject: ${check.errors.join('; ')}`);
  const expectedId = informationIdentity(input);
  if (input.id !== undefined && input.id !== expectedId) {
    throw new Error(`createInformationObject: id no coincide con la identidad semántica (${expectedId})`);
  }
  const obj = {
    schema: INFORMATION_SCHEMA,
    id: expectedId,
    semanticType: input.semanticType,
    source: Object.freeze({ ...input.source }),
    destination: input.destination ? Object.freeze({ ...input.destination }) : null,
    createdAtMs: input.createdAtMs,
    expiresAtMs: input.expiresAtMs ?? null,
    priority: input.priority,
    classification: input.classification,
    routing: Object.freeze({ ...(input.routing ?? {}) }),
    delivery: Object.freeze({ requireAck: input.delivery?.requireAck !== false, requireReceipt: input.delivery?.requireReceipt !== false, ...(input.delivery ?? {}) }),
    payload: Object.freeze({ ...input.payload, ...(input.payload.value ? { value: Object.freeze({ ...input.payload.value }) } : {}) }),
    attachments: Object.freeze((input.attachments ?? []).map((a) => Object.freeze({ ...a }))),
    representation: input.representation ? Object.freeze({ ...input.representation }) : null,
    transformHistory: Object.freeze((input.transformHistory ?? []).map((t) => Object.freeze({ ...t }))),
    provenance: Object.freeze((input.provenance ?? []).map((p) => (isObj(p) ? Object.freeze({ ...p }) : p))),
    storage: input.storage ? Object.freeze({ ...input.storage }) : null,
  };
  return Object.freeze(obj);
}

/** Fija la representación inicial sin cambiar la identidad semántica. */
export function withRepresentation(object, representation) {
  const check = validateInformationObject(object);
  if (!check.ok) throw new Error(`withRepresentation: ${check.errors.join('; ')}`);
  if (!isObj(representation) || !isStr(representation.protocol) || !isStr(representation.mediaType)) {
    throw new Error('withRepresentation: protocol y mediaType requeridos');
  }
  return Object.freeze({ ...object, representation: Object.freeze({ ...representation, semanticComplete: representation.semanticComplete !== false }) });
}

/**
 * Registra una transformación de representación. La identidad no cambia.
 * `lossless:false` exige `fieldsLost` no vacío; `lossless:true` exige `fieldsLost` vacío.
 */
/** @param {any} object @param {any} [options] */
export function transformInformationObject(object, {
  id,
  fromProtocol,
  toProtocol,
  lossless,
  fieldsPreserved = [],
  fieldsLost = [],
  atMs = Date.now(),
  adapterId = null,
  note = null,
  representation = null,
} = {}) {
  if (!isStr(id) || !isStr(fromProtocol) || !isStr(toProtocol)) throw new Error('transformInformationObject: id, fromProtocol y toProtocol requeridos');
  if (typeof lossless !== 'boolean') throw new Error('transformInformationObject: lossless booleano requerido');
  if (!Array.isArray(fieldsPreserved) || !Array.isArray(fieldsLost)) throw new Error('transformInformationObject: fieldsPreserved/fieldsLost deben ser listas');
  if (lossless && fieldsLost.length > 0) throw new Error('transformInformationObject: lossless no puede declarar campos perdidos');
  if (!lossless && fieldsLost.length === 0) throw new Error('transformInformationObject: LOSSY_WITHOUT_DECLARED_LOSS (declara fieldsLost)');
  const entry = Object.freeze({
    id,
    fromProtocol,
    toProtocol,
    lossless,
    fieldsPreserved: Object.freeze([...fieldsPreserved]),
    fieldsLost: Object.freeze([...fieldsLost]),
    atMs,
    adapterId,
    note,
  });
  return Object.freeze({
    ...object,
    representation: representation ? Object.freeze({ ...representation, semanticComplete: lossless }) : object.representation,
    transformHistory: Object.freeze([...object.transformHistory, entry]),
  });
}

/** Expande o reemplaza la procedencia del objeto sin tocar su identidad. */
export function withProvenance(object, entry) {
  return Object.freeze({ ...object, provenance: Object.freeze([...object.provenance, isObj(entry) ? Object.freeze({ ...entry }) : entry]) });
}

export function informationObjectSummary(object) {
  return Object.freeze({
    id: object.id,
    semanticType: object.semanticType,
    source: object.source,
    destination: object.destination,
    priority: object.priority,
    classification: object.classification,
    createdAtMs: object.createdAtMs,
    expiresAtMs: object.expiresAtMs,
    representation: object.representation,
    transforms: object.transformHistory.length,
    semanticComplete: object.transformHistory.every((t) => t.lossless),
    fieldsLost: [...new Set(object.transformHistory.flatMap((t) => t.fieldsLost))],
    provenanceEntries: object.provenance.length,
  });
}
