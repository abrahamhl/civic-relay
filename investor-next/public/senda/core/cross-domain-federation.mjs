// @ts-check
/**
 * SENDA · Federación entre dominios independientes (UF-04).
 *
 * Cada dominio publica y consume resúmenes de capacidad, oportunidades de ruta, observaciones de
 * alcanzabilidad, peticiones de propagación, recibos y ventanas de disponibilidad. NO hay registro
 * central ni autoridad global.
 *
 * Contrato de honestidad:
 *  - Los sobres van SIN FIRMA en este prototipo (`signed:false`). El id es un hash de contenido,
 *    no una prueba de autoría.
 *  - Una oportunidad de ruta no es una transferencia; una petición aceptada no es una entrega.
 *  - Los recibos se validan con `senda.delivery-receipt/v2`; no se acepta un cuerpo arbitrario.
 *  - Todo sobre caduca. Nada se reutiliza indefinidamente.
 */

import { canonicalJson } from './event-fabric.mjs';
import { blake2b } from './blake2b.mjs';
import { validateDeliveryReceipt } from './delivery-receipt.mjs';

export const FEDERATION_SCHEMA = 'senda.federation-envelope/v1';
export const FEDERATION_TYPES = Object.freeze([
  'DOMAIN_SUMMARY',
  'ROUTE_OPPORTUNITY',
  'REACHABILITY_OBSERVATION',
  'PROPAGATION_REQUEST',
  'RECEIPT',
  'AVAILABILITY',
]);

const enc = new TextEncoder();
const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isInt = (v) => Number.isSafeInteger(v) && v > 0;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

function envelopeSubject(base) {
  return {
    schema: FEDERATION_SCHEMA,
    type: base.type,
    fromDomainId: base.fromDomainId,
    generatedAtMs: base.generatedAtMs,
    expiresAtMs: base.expiresAtMs,
    payload: base.payload,
  };
}

export function validateFederationEnvelope(envelope) {
  const errors = [];
  if (!isObj(envelope)) return { ok: false, errors: ['sobre debe ser objeto'] };
  if (envelope.schema !== FEDERATION_SCHEMA) errors.push(`schema debe ser ${FEDERATION_SCHEMA}`);
  if (!FEDERATION_TYPES.includes(envelope.type)) errors.push('type inválido');
  if (!isStr(envelope.fromDomainId)) errors.push('fromDomainId requerido');
  if (!isStr(envelope.envelopeId)) errors.push('envelopeId requerido');
  if (!isInt(envelope.generatedAtMs)) errors.push('generatedAtMs inválido');
  if (!isInt(envelope.expiresAtMs) || envelope.expiresAtMs <= envelope.generatedAtMs) errors.push('expiresAtMs debe ser posterior');
  if (!isObj(envelope.payload)) errors.push('payload debe ser objeto');
  if (envelope.signed !== false) errors.push('este prototipo exige signed:false explícito');
  return { ok: errors.length === 0, errors };
}

export function createFederationEnvelope({ type, fromDomainId, generatedAtMs, expiresAtMs, payload, signed = false }) {
  if (signed !== false) throw new Error('createFederationEnvelope: este prototipo no firma; signed debe ser false');
  const base = { schema: FEDERATION_SCHEMA, type, fromDomainId, generatedAtMs, expiresAtMs, payload, signed };
  const envelopeId = hex(blake2b(enc.encode(canonicalJson(envelopeSubject(base))), 32));
  const envelope = { ...base, envelopeId };
  const check = validateFederationEnvelope(envelope);
  if (!check.ok) throw new Error(`createFederationEnvelope: ${check.errors.join('; ')}`);
  return Object.freeze({ ...envelope, payload: Object.freeze({ ...payload }) });
}

export function federationEnvelopeFresh(envelope, now = Date.now()) {
  return isInt(envelope?.generatedAtMs) && isInt(envelope?.expiresAtMs)
    && envelope.generatedAtMs <= now + CLOCK_SKEW_MS && envelope.expiresAtMs > now;
}

/** Oportunidad de ruta derivada de un plan; no es una transferencia. */
export function createRouteOpportunity({ path, sourceDomainId, targetDomainId, generatedAtMs, ttlMs, basis = 'PLANNED' }) {
  if (!isObj(path)) throw new Error('createRouteOpportunity: path requerido');
  if (!isStr(sourceDomainId) || !isStr(targetDomainId)) throw new Error('createRouteOpportunity: dominios requeridos');
  if (!isInt(ttlMs)) throw new Error('createRouteOpportunity: ttlMs requerido');
  return Object.freeze({
    sourceDomainId,
    targetDomainId,
    nodes: Array.isArray(path.nodes) ? path.nodes : [],
    protocols: Array.isArray(path.protocols) ? path.protocols : [],
    hops: Number.isSafeInteger(path.hops) ? path.hops : null,
    latencyMs: typeof path.latencyMs === 'number' ? path.latencyMs : null,
    costEUR: typeof path.costEUR === 'number' ? path.costEUR : null,
    energyJ: typeof path.energyJ === 'number' ? path.energyJ : null,
    deliveryProbability: typeof path.deliveryProbability === 'number' ? path.deliveryProbability : null,
    evidenceClass: isStr(path.evidenceClass) ? path.evidenceClass : 'UNKNOWN',
    diversity: Number.isSafeInteger(path.diversity) ? path.diversity : null,
    basis,
    generatedAtMs,
    expiresAtMs: generatedAtMs + ttlMs,
  });
}

/**
 * Dominio federado local. No es un registro global.
 * @param {{domainId:string, nodeId:string, now?:() => number, summaryTtlMs?:number}} options
 */
export function createFederationDomain({ domainId, nodeId, now = () => Date.now(), summaryTtlMs = 300_000 } = /** @type {any} */ ({})) {
  if (!isStr(domainId) || !isStr(nodeId)) throw new TypeError('createFederationDomain: domainId y nodeId requeridos');
  if (!isInt(summaryTtlMs)) throw new TypeError('createFederationDomain: summaryTtlMs inválido');
  const nowFn = typeof now === 'function' ? now : () => now;
  /** @type {Map<string, any>} */
  const envelopes = new Map();
  /** @type {Map<string, any>} */
  const peerSummaries = new Map();
  let ingested = 0;
  let rejected = 0;

  function add(envelope, { via = 'local' } = {}) {
    const check = validateFederationEnvelope(envelope);
    if (!check.ok) { rejected++; return { status: 'REJECTED', reason: 'INVALID_ENVELOPE', errors: check.errors }; }
    if (!federationEnvelopeFresh(envelope, nowFn())) { rejected++; return { status: 'IGNORED_EXPIRED', envelopeId: envelope.envelopeId }; }
    if (envelope.fromDomainId === domainId) { rejected++; return { status: 'IGNORED_SELF_ORIGIN', envelopeId: envelope.envelopeId }; }
    if (envelopes.has(envelope.envelopeId)) return { status: 'DUPLICATE', envelopeId: envelope.envelopeId };
    envelopes.set(envelope.envelopeId, envelope);
    if (envelope.type === 'DOMAIN_SUMMARY') peerSummaries.set(envelope.fromDomainId, envelope);
    ingested++;
    return { status: 'INGESTED', envelopeId: envelope.envelopeId, type: envelope.type, via, trust: 'UNVERIFIED_SIGNATURE' };
  }

  function storeLocal(envelope) {
    envelopes.set(envelope.envelopeId, envelope);
    return envelope;
  }

  function ingestBatch(list, { via = 'peer' } = {}) {
    if (!Array.isArray(list)) throw new TypeError('ingestBatch: lista requerida');
    return list.map((e) => add(e, { via }));
  }

  function pruneExpired(at = nowFn()) {
    let removed = 0;
    for (const [id, e] of envelopes.entries()) {
      if (!federationEnvelopeFresh(e, at)) { envelopes.delete(id); removed++; }
    }
    for (const [peer, e] of peerSummaries.entries()) {
      if (!federationEnvelopeFresh(e, at)) peerSummaries.delete(peer);
    }
    return removed;
  }

  function list({ type = null, at = nowFn() } = {}) {
    pruneExpired(at);
    return [...envelopes.values()].filter((e) => type === null || e.type === type);
  }

  function routeOpportunities({ targetDomainId = null, at = nowFn() } = {}) {
    return list({ type: 'ROUTE_OPPORTUNITY', at })
      .filter((e) => targetDomainId === null || e.payload.targetDomainId === targetDomainId)
      .sort((a, b) => {
        const pa = a.payload.deliveryProbability ?? -1;
        const pb = b.payload.deliveryProbability ?? -1;
        if (pa !== pb) return pb - pa;
        const la = a.payload.latencyMs ?? Infinity;
        const lb = b.payload.latencyMs ?? Infinity;
        if (la !== lb) return la - lb;
        return a.envelopeId < b.envelopeId ? -1 : a.envelopeId > b.envelopeId ? 1 : 0;
      });
  }

  function reachability({ fromDomainId = null, toDomainId = null, at = nowFn() } = {}) {
    return list({ type: 'REACHABILITY_OBSERVATION', at })
      .filter((e) => (fromDomainId === null || e.payload.fromDomainId === fromDomainId)
        && (toDomainId === null || e.payload.toDomainId === toDomainId));
  }

  function availability({ subject = null, at = nowFn() } = {}) {
    return list({ type: 'AVAILABILITY', at })
      .filter((e) => subject === null || e.payload.subject === subject)
      .filter((e) => e.payload.toMs > at);
  }

  function createSummary({ ttlMs = summaryTtlMs, at = nowFn() } = {}) {
    pruneExpired(at);
    return createFederationEnvelope({
      type: 'DOMAIN_SUMMARY',
      fromDomainId: domainId,
      generatedAtMs: at,
      expiresAtMs: at + ttlMs,
      payload: {
        domainId,
        nodeId,
        opportunities: list({ type: 'ROUTE_OPPORTUNITY', at }).length,
        reachability: list({ type: 'REACHABILITY_OBSERVATION', at }).length,
        requests: list({ type: 'PROPAGATION_REQUEST', at }).length,
        receipts: list({ type: 'RECEIPT', at }).length,
        availability: list({ type: 'AVAILABILITY', at }).length,
        peersKnown: peerSummaries.size,
      },
    });
  }

  function publishOpportunity({ path, targetDomainId, ttlMs, basis = 'PLANNED', at = nowFn() }) {
    const opportunity = createRouteOpportunity({ path, sourceDomainId: domainId, targetDomainId, generatedAtMs: at, ttlMs, basis });
    return storeLocal(createFederationEnvelope({
      type: 'ROUTE_OPPORTUNITY', fromDomainId: domainId,
      generatedAtMs: at, expiresAtMs: opportunity.expiresAtMs, payload: opportunity,
    }));
  }

  function publishReachability({ toDomainId, reachable, evidenceClass, provenance, ttlMs, at = nowFn() }) {
    return storeLocal(createFederationEnvelope({
      type: 'REACHABILITY_OBSERVATION', fromDomainId: domainId,
      generatedAtMs: at, expiresAtMs: at + ttlMs,
      payload: {
        fromDomainId: domainId, toDomainId, reachable: reachable === true,
        evidenceClass: isStr(evidenceClass) ? evidenceClass : 'UNKNOWN',
        provenance: Array.isArray(provenance) ? provenance : [],
        observedAtMs: at,
      },
    }));
  }

  function publishAvailability({ subject, fromMs, toMs, kind = 'WINDOW', ttlMs, at = nowFn() }) {
    if (!isStr(subject) || !isInt(fromMs) || !isInt(toMs) || toMs <= fromMs) throw new Error('publishAvailability: ventana inválida');
    return storeLocal(createFederationEnvelope({
      type: 'AVAILABILITY', fromDomainId: domainId,
      generatedAtMs: at, expiresAtMs: Math.max(at + 1, ttlMs ? at + ttlMs : toMs),
      payload: { domainId, subject, fromMs, toMs, kind },
    }));
  }

  function createPropagationRequest({ object, targetDomainId, ttlMs, at = nowFn(), deadlineMs = null }) {
    if (!isObj(object) || !isStr(object.id)) throw new Error('createPropagationRequest: object requerido');
    if (!isStr(targetDomainId)) throw new Error('createPropagationRequest: targetDomainId requerido');
    if (!isInt(ttlMs)) throw new Error('createPropagationRequest: ttlMs requerido');
    return storeLocal(createFederationEnvelope({
      type: 'PROPAGATION_REQUEST', fromDomainId: domainId,
      generatedAtMs: at, expiresAtMs: at + ttlMs,
      payload: {
        requestId: `${domainId}:${object.id}:${at}`,
        objectId: object.id,
        sourceDomainId: domainId,
        targetDomainId,
        priority: object.priority ?? null,
        classification: object.classification ?? null,
        payloadBytes: Number.isSafeInteger(object.__payloadBytes) ? object.__payloadBytes : null,
        createdAtMs: object.createdAtMs ?? null,
        deadlineMs: isInt(deadlineMs) ? deadlineMs : (isInt(object.expiresAtMs) ? object.expiresAtMs : null),
      },
    }));
  }

  function acceptPropagationRequest(requestEnvelope, { at = nowFn() } = {}) {
    const check = validateFederationEnvelope(requestEnvelope);
    if (!check.ok || requestEnvelope.type !== 'PROPAGATION_REQUEST') return { accepted: false, reason: 'INVALID_REQUEST' };
    if (!federationEnvelopeFresh(requestEnvelope, at)) return { accepted: false, reason: 'EXPIRED_REQUEST' };
    const req = requestEnvelope.payload;
    if (req.targetDomainId !== domainId) {
      const opportunities = routeOpportunities({ targetDomainId: req.targetDomainId, at });
      if (opportunities.length === 0) return { accepted: false, reason: 'NO_ROUTE_TO_TARGET_DOMAIN', requestId: req.requestId };
      return { accepted: true, delegated: true, reason: 'ROUTE_OPPORTUNITY_AVAILABLE', requestId: req.requestId, opportunity: opportunities[0].payload };
    }
    const local = routeOpportunities({ targetDomainId: domainId, at });
    return {
      accepted: true, delegated: false,
      reason: local.length ? 'LOCAL_OPPORTUNITY_AVAILABLE' : 'LOCAL_DOMAIN_TARGET',
      requestId: req.requestId, opportunity: local[0]?.payload ?? null,
    };
  }

  function ingestReceipt(receiptEnvelope, { at = nowFn() } = {}) {
    const check = validateFederationEnvelope(receiptEnvelope);
    if (!check.ok || receiptEnvelope.type !== 'RECEIPT') return { status: 'REJECTED', reason: 'INVALID_RECEIPT_ENVELOPE' };
    const receiptCheck = validateDeliveryReceipt(receiptEnvelope.payload.receipt, { now: at });
    if (!receiptCheck.ok) return { status: 'REJECTED', reason: 'INVALID_DELIVERY_RECEIPT', errors: receiptCheck.errors };
    return add(receiptEnvelope, { via: 'receipt' });
  }

  function createReceiptEnvelope({ receipt, ttlMs, at = nowFn() }) {
    const receiptCheck = validateDeliveryReceipt(receipt, { now: at });
    if (!receiptCheck.ok) throw new Error(`createReceiptEnvelope: ${receiptCheck.errors.join('; ')}`);
    return storeLocal(createFederationEnvelope({
      type: 'RECEIPT', fromDomainId: domainId,
      generatedAtMs: at, expiresAtMs: at + ttlMs,
      payload: { receipt, forwardedAtMs: at },
    }));
  }

  function exportEnvelopes({ at = nowFn(), types = null } = {}) {
    pruneExpired(at);
    return [...envelopes.values()]
      .filter((e) => types === null || types.includes(e.type))
      .map((e) => e);
  }

  function summaryReport(at = nowFn()) {
    pruneExpired(at);
    const counts = Object.fromEntries(FEDERATION_TYPES.map((t) => [t, list({ type: t, at }).length]));
    return Object.freeze({
      schema: 'senda.federation-domain-summary/v1',
      domainId, nodeId, generatedAt: at,
      counts,
      peers: [...peerSummaries.keys()].sort(),
      unsigned: true,
      note: 'Resumen local; no hay autoridad central. Los sobres no están firmados en este prototipo.',
    });
  }

  return Object.freeze({
    domainId, nodeId,
    list,
    ingestEnvelope: add,
    ingestBatch,
    ingestReceipt,
    createReceiptEnvelope,
    publishOpportunity,
    publishReachability,
    publishAvailability,
    createPropagationRequest,
    acceptPropagationRequest,
    createSummary,
    exportEnvelopes,
    routeOpportunities,
    reachability,
    availability,
    pruneExpired,
    summaryReport,
    size: () => envelopes.size,
    stats: () => Object.freeze({ envelopes: envelopes.size, ingested, rejected, peers: peerSummaries.size }),
  });
}

/**
 * Handler HTTP mínimo para un dominio federado (Node `http`). Sin servidor central.
 * Rutas: GET /federation/summary · POST /federation/exchange · POST /federation/request ·
 *        POST /federation/receipt
 */
export function createFederationHttpHandler(domain, { prefix = '/federation', maxBodyBytes = 1_000_000 } = {}) {
  if (!domain || typeof domain.ingestBatch !== 'function') throw new TypeError('createFederationHttpHandler: domain requerido');
  return async function handler(req, res) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.method === 'GET' && url.pathname === `${prefix}/summary`) {
      return send(200, domain.createSummary());
    }
    if (req.method !== 'POST') return send(404, { error: 'NOT_FOUND' });
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > maxBodyBytes) return send(413, { error: 'BODY_TOO_LARGE' });
      chunks.push(chunk);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(400, { error: 'INVALID_JSON' }); }
    if (url.pathname === `${prefix}/exchange`) {
      if (!Array.isArray(body?.envelopes)) return send(400, { error: 'ENVELOPES_REQUIRED' });
      const results = domain.ingestBatch(body.envelopes, { via: 'http' });
      return send(200, { results, summary: domain.summaryReport(), envelopes: domain.exportEnvelopes() });
    }
    if (url.pathname === `${prefix}/request`) {
      const result = domain.acceptPropagationRequest(body?.request);
      return send(200, result);
    }
    if (url.pathname === `${prefix}/receipt`) {
      const result = domain.ingestReceipt(body?.envelope);
      return send(200, result);
    }
    return send(404, { error: 'NOT_FOUND' });
  };
}

/** Intercambio real con un par por HTTP. No hay descubrimiento global. */
export async function exchangeWithPeer({ domain, baseUrl, fetchImpl = globalThis.fetch, prefix = '/federation', at = Date.now() } = /** @type {any} */ ({})) {
  if (!domain || typeof domain.exportEnvelopes !== 'function') throw new TypeError('exchangeWithPeer: domain requerido');
  if (!isStr(baseUrl)) throw new TypeError('exchangeWithPeer: baseUrl requerido');
  if (typeof fetchImpl !== 'function') throw new TypeError('exchangeWithPeer: fetchImpl requerido');
  const root = baseUrl.replace(/\/$/, '');
  const errors = [];
  let summary = null;
  try {
    const res = await fetchImpl(`${root}${prefix}/summary`, { method: 'GET' });
    if (res.ok) summary = await res.json();
    else errors.push({ step: 'summary', status: res.status });
  } catch (error) { errors.push({ step: 'summary', reason: String(error?.message ?? error) }); }
  let exchange = null;
  try {
    const res = await fetchImpl(`${root}${prefix}/exchange`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ envelopes: domain.exportEnvelopes({ at }) }),
    });
    if (res.ok) exchange = await res.json();
    else errors.push({ step: 'exchange', status: res.status });
  } catch (error) { errors.push({ step: 'exchange', reason: String(error?.message ?? error) }); }
  let ingested = [];
  if (summary) ingested = ingested.concat(domain.ingestBatch([summary], { via: 'http-summary' }));
  if (Array.isArray(exchange?.envelopes)) ingested = ingested.concat(domain.ingestBatch(exchange.envelopes, { via: 'http-exchange' }));
  return Object.freeze({ ok: errors.length === 0, remoteSummary: summary, exchange, ingested, errors });
}
