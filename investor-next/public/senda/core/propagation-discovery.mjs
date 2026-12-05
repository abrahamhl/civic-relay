// @ts-check
/**
 * SENDA · Descubrimiento federado de capacidades (UF-03).
 *
 * No hay un servidor central. Cada participante puede publicar anuncios de capacidad firmables,
 * con dominio de red, endpoints, TTL y huella determinista. Los registros:
 *  - caducan (una capacidad vieja no se anuncia como actual),
 *  - se reconcilian por huella (misma capacidad = mismo fingerprint),
 *  - se propagan por gossip anti-entropía con digest,
 *  - se descubren de endpoints remotos reales (`/.well-known/senda-capabilities.json`).
 *
 * Límites honestos:
 *  - No hay consenso bizantino ni reputación global: la confianza en un anuncio es explícita.
 *  - Un anuncio es una DECLARACIÓN descubierta, no una prueba de conectividad. La evidencia
 *    resultante es `DISCOVERED_CAPABILITY`; nunca se promociona a sonda activa.
 *  - No se inventan endpoints ni TTL: si faltan, se rechaza.
 */

import { canonicalJson } from './event-fabric.mjs';
import { blake2b } from './blake2b.mjs';
import { createCapabilityDescriptor } from './capability-model.mjs';
import { discoveredEvidence } from './evidence-model.mjs';

export const DISCOVERY_SCHEMA = 'senda.capability-advertisement/v1';
export const DISCOVERY_GOSSIP_SCHEMA = 'senda.capability-gossip/v1';
export const DISCOVERY_WELL_KNOWN = '/.well-known/senda-capabilities.json';

const enc = new TextEncoder();
const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v) => Number.isSafeInteger(v);

function adIdentitySubject(ad) {
  return {
    schema: DISCOVERY_SCHEMA,
    nodeId: ad.nodeId,
    fingerprint: ad.fingerprint,
    domain: ad.domain,
    endpoints: ad.endpoints,
    issuedAtMs: ad.issuedAtMs,
    expiresAtMs: ad.expiresAtMs,
    originId: ad.originId,
  };
}

function validateEndpoint(endpoint, index) {
  const errors = [];
  if (!isObj(endpoint)) return [`endpoints[${index}] debe ser objeto`];
  if (!isStr(endpoint.transport)) errors.push(`endpoints[${index}].transport requerido`);
  if (!isStr(endpoint.address)) errors.push(`endpoints[${index}].address requerido`);
  if (endpoint.protocol !== undefined && endpoint.protocol !== null && !isStr(endpoint.protocol)) errors.push(`endpoints[${index}].protocol inválido`);
  return errors;
}

export function validateAdvertisement(ad) {
  const errors = [];
  if (!isObj(ad)) return { ok: false, errors: ['anuncio debe ser objeto'] };
  if (ad.schema !== undefined && ad.schema !== DISCOVERY_SCHEMA) errors.push(`schema debe ser ${DISCOVERY_SCHEMA}`);
  if (!isStr(ad.adId)) errors.push('adId requerido');
  if (!isStr(ad.nodeId)) errors.push('nodeId requerido');
  if (!isStr(ad.domain)) errors.push('domain requerido');
  if (!isStr(ad.fingerprint)) errors.push('fingerprint requerido');
  if (!isInt(ad.issuedAtMs) || ad.issuedAtMs <= 0) errors.push('issuedAtMs inválido');
  if (!isInt(ad.expiresAtMs) || ad.expiresAtMs <= ad.issuedAtMs) errors.push('expiresAtMs debe ser posterior');
  if (!Array.isArray(ad.endpoints) || ad.endpoints.length === 0) errors.push('endpoints no vacío requerido');
  else ad.endpoints.forEach((e, i) => errors.push(...validateEndpoint(e, i)));
  if (!isObj(ad.descriptor)) {
    errors.push('descriptor requerido');
  } else {
    // El descriptor de un anuncio ya está construido (incluye defaults y fingerprint); se
    // valida su forma construida, no la forma cruda de createCapabilityDescriptor.
    if (ad.descriptor.schema !== 'senda.capability/v1') errors.push('descriptor.schema debe ser senda.capability/v1');
    if (!isStr(ad.descriptor.nodeId)) errors.push('descriptor.nodeId requerido');
    if (!isStr(ad.descriptor.fingerprint)) errors.push('descriptor.fingerprint requerido');
    if (!Array.isArray(ad.descriptor.interfaces) || ad.descriptor.interfaces.length === 0) errors.push('descriptor.interfaces no vacío requerido');
    if (ad.descriptor.nodeId !== undefined && ad.nodeId !== undefined && ad.descriptor.nodeId !== ad.nodeId) errors.push('descriptor.nodeId debe coincidir con nodeId');
    if (ad.descriptor.fingerprint !== undefined && ad.fingerprint !== undefined && ad.descriptor.fingerprint !== ad.fingerprint) errors.push('descriptor.fingerprint debe coincidir');
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Crea un anuncio inmutable con id determinista.
 * @param {any} descriptor
 * @param {{domain:string, ttlMs:number, issuedAtMs?:number, originId?:string,
 *          endpoints:Array<{transport:string,address:string,protocol?:string}>}} options
 */
export function createCapabilityAdvertisement(descriptor, options = /** @type {any} */ ({})) {
  const input = descriptor?.schema === 'senda.capability/v1' ? descriptor : createCapabilityDescriptor(descriptor);
  const { domain, ttlMs, issuedAtMs = Date.now(), originId = input.nodeId, endpoints } = options;
  if (!isStr(domain)) throw new Error('createCapabilityAdvertisement: domain requerido');
  if (!isInt(ttlMs) || ttlMs <= 0) throw new Error('createCapabilityAdvertisement: ttlMs entero > 0 requerido');
  if (!Array.isArray(endpoints) || endpoints.length === 0) throw new Error('createCapabilityAdvertisement: endpoints requerido');
  const base = {
    schema: DISCOVERY_SCHEMA,
    nodeId: input.nodeId,
    fingerprint: input.fingerprint,
    domain,
    endpoints: endpoints.map((e) => ({ transport: e.transport, address: e.address, protocol: e.protocol ?? null })),
    issuedAtMs,
    expiresAtMs: issuedAtMs + ttlMs,
    originId,
    descriptor: input,
  };
  const adId = hex(blake2b(enc.encode(canonicalJson(adIdentitySubject(base))), 32));
  const ad = { ...base, adId };
  const check = validateAdvertisement(ad);
  if (!check.ok) throw new Error(`createCapabilityAdvertisement: ${check.errors.join('; ')}`);
  return Object.freeze({ ...ad, descriptor: input, endpoints: Object.freeze(base.endpoints.map((e) => Object.freeze(e))) });
}

export function advertisementFresh(ad, now = Date.now()) {
  return isInt(ad?.issuedAtMs) && isInt(ad?.expiresAtMs) && ad.issuedAtMs <= now + 60_000 && ad.expiresAtMs > now;
}

/**
 * Registro federado local. No es un directorio global: es la vista de un participante.
 * @param {{now?:() => number}} [options]
 */
export function createFederatedDiscoveryRegistry({ now = () => Date.now() } = {}) {
  const nowFn = typeof now === 'function' ? now : () => now;
  /** @type {Map<string, any>} */
  const advertisements = new Map();
  /** @type {Map<string, Set<string>>} */
  const sources = new Map();
  let ingested = 0;
  let ignored = 0;

  function ingest(ad, { via = 'local' } = {}) {
    const check = validateAdvertisement(ad);
    if (!check.ok) return { status: 'REJECTED', reason: 'INVALID_ADVERTISEMENT', errors: check.errors };
    if (!advertisementFresh(ad, nowFn())) return { status: 'IGNORED_EXPIRED', adId: ad.adId };
    const existing = advertisements.get(ad.adId);
    if (existing) {
      if (!sources.has(ad.adId)) sources.set(ad.adId, new Set());
      sources.get(ad.adId).add(via);
      ignored++;
      return { status: 'DUPLICATE', adId: ad.adId };
    }
    advertisements.set(ad.adId, ad);
    sources.set(ad.adId, new Set([via]));
    ingested++;
    return { status: 'INGESTED', adId: ad.adId };
  }

  function merge(list, { via = 'gossip' } = {}) {
    if (!Array.isArray(list)) throw new TypeError('merge: lista requerida');
    return list.map((ad) => ({ ...ingest(ad, { via }), via }));
  }

  function pruneExpired(at = nowFn()) {
    let removed = 0;
    for (const [id, ad] of advertisements.entries()) {
      if (!advertisementFresh(ad, at)) { advertisements.delete(id); sources.delete(id); removed++; }
    }
    return removed;
  }

  function list({ domain = null, at = nowFn(), includeSources = false } = {}) {
    const out = [];
    for (const [id, ad] of advertisements.entries()) {
      if (!advertisementFresh(ad, at)) continue;
      if (domain !== null && ad.domain !== domain) continue;
      out.push(includeSources ? { ...ad, sources: [...(sources.get(id) ?? [])] } : ad);
    }
    return out;
  }

  /**
   * Reconcilia los anuncios de un nodo: elige el más reciente y expone conflictos por huella.
   * No borra versiones: informa de la discrepancia.
   */
  function reconcile(nodeId, at = nowFn()) {
    const relevant = list({ at }).filter((ad) => ad.nodeId === nodeId).sort((a, b) => b.issuedAtMs - a.issuedAtMs);
    if (relevant.length === 0) return { nodeId, status: 'UNKNOWN', selected: null, conflicts: [], versions: [] };
    const fingerprint = relevant[0].fingerprint;
    const conflicts = relevant.filter((ad) => ad.fingerprint !== fingerprint);
    return {
      nodeId,
      status: conflicts.length ? 'CONFLICT' : 'CONSISTENT',
      selected: relevant[0],
      fingerprint,
      conflicts,
      versions: relevant.map((ad) => ({ adId: ad.adId, fingerprint: ad.fingerprint, issuedAtMs: ad.issuedAtMs, expiresAtMs: ad.expiresAtMs, domain: ad.domain })),
    };
  }

  /** Actualizaciones incrementales entre dos vistas: añadidos, actualizados y retirados. */
  function incrementalUpdates(previousFingerprints = {}) {
    const at = nowFn();
    const current = new Map();
    for (const ad of list({ at })) {
      current.set(ad.nodeId, ad.fingerprint);
    }
    const added = [];
    const updated = [];
    const unchanged = [];
    for (const [nodeId, fingerprint] of current.entries()) {
      if (!(nodeId in previousFingerprints)) added.push({ nodeId, fingerprint });
      else if (previousFingerprints[nodeId] !== fingerprint) updated.push({ nodeId, fingerprint, previous: previousFingerprints[nodeId] });
      else unchanged.push({ nodeId, fingerprint });
    }
    const removed = Object.keys(previousFingerprints).filter((nodeId) => !current.has(nodeId));
    return { added, updated, unchanged, removed, fingerprints: Object.fromEntries(current) };
  }

  /** Digest anti-entropía: solo huellas y caducidad, sin payloads completos. */
  function digest(at = nowFn()) {
    return list({ at }).map((ad) => ({ adId: ad.adId, nodeId: ad.nodeId, fingerprint: ad.fingerprint, expiresAtMs: ad.expiresAtMs, domain: ad.domain }))
      .sort((a, b) => (a.adId < b.adId ? -1 : a.adId > b.adId ? 1 : 0));
  }

  /** Envoltorio de gossip con los anuncios frescos y el digest. */
  function gossipEnvelope({ originId = 'local', at = nowFn() } = {}) {
    return Object.freeze({
      schema: DISCOVERY_GOSSIP_SCHEMA,
      originId,
      generatedAt: at,
      digest: digest(at),
      advertisements: list({ at }),
    });
  }

  /** Fusiona un envoltorio de gossip recibido; rechaza lo caducado o inválido. */
  function mergeGossip(envelope, { via = 'gossip' } = {}) {
    if (!isObj(envelope) || envelope.schema !== DISCOVERY_GOSSIP_SCHEMA || !Array.isArray(envelope.advertisements)) {
      return { ok: false, reason: 'INVALID_GOSSIP_ENVELOPE', results: [] };
    }
    const results = merge(envelope.advertisements, { via });
    return { ok: true, originId: envelope.originId ?? null, results, accepted: results.filter((r) => r.status === 'INGESTED').length };
  }

  return Object.freeze({
    schema: DISCOVERY_SCHEMA,
    ingest,
    merge,
    mergeGossip,
    pruneExpired,
    list,
    reconcile,
    incrementalUpdates,
    digest,
    gossipEnvelope,
    get: (adId) => advertisements.get(adId) ?? null,
    size: () => advertisements.size,
    stats: () => Object.freeze({ advertisements: advertisements.size, ingested, ignored, domains: [...new Set([...advertisements.values()].map((a) => a.domain))].sort() }),
  });
}

/**
 * Evidencia de descubrimiento para un anuncio. NUNCA es sonda activa.
 * @param {any} ad
 * @param {{now?:number}} [options]
 */
export function advertisementEvidence(ad, { now = Date.now() } = {}) {
  const check = validateAdvertisement(ad);
  if (!check.ok) throw new Error(`advertisementEvidence: ${check.errors.join('; ')}`);
  return discoveredEvidence({
    observedAt: ad.issuedAtMs,
    producer: { id: ad.originId, kind: 'ADAPTER' },
    source: ad.originId,
    method: 'CAPABILITY_ADVERTISEMENT',
    scope: { domain: ad.domain, operation: 'DISCOVERY' },
    confidence: 0.6,
    expiresAt: ad.expiresAtMs,
    result: { ok: true, nodeId: ad.nodeId, fingerprint: ad.fingerprint, adId: ad.adId },
    note: 'Capacidad descubierta por anuncio; no prueba conectividad.',
  });
}

/**
 * Descubre capacidades en endpoints remotos reales. Devuelve errores explícitos; no fabrica
 * anuncios cuando un origen falla.
 * @param {{fetchImpl?:Function, origins:string[], path?:string, timeoutMs?:number, now?:number}} params
 */
export async function discoverRemoteEndpoints({
  fetchImpl = globalThis.fetch, origins = [], path = DISCOVERY_WELL_KNOWN, timeoutMs = 3000, now = Date.now(),
} = /** @type {any} */ ({})) {
  if (typeof fetchImpl !== 'function') throw new Error('discoverRemoteEndpoints: fetchImpl requerido');
  if (!Array.isArray(origins) || origins.length === 0) throw new Error('discoverRemoteEndpoints: origins requerido');
  const discovered = [];
  const errors = [];
  for (const origin of origins) {
    const url = `${String(origin).replace(/\/$/, '')}${path}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, { method: 'GET', headers: { accept: 'application/json' }, signal: controller.signal });
      if (!response.ok) { errors.push({ origin, url, reason: `HTTP_${response.status}` }); continue; }
      const text = await response.text();
      let body = null;
      try { body = JSON.parse(text); } catch { errors.push({ origin, url, reason: 'INVALID_JSON' }); continue; }
      const list = Array.isArray(body?.advertisements) ? body.advertisements
        : Array.isArray(body?.capabilities) ? body.capabilities.map((descriptor) => createCapabilityAdvertisement(descriptor, {
          domain: body.domain,
          ttlMs: body.ttlMs,
          issuedAtMs: body.issuedAtMs ?? now,
          originId: body.originId ?? origin,
          endpoints: body.endpoints ?? [{ transport: 'HTTP_JSON', address: url }],
        }))
          : [];
      if (list.length === 0) { errors.push({ origin, url, reason: 'NO_ADVERTISEMENTS' }); continue; }
      for (const ad of list) {
        const check = validateAdvertisement(ad);
        if (!check.ok) { errors.push({ origin, url, reason: 'INVALID_ADVERTISEMENT', errors: check.errors, adId: ad?.adId ?? null }); continue; }
        discovered.push({ ...ad, discoveredFrom: url });
      }
    } catch (error) {
      errors.push({ origin, url, reason: error?.name === 'AbortError' ? 'TIMEOUT' : String(error?.message ?? error) });
    } finally {
      clearTimeout(timer);
    }
  }
  return Object.freeze({ ok: errors.length === 0, discovered, errors, generatedAt: now });
}
