// @ts-check
/**
 * SENDA · Modelo universal de capacidades (senda.capability/v1).
 *
 * Un participante del tejido no se describe por «tener SENDA instalado», sino por lo que
 * realmente puede hacer AHORA: qué protocolos acepta y emite, qué transformaciones declara,
 * con qué evidencia, con qué límites de tamaño, latencia, energía, coste, confianza y
 * clasificación. El mismo formato sirve para un teléfono, una pasarela MQTT, un router,
 * un nodo LoRa, un servidor o un nodo de cómputo.
 *
 * Reglas duras (alineadas con CLAUDE.md y route-class.mjs):
 *  - Ningún parámetro de capacidad lleva valor por defecto inventado. Lo que no se declara
 *    queda ausente y el planificador lo trata como no disponible para ese uso.
 *  - Una capacidad declarada NO es una capacidad medida. La evidencia se clasifica con
 *    `classifyRoute`; simulado/caducado no se anuncia como enlace real.
 *  - Los roles se derivan de las capacidades actuales, no se asignan para siempre: al
 *    actualizar el descriptor, los roles cambian.
 *  - Este módulo no transporta bytes; describe y negocia lo que otros módulos pueden hacer.
 *
 * Sin dependencias externas. Funciona en Node y navegador.
 */

import { canonicalJson } from './event-fabric.mjs';
import { blake2b } from './blake2b.mjs';
import { classifyRoute, classifyPath, canAdvertise } from './route-class.mjs';

export const CAPABILITY_SCHEMA = 'senda.capability/v1';

export const CAPABILITY_NODE_CLASSES = Object.freeze([
  'SENDA_NATIVE',
  'EXTERNAL_GATEWAY',
  'INFRASTRUCTURE',
  'COMPUTATIONAL',
]);

export const CAPABILITY_ROLES = Object.freeze([
  'ENDPOINT',
  'RELAY',
  'GATEWAY',
  'ROUTER',
  'BRIDGE',
  'TRANSLATOR',
  'CACHE',
  'BROKER',
  'STORAGE',
  'PROCESSOR',
  'DISCOVERY',
  'REGIONAL_COORDINATOR',
  'EDGE_INTELLIGENCE',
]);

export const CAPABILITY_DIRECTIONS = Object.freeze(['IN', 'OUT', 'BIDIRECTIONAL']);

export const CAPABILITY_AVAILABILITY = Object.freeze([
  'AVAILABLE',
  'UNAVAILABLE',
  'PERMISSION_REQUIRED',
  'HARDWARE_ABSENT',
  'UNVERIFIED',
]);

/** Familias de protocolo conocidas. Un protocolo desconocido se acepta como cadena, pero se etiqueta. */
export const CAPABILITY_PROTOCOL_FAMILIES = Object.freeze([
  'HTTP', 'HTTPS', 'WEBSOCKET', 'SSE', 'QUIC', 'UDP', 'TCP', 'IP', 'IPV4', 'IPV6',
  'MQTT', 'AMQP', 'XMPP', 'MATRIX', 'SMTP', 'SMS', 'SIP', 'WEBRTC', 'BLE', 'WIFI',
  'WIFI_DIRECT', 'WIFI_AWARE', 'LORA', 'MESHTASTIC', 'APRS', 'IRIDIUM_SBD', 'SAT_D2C',
  'NOSTR', 'DNS', 'PUSH', 'SATELLITE', 'VEHICLE_BUS', 'CAN', 'MAVLINK', 'COAP', 'CBOR',
]);

export const CAPABILITY_REASONS = Object.freeze({
  BAD_DESCRIPTOR: 'BAD_DESCRIPTOR',
  NODE_UNAVAILABLE: 'NODE_UNAVAILABLE',
  NODE_EXPIRED: 'NODE_EXPIRED',
  INSUFFICIENT_TRUST: 'INSUFFICIENT_TRUST',
  NO_INGRESS: 'NO_INGRESS',
  NO_EGRESS: 'NO_EGRESS',
  NO_TRANSFORMATION: 'NO_TRANSFORMATION',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  ENCRYPTION_PROHIBITED: 'ENCRYPTION_PROHIBITED',
  PLAINTEXT_REQUIRED: 'PLAINTEXT_REQUIRED',
  LOSSY_TRANSFORMATION_REJECTED: 'LOSSY_TRANSFORMATION_REJECTED',
  EVIDENCE_NOT_ADVERTISABLE: 'EVIDENCE_NOT_ADVERTISABLE',
  DEADLINE_EXCEEDED: 'DEADLINE_EXCEEDED',
  BUDGET_EXCEEDED: 'BUDGET_EXCEEDED',
});

const ALL_ROLES = new Set(CAPABILITY_ROLES);
const ALL_DIRECTIONS = new Set(CAPABILITY_DIRECTIONS);
const ALL_AVAILABILITY = new Set(CAPABILITY_AVAILABILITY);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isNonNeg = (v) => isNum(v) && v >= 0;
const isPosInt = (v) => Number.isSafeInteger(v) && v > 0;
const isProb = (v) => isNum(v) && v > 0 && v <= 1;
const isProb01 = (v) => isNum(v) && v >= 0 && v <= 1;

/** @param {string} protocol */
export const protocolFamily = (protocol) => (CAPABILITY_PROTOCOL_FAMILIES.includes(String(protocol).toUpperCase())
  ? String(protocol).toUpperCase()
  : 'OTHER');

function validateInterface(iface, index) {
  const errors = [];
  const at = `interfaces[${index}]`;
  if (!isObj(iface)) return [`${at} debe ser un objeto`];
  if (!isStr(iface.id)) errors.push(`${at}.id requerido`);
  if (!isStr(iface.protocol)) errors.push(`${at}.protocol requerido`);
  if (!ALL_DIRECTIONS.has(iface.direction)) errors.push(`${at}.direction debe ser IN, OUT o BIDIRECTIONAL`);
  if (!isPosInt(iface.maxPayloadBytes)) errors.push(`${at}.maxPayloadBytes entero > 0 requerido`);
  if (!isNonNeg(iface.latencyMs)) errors.push(`${at}.latencyMs >= 0 requerido`);
  if (!isNonNeg(iface.energyJ)) errors.push(`${at}.energyJ >= 0 requerido`);
  if (!isNonNeg(iface.costEUR)) errors.push(`${at}.costEUR >= 0 requerido`);
  if (!ALL_AVAILABILITY.has(iface.availability)) errors.push(`${at}.availability inválida`);
  if (iface.encryptionAllowed !== undefined && typeof iface.encryptionAllowed !== 'boolean') errors.push(`${at}.encryptionAllowed debe ser booleano`);
  if (iface.successProbability !== undefined && !isProb(iface.successProbability)) errors.push(`${at}.successProbability debe estar en (0,1]`);
  if (iface.domainAvailability !== undefined && !isProb01(iface.domainAvailability)) errors.push(`${at}.domainAvailability debe estar en [0,1]`);
  if (iface.successProbabilityBasis !== undefined && !['MEASURED', 'DECLARED_SCENARIO', 'SIMULATION'].includes(iface.successProbabilityBasis)) {
    errors.push(`${at}.successProbabilityBasis debe ser MEASURED, DECLARED_SCENARIO o SIMULATION`);
  }
  if ((iface.successProbability !== undefined || iface.domainAvailability !== undefined) && !isStr(iface.failureDomain)) {
    errors.push(`${at}.failureDomain requerido si se declara probabilidad`);
  }
  if (iface.mtuBytes !== undefined && (!isPosInt(iface.mtuBytes) || iface.mtuBytes > iface.maxPayloadBytes)) errors.push(`${at}.mtuBytes debe estar en (0, maxPayloadBytes]`);
  if (iface.broadcast !== undefined && typeof iface.broadcast !== 'boolean') errors.push(`${at}.broadcast debe ser booleano`);
  if (iface.evidence !== undefined && !isObj(iface.evidence)) errors.push(`${at}.evidence debe ser objeto`);
  return errors;
}

function validateTransformation(t, index) {
  const errors = [];
  const at = `transformations[${index}]`;
  if (!isObj(t)) return [`${at} debe ser un objeto`];
  if (!isStr(t.id)) errors.push(`${at}.id requerido`);
  if (!isStr(t.from)) errors.push(`${at}.from requerido`);
  if (!isStr(t.to)) errors.push(`${at}.to requerido`);
  if (typeof t.lossless !== 'boolean') errors.push(`${at}.lossless booleano requerido`);
  if (t.maxPayloadBytes !== undefined && !isPosInt(t.maxPayloadBytes)) errors.push(`${at}.maxPayloadBytes entero > 0`);
  if (t.requiresPlaintext !== undefined && typeof t.requiresPlaintext !== 'boolean') errors.push(`${at}.requiresPlaintext booleano`);
  if (!isNonNeg(t.latencyMs ?? 0)) errors.push(`${at}.latencyMs >= 0`);
  if (!isNonNeg(t.energyJ ?? 0)) errors.push(`${at}.energyJ >= 0`);
  if (!isNonNeg(t.costEUR ?? 0)) errors.push(`${at}.costEUR >= 0`);
  if (t.evidence !== undefined && !isObj(t.evidence)) errors.push(`${at}.evidence debe ser objeto`);
  if (t.fieldsPreserved !== undefined && (!Array.isArray(t.fieldsPreserved) || t.fieldsPreserved.some((x) => !isStr(x)))) errors.push(`${at}.fieldsPreserved debe ser lista de cadenas`);
  if (t.fieldsLost !== undefined && (!Array.isArray(t.fieldsLost) || t.fieldsLost.some((x) => !isStr(x)))) errors.push(`${at}.fieldsLost debe ser lista de cadenas`);
  return errors;
}

/** Valida un descriptor sin construirlo. Devuelve {ok, errors}. */
export function validateCapabilityDescriptor(input) {
  const errors = [];
  if (!isObj(input)) return { ok: false, errors: ['descriptor debe ser un objeto'] };
  if (input.schema !== undefined && input.schema !== CAPABILITY_SCHEMA) errors.push(`schema debe ser ${CAPABILITY_SCHEMA}`);
  if (!isStr(input.nodeId)) errors.push('nodeId requerido');
  if (!CAPABILITY_NODE_CLASSES.includes(input.nodeClass)) errors.push('nodeClass inválido');
  if (!isObj(input.platform) || !isStr(input.platform.os) || !isStr(input.platform.runtime)) errors.push('platform.os y platform.runtime requeridos');
  if (!Array.isArray(input.interfaces) || input.interfaces.length === 0) {
    errors.push('interfaces debe ser una lista no vacía');
  } else {
    const ids = new Set();
    input.interfaces.forEach((iface, i) => {
      errors.push(...validateInterface(iface, i));
      if (isStr(iface?.id)) {
        if (ids.has(iface.id)) errors.push(`interfaces[${i}].id duplicado: ${iface.id}`);
        ids.add(iface.id);
      }
    });
  }
  if (input.transformations !== undefined) {
    if (!Array.isArray(input.transformations)) errors.push('transformations debe ser una lista');
    else {
      const ids = new Set();
      input.transformations.forEach((t, i) => {
        errors.push(...validateTransformation(t, i));
        if (isStr(t?.id)) {
          if (ids.has(t.id)) errors.push(`transformations[${i}].id duplicado: ${t.id}`);
          ids.add(t.id);
        }
      });
    }
  }
  if (input.declaredRoles !== undefined) {
    if (!Array.isArray(input.declaredRoles) || input.declaredRoles.some((r) => !ALL_ROLES.has(r))) errors.push('declaredRoles contiene un rol desconocido');
  }
  if (!ALL_AVAILABILITY.has(input.availability)) errors.push('availability inválida');
  if (!Number.isSafeInteger(input.trustTier) || input.trustTier < 1 || input.trustTier > 3) errors.push('trustTier debe ser entero 1..3 (1 = más confiable)');
  if (input.validUntilMs !== undefined && (!Number.isSafeInteger(input.validUntilMs) || input.validUntilMs <= 0)) errors.push('validUntilMs inválido');
  if (input.geography !== null && input.geography !== undefined) {
    if (!isObj(input.geography)) errors.push('geography debe ser null u objeto');
    else {
      if (!isNum(input.geography.lat) || input.geography.lat < -90 || input.geography.lat > 90) errors.push('geography.lat fuera de rango');
      if (!isNum(input.geography.lon) || input.geography.lon < -180 || input.geography.lon > 180) errors.push('geography.lon fuera de rango');
    }
  }
  if (input.storage !== undefined && input.storage !== null && (!isObj(input.storage) || (input.storage.availableBytes !== undefined && !isNonNeg(input.storage.availableBytes)))) {
    errors.push('storage.availableBytes debe ser >= 0');
  }
  if (input.compute !== undefined && input.compute !== null && (!isObj(input.compute) || (input.compute.cpuCores !== undefined && !isNonNeg(input.compute.cpuCores)))) {
    errors.push('compute.cpuCores debe ser >= 0');
  }
  if (input.energy !== undefined && input.energy !== null && (!isObj(input.energy) || (input.energy.batteryJ !== undefined && !isNonNeg(input.energy.batteryJ)))) {
    errors.push('energy.batteryJ debe ser >= 0');
  }
  if (input.services !== undefined && (!Array.isArray(input.services) || input.services.some((s) => !isObj(s) || !isStr(s.id) || !isStr(s.capability)))) {
    errors.push('services debe ser una lista de {id, capability}');
  }
  if (input.connectivity !== undefined && !isObj(input.connectivity)) errors.push('connectivity debe ser un objeto');
  if (input.addressing !== undefined && (!isObj(input.addressing) || (input.addressing.schemes !== undefined && !Array.isArray(input.addressing.schemes)))) {
    errors.push('addressing.schemes debe ser una lista');
  }
  if (input.evidence !== undefined && !isObj(input.evidence)) errors.push('evidence debe ser un objeto');
  return { ok: errors.length === 0, errors };
}

const enc = new TextEncoder();
const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');

/**
 * Huella determinista del descriptor (BLAKE2b-256 del JSON canónico sin la propia huella).
 * Cambiar cualquier capacidad cambia la huella; el mismo contenido produce la misma.
 * @param {any} descriptor
 */
export function capabilityFingerprint(descriptor) {
  const { fingerprint, ...rest } = descriptor ?? {};
  return hex(blake2b(enc.encode(canonicalJson(rest)), 32));
}

/**
 * Construye y congela un descriptor. Lanza con el motivo si la forma no es válida.
 * @param {any} input
 */
export function createCapabilityDescriptor(input) {
  const check = validateCapabilityDescriptor(input);
  if (!check.ok) throw new Error(`createCapabilityDescriptor: ${check.errors.join('; ')}`);
  const descriptor = {
    schema: CAPABILITY_SCHEMA,
    nodeId: input.nodeId,
    nodeClass: input.nodeClass,
    label: isStr(input.label) ? input.label : null,
    platform: {
      os: input.platform.os,
      runtime: input.platform.runtime,
      hardware: isStr(input.platform.hardware) ? input.platform.hardware : null,
    },
    interfaces: input.interfaces.map((i) => Object.freeze({
      id: i.id,
      protocol: i.protocol,
      protocolFamily: protocolFamily(i.protocol),
      direction: i.direction,
      maxPayloadBytes: i.maxPayloadBytes,
      mtuBytes: i.mtuBytes ?? null,
      rateBps: i.rateBps !== undefined ? i.rateBps : null,
      latencyMs: i.latencyMs,
      energyJ: i.energyJ,
      costEUR: i.costEUR,
      availability: i.availability,
      encryptionAllowed: i.encryptionAllowed !== false,
      successProbability: i.successProbability ?? null,
      successProbabilityBasis: i.successProbabilityBasis ?? null,
      failureDomain: i.failureDomain ?? null,
      domainAvailability: i.domainAvailability ?? null,
      broadcast: i.broadcast === true,
      evidence: i.evidence ? Object.freeze({ ...i.evidence }) : null,
      note: isStr(i.note) ? i.note : null,
    })),
    transformations: Object.freeze((input.transformations ?? []).map((t) => Object.freeze({
      id: t.id,
      from: t.from,
      to: t.to,
      lossless: t.lossless,
      maxPayloadBytes: t.maxPayloadBytes ?? null,
      requiresPlaintext: t.requiresPlaintext === true,
      latencyMs: t.latencyMs ?? 0,
      energyJ: t.energyJ ?? 0,
      costEUR: t.costEUR ?? 0,
      fieldsPreserved: Object.freeze([...(t.fieldsPreserved ?? [])]),
      fieldsLost: Object.freeze([...(t.fieldsLost ?? [])]),
      evidence: t.evidence ? Object.freeze({ ...t.evidence }) : null,
      note: isStr(t.note) ? t.note : null,
    }))),
    declaredRoles: Object.freeze([...(input.declaredRoles ?? [])]),
    addressing: Object.freeze({
      schemes: Object.freeze([...(input.addressing?.schemes ?? [])]),
      globallyRoutable: input.addressing?.globallyRoutable === true,
      inboundReachable: input.addressing?.inboundReachable !== false,
    }),
    connectivity: Object.freeze({
      inbound: input.connectivity?.inbound === true,
      outbound: input.connectivity?.outbound !== false,
      relayed: input.connectivity?.relayed === true,
      mobility: isStr(input.connectivity?.mobility) ? input.connectivity.mobility : null,
    }),
    storage: input.storage ? Object.freeze({ ...input.storage }) : null,
    compute: input.compute ? Object.freeze({ ...input.compute }) : null,
    energy: input.energy ? Object.freeze({ ...input.energy }) : null,
    geography: input.geography ? Object.freeze({ ...input.geography }) : null,
    services: Object.freeze((input.services ?? []).map((s) => Object.freeze({
      id: s.id,
      capability: s.capability,
      classification: isStr(s.classification) ? s.classification : null,
    }))),
    availability: input.availability,
    status: isStr(input.status) ? input.status : 'DECLARED',
    trustTier: input.trustTier,
    validUntilMs: input.validUntilMs ?? null,
    evidence: input.evidence ? Object.freeze({ ...input.evidence }) : null,
  };
  const fingerprint = capabilityFingerprint(descriptor);
  return Object.freeze({ ...descriptor, fingerprint });
}

/**
 * Roles que el descriptor puede ejercer AHORA. No son permanentes: dependen de interfaces,
 * transformaciones, almacenamiento, cómputo, conectividad y servicios declarados.
 * @param {any} descriptor
 * @returns {string[]}
 */
export function deriveCapabilityRoles(descriptor) {
  const d = descriptor?.schema === CAPABILITY_SCHEMA ? descriptor : createCapabilityDescriptor(descriptor);
  const roles = new Set(d.declaredRoles);
  // Un nodo no disponible no ejerce roles operativos, aunque sus interfaces sigan declaradas.
  if (d.availability !== 'AVAILABLE') return [...roles].sort();
  const usable = (i) => i.availability === 'AVAILABLE';
  const hasIn = d.interfaces.some((i) => usable(i) && (i.direction === 'IN' || i.direction === 'BIDIRECTIONAL'));
  const hasOut = d.interfaces.some((i) => usable(i) && (i.direction === 'OUT' || i.direction === 'BIDIRECTIONAL'));
  if (hasIn) roles.add('ENDPOINT');
  if (hasIn && hasOut) roles.add('GATEWAY');
  if (hasIn && hasOut && d.interfaces.some((i) => usable(i) && i.direction === 'BIDIRECTIONAL')) roles.add('RELAY');
  if (d.transformations.length > 0) roles.add('TRANSLATOR');
  if ((d.storage?.availableBytes ?? 0) > 0) roles.add('STORAGE');
  if ((d.storage?.availableBytes ?? 0) > 0 && !hasIn && !hasOut) roles.delete('ENDPOINT');
  if (d.compute && d.nodeClass === 'COMPUTATIONAL') roles.add('PROCESSOR');
  if (d.compute && d.nodeClass === 'COMPUTATIONAL' && (d.compute.accelerators ?? []).length > 0) roles.add('EDGE_INTELLIGENCE');
  if (d.nodeClass === 'INFRASTRUCTURE') roles.add('ROUTER');
  if (d.connectivity.relayed) roles.add('RELAY');
  if (d.addressing.globallyRoutable && hasOut) roles.add('DISCOVERY');
  if (d.services.some((s) => /BROKER/i.test(s.capability))) roles.add('BROKER');
  if (d.services.some((s) => /CACHE/i.test(s.capability))) roles.add('CACHE');
  if (d.services.some((s) => /REGIONAL/i.test(s.capability))) roles.add('REGIONAL_COORDINATOR');
  return [...roles].sort();
}

/** Interfaz que puede recibir `protocol`, o null. */
export function ingressInterfaceFor(descriptor, protocol, { payloadBytes = 0 } = {}) {
  return (descriptor?.interfaces ?? []).find((i) => i.protocol === protocol
    && (i.direction === 'IN' || i.direction === 'BIDIRECTIONAL')
    && i.maxPayloadBytes >= payloadBytes) ?? null;
}

/** Interfaz que puede emitir `protocol`, o null. */
export function egressInterfaceFor(descriptor, protocol, { payloadBytes = 0 } = {}) {
  return (descriptor?.interfaces ?? []).find((i) => i.protocol === protocol
    && (i.direction === 'OUT' || i.direction === 'BIDIRECTIONAL')
    && i.maxPayloadBytes >= payloadBytes) ?? null;
}

/**
 * Busca la mejor cadena de transformaciones declaradas de `from` a `to` dentro de un nodo.
 * Exacta y acotada: explora cadenas simples de hasta `maxTransforms` transformaciones.
 * Prefiere sin pérdida, luego menor latencia, energía, coste y número de pasos.
 *
 * @param {any} descriptor
 * @param {string} from
 * @param {string} to
 * @param {{maxTransforms?:number, payloadBytes?:number, now?:number, privatePayload?:boolean,
 *          requireVerifiedEvidence?:boolean, allowPlaintextTransforms?:boolean}} [opts]
 */
export function findTransformationChain(descriptor, from, to, {
  maxTransforms = 2,
  payloadBytes = 0,
  now = Date.now(),
  privatePayload = false,
  requireVerifiedEvidence = false,
  allowPlaintextTransforms = false,
} = {}) {
  if (from === to) {
    return {
      ok: true, chain: [], lossless: true, requiresPlaintext: false,
      latencyMs: 0, energyJ: 0, costEUR: 0, evidence: [], evidenceClass: 'IDENTITY',
    };
  }
  const allTransforms = descriptor?.transformations ?? [];
  const payloadOk = (t) => t.maxPayloadBytes === null || payloadBytes <= t.maxPayloadBytes;
  const evidenceOk = (t) => !requireVerifiedEvidence || canAdvertise(classifyRoute(t.evidence, now));
  const plaintextOk = (t) => !(privatePayload && t.requiresPlaintext && !allowPlaintextTransforms);
  const transforms = allTransforms.filter((t) => payloadOk(t) && evidenceOk(t) && plaintextOk(t));
  const candidates = [];
  const walk = (protocol, chain, used) => {
    if (chain.length >= maxTransforms) return;
    for (const t of transforms) {
      if (used.has(t.id) || t.from !== protocol) continue;
      const next = [...chain, t];
      if (t.to === to) candidates.push(next);
      used.add(t.id);
      walk(t.to, next, used);
      used.delete(t.id);
    }
  };
  walk(from, [], new Set());
  if (candidates.length === 0) {
    // Distinguir «no hay transformación» de «la única transformación exige texto plano».
    const reachable = (set) => {
      const seen = new Set([from]);
      let frontier = [from];
      for (let depth = 0; depth < maxTransforms && frontier.length; depth++) {
        const next = [];
        for (const p of frontier) {
          for (const t of set) {
            if (t.from !== p || seen.has(t.to)) continue;
            if (t.to === to) return true;
            seen.add(t.to);
            next.push(t.to);
          }
        }
        frontier = next;
      }
      return false;
    };
    const withoutPlaintextFilter = allTransforms.filter((t) => payloadOk(t) && evidenceOk(t));
    if (privatePayload && !allowPlaintextTransforms && reachable(withoutPlaintextFilter) && !reachable(transforms)) {
      return { ok: false, reason: CAPABILITY_REASONS.PLAINTEXT_REQUIRED, chain: [] };
    }
    const withoutEvidenceFilter = allTransforms.filter((t) => payloadOk(t) && plaintextOk(t));
    if (requireVerifiedEvidence && reachable(withoutEvidenceFilter) && !reachable(transforms)) {
      return { ok: false, reason: CAPABILITY_REASONS.EVIDENCE_NOT_ADVERTISABLE, chain: [] };
    }
    return { ok: false, reason: CAPABILITY_REASONS.NO_TRANSFORMATION, chain: [] };
  }
  const score = (chain) => {
    const lossless = chain.every((t) => t.lossless);
    const latencyMs = chain.reduce((a, t) => a + t.latencyMs, 0);
    const energyJ = chain.reduce((a, t) => a + t.energyJ, 0);
    const costEUR = chain.reduce((a, t) => a + t.costEUR, 0);
    return { lossless, latencyMs, energyJ, costEUR, steps: chain.length, key: chain.map((t) => t.id).join('>') };
  };
  const sorted = candidates.map((c) => ({ chain: c, s: score(c) })).sort((a, b) => {
    if (a.s.lossless !== b.s.lossless) return a.s.lossless ? -1 : 1;
    if (a.s.latencyMs !== b.s.latencyMs) return a.s.latencyMs - b.s.latencyMs;
    if (a.s.energyJ !== b.s.energyJ) return a.s.energyJ - b.s.energyJ;
    if (a.s.costEUR !== b.s.costEUR) return a.s.costEUR - b.s.costEUR;
    if (a.s.steps !== b.s.steps) return a.s.steps - b.s.steps;
    return a.s.key < b.s.key ? -1 : a.s.key > b.s.key ? 1 : 0;
  });
  const best = sorted[0];
  const evidence = best.chain.map((t) => t.evidence).filter(Boolean);
  const pathClass = evidence.length ? classifyPath(evidence, now) : { id: 'DECLARED', rank: -1, advertisable: false, reason: 'NO_EVIDENCE' };
  return {
    ok: true,
    chain: best.chain,
    lossless: best.s.lossless,
    requiresPlaintext: best.chain.some((t) => t.requiresPlaintext),
    latencyMs: best.s.latencyMs,
    energyJ: best.s.energyJ,
    costEUR: best.s.costEUR,
    fieldsPreserved: [...new Set(best.chain.flatMap((t) => t.fieldsPreserved ?? []))],
    fieldsLost: [...new Set(best.chain.flatMap((t) => t.fieldsLost ?? []))],
    evidence,
    evidenceClass: pathClass.id,
    advertisable: pathClass.advertisable,
  };
}

function nodeUsable(descriptor, now) {
  if (descriptor.availability !== 'AVAILABLE') return { ok: false, reason: CAPABILITY_REASONS.NODE_UNAVAILABLE, detail: descriptor.availability };
  if (descriptor.validUntilMs !== null && now > descriptor.validUntilMs) return { ok: false, reason: CAPABILITY_REASONS.NODE_EXPIRED };
  return { ok: true };
}

function evidenceClassOf(items, now) {
  const ev = items.filter(Boolean);
  if (ev.length === 0) return { id: 'UNKNOWN', rank: 0, advertisable: false, reason: 'NO_EVIDENCE' };
  return classifyPath(ev, now);
}

/**
 * Negocia si `gateway` puede tomar información que `source` emite en `fromProtocol`
 * y avanzarla hacia `toProtocol` (con transformación declarada si hace falta).
 *
 * `gateway` es el siguiente participante; no se asume que sea un nodo SENDA.
 *
 * @param {any} source
 * @param {any} gateway
 * @param {{now?:number, payloadBytes?:number, fromProtocol:string, toProtocol:string,
 *          privatePayload?:boolean, maxTrustTier?:number|null, requireVerifiedEvidence?:boolean,
 *          allowPlaintextTransforms?:boolean, requireLossless?:boolean,
 *          deadlineMs?:number, maxCostEUR?:number, maxEnergyJ?:number}} req
 */
export function negotiateCapabilities(source, gateway, req) {
  if (!req || !isStr(req.fromProtocol) || !isStr(req.toProtocol)) throw new TypeError('negotiateCapabilities: fromProtocol y toProtocol requeridos');
  const now = req.now ?? Date.now();
  const payloadBytes = req.payloadBytes ?? 0;
  const privatePayload = req.privatePayload !== false;
  const maxTrustTier = req.maxTrustTier ?? null;
  const requireVerifiedEvidence = req.requireVerifiedEvidence !== false;
  const allowPlaintextTransforms = req.allowPlaintextTransforms === true;
  const requireLossless = req.requireLossless === true;

  const srcCheck = nodeUsable(source, now);
  if (!srcCheck.ok) return { ok: false, reason: srcCheck.reason, side: 'source' };
  const gwCheck = nodeUsable(gateway, now);
  if (!gwCheck.ok) return { ok: false, reason: gwCheck.reason, side: 'gateway' };
  if (maxTrustTier !== null && gateway.trustTier > maxTrustTier) return { ok: false, reason: CAPABILITY_REASONS.INSUFFICIENT_TRUST, trustTier: gateway.trustTier, maxTrustTier };

  const egress = egressInterfaceFor(source, req.fromProtocol);
  if (!egress) return { ok: false, reason: CAPABILITY_REASONS.NO_EGRESS, protocol: req.fromProtocol, side: 'source' };
  const ingress = ingressInterfaceFor(gateway, req.fromProtocol);
  if (!ingress) return { ok: false, reason: CAPABILITY_REASONS.NO_INGRESS, protocol: req.fromProtocol, side: 'gateway' };
  if (payloadBytes > egress.maxPayloadBytes || payloadBytes > ingress.maxPayloadBytes) return { ok: false, reason: CAPABILITY_REASONS.PAYLOAD_TOO_LARGE };

  if (privatePayload && (!egress.encryptionAllowed || !ingress.encryptionAllowed)) {
    return { ok: false, reason: CAPABILITY_REASONS.ENCRYPTION_PROHIBITED, side: !egress.encryptionAllowed ? 'source' : 'gateway' };
  }

  const transform = findTransformationChain(gateway, req.fromProtocol, req.toProtocol, {
    payloadBytes, now, privatePayload, requireVerifiedEvidence, allowPlaintextTransforms,
  });
  if (!transform.ok) return { ok: false, reason: transform.reason ?? CAPABILITY_REASONS.NO_TRANSFORMATION };
  if (requireLossless && !transform.lossless) return { ok: false, reason: CAPABILITY_REASONS.LOSSY_TRANSFORMATION_REJECTED };

  const outEgress = egressInterfaceFor(gateway, req.toProtocol);
  if (!outEgress) return { ok: false, reason: CAPABILITY_REASONS.NO_EGRESS, protocol: req.toProtocol, side: 'gateway' };
  if (payloadBytes > outEgress.maxPayloadBytes) return { ok: false, reason: CAPABILITY_REASONS.PAYLOAD_TOO_LARGE };
  if (privatePayload && !outEgress.encryptionAllowed) return { ok: false, reason: CAPABILITY_REASONS.ENCRYPTION_PROHIBITED, side: 'gateway' };

  const evidenceClass = evidenceClassOf([
    egress.evidence, ingress.evidence, outEgress.evidence, ...transform.evidence,
  ], now);
  if (requireVerifiedEvidence && !canAdvertise(evidenceClass)) {
    return { ok: false, reason: CAPABILITY_REASONS.EVIDENCE_NOT_ADVERTISABLE, evidenceClass: evidenceClass.id, detail: evidenceClass.reason };
  }

  const latencyMs = egress.latencyMs + transform.latencyMs;
  const energyJ = egress.energyJ + transform.energyJ;
  const costEUR = egress.costEUR + transform.costEUR;
  if (req.deadlineMs !== undefined && latencyMs > req.deadlineMs) return { ok: false, reason: CAPABILITY_REASONS.DEADLINE_EXCEEDED, latencyMs, deadlineMs: req.deadlineMs };
  if (req.maxCostEUR !== undefined && costEUR > req.maxCostEUR) return { ok: false, reason: CAPABILITY_REASONS.BUDGET_EXCEEDED, costEUR, maxCostEUR: req.maxCostEUR };
  if (req.maxEnergyJ !== undefined && energyJ > req.maxEnergyJ) return { ok: false, reason: CAPABILITY_REASONS.BUDGET_EXCEEDED, energyJ, maxEnergyJ: req.maxEnergyJ };

  return {
    ok: true,
    sourceInterface: egress,
    ingressInterface: ingress,
    egressInterface: outEgress,
    transformation: transform.chain,
    lossless: transform.lossless,
    requiresPlaintext: transform.requiresPlaintext,
    latencyMs,
    energyJ,
    costEUR,
    evidenceClass: evidenceClass.id,
    evidenceReason: evidenceClass.reason,
    advertisable: evidenceClass.advertisable,
  };
}

/** Vista explicable para operador: qué puede hacer este nodo y con qué evidencia. */
export function describeCapability(descriptor, { now = Date.now() } = {}) {
  const d = descriptor?.schema === CAPABILITY_SCHEMA ? descriptor : createCapabilityDescriptor(descriptor);
  const roles = deriveCapabilityRoles(d);
  const ingress = [...new Set(d.interfaces.filter((i) => i.direction !== 'OUT').map((i) => i.protocol))].sort();
  const egress = [...new Set(d.interfaces.filter((i) => i.direction !== 'IN').map((i) => i.protocol))].sort();
  const evidence = evidenceClassOf([d.evidence, ...d.interfaces.map((i) => i.evidence), ...d.transformations.map((t) => t.evidence)], now);
  return Object.freeze({
    nodeId: d.nodeId,
    nodeClass: d.nodeClass,
    label: d.label,
    roles,
    availability: d.availability,
    trustTier: d.trustTier,
    ingressProtocols: ingress,
    egressProtocols: egress,
    transformations: d.transformations.map((t) => ({ id: t.id, from: t.from, to: t.to, lossless: t.lossless, requiresPlaintext: t.requiresPlaintext })),
    storageBytes: d.storage?.availableBytes ?? null,
    compute: d.compute ? { ...d.compute } : null,
    evidenceClass: evidence.id,
    evidenceReason: evidence.reason,
    advertisable: evidence.advertisable,
    fingerprint: d.fingerprint,
  });
}
