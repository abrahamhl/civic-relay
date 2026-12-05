// @ts-check
/**
 * SENDA · Runtime de propagación universal (senda.propagation-execution/v1).
 *
 * Ejecuta un plan de `propagation-planner.mjs` segmento a segmento con adaptadores reales.
 * No convierte un plan en una entrega: solo un adaptador que ejecutó una operación puede emitir
 * ACTIVE_PROBE o VERIFIED_TRANSFER. Un resultado ACCEPTED/QUEUED no es DELIVERED.
 *
 * Componentes:
 *  - registro de adaptadores;
 *  - adaptador en proceso (handoff real dentro del mismo runtime);
 *  - adaptador HTTP JSON (transferencia real por HTTP cuando se inyecta fetch y un endpoint);
 *  - ejecutor de segmentos con recuperación y cola de diferidos;
 *  - recibos con hash (sin fingir firma);
 *  - snapshot de observabilidad para el operador.
 */

import { canonicalJson } from './event-fabric.mjs';
import { blake2b } from './blake2b.mjs';
import {
  EVIDENCE_PROVENANCE,
  describeEvidence,
  effectiveProvenance,
  probeEvidence,
  verifiedTransferEvidence,
} from './evidence-model.mjs';
import {
  LINK_POLICIES,
  assertLinkExecutable,
  createConnectivityGraph,
  createLink,
  describeLink,
  linkReachability,
} from './connectivity-graph.mjs';
import { planPropagationOnConnectivity } from './propagation-planner.mjs';
import {
  createInformationObject,
  informationObjectSummary,
  transformInformationObject,
  validateInformationObject,
  withProvenance,
  withRepresentation,
} from './information-object.mjs';
import { deriveCapabilityRoles } from './capability-model.mjs';
import { createInProcessReceipt, isDeliveredReceipt, receiptFromRemote } from './delivery-receipt.mjs';
import { resolveIdentity } from './identity-claim.mjs';

export const EXECUTION_SCHEMA = 'senda.propagation-execution/v1';
export const RECEIPT_SCHEMA = 'senda.delivery-receipt/v1';
export const RUNTIME_SNAPSHOT_SCHEMA = 'senda.runtime-snapshot/v1';

/**
 * Ámbito físico de una operación. No es decoración: impide que un handoff en proceso se
 * presente como una sonda de red y que un endpoint de loopback se anuncie como Internet.
 */
export const ADAPTER_NETWORK_SCOPE = Object.freeze({
  IN_PROCESS: 'IN_PROCESS',
  LOOPBACK_NETWORK: 'LOOPBACK_NETWORK',
  EXTERNAL_NETWORK: 'EXTERNAL_NETWORK',
});

export const ADAPTER_EXECUTION_SCOPE = Object.freeze({
  IN_PROCESS_HANDOFF: 'IN_PROCESS_HANDOFF',
  LOOPBACK_HTTP: 'LOOPBACK_HTTP',
  EXTERNAL_HTTP: 'EXTERNAL_HTTP',
  MQTT_BROKER: 'MQTT_BROKER',
  CAP_MESSAGE: 'CAP_MESSAGE',
  WEBHOOK: 'WEBHOOK',
});

const enc = new TextEncoder();
const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0']);

/** Clasifica un endpoint sin convertirlo en nada más: solo dice dónde se ejecutó. */
export function networkScopeForUrl(url) {
  if (!isStr(url)) return ADAPTER_NETWORK_SCOPE.IN_PROCESS;
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return ADAPTER_NETWORK_SCOPE.EXTERNAL_NETWORK;
  }
  return LOOPBACK_HOSTS.has(host) || host.endsWith('.localhost')
    ? ADAPTER_NETWORK_SCOPE.LOOPBACK_NETWORK
    : ADAPTER_NETWORK_SCOPE.EXTERNAL_NETWORK;
}

const STATUS_NOT_DELIVERED = new Set(['ACCEPTED', 'QUEUED', 'DEFERRED', 'IN_TRANSIT', 'PROBED', 'REJECTED', 'FAILED', 'EXPIRED']);

/**
 * Un adaptador solo puede declarar entrega con un recibo canónico válido y DELIVERED para el
 * objeto correcto. Un cuerpo crudo, un `delivered:true` suelto o un PUBACK de broker NO cuentan.
 * @param {any} result
 * @param {any} adapter
 * @param {{objectId?:string|null, now?:number}} [context]
 */
export function confirmedDelivery(result, adapter, context = {}) {
  if (!result || result.ok !== true || result.delivered !== true) return false;
  if (STATUS_NOT_DELIVERED.has(String(result.status ?? '').toUpperCase())) return false;
  if (result.status !== 'DELIVERED') return false;
  if (!result.receipt) return false;
  return isDeliveredReceipt(result.receipt, {
    objectId: context.objectId ?? result.receipt.objectId,
    now: context.now ?? Date.now(),
  });
}

function receiptSubject(input) {
  return {
    schema: RECEIPT_SCHEMA,
    objectId: input.objectId,
    linkId: input.linkId,
    fromNodeId: input.fromNodeId,
    toNodeId: input.toNodeId,
    protocol: input.protocol,
    adapterId: input.adapterId,
    status: input.status,
    delivered: input.delivered === true,
    at: input.at,
    latencyMs: input.latencyMs,
    evidence: input.evidence,
    result: input.result ?? null,
    deliveryReceipt: input.deliveryReceipt ?? null,
  };
}

export function createRuntimeReceipt(input) {
  const subject = receiptSubject(input);
  const id = hex(blake2b(enc.encode(canonicalJson(subject)), 32));
  return Object.freeze({ ...subject, id });
}

export function describeAdapter(adapter) {
  return Object.freeze({
    id: adapter.id,
    protocol: adapter.protocol,
    protocols: adapter.protocols ?? null,
    transportType: adapter.transportType,
    direction: adapter.direction,
    executionScope: adapter.executionScope,
    networkScope: adapter.networkScope ?? ADAPTER_NETWORK_SCOPE.IN_PROCESS,
    capabilities: adapter.capabilities ? Object.freeze([...adapter.capabilities]) : Object.freeze([]),
    description: adapter.description ?? null,
  });
}

function validateAdapter(adapter) {
  if (!isObj(adapter)) throw new TypeError('adapter debe ser objeto');
  if (!isStr(adapter.id)) throw new Error('adapter.id requerido');
  if (!isStr(adapter.transportType)) throw new Error('adapter.transportType requerido');
  if (!isStr(adapter.executionScope)) throw new Error('adapter.executionScope requerido');
  if (!['OUT', 'BIDIRECTIONAL'].includes(adapter.direction)) throw new Error('adapter.direction debe ser OUT o BIDIRECTIONAL');
  if (adapter.protocol === undefined && adapter.protocols === undefined) throw new Error('adapter.protocol o adapter.protocols requerido');
  if (adapter.protocol !== undefined && !isStr(adapter.protocol)) throw new Error('adapter.protocol inválido');
  if (adapter.protocols !== undefined && (!Array.isArray(adapter.protocols) || adapter.protocols.some((p) => !isStr(p)))) throw new Error('adapter.protocols inválido');
  if (typeof adapter.execute !== 'function') throw new Error('adapter.execute debe ser función');
  if (adapter.probe !== undefined && typeof adapter.probe !== 'function') throw new Error('adapter.probe debe ser función');
  return adapter;
}

/** @param {any[]} [initial] */
export function createPropagationAdapterRegistry(initial = []) {
  if (!Array.isArray(initial)) throw new TypeError('createPropagationAdapterRegistry: initial debe ser lista');
  const map = new Map();
  const add = (adapter) => { validateAdapter(adapter); map.set(adapter.id, adapter); return adapter; };
  for (const a of initial) add(a);
  return {
    add,
    get(id) { return map.get(id) ?? null; },
    remove(id) { return map.delete(id); },
    list() { return [...map.values()]; },
    describe() { return [...map.values()].map(describeAdapter); },
    /** @param {any} [query] */
    find({ protocol, transportType, direction = 'OUT' } = {}) {
      const candidates = [...map.values()].filter((a) => {
        if (a.direction !== 'BIDIRECTIONAL' && a.direction !== direction) return false;
        const protocols = a.protocol === '*' ? null : (a.protocols ?? (a.protocol ? [a.protocol] : []));
        if (protocols && !protocols.includes(protocol)) return false;
        if (transportType !== undefined && a.transportType !== transportType) return false;
        return true;
      });
      return candidates.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)[0] ?? null;
    },
  };
}

/**
 * Adaptador en proceso: ejecuta un handoff real dentro del mismo runtime. No es una red.
 * El productor es ADAPTER y el método declara IN_PROCESS_HANDOFF; el recibo lo conserva.
 */
/** @param {any} [options] */
export function createMemoryAdapter({ id = 'memory', transportType = 'IN_PROCESS', handler = null, description = 'Handoff en proceso' } = {}) {
  const delivered = [];
  /** @param {any} args */
  const execute = async ({ link, object, representation, now, options = {} }) => {
    const base = handler
      ? await handler({ link, object, representation, now, options })
      : { delivered: options.isFinalSegment === true, status: options.isFinalSegment ? 'DELIVERED' : 'ACCEPTED' };
    const status = base?.status ?? (base?.delivered ? 'DELIVERED' : 'ACCEPTED');
    const deliveredNow = base?.ok !== false && base?.delivered === true && status === 'DELIVERED';
    // Un handoff local produce un recibo canónico de software, con identidad UNKNOWN:
    // no hay red ni peer remoto. El recibo dice exactamente eso.
    let receipt = null;
    if (deliveredNow) {
      receipt = createInProcessReceipt({ objectId: object.id, link, adapterId: id, status: 'DELIVERED', now });
    } else if (status === 'ACCEPTED' || status === 'QUEUED') {
      receipt = createInProcessReceipt({ objectId: object.id, link, adapterId: id, status, now });
    }
    const result = {
      ok: base?.ok !== false,
      status,
      delivered: deliveredNow,
      peerIdentityVerified: false,
      identityStatus: 'IDENTITY_UNKNOWN',
      linkConnected: base?.linkConnected !== false,
      latencyMs: base?.latencyMs ?? link.latencyMs,
      bytesSent: base?.bytesSent ?? (representation?.body ? enc.encode(String(representation.body)).length : 0),
      receiptId: receipt?.receiptId ?? null,
      receipt,
      remoteReceipt: base?.remoteReceipt ?? null,
      transferVerified: receipt?.transfer?.verified === true,
      executionScope: ADAPTER_EXECUTION_SCOPE.IN_PROCESS_HANDOFF,
      networkScope: ADAPTER_NETWORK_SCOPE.IN_PROCESS,
      error: base?.error ?? null,
    };
    if (result.ok && result.delivered) delivered.push({ objectId: object.id, linkId: link.id, at: now, receiptId: result.receiptId });
    return result;
  };
  return Object.freeze({
    id,
    protocol: '*',
    transportType,
    direction: 'OUT',
    executionScope: ADAPTER_EXECUTION_SCOPE.IN_PROCESS_HANDOFF,
    networkScope: ADAPTER_NETWORK_SCOPE.IN_PROCESS,
    capabilities: Object.freeze(['SOFTWARE_HANDOFF', 'LOCAL_QUEUE']),
    description,
    execute,
    /** @param {any} [args] */
    async probe({ link, now: at = Date.now() } = {}) {
      // Sonda de software: comprueba que el handoff local puede ejecutarse. No hay red,
      // no hay peer remoto y por tanto NO se declara identidad verificada.
      return {
        ok: true, status: 'PROBED', peerIdentityVerified: false, identityStatus: 'IDENTITY_UNKNOWN',
        linkConnected: true, latencyMs: link.latencyMs, at, method: 'IN_PROCESS_PROBE',
        networkScope: ADAPTER_NETWORK_SCOPE.IN_PROCESS,
      };
    },
    delivered: () => [...delivered],
  });
}

/**
 * Adaptador HTTP JSON real. Solo debe usarse con un endpoint que ejecute la operación.
 * Rechaza contenido privado sin cifrar: la pasarela no debe recibir texto plano por defecto.
 *
 * La sonda ejecuta una petición HTTP real. Solo declara identidad de par si el endpoint
 * devuelve una atestación de identidad explícita (`identity.verified === true`); un 200
 * genérico prueba que hay un servidor, no quién es.
 */
/** @param {any} [options] */
export function createHttpJsonAdapter({
  id = 'http-json',
  fetchImpl = globalThis.fetch,
  timeoutMs = 5000,
  retries = 0,
  retryDelayMs = 25,
  backpressureLimit = 8,
  headers = {},
  verifyIdentity = null,
  description = 'HTTP JSON POST',
} = /** @type {any} */ ({})) {
  if (typeof fetchImpl !== 'function') throw new Error('createHttpJsonAdapter: fetchImpl requerido');
  if (!Number.isSafeInteger(backpressureLimit) || backpressureLimit < 1) throw new RangeError('backpressureLimit entero >= 1');
  let inFlight = 0;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /** @param {string} url @param {any} init @param {number} t0 */
  async function requestWithTimeout(url, init, t0) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, { ...init, signal: controller.signal });
      const text = await response.text();
      let body = null;
      try { body = text ? JSON.parse(text) : null; } catch { body = null; }
      return { response, body, latencyMs: Date.now() - t0 };
    } finally {
      clearTimeout(timer);
    }
  }

  /** @param {any} body @param {any} link @param {any} object */
  const classifyIdentity = async (body, link, object) => resolveIdentity(body, {
    verifier: verifyIdentity,
    context: { link, object, transportType: 'HTTP_JSON' },
  });

  /** @param {any} args */
  const execute = async ({ link, object, representation, now }) => {
    const url = link.conditions?.url ?? link.conditions?.httpUrl;
    const networkScope = networkScopeForUrl(url);
    const executionScope = 'HTTP_JSON';
    if (!isStr(url) || !/^https?:\/\//i.test(url)) {
      return { ok: false, status: 'FAILED', delivered: false, error: 'MISSING_ENDPOINT_URL', linkConnected: false, networkScope, executionScope };
    }
    if (object.classification !== 'PUBLIC' && representation?.encrypted !== true) {
      return { ok: false, status: 'FAILED', delivered: false, error: 'PLAINTEXT_NOT_ALLOWED', linkConnected: false, networkScope, executionScope };
    }
    if (inFlight >= backpressureLimit) {
      return { ok: false, status: 'BACKPRESSURE', delivered: false, error: 'BACKPRESSURE_LIMIT', linkConnected: false, networkScope, executionScope };
    }
    inFlight++;
    const t0 = Date.now();
    const bodyText = JSON.stringify({
      schema: 'senda.http-envelope/v1',
      sentAtMs: now,
      object: informationObjectSummary(object),
      representation,
      payload: object.payload,
    });
    const init = {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: bodyText,
    };
    try {
      for (let attempt = 0; attempt <= retries; attempt++) {
        try {
          const { response, body, latencyMs } = await requestWithTimeout(url, init, t0);
          if (!response.ok) {
            const retryable = response.status >= 500 && attempt < retries;
            if (retryable) { await sleep(retryDelayMs); continue; }
            return { ok: false, status: 'FAILED', delivered: false, error: `HTTP_${response.status}`, linkConnected: false, latencyMs, networkScope, executionScope };
          }
          if (!isObj(body) || body.ok !== true) {
            return { ok: false, status: 'FAILED', delivered: false, error: 'BAD_RESPONSE', linkConnected: false, latencyMs, networkScope, executionScope };
          }
          const identity = await classifyIdentity(body, link, object);
          const remote = receiptFromRemote(body, {
            objectId: object.id,
            adapterId: id,
            transportType: 'HTTP_JSON',
            executionScope,
            networkScope,
            endpointFallback: { id: link.toNodeId, kind: 'HTTP_ENDPOINT', address: url },
            now,
            bytesSent: enc.encode(bodyText).length,
          });
          if (body.delivered === true && !remote.ok) {
            // El extremo afirma entrega pero no aporta un recibo válido: no se promociona.
            return {
              ok: false, status: 'REJECTED', delivered: false,
              error: `RECEIPT_INVALID:${remote.reason}`,
              transferVerified: false, peerIdentityVerified: identity.verified,
              identityStatus: identity.status, identity,
              linkConnected: true, latencyMs, bytesSent: enc.encode(bodyText).length,
              receipt: null, remoteReceipt: body, networkScope, executionScope,
            };
          }
          if (!remote.ok) {
            return {
              ok: true, status: 'ACCEPTED', delivered: false,
              transferVerified: false, peerIdentityVerified: identity.verified,
              identityStatus: identity.status, identity,
              linkConnected: true, latencyMs, bytesSent: enc.encode(bodyText).length,
              receipt: null, remoteReceipt: body, receiptError: remote.reason,
              networkScope, executionScope,
            };
          }
          return {
            ok: true,
            status: remote.receipt.status,
            delivered: remote.receipt.delivered,
            transferVerified: remote.receipt.transfer.verified,
            peerIdentityVerified: identity.status === 'IDENTITY_VERIFIED',
            identityStatus: identity.status,
            identity,
            linkConnected: true,
            latencyMs,
            bytesSent: enc.encode(bodyText).length,
            receiptId: remote.receipt.receiptId,
            receipt: remote.receipt,
            remoteReceipt: body,
            networkScope,
            executionScope,
          };
        } catch (error) {
          const timedOut = error?.name === 'AbortError';
          if (attempt < retries) { await sleep(retryDelayMs); continue; }
          return {
            ok: false, status: 'FAILED', delivered: false,
            error: timedOut ? 'TIMEOUT' : String(error?.message ?? error),
            linkConnected: false, latencyMs: Date.now() - t0, networkScope, executionScope,
          };
        }
      }
      return { ok: false, status: 'FAILED', delivered: false, error: 'UNREACHABLE', linkConnected: false, networkScope, executionScope };
    } finally {
      inFlight--;
    }
  };

  /** @param {any} [args] */
  const probe = async ({ link, now: at = Date.now() } = {}) => {
    const url = link?.conditions?.url ?? link?.conditions?.probeUrl ?? link?.conditions?.httpUrl;
    const networkScope = networkScopeForUrl(url);
    const executionScope = 'HTTP_JSON';
    if (!isStr(url) || !/^https?:\/\//i.test(url)) {
      return { ok: false, status: 'FAILED', error: 'MISSING_ENDPOINT_URL', linkConnected: false, peerIdentityVerified: false, at, method: 'HTTP_PROBE', networkScope, executionScope };
    }
    const t0 = Date.now();
    try {
      const { response, body, latencyMs } = await requestWithTimeout(url, { method: 'GET', headers: { accept: 'application/json', ...headers } }, t0);
      const identity = await resolveIdentity(body, { verifier: verifyIdentity, context: { link, transportType: 'HTTP_JSON' } });
      const linkConnected = response.status < 500;
      return {
        ok: linkConnected,
        status: linkConnected ? 'PROBED' : 'FAILED',
        peerIdentityVerified: identity.status === 'IDENTITY_VERIFIED',
        identityStatus: identity.status,
        identity,
        linkConnected,
        latencyMs,
        at,
        method: 'HTTP_PROBE',
        networkScope,
        executionScope,
        httpStatus: response.status,
      };
    } catch (error) {
      return {
        ok: false, status: 'FAILED', error: error?.name === 'AbortError' ? 'TIMEOUT' : String(error?.message ?? error),
        linkConnected: false, peerIdentityVerified: false, latencyMs: Date.now() - t0, at, method: 'HTTP_PROBE',
        networkScope, executionScope,
      };
    }
  };

  return Object.freeze({
    id,
    protocol: '*',
    transportType: 'HTTP_JSON',
    direction: 'OUT',
    executionScope: 'HTTP_JSON',
    networkScope: ADAPTER_NETWORK_SCOPE.LOOPBACK_NETWORK,
    capabilities: Object.freeze(['HTTP_JSON_POST', 'ACTIVE_HTTP_PROBE', 'RETRY', 'BACKPRESSURE']),
    description,
    execute,
    probe,
  });
}

function evidenceExpiry(link, now) {
  return link.expiresAt !== null && link.expiresAt > now ? link.expiresAt : undefined;
}

function linkWithObservation(link, { state, evidence, now }) {
  return createLink({
    ...link,
    state,
    evidence,
    observedAt: now,
    expiresAt: link.expiresAt,
  });
}

/**
 * Runtime local. No es un servicio global ni un gestor de red: ejecuta planes sobre el grafo y
 * los adaptadores que se le inyectan.
 */
/** @param {any} [options] */
export function createPropagationRuntime({ registry, connectivity, adapters = createPropagationAdapterRegistry(), now = () => Date.now() } = {}) {
  if (!registry) throw new TypeError('createPropagationRuntime: registry requerido');
  const graph = connectivity && typeof connectivity.upsert === 'function'
    ? connectivity
    : createConnectivityGraph(connectivity ?? []);
  const nowFn = typeof now === 'function' ? now : () => now;
  const executions = [];
  const receipts = [];
  const queue = [];

  /** @param {any} object @param {any} [options] */
  function planForObject(object, { originId, targetId = null, linkPolicy = LINK_POLICIES.PLANNING, ...rest } = {}) {
    const check = validateInformationObject(object);
    if (!check.ok) throw new Error(`planForObject: ${check.errors.join('; ')}`);
    const dest = targetId ?? object.destination?.id ?? null;
    if (!dest) throw new Error('planForObject: destino requerido');
    return planPropagationOnConnectivity({
      registry,
      connectivity: graph,
      originId,
      targetId: dest,
      targetProtocol: object.routing?.targetProtocol ?? null,
      payloadBytes: enc.encode(canonicalJson(object)).length,
      privatePayload: object.classification !== 'PUBLIC',
      deadlineMs: object.routing?.deadlineMs ?? (object.expiresAtMs ? Math.max(0, object.expiresAtMs - nowFn()) : Infinity),
      maxTrustTier: object.routing?.maxTrustTier ?? null,
      linkPolicy,
      now: nowFn(),
      ...rest,
    });
  }

  function finish(result) {
    executions.push(result);
    return result;
  }

  /** @param {any} [params] */
  async function execute({ object, plan = null, originId, targetId = null, autoRecover = true, maxRecoveries = 1, linkPolicy = LINK_POLICIES.EXECUTABLE, adapterOptions = {}, onSegment = null } = {}) {
    const check = validateInformationObject(object);
    if (!check.ok) return finish({ schema: EXECUTION_SCHEMA, status: 'INVALID_OBJECT', reason: check.errors.join('; '), objectId: null, receipts: [], failures: [] });
    let currentObject = object;
    let currentPlan = plan;
    if (!currentPlan) {
      try {
        currentPlan = planForObject(currentObject, { originId, targetId, linkPolicy: LINK_POLICIES.PLANNING });
      } catch (error) {
        return finish({ schema: EXECUTION_SCHEMA, status: 'NO_PLAN', reason: String(error?.message ?? error), objectId: currentObject.id, receipts: [], failures: [] });
      }
    }
    if (!currentPlan.feasible || !currentPlan.best) {
      return finish({ schema: EXECUTION_SCHEMA, status: 'NO_PLAN', reason: currentPlan.reason ?? 'NO_ADMISSIBLE_PATH', objectId: currentObject.id, plan: currentPlan, receipts: [], failures: [] });
    }

    const planTargetId = targetId ?? currentPlan.targetId;
    let steps = [...currentPlan.best.steps];
    let stepIndex = 0;
    let currentNodeId = currentPlan.originId;
    let currentProtocol = currentPlan.best.protocols[0] ?? null;
    let recoveries = 0;
    let finalDelivered = false;
    const executed = [];
    const executionReceipts = [];
    const failures = [];
    const recoveryPlans = [];

    if (!currentObject.representation && currentProtocol) {
      currentObject = withRepresentation(currentObject, {
        protocol: currentProtocol,
        mediaType: 'application/json',
        body: canonicalJson(currentObject.payload),
        semanticComplete: true,
      });
    }

    while (stepIndex < steps.length) {
      const step = steps[stepIndex];
      const at = nowFn();
      const linkPolicyNow = { ...linkPolicy, now: at };

      if (step.kind === 'transform') {
        if (step.nodeId !== currentNodeId) {
          failures.push({ kind: 'transform', nodeId: step.nodeId, reason: 'UNEXPECTED_TRANSFORM_NODE', expectedNodeId: currentNodeId });
          return finish({ schema: EXECUTION_SCHEMA, status: 'FAILED', reason: 'UNEXPECTED_TRANSFORM_NODE', objectId: object.id, plan: currentPlan, executed, receipts: [...executionReceipts], failures, recoveryPlans, finalObject: currentObject });
        }
        try {
          currentObject = transformInformationObject(currentObject, {
            id: `transform-${currentObject.transformHistory.length + 1}-${step.fromProtocol}-${step.toProtocol}`,
            fromProtocol: step.fromProtocol,
            toProtocol: step.toProtocol,
            lossless: step.lossless,
            fieldsPreserved: step.fieldsPreserved ?? [],
            fieldsLost: step.fieldsLost ?? [],
            atMs: at,
            adapterId: 'transformation-engine',
            note: step.lossless ? 'Registrada sin pérdida declarada' : 'Transformación con pérdida declarada',
            representation: {
              protocol: step.toProtocol,
              mediaType: currentObject.representation?.mediaType ?? 'application/json',
              body: currentObject.representation?.body ?? null,
              semanticComplete: step.lossless,
            },
          });
          currentProtocol = step.toProtocol;
          executed.push({ kind: 'transform', nodeId: step.nodeId, fromProtocol: step.fromProtocol, toProtocol: step.toProtocol, lossless: step.lossless, fieldsLost: step.fieldsLost ?? [], at });
          stepIndex++;
          continue;
        } catch (error) {
          const message = String(error?.message ?? error);
          const reason = message.includes('LOSSY_WITHOUT_DECLARED_LOSS') ? 'LOSSY_WITHOUT_DECLARED_LOSS' : 'TRANSFORMATION_FAILED';
          failures.push({ kind: 'transform', nodeId: step.nodeId, reason: message });
          return finish({ schema: EXECUTION_SCHEMA, status: 'FAILED', reason, objectId: object.id, plan: currentPlan, executed, receipts: [...executionReceipts], failures, recoveryPlans, finalObject: currentObject });
        }
      }

      if (step.kind !== 'forward') {
        failures.push({ kind: step.kind ?? 'UNKNOWN', reason: 'UNKNOWN_STEP' });
        return finish({ schema: EXECUTION_SCHEMA, status: 'FAILED', reason: 'UNKNOWN_STEP', objectId: object.id, plan: currentPlan, executed, receipts: [...executionReceipts], failures, recoveryPlans, finalObject: currentObject });
      }

      if (step.protocol !== currentProtocol) {
        failures.push({ kind: 'forward', linkId: step.linkId, reason: 'PROTOCOL_MISMATCH', expectedProtocol: currentProtocol, actualProtocol: step.protocol });
        break;
      }
      const link = graph.get(step.linkId);
      if (!link) {
        failures.push({ kind: 'forward', linkId: step.linkId, reason: 'LINK_NOT_FOUND' });
        break;
      }
      const executable = assertLinkExecutable(link, at);
      if (!executable.ok) {
        failures.push({ kind: 'forward', linkId: link.id, reason: executable.reason });
        if (!autoRecover || recoveries >= maxRecoveries) break;
        const recovery = tryRecover({ object: currentObject, originId: currentNodeId, targetId: planTargetId, linkPolicy });
        if (!recovery) { queue.push({ object: currentObject, reason: executable.reason, at }); return finish({ schema: EXECUTION_SCHEMA, status: 'DEFERRED', reason: executable.reason, objectId: object.id, plan: currentPlan, executed, receipts: [...executionReceipts], failures, recoveryPlans, finalObject: currentObject, queued: queue.length }); }
        recoveryPlans.push(recovery);
        currentPlan = recovery;
        steps = [...recovery.best.steps];
        stepIndex = 0;
        recoveries++;
        continue;
      }

      const adapter = adapters.find({ protocol: link.protocol, transportType: link.transportType, direction: 'OUT' })
        ?? adapters.find({ protocol: link.protocol, direction: 'OUT' });
      if (!adapter) {
        failures.push({ kind: 'forward', linkId: link.id, reason: 'NO_ADAPTER', protocol: link.protocol, transportType: link.transportType });
        break;
      }

      const isFinalSegment = stepIndex === steps.length - 1 && link.toNodeId === planTargetId;
      let result;
      try {
        result = await adapter.execute({
          link,
          object: currentObject,
          representation: currentObject.representation,
          now: at,
          options: { ...adapterOptions, isFinalSegment, targetId: planTargetId, currentNodeId, protocol: link.protocol },
        });
      } catch (error) {
        result = { ok: false, status: 'FAILED', delivered: false, error: String(error?.message ?? error), linkConnected: false };
      }

      const executionScope = result?.executionScope ?? adapter.executionScope;
      const networkScope = result?.networkScope ?? adapter.networkScope ?? ADAPTER_NETWORK_SCOPE.IN_PROCESS;
      const deliveredNow = confirmedDelivery(result, adapter, { objectId: object.id, now: at });
      const unconfirmedDelivery = result?.ok === true && result?.delivered === true && !deliveredNow;
      if (unconfirmedDelivery) {
        failures.push({ kind: 'forward', linkId: link.id, reason: 'DELIVERY_UNCONFIRMED', adapterId: adapter.id, declaredStatus: result.status ?? null, receiptError: result.error ?? null });
      }
      const scope = {
        fromNodeId: link.fromNodeId, toNodeId: link.toNodeId, protocol: link.protocol, linkId: link.id,
        operation: deliveredNow ? 'VERIFIED_TRANSFER' : 'ADAPTER_OPERATION',
        domain: networkScope,
        networkScope,
        executionScope,
      };
      const expiresAt = evidenceExpiry(link, at);
      const evidence = deliveredNow
        ? verifiedTransferEvidence({
          producer: { id: adapter.id, kind: 'ADAPTER' },
          source: adapter.id,
          observedAt: at,
          method: executionScope,
          scope,
          confidence: 0.95,
          expiresAt,
          peerIdentityVerified: result.identityStatus === 'IDENTITY_VERIFIED',
          identityStatus: result.identityStatus ?? 'IDENTITY_UNKNOWN',
          result: { ok: true, status: result.status, receiptId: result.receiptId ?? null, receipt: result.receipt ?? null, remoteReceipt: result.remoteReceipt ?? null, networkScope },
          note: `Adapter ${adapter.id} ejecutó ${executionScope} (${networkScope})`,
        })
        : probeEvidence({
          producer: { id: adapter.id, kind: 'ADAPTER' },
          source: adapter.id,
          observedAt: at,
          method: executionScope,
          scope,
          confidence: result.ok ? 0.75 : 0.5,
          expiresAt,
          peerIdentityVerified: result.identityStatus === 'IDENTITY_VERIFIED',
          identityStatus: result.identityStatus ?? 'IDENTITY_UNKNOWN',
          linkConnected: result.ok ? result.linkConnected !== false : false,
          result: { ok: result.ok === true, status: result.status, error: result.error ?? null, receiptId: result.receiptId ?? null, receipt: result.receipt ?? null, networkScope },
          note: `Adapter ${adapter.id} ejecutó ${executionScope} (${networkScope})`,
        });

      const receipt = createRuntimeReceipt({
        objectId: object.id,
        linkId: link.id,
        fromNodeId: link.fromNodeId,
        toNodeId: link.toNodeId,
        protocol: link.protocol,
        adapterId: adapter.id,
        status: result.status ?? (result.ok ? 'ACCEPTED' : 'FAILED'),
        delivered: deliveredNow,
        at,
        latencyMs: result.latencyMs ?? link.latencyMs,
        evidence,
        deliveryReceipt: result.receipt ?? null,
        result: { error: result.error ?? null, receiptId: result.receiptId ?? null, receiptError: result.receiptError ?? null },
      });
      executionReceipts.push(receipt);
      receipts.push(receipt);

      const nextState = deliveredNow ? 'CONNECTED' : result.ok ? 'PROBED' : 'UNAVAILABLE';
      try {
        graph.upsert(linkWithObservation(link, { state: nextState, evidence, now: at }));
      } catch { /* la observación no promociona si la evidencia no lo permite */ }

      currentObject = withProvenance(currentObject, {
        kind: 'RECEIPT',
        receiptId: receipt.id,
        linkId: link.id,
        fromNodeId: link.fromNodeId,
        toNodeId: link.toNodeId,
        protocol: link.protocol,
        adapterId: adapter.id,
        status: receipt.status,
        delivered: receipt.delivered,
        at,
        evidenceProvenance: effectiveProvenance(evidence),
        identityStatus: result.identityStatus ?? 'IDENTITY_UNKNOWN',
        deliveryReceiptId: result.receipt?.receiptId ?? null,
        executionScope,
        networkScope,
      });

      if (!result.ok) {
        failures.push({ kind: 'forward', linkId: link.id, reason: result.error ?? result.status ?? 'ADAPTER_FAILED', adapterId: adapter.id, receiptId: receipt.id });
        if (!autoRecover || recoveries >= maxRecoveries) break;
        const recovery = tryRecover({ object: currentObject, originId: currentNodeId, targetId: planTargetId, linkPolicy });
        if (!recovery) {
          queue.push({ object: currentObject, reason: result.error ?? result.status ?? 'ADAPTER_FAILED', at });
          return finish({ schema: EXECUTION_SCHEMA, status: 'DEFERRED', reason: result.error ?? result.status ?? 'ADAPTER_FAILED', objectId: object.id, plan: currentPlan, executed, receipts: [...executionReceipts], failures, recoveryPlans, finalObject: currentObject, queued: queue.length });
        }
        recoveryPlans.push(recovery);
        currentPlan = recovery;
        steps = [...recovery.best.steps];
        stepIndex = 0;
        recoveries++;
        continue;
      }

      executed.push({
        kind: 'forward', linkId: link.id, fromNodeId: link.fromNodeId, toNodeId: link.toNodeId,
        protocol: link.protocol, adapterId: adapter.id, adapterScope: executionScope,
        networkScope, status: result.status, delivered: deliveredNow, receiptId: receipt.id, at,
      });
      currentNodeId = link.toNodeId;
      currentProtocol = link.protocol;
      if (deliveredNow && currentNodeId === planTargetId) finalDelivered = true;
      if (typeof onSegment === 'function') {
        await onSegment({ object: currentObject, receipt, executed: executed[executed.length - 1], currentNodeId, protocol: currentProtocol, delivered: deliveredNow, final: deliveredNow && currentNodeId === planTargetId });
      }
      stepIndex++;
    }

    const status = finalDelivered ? 'DELIVERED'
      : currentNodeId === planTargetId ? 'IN_TRANSIT'
        : failures.length ? 'FAILED' : 'IN_TRANSIT';
    const basis = executed.some((e) => e.kind === 'forward') ? 'SOFTWARE_EXECUTION' : 'SIMULATION';
    const explanation = finalDelivered
      ? [`Entrega confirmada por el adaptador ${executed.filter((e) => e.kind === 'forward').at(-1)?.adapterId ?? '—'} en ${currentNodeId}.`, 'La evidencia es de ejecución de software; no es una medición de radio ni de campo.']
      : [`Estado final: ${status}.`, `Nodo actual: ${currentNodeId}; protocolo: ${currentProtocol}.`, failures.length ? `Fallos: ${failures.map((f) => f.reason).join(', ')}.` : 'Sin fallos registrados.'];
    return finish({
      schema: EXECUTION_SCHEMA,
      status,
      basis,
      objectId: object.id,
      plan: currentPlan,
      planTargetId,
      executed,
      receipts: [...executionReceipts],
      failures,
      recoveryPlans,
      finalNodeId: currentNodeId,
      finalProtocol: currentProtocol,
      finalObject: currentObject,
      queued: queue.length,
      summary: informationObjectSummary(currentObject),
      explanation,
    });
  }

  function tryRecover({ object, originId, targetId, linkPolicy }) {
    try {
      const plan = planPropagationOnConnectivity({
        registry,
        connectivity: graph,
        originId,
        targetId,
        targetProtocol: object.routing?.targetProtocol ?? null,
        payloadBytes: enc.encode(canonicalJson(object)).length,
        privatePayload: object.classification !== 'PUBLIC',
        deadlineMs: object.routing?.deadlineMs ?? (object.expiresAtMs ? Math.max(0, object.expiresAtMs - nowFn()) : Infinity),
        maxTrustTier: object.routing?.maxTrustTier ?? null,
        linkPolicy,
        now: nowFn(),
      });
      return plan.feasible ? plan : null;
    } catch {
      return null;
    }
  }

  /** @param {string} linkId @param {any} [options] */
  async function probeLink(linkId, { now: at = nowFn() } = {}) {
    const link = graph.get(linkId);
    if (!link) return { ok: false, reason: 'LINK_NOT_FOUND', linkId };
    const adapter = adapters.find({ protocol: link.protocol, transportType: link.transportType, direction: 'OUT' })
      ?? adapters.find({ protocol: link.protocol, direction: 'OUT' });
    if (!adapter?.probe) return { ok: false, reason: 'NO_PROBE_ADAPTER', linkId, protocol: link.protocol, transportType: link.transportType };
    let result;
    try {
      result = await adapter.probe({ link, now: at });
    } catch (error) {
      result = { ok: false, error: String(error?.message ?? error), linkConnected: false, peerIdentityVerified: false };
    }
    const executionScope = result?.executionScope ?? adapter.executionScope;
    const networkScope = result?.networkScope ?? adapter.networkScope ?? ADAPTER_NETWORK_SCOPE.IN_PROCESS;
    const scope = {
      fromNodeId: link.fromNodeId, toNodeId: link.toNodeId, protocol: link.protocol, linkId: link.id,
      operation: 'ACTIVE_PROBE', domain: networkScope, networkScope, executionScope,
    };
    const expiresAt = evidenceExpiry(link, at);
    const method = result.method ?? executionScope;
    const evidence = result.ok
      ? probeEvidence({
        producer: { id: adapter.id, kind: 'ADAPTER' }, source: adapter.id, observedAt: at,
        method, scope, confidence: result.confidence ?? 0.85,
        peerIdentityVerified: result.identityStatus === 'IDENTITY_VERIFIED', identityStatus: result.identityStatus ?? 'IDENTITY_UNKNOWN',
        linkConnected: result.linkConnected === true,
        result: { ok: true, status: result.status ?? 'PROBED', networkScope }, expiresAt,
        note: `Sonda ejecutada por ${adapter.id} (${executionScope} · ${networkScope})`,
      })
      : probeEvidence({
        producer: { id: adapter.id, kind: 'ADAPTER' }, source: adapter.id, observedAt: at,
        method, scope, confidence: 0.5,
        peerIdentityVerified: false, identityStatus: result.identityStatus ?? 'IDENTITY_UNKNOWN',
        linkConnected: false, result: { ok: false, error: result.error ?? null, networkScope }, expiresAt,
        note: `Sonda fallida ejecutada por ${adapter.id} (${executionScope} · ${networkScope})`,
      });
    const state = result.ok ? 'PROBED' : 'UNAVAILABLE';
    try { graph.upsert(linkWithObservation(link, { state, evidence, now: at })); } catch { /* no promociona si la evidencia no lo permite */ }
    return { ok: result.ok === true, linkId, state, evidence, result, scope: executionScope, executionScope, networkScope };
  }

  return {
    registry,
    connectivity: graph,
    adapters,
    execute,
    probeLink,
    planForObject,
    tryRecover,
    receipts: () => [...receipts],
    executions: () => [...executions],
    queue: () => [...queue],
    drain() { return queue.splice(0, queue.length); },
    snapshot(at = nowFn()) {
      return Object.freeze({
        schema: RUNTIME_SNAPSHOT_SCHEMA,
        generatedAt: at,
        participants: registry.list().map((d) => ({
          nodeId: d.nodeId,
          nodeClass: d.nodeClass,
          roles: deriveCapabilityRoles(d),
          availability: d.availability,
          trustTier: d.trustTier,
          fingerprint: d.fingerprint,
        })),
        links: graph.snapshot(at),
        adapters: adapters.describe(),
        executions: [...executions],
        receipts: [...receipts],
        queue: [...queue],
      });
    },
  };
}

/** Requisitos derivados de un objeto de información para el planificador. */
export function requirementsFromInformationObject(object, { now = Date.now(), originId = null } = {}) {
  const check = validateInformationObject(object);
  if (!check.ok) throw new Error(`requirementsFromInformationObject: ${check.errors.join('; ')}`);
  return Object.freeze({
    originId,
    targetId: object.destination?.id ?? null,
    targetProtocol: object.routing?.targetProtocol ?? null,
    payloadBytes: enc.encode(canonicalJson(object)).length,
    privatePayload: object.classification !== 'PUBLIC',
    deadlineMs: object.routing?.deadlineMs ?? (object.expiresAtMs ? Math.max(0, object.expiresAtMs - now) : Infinity),
    maxTrustTier: object.routing?.maxTrustTier ?? null,
    priority: object.priority,
    classification: object.classification,
  });
}
