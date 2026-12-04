// @ts-check
/**
 * SENDA · Tejido de pasarelas heterogéneas y planificador de propagación multi-segmento.
 *
 * Qué añade a lo que ya existe:
 *  - `bearers.mjs` elige portadores para fragmentos; `adaptive-router.mjs` optimiza shards entre
 *    dominios de fallo. Este módulo responde otra pregunta: «¿por qué secuencia de participantes
 *    y protocolos puede avanzar un objeto de información hasta su destino?».
 *  - Modela participantes que NO ejecutan SENDA (pasarelas MQTT, brokers, routers, nodos LoRa,
 *    servidores, vehículos) con el mismo `senda.capability/v1`.
 *  - Permite que el protocolo cambie de segmento a segmento (HTTP → MQTT → LoRa → SMS), con
 *    transformaciones declaradas y explícitas sobre pérdida de semántica y acceso a texto plano.
 *  - No inventa conectividad: usa `route-class.mjs`. Un enlace simulado, caducado o sin evidencia
 *    no se anuncia como real; el plan se etiqueta `SIMULATION` salvo que quien llama aporte
 *    evidencia y probabilidades medidas.
 *
 * LÍMITE HONESTO: el planificador produce planes sobre capacidades DECLARADAS. No sustituye una
 * prueba física entre dispositivos ni mide radio, NAT, operadores o satélites reales.
 */

import {
  CAPABILITY_SCHEMA,
  CAPABILITY_REASONS,
  createCapabilityDescriptor,
  validateCapabilityDescriptor,
  deriveCapabilityRoles,
  findTransformationChain,
  ingressInterfaceFor,
  egressInterfaceFor,
} from './capability-model.mjs';
import { classifyRoute, classifyPath, canAdvertise } from './route-class.mjs';
import { canonicalJson, validateEvent } from './event-fabric.mjs';

export const FABRIC_SCHEMA = 'senda.propagation-plan/v1';

const nowOr = (v) => (Number.isFinite(v) ? v : Date.now());
const uniq = (arr) => [...new Set(arr)];
const nonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;

/** Registro mutable de descriptores; cada actualización reconstruye el descriptor y sus roles. */
export function createCapabilityRegistry(initial = []) {
  if (!Array.isArray(initial)) throw new TypeError('createCapabilityRegistry: initial debe ser una lista');
  const map = new Map();
  const upsert = (input) => {
    const descriptor = input?.schema === CAPABILITY_SCHEMA ? input : createCapabilityDescriptor(input);
    const existed = map.has(descriptor.nodeId);
    map.set(descriptor.nodeId, descriptor);
    return { added: !existed, descriptor };
  };
  for (const d of initial) upsert(d);
  return {
    upsert,
    remove(nodeId) { return map.delete(nodeId); },
    get(nodeId) { return map.get(nodeId) ?? null; },
    has(nodeId) { return map.has(nodeId); },
    list() { return [...map.values()]; },
    size() { return map.size; },
    snapshot() { return Object.freeze([...map.values()]); },
  };
}

const isRegistry = (x) => x && typeof x.list === 'function' && typeof x.get === 'function';
const nodesOf = (input) => (isRegistry(input) ? input.list() : Array.isArray(input) ? input.map((d) => (d?.schema === CAPABILITY_SCHEMA ? d : createCapabilityDescriptor(d))) : []);

function nodeAvailable(descriptor, now) {
  if (descriptor.availability !== 'AVAILABLE') return { ok: false, reason: CAPABILITY_REASONS.NODE_UNAVAILABLE, detail: descriptor.availability };
  if (descriptor.validUntilMs !== null && now > descriptor.validUntilMs) return { ok: false, reason: CAPABILITY_REASONS.NODE_EXPIRED };
  return { ok: true };
}

function usableInterfaces(descriptor, { direction, protocol = undefined, payloadBytes = 0, now, privatePayload = true, requireVerifiedEvidence = true }) {
  return descriptor.interfaces
    .filter((i) => {
      if (direction === 'IN' && !(i.direction === 'IN' || i.direction === 'BIDIRECTIONAL')) return false;
      if (direction === 'OUT' && !(i.direction === 'OUT' || i.direction === 'BIDIRECTIONAL')) return false;
      if (protocol !== undefined && i.protocol !== protocol) return false;
      if (i.availability !== 'AVAILABLE') return false;
      if (i.maxPayloadBytes < payloadBytes) return false;
      if (privatePayload && !i.encryptionAllowed) return false;
      // `broadcast` es descriptivo: puede propagar información, pero no se interpreta como
      // enlace bidireccional con acuse. El planificador no afirma confirmación de entrega.
      return true;
    })
    .map((iface) => ({ iface, cls: classifyRoute(iface.evidence, now) }))
    .filter((x) => !requireVerifiedEvidence || canAdvertise(x.cls));
}

const interfaceScore = (x) => {
  const rank = x.cls?.rank ?? -1;
  return [rank, -(x.iface.latencyMs), -(x.iface.costEUR), -(x.iface.energyJ), x.iface.id];
};
function betterInterface(a, b) {
  const sa = interfaceScore(a), sb = interfaceScore(b);
  for (let i = 0; i < sa.length; i++) {
    if (typeof sa[i] === 'string') {
      if (sa[i] !== sb[i]) return sa[i] < sb[i];
    } else if (sa[i] !== sb[i]) return sa[i] > sb[i];
  }
  return false;
}

/**
 * Descubre pasarelas que pueden aceptar `fromProtocol`, transformarlo a `toProtocol` y emitirlo.
 * Devuelve aceptadas y rechazadas con motivo explícito. Es la base de la selección de pasarela.
 *
 * @param {{registry:any, sourceId?:string, fromProtocol:string, toProtocol:string, payloadBytes?:number, now?:number,
 *          privatePayload?:boolean, maxTrustTier?:number|null, requireVerifiedEvidence?:boolean,
 *          allowPlaintextTransforms?:boolean, requireLossless?:boolean,
 *          deadlineMs?:number, maxCostEUR?:number, maxEnergyJ?:number}} params
 */
export function discoverGatewayCandidates(params) {
  const {
    registry, sourceId = null, fromProtocol, toProtocol,
    payloadBytes = 0, now = Date.now(), privatePayload = true, maxTrustTier = null,
    requireVerifiedEvidence = true, allowPlaintextTransforms = false, requireLossless = false,
    deadlineMs = Infinity, maxCostEUR = Infinity, maxEnergyJ = Infinity,
  } = params ?? {};
  if (!nonEmpty(fromProtocol) || !nonEmpty(toProtocol)) throw new TypeError('fromProtocol y toProtocol requeridos');
  const list = nodesOf(registry);
  const source = sourceId ? list.find((d) => d.nodeId === sourceId) ?? null : null;

  const accepted = [];
  const rejected = [];
  if (sourceId && !source) rejected.push({ nodeId: sourceId, reason: 'SOURCE_NOT_FOUND', detail: 'se descubre la capacidad de avance sin su interfaz de salida' });
  for (const d of list) {
    if (source && d.nodeId === source.nodeId) { rejected.push({ nodeId: d.nodeId, reason: 'IS_SOURCE' }); continue; }
    const nodeOk = nodeAvailable(d, now);
    if (!nodeOk.ok) { rejected.push({ nodeId: d.nodeId, reason: nodeOk.reason, detail: nodeOk.detail ?? null }); continue; }
    if (maxTrustTier !== null && d.trustTier > maxTrustTier) { rejected.push({ nodeId: d.nodeId, reason: CAPABILITY_REASONS.INSUFFICIENT_TRUST, trustTier: d.trustTier }); continue; }

    const pick = (arr) => arr.sort((a, b) => (betterInterface(a, b) ? -1 : betterInterface(b, a) ? 1 : 0))[0];
    let sourceEgress = null;
    if (source) {
      const out = usableInterfaces(source, { direction: 'OUT', protocol: fromProtocol, payloadBytes, now, privatePayload, requireVerifiedEvidence: false });
      if (out.length === 0) { rejected.push({ nodeId: d.nodeId, reason: 'SOURCE_CANNOT_EMIT', protocol: fromProtocol }); continue; }
      sourceEgress = pick(out);
      if (requireVerifiedEvidence && !canAdvertise(sourceEgress.cls)) { rejected.push({ nodeId: d.nodeId, reason: CAPABILITY_REASONS.EVIDENCE_NOT_ADVERTISABLE, side: 'source', evidenceClass: sourceEgress.cls.id }); continue; }
    }

    const ingressAll = usableInterfaces(d, { direction: 'IN', protocol: fromProtocol, payloadBytes, now, privatePayload, requireVerifiedEvidence: false });
    if (ingressAll.length === 0) { rejected.push({ nodeId: d.nodeId, reason: CAPABILITY_REASONS.NO_INGRESS, protocol: fromProtocol }); continue; }
    const ingress = pick(ingressAll);
    if (requireVerifiedEvidence && !canAdvertise(ingress.cls)) { rejected.push({ nodeId: d.nodeId, reason: CAPABILITY_REASONS.EVIDENCE_NOT_ADVERTISABLE, side: 'ingress', evidenceClass: ingress.cls.id }); continue; }

    const transformAny = findTransformationChain(d, fromProtocol, toProtocol, {
      payloadBytes, now, privatePayload, requireVerifiedEvidence: false, allowPlaintextTransforms,
    });
    if (!transformAny.ok) { rejected.push({ nodeId: d.nodeId, reason: transformAny.reason ?? CAPABILITY_REASONS.NO_TRANSFORMATION }); continue; }
    const transform = requireVerifiedEvidence
      ? findTransformationChain(d, fromProtocol, toProtocol, { payloadBytes, now, privatePayload, requireVerifiedEvidence: true, allowPlaintextTransforms })
      : transformAny;
    if (!transform.ok) { rejected.push({ nodeId: d.nodeId, reason: transform.reason ?? CAPABILITY_REASONS.EVIDENCE_NOT_ADVERTISABLE }); continue; }
    if (requireLossless && !transform.lossless) { rejected.push({ nodeId: d.nodeId, reason: CAPABILITY_REASONS.LOSSY_TRANSFORMATION_REJECTED }); continue; }

    const egressAll = usableInterfaces(d, { direction: 'OUT', protocol: toProtocol, payloadBytes, now, privatePayload, requireVerifiedEvidence: false });
    if (egressAll.length === 0) { rejected.push({ nodeId: d.nodeId, reason: CAPABILITY_REASONS.NO_EGRESS, protocol: toProtocol }); continue; }
    const egress = pick(egressAll);
    if (requireVerifiedEvidence && !canAdvertise(egress.cls)) { rejected.push({ nodeId: d.nodeId, reason: CAPABILITY_REASONS.EVIDENCE_NOT_ADVERTISABLE, side: 'egress', evidenceClass: egress.cls.id }); continue; }

    const evidence = [sourceEgress?.iface.evidence, ingress.iface.evidence, egress.iface.evidence, ...transform.evidence].filter(Boolean);
    const evidenceClass = evidence.length ? classifyPath(evidence, now) : { id: 'UNKNOWN', rank: 0, advertisable: false, reason: 'NO_EVIDENCE' };
    if (requireVerifiedEvidence && !canAdvertise(evidenceClass)) { rejected.push({ nodeId: d.nodeId, reason: CAPABILITY_REASONS.EVIDENCE_NOT_ADVERTISABLE, evidenceClass: evidenceClass.id }); continue; }

    const latencyMs = (sourceEgress?.iface.latencyMs ?? 0) + transform.latencyMs;
    const energyJ = (sourceEgress?.iface.energyJ ?? 0) + transform.energyJ;
    const costEUR = (sourceEgress?.iface.costEUR ?? 0) + transform.costEUR;
    if (latencyMs > deadlineMs) { rejected.push({ nodeId: d.nodeId, reason: CAPABILITY_REASONS.DEADLINE_EXCEEDED, latencyMs }); continue; }
    if (costEUR > maxCostEUR) { rejected.push({ nodeId: d.nodeId, reason: CAPABILITY_REASONS.BUDGET_EXCEEDED, costEUR }); continue; }
    if (energyJ > maxEnergyJ) { rejected.push({ nodeId: d.nodeId, reason: CAPABILITY_REASONS.BUDGET_EXCEEDED, energyJ }); continue; }

    accepted.push({
      nodeId: d.nodeId,
      roles: deriveCapabilityRoles(d),
      nodeClass: d.nodeClass,
      trustTier: d.trustTier,
      ingressProtocol: fromProtocol,
      egressProtocol: toProtocol,
      ingressInterface: ingress.iface,
      egressInterface: egress.iface,
      sourceInterface: sourceEgress?.iface ?? null,
      transformation: transform.chain,
      lossless: transform.lossless,
      requiresPlaintext: transform.requiresPlaintext,
      latencyMs,
      energyJ,
      costEUR,
      evidenceClass: evidenceClass.id,
      evidenceReason: evidenceClass.reason,
      advertisable: evidenceClass.advertisable,
    });
  }

  accepted.sort((a, b) => {
    if (a.lossless !== b.lossless) return a.lossless ? -1 : 1;
    if (a.latencyMs !== b.latencyMs) return a.latencyMs - b.latencyMs;
    if (a.costEUR !== b.costEUR) return a.costEUR - b.costEUR;
    if (a.energyJ !== b.energyJ) return a.energyJ - b.energyJ;
    if (a.trustTier !== b.trustTier) return a.trustTier - b.trustTier;
    return a.nodeId < b.nodeId ? -1 : a.nodeId > b.nodeId ? 1 : 0;
  });

  return {
    schema: FABRIC_SCHEMA,
    basis: 'SIMULATION',
    generatedAt: now,
    fromProtocol,
    toProtocol,
    accepted,
    rejected,
    explanation: [
      `Evaluadas ${list.length} capacidades: ${accepted.length} aceptadas, ${rejected.length} rechazadas.`,
      'Selección por capacidad de AVANZAR el objeto (ingreso → transformación → egreso), no por proximidad.',
      requireVerifiedEvidence
        ? 'Solo se aceptan eslabones con evidencia fresca y verificable; un enlace simulado o sin evidencia no cuenta.'
        : 'Modo baseline: se aceptan capacidades declaradas sin evidencia; el resultado NO debe presentarse como conectividad verificada.',
      'Base: SIMULATION (planificación sobre capacidades declaradas, no una medición de campo).',
    ],
  };
}

/** Devuelve la mejor pasarela aceptada, o null. Atajo para el baseline voraz. */
export function selectAdvancingGateway(params) {
  const r = discoverGatewayCandidates(params);
  return r.accepted[0] ?? null;
}

function seriesProbability(forwards) {
  if (forwards.length === 0) return { value: 1, basis: 'TRIVIAL', reason: 'ZERO_HOP_PATH' };
  /** @type {Map<string, {q:number, ps:number[], measured:boolean}>} */
  const byDomain = new Map();
  for (const f of forwards) {
    const i = f.egressInterface;
    if (i.successProbability === null || i.domainAvailability === null || !nonEmpty(i.failureDomain)) {
      return { value: null, basis: 'NOT_DECLARED', reason: 'MISSING_PROBABILITY_OR_DOMAIN' };
    }
    const entry = byDomain.get(i.failureDomain) ?? { q: i.domainAvailability, ps: [], measured: true };
    if (entry.q !== i.domainAvailability) return { value: null, basis: 'NOT_DECLARED', reason: 'INCONSISTENT_DOMAIN_AVAILABILITY' };
    entry.ps.push(i.successProbability);
    entry.measured = entry.measured && i.successProbabilityBasis === 'MEASURED';
    byDomain.set(i.failureDomain, entry);
  }
  let p = 1;
  let measured = true;
  for (const entry of byDomain.values()) {
    let conditional = 1;
    for (const x of entry.ps) conditional *= x;
    p *= entry.q * conditional;
    measured = measured && entry.measured;
  }
  return { value: +p.toFixed(6), basis: measured ? 'MEASURED' : 'SIMULATION', reason: 'SERIES_CORRELATED_DOMAINS' };
}

function comparePaths(a, b) {
  if (a.lossless !== b.lossless) return a.lossless ? -1 : 1;
  if (a.deliveryProbability !== null && b.deliveryProbability === null) return -1;
  if (a.deliveryProbability === null && b.deliveryProbability !== null) return 1;
  if (a.deliveryProbability !== null && b.deliveryProbability !== null && a.deliveryProbability !== b.deliveryProbability) {
    return b.deliveryProbability - a.deliveryProbability;
  }
  if (a.latencyMs !== b.latencyMs) return a.latencyMs - b.latencyMs;
  if (a.costEUR !== b.costEUR) return a.costEUR - b.costEUR;
  if (a.energyJ !== b.energyJ) return a.energyJ - b.energyJ;
  if (a.hops !== b.hops) return a.hops - b.hops;
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

/**
 * Planifica una ruta de propagación multi-segmento desde `originId` hasta `targetId`.
 *
 * El estado del planificador es (nodo, protocolo actual). Un salto puede:
 *   a) transformar el protocolo dentro del mismo nodo (transformación declarada), o
 *   b) reenviar al siguiente nodo por el mismo protocolo (interfaz de egreso → ingreso).
 * Así un objeto puede viajar, por ejemplo, HTTP → WebSocket → MQTT → LoRa → SMS.
 *
 * Búsqueda exacta dentro de límites explícitos (`maxHops`, `maxTransformsPerNode`, `maxStates`),
 * sin pesos arbitrarios: ordena los planes admisibles por pérdida semántica, probabilidad
 * declarada, latencia, coste, energía, saltos y clave determinista.
 *
 * @param {{registry:any, originId:string, targetId:string, initialProtocol?:string, targetProtocol?:string,
 *          payloadBytes?:number, now?:number, maxHops?:number, maxTransformsPerNode?:number, maxStates?:number,
 *          maxPaths?:number, privatePayload?:boolean, maxTrustTier?:number|null, requireVerifiedEvidence?:boolean,
 *          allowPlaintextTransforms?:boolean, requireLossless?:boolean,
 *          deadlineMs?:number, maxCostEUR?:number, maxEnergyJ?:number, basis?:'SIMULATION'|'MEASURED'}} params
 */
export function planPropagation(params) {
  const {
    registry, originId, targetId, initialProtocol = null, targetProtocol = null,
    payloadBytes = 0, now = Date.now(), maxHops = 6, maxTransformsPerNode = 2, maxStates = 20000,
    maxPaths = 3, privatePayload = true, maxTrustTier = null, requireVerifiedEvidence = true,
    allowPlaintextTransforms = false, requireLossless = false,
    deadlineMs = Infinity, maxCostEUR = Infinity, maxEnergyJ = Infinity, basis = 'SIMULATION',
  } = params ?? {};
  if (!nonEmpty(originId) || !nonEmpty(targetId)) throw new TypeError('originId y targetId requeridos');
  const list = nodesOf(registry);
  const byId = new Map(list.map((d) => [d.nodeId, d]));
  const origin = byId.get(originId);
  const target = byId.get(targetId);
  const empty = (reason, detail = null) => ({
    schema: FABRIC_SCHEMA, basis: 'SIMULATION', generatedAt: now, feasible: false, reason, detail,
    paths: [], best: null, originId, targetId, rejected: [],
    explanation: [`No hay plan: ${reason}${detail ? ` (${detail})` : ''}.`],
  });
  if (!origin) return empty('ORIGIN_NOT_FOUND', originId);
  if (!target) return empty('TARGET_NOT_FOUND', targetId);
  const originOk = nodeAvailable(origin, now);
  if (!originOk.ok) return empty(originOk.reason, origin.availability);
  const targetOk = nodeAvailable(target, now);
  if (!targetOk.ok) return empty(targetOk.reason, target.availability);
  if (maxTrustTier !== null && (origin.trustTier > maxTrustTier || target.trustTier > maxTrustTier)) return empty(CAPABILITY_REASONS.INSUFFICIENT_TRUST);

  const found = [];
  const seenKeys = new Set();
  let explored = 0;
  let budgetExceeded = false;

  const matchesTarget = (nodeId) => nodeId === targetId;

  const record = (desc, protocol, path) => {
    if (!matchesTarget(desc.nodeId)) return;
    if (targetProtocol !== null && protocol !== targetProtocol) return;
    if (requireLossless && !path.lossless) return;
    if (path.latencyMs > deadlineMs || path.costEUR > maxCostEUR || path.energyJ > maxEnergyJ) return;
    const evidence = path.evidence.filter(Boolean);
    const evidenceClass = evidence.length ? classifyPath(evidence, now) : { id: 'UNKNOWN', rank: 0, advertisable: false, reason: 'NO_EVIDENCE' };
    if (requireVerifiedEvidence && !canAdvertise(evidenceClass)) return;
    const prob = seriesProbability(path.forwards);
    const key = `${path.nodes.join('>')}|${path.protocols.join('>')}|${path.forwards.map((f) => `${f.egressInterface.id}>${f.ingressInterface.id}`).join(',')}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    const pathBasis = basis === 'MEASURED' && prob.basis === 'MEASURED' ? 'MEASURED' : 'SIMULATION';
    found.push({
      nodes: [...path.nodes],
      protocols: [...path.protocols],
      forwards: path.forwards.map((f) => ({
        fromNodeId: f.fromNodeId,
        toNodeId: f.toNodeId,
        protocol: f.protocol,
        egressInterfaceId: f.egressInterface.id,
        ingressInterfaceId: f.ingressInterface.id,
        latencyMs: f.latencyMs,
        energyJ: f.energyJ,
        costEUR: f.costEUR,
        evidenceClass: f.evidenceClass,
        evidenceReason: f.evidenceReason,
      })),
      transforms: path.transforms.map((t) => ({
        nodeId: t.nodeId,
        fromProtocol: t.fromProtocol,
        toProtocol: t.toProtocol,
        chain: t.chain.map((x) => x.id),
        lossless: t.lossless,
        requiresPlaintext: t.requiresPlaintext,
        latencyMs: t.latencyMs,
        energyJ: t.energyJ,
        costEUR: t.costEUR,
        evidenceClass: t.evidenceClass,
      })),
      latencyMs: +path.latencyMs.toFixed(4),
      energyJ: +path.energyJ.toFixed(4),
      costEUR: +path.costEUR.toFixed(4),
      hops: path.forwards.length,
      lossless: path.lossless,
      deliveryProbability: prob.value,
      probabilityBasis: prob.basis,
      probabilityReason: prob.reason,
      basis: pathBasis,
      evidenceClass: evidenceClass.id,
      evidenceReason: evidenceClass.reason,
      advertisable: evidenceClass.advertisable,
      key,
    });
  };

  const transformCache = new Map();
  const chainFor = (desc, from, to) => {
    const k = `${desc.nodeId}|${from}|${to}`;
    if (!transformCache.has(k)) {
      transformCache.set(k, findTransformationChain(desc, from, to, {
        maxTransforms: maxTransformsPerNode, payloadBytes, now, privatePayload,
        requireVerifiedEvidence, allowPlaintextTransforms,
      }));
    }
    return transformCache.get(k);
  };

  const expand = (desc, protocol, path) => {
    if (budgetExceeded) return;
    if (++explored > maxStates) { budgetExceeded = true; return; }
    record(desc, protocol, path);
    if (path.forwards.length >= maxHops) return;
    const atTarget = matchesTarget(desc.nodeId);

    // a) Transformaciones dentro del nodo actual (cambio de protocolo sin cambiar de participante).
    const targets = uniq([
      ...(targetProtocol !== null ? [targetProtocol] : []),
      ...desc.transformations.map((t) => t.to),
    ]);
    for (const q of targets) {
      if (q === protocol) continue;
      const chain = chainFor(desc, protocol, q);
      if (!chain.ok) continue;
      if (requireLossless && !chain.lossless) continue;
      const stateKey = `${desc.nodeId}|${q}`;
      if (path.states.includes(stateKey)) continue;
      const latencyMs = path.latencyMs + chain.latencyMs;
      const energyJ = path.energyJ + chain.energyJ;
      const costEUR = path.costEUR + chain.costEUR;
      if (latencyMs > deadlineMs || energyJ > maxEnergyJ || costEUR > maxCostEUR) continue;
      expand(desc, q, {
        nodes: path.nodes,
        states: [...path.states, stateKey],
        protocols: path.protocols[path.protocols.length - 1] === q ? path.protocols : [...path.protocols, q],
        forwards: path.forwards,
        transforms: [...path.transforms, {
          nodeId: desc.nodeId, fromProtocol: protocol, toProtocol: q,
          chain: chain.chain, lossless: chain.lossless, requiresPlaintext: chain.requiresPlaintext,
          latencyMs: chain.latencyMs, energyJ: chain.energyJ, costEUR: chain.costEUR,
          evidenceClass: chain.evidenceClass,
        }],
        evidence: [...path.evidence, ...chain.evidence],
        latencyMs, energyJ, costEUR,
        lossless: path.lossless && chain.lossless,
      });
    }

    // b) Reenvío al siguiente participante por el mismo protocolo. No se sale del destino ya alcanzado.
    if (atTarget) return;
    const egresses = usableInterfaces(desc, { direction: 'OUT', protocol, payloadBytes, now, privatePayload, requireVerifiedEvidence });
    if (egresses.length === 0) return;
    for (const other of list) {
      if (path.nodes.includes(other.nodeId)) continue;
      const otherOk = nodeAvailable(other, now);
      if (!otherOk.ok) continue;
      if (maxTrustTier !== null && other.trustTier > maxTrustTier) continue;
      const ingresses = usableInterfaces(other, { direction: 'IN', protocol, payloadBytes, now, privatePayload, requireVerifiedEvidence });
      if (ingresses.length === 0) continue;
      for (const e of egresses) {
        for (const n of ingresses) {
          const evidence = [e.iface.evidence, n.iface.evidence, other.evidence].filter(Boolean);
          const evidenceClass = evidence.length ? classifyPath(evidence, now) : { id: 'UNKNOWN', rank: 0, advertisable: false, reason: 'NO_EVIDENCE' };
          if (requireVerifiedEvidence && !canAdvertise(evidenceClass)) continue;
          const latencyMs = path.latencyMs + e.iface.latencyMs;
          const energyJ = path.energyJ + e.iface.energyJ;
          const costEUR = path.costEUR + e.iface.costEUR;
          if (latencyMs > deadlineMs || energyJ > maxEnergyJ || costEUR > maxCostEUR) continue;
          const forward = {
            fromNodeId: desc.nodeId, toNodeId: other.nodeId, protocol,
            egressInterface: e.iface, ingressInterface: n.iface,
            latencyMs: e.iface.latencyMs, energyJ: e.iface.energyJ, costEUR: e.iface.costEUR,
            evidenceClass: evidenceClass.id, evidenceReason: evidenceClass.reason,
          };
          const forwardState = `${other.nodeId}|${protocol}`;
          if (path.states.includes(forwardState)) continue;
          expand(other, protocol, {
            nodes: [...path.nodes, other.nodeId],
            states: [...path.states, forwardState],
            protocols: path.protocols[path.protocols.length - 1] === protocol ? path.protocols : [...path.protocols, protocol],
            forwards: [...path.forwards, forward],
            transforms: path.transforms,
            evidence: [...path.evidence, ...evidence],
            latencyMs, energyJ, costEUR,
            lossless: path.lossless,
          });
        }
      }
    }
  };

  const startProtocols = initialProtocol !== null
    ? [initialProtocol]
    : uniq(usableInterfaces(origin, { direction: 'OUT', payloadBytes, now, privatePayload, requireVerifiedEvidence }).map((x) => x.iface.protocol));

  if (startProtocols.length === 0 && originId === targetId) {
    record(origin, initialProtocol ?? '', {
      nodes: [origin.nodeId], states: [`${origin.nodeId}|${initialProtocol ?? ''}`], protocols: initialProtocol ? [initialProtocol] : [],
      forwards: [], transforms: [], evidence: [origin.evidence].filter(Boolean),
      latencyMs: 0, energyJ: 0, costEUR: 0, lossless: true,
    });
  }
  for (const p of startProtocols) {
    const outs = usableInterfaces(origin, { direction: 'OUT', protocol: p, payloadBytes, now, privatePayload, requireVerifiedEvidence });
    if (outs.length === 0 && !(originId === targetId && (targetProtocol === null || targetProtocol === p))) continue;
    expand(origin, p, {
      nodes: [origin.nodeId],
      states: [`${origin.nodeId}|${p}`],
      protocols: [p],
      forwards: [], transforms: [],
      evidence: [origin.evidence].filter(Boolean),
      latencyMs: 0, energyJ: 0, costEUR: 0, lossless: true,
    });
  }

  found.sort(comparePaths);
  const paths = found.slice(0, Math.max(0, maxPaths));
  const best = paths[0] ?? null;
  const feasible = Boolean(best);
  const reason = feasible ? null : budgetExceeded ? 'SEARCH_BUDGET_EXCEEDED' : 'NO_ADMISSIBLE_PATH';
  const explanation = feasible
    ? [
      `Plan sobre ${list.length} capacidades y ${explored} estados explorados.`,
      `Mejor ruta: ${best.nodes.join(' → ')} (protocolos: ${best.protocols.join(' → ')}).`,
      `Saltos: ${best.hops}; latencia declarada ${best.latencyMs} ms; coste ${best.costEUR}; energía ${best.energyJ} J.`,
      `Probabilidad de serie: ${best.deliveryProbability === null ? 'no declarada (null)' : best.deliveryProbability} (${best.probabilityBasis}); base del plan ${best.basis}.`,
      'El plan no es una medición física: usa capacidades y evidencia declaradas.',
    ]
    : ['No se encontró una ruta admisible con las restricciones y la evidencia dadas.', `Estados explorados: ${explored}.`];

  return {
    schema: FABRIC_SCHEMA,
    basis: feasible ? best.basis : 'SIMULATION',
    generatedAt: now,
    feasible,
    reason,
    originId,
    targetId,
    paths,
    best,
    exploredStates: explored,
    rejected: [],
    explanation,
  };
}

/**
 * Deriva requisitos de propagación desde un evento del Event Fabric.
 * No inventa límites: usa la expiración y clasificación del evento; el tamaño se calcula
 * sobre el JSON canónico del propio evento.
 *
 * @param {any} event
 * @param {{now?:number, deadlineMs?:number}} [opts]
 */
export function requirementsFromEvent(event, { now = Date.now(), deadlineMs } = {}) {
  const check = validateEvent(event);
  if (!check.ok) throw new Error(`requirementsFromEvent: ${check.errors.join('; ')}`);
  const payloadBytes = new TextEncoder().encode(canonicalJson(event)).length;
  const remaining = event.expiresAtMs - now;
  return Object.freeze({
    eventId: event.eventId,
    payloadBytes,
    classification: event.classification,
    privatePayload: event.classification !== 'PUBLIC',
    requiredRole: event.authorization?.requiredRole ?? null,
    expiresAtMs: event.expiresAtMs,
    deadlineMs: deadlineMs ?? (Number.isFinite(remaining) && remaining > 0 ? remaining : 0),
    basis: 'SIMULATION',
    note: 'Requisitos calculados desde el evento; la propagación sigue siendo un plan, no una entrega observada.',
  });
}
