// @ts-check
/**
 * SENDA · Contratos de integración ejecutables (UF-03).
 *
 * Conecta los motores canónicos existentes sin duplicarlos:
 *   Event Fabric → InformationObject → CAP/SendaBundle → Runtime durable
 *   Adaptive Router → selección por segmento (propagation-intelligence)
 *   Trust & Evidence Engine → evaluación de evidencia de propagación
 *   Anomaly Intelligence → señales de topología/ruta desde la ejecución
 *   Device Assist → capacidades desplegables (con el interruptor público apagado)
 *   Operator UI → snapshot unificado con datos reales
 *
 * Cada función devuelve estructuras explicables y declara su base (SIMULATION,
 * SOFTWARE_EXECUTION, LOOPBACK_NETWORK, etc.).
 */

import { createEvent, validateEvent, canonicalJson } from './event-fabric.mjs';
import { createInformationObject } from './information-object.mjs';
import { buildCapAlert, buildCapXml, capToInformationObject, parseCapXml } from './cap-message.mjs';
import { BUNDLE_TYPE, CAP_MSG_TYPE, CAP_SEVERITY, CAP_URGENCY, CAP_CERTAINTY, encodeCapPayload } from './senda-bundle.mjs';
import { assessEvent } from './trust-evidence-engine.mjs';
import { anomalyFromVerification, createAnomalyEvent, correlateSituationalAnomalies } from './anomaly-intelligence.mjs';
import { createCapabilityDescriptor } from './capability-model.mjs';
import { PUBLIC_DEVICE_ASSIST_ENABLED, ALLOWED_ASSIST_ACTIONS } from './device-assist-guard.mjs';

export const INTEGRATION_SCHEMA = 'senda.propagation-integration/v1';

const enc = new TextEncoder();
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

async function sha256Hex(bytes) {
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const digest = await subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  const crypto = /** @type {any} */ (globalThis.process)?.getBuiltinModule?.('node:crypto');
  if (!crypto?.createHash) throw new Error('SHA256_UNAVAILABLE');
  return crypto.createHash('sha256').update(Buffer.from(bytes)).digest('hex');
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Mapeo DECLARADO de severidad de evento a prioridad de propagación. */
export function priorityFromEvent(event) {
  const raw = event?.payload?.severity ?? event?.payload?.alert?.severity ?? event?.payload?.severityScore;
  if (raw === 'Extreme' || raw === 'CRITICAL' || (typeof raw === 'number' && raw >= 0.9)) return 'SOS';
  if (raw === 'Severe' || raw === 'HIGH' || (typeof raw === 'number' && raw >= 0.6)) return 'URGENT';
  return 'NORMAL';
}

/**
 * Event Fabric → InformationObject. No convierte un evento en hecho verificado: conserva
 * estado de integridad, confianza y procedencia del evento original.
 * @param {any} event
 * @param {{destination?:any, priority?:string, routing?:any, classification?:string, semanticType?:string}} [options]
 */
export function informationObjectFromEvent(event, options = {}) {
  const check = validateEvent(event);
  if (!check.ok) throw new Error(`informationObjectFromEvent: ${check.errors.join('; ')}`);
  const value = isObj(event.payload) ? event.payload : {};
  return createInformationObject({
    semanticType: options.semanticType ?? event.type,
    source: { id: event.source.id, kind: event.source.kind ?? 'EVENT_SOURCE' },
    destination: options.destination ?? null,
    createdAtMs: event.observedAtMs,
    expiresAtMs: event.expiresAtMs,
    priority: options.priority ?? priorityFromEvent(event),
    classification: options.classification ?? event.classification,
    payload: {
      type: 'json',
      value: {
        summary: value.summary ?? event.type,
        eventId: event.eventId,
        eventClass: event.eventClass,
        eventStatus: event.status,
        confidence: event.confidence,
        confidenceBasis: event.confidenceBasis,
        geography: event.geography,
        data: value,
      },
    },
    routing: options.routing ?? {},
    delivery: { requireAck: true, requireReceipt: true },
    provenance: [{
      kind: 'EVENT',
      eventId: event.eventId,
      originSubsystem: event.originSubsystem,
      integrity: event.integrity?.algorithm ?? null,
      integrityVerified: event.integrity?.verified === true,
      status: event.status,
      confidence: event.confidence,
      atMs: event.receivedAtMs,
    }],
  });
}

function capToBundleEnums(alert) {
  const msgType = CAP_MSG_TYPE[alert.msgType];
  const severity = CAP_SEVERITY[alert.severity];
  const urgency = CAP_URGENCY[alert.urgency];
  const certainty = CAP_CERTAINTY[alert.certainty];
  if (!msgType) throw new Error(`CAP_MSG_TYPE_NO_BUNDLE: ${alert.msgType}`);
  if (!severity) throw new Error(`CAP_SEVERITY_NO_BUNDLE: ${alert.severity}`);
  if (!urgency) throw new Error(`CAP_URGENCY_NO_BUNDLE: ${alert.urgency}`);
  if (!certainty) throw new Error(`CAP_CERTAINTY_NO_BUNDLE: ${alert.certainty}`);
  return { msgType, severity, urgency, certainty };
}

/**
 * InformationObject → descriptor de SendaBundle (CAP alert + XML + hash). No comprime ni firma.
 * @param {any} object
 * @param {any} [capOptions]
 */
export async function sendaBundleDescriptor(object, capOptions = {}) {
  const alert = buildCapAlert(object, capOptions);
  const xml = buildCapXml(alert);
  const bytes = enc.encode(xml);
  const capSha256Hex = await sha256Hex(bytes);
  return Object.freeze({
    schema: 'senda.bundle-descriptor/v1',
    bundleType: BUNDLE_TYPE.CAP_ALERT_FULL,
    bundleTypeName: 'CAP_ALERT_FULL',
    objectId: object.id,
    payloadEncoding: 'CAP_XML_UTF8',
    compression: 'NONE',
    capAlert: alert,
    capXml: xml,
    capXmlBytes: bytes.length,
    capSha256Hex,
    note: 'Descriptor listo para signBundle; la compresión zstd del payload CAP debe aportarla el llamador. No se finge compresión.',
  });
}

/**
 * InformationObject → payload CBOR CAP canónico listo para `senda-bundle.signBundle`.
 * Exige un compresor zstd real inyectado (`compressCapXml`); sin él, falla cerrado.
 * @param {any} object
 * @param {{compressCapXml?:Function, capOptions?:any, references?:string[]}} [options]
 */
export async function toSendaBundlePayload(object, { compressCapXml = null, capOptions = {}, references = [] } = {}) {
  if (typeof compressCapXml !== 'function') throw new Error('CAP_COMPRESSION_REQUIRED');
  const alert = buildCapAlert(object, capOptions);
  const xml = buildCapXml(alert);
  const bytes = enc.encode(xml);
  const compressed = compressCapXml(bytes);
  if (!(compressed instanceof Uint8Array)) throw new Error('COMPRESSOR_MUST_RETURN_UINT8ARRAY');
  const capSha256 = hexToBytes(await sha256Hex(bytes));
  const enums = capToBundleEnums(alert);
  const geocode = alert.area.geocode;
  if (!isStr(geocode)) throw new Error('GEOCODE_REQUIRED_FOR_BUNDLE');
  const payload = encodeCapPayload({
    msgId: object.id,
    senderUri: alert.sender,
    msgType: enums.msgType,
    references,
    severity: enums.severity,
    urgency: enums.urgency,
    certainty: enums.certainty,
    areaGeohash: [geocode],
    capXmlZstd: compressed,
    capSha256,
  });
  return Object.freeze({
    schema: 'senda.bundle-payload/v1',
    type: BUNDLE_TYPE.CAP_ALERT_FULL,
    payload,
    alert,
    capSha256Hex: await sha256Hex(bytes),
    compression: 'CALLER_PROVIDED_ZSTD',
  });
}

/** CAP XML → InformationObject. */
export function informationObjectFromCapXml(xml, options = {}) {
  return capToInformationObject(parseCapXml(xml), options);
}

/**
 * Trust & Evidence Engine → evaluación de una evidencia de propagación. Crea un evento del
 * Event Fabric con esa evidencia y lo evalúa con el motor canónico.
 * @param {any} evidence
 * @param {{sourceProfile?:any, conflicts?:any[], sourceAnomalies?:any[], nowMs?:number}} [ctx]
 */
export async function assessPropagationEvidence(evidence, ctx = {}) {
  if (!isObj(evidence) || !isStr(evidence.provenance)) throw new Error('assessPropagationEvidence: evidence inválida');
  const nowMs = ctx.nowMs ?? Date.now();
  const observedAtMs = Number.isSafeInteger(evidence.observedAt) ? evidence.observedAt : nowMs;
  const event = await createEvent({
    type: 'PROPAGATION_EVIDENCE',
    eventClass: 'RAW_OBSERVATION',
    originSubsystem: 'PROPAGATION_RUNTIME',
    source: { id: evidence.source ?? evidence.producer?.id ?? 'unknown-adapter', kind: evidence.producer?.kind ?? 'ADAPTER' },
    observedAtMs,
    receivedAtMs: nowMs,
    geography: null,
    confidence: typeof evidence.confidence === 'number' ? evidence.confidence : 0.5,
    confidenceBasis: `evidencia ${evidence.provenance} del método ${evidence.method ?? 'desconocido'}; la procedencia no demuestra veracidad del contenido`,
    provenance: [evidence.provenance],
    integrity: { algorithm: 'SHA-256' },
    expiresAtMs: Number.isSafeInteger(evidence.expiresAt) && evidence.expiresAt > observedAtMs ? evidence.expiresAt : nowMs + 3_600_000,
    classification: 'RESTRICTED',
    authorization: null,
    payload: {
      provenance: evidence.provenance,
      method: evidence.method ?? null,
      scope: evidence.scope ?? null,
      peerIdentityVerified: evidence.peerIdentityVerified === true,
      linkConnected: evidence.linkConnected === true,
      transferVerified: evidence.transferVerified === true,
      result: evidence.result ?? null,
    },
    status: 'RAW',
  });
  const assessment = await assessEvent(event, {
    evidence: [],
    sourceProfile: ctx.sourceProfile ?? null,
    conflicts: ctx.conflicts ?? [],
    sourceAnomalies: ctx.sourceAnomalies ?? [],
    nowMs,
  });
  return Object.freeze({ schema: INTEGRATION_SCHEMA, event, assessment });
}

const FAILURE_ANOMALY_MAP = Object.freeze({
  DELIVERY_UNCONFIRMED: ['DELIVERY_ACK_INVALID', 0.75],
  TIMEOUT: ['FEED_UNAVAILABLE', 0.5],
  HTTP_5: ['FEED_UNAVAILABLE', 0.5],
  NO_ADAPTER: ['TRANSPORT_VERIFICATION_FAILURE', 0.5],
  LINK_NOT_FOUND: ['TRANSPORT_VERIFICATION_FAILURE', 0.5],
  LINK_DOWN: ['TRANSPORT_VERIFICATION_FAILURE', 0.5],
  BACKPRESSURE: ['QUOTA_EXCEEDED', 0.25],
});

/**
 * Anomaly Intelligence → señales derivadas de una ejecución del runtime. No decide malicia.
 * @param {any} execution
 * @param {{atMs?:number}} [options]
 */
export function anomalySignalsFromExecution(execution, { atMs = Date.now() } = {}) {
  const signals = [];
  for (const failure of execution?.failures ?? []) {
    const reason = String(failure.reason ?? 'TRANSPORT_VERIFICATION_FAILURE');
    const mapped = FAILURE_ANOMALY_MAP[reason] ?? (reason.startsWith('HTTP_5') ? FAILURE_ANOMALY_MAP.HTTP_5 : null);
    const anomaly = anomalyFromVerification(
      { ok: false, reason: mapped ? Object.keys(FAILURE_ANOMALY_MAP).find((k) => FAILURE_ANOMALY_MAP[k] === mapped) ?? reason : reason },
      { sourceId: failure.adapterId ?? failure.linkId ?? 'runtime', atMs, details: { linkId: failure.linkId ?? null, declaredStatus: failure.declaredStatus ?? null } },
    );
    if (mapped) anomaly.kind = mapped[0];
    signals.push(anomaly);
  }
  const unconfirmed = (execution?.receipts ?? []).filter((r) => r?.delivered !== true && r?.status === 'DELIVERED');
  for (const receipt of unconfirmed) {
    signals.push({
      kind: 'DELIVERY_ACK_INVALID', severity: 0.75, reason: 'DELIVERY_UNCONFIRMED',
      sourceId: receipt.adapterId ?? 'runtime', relayKid: null, atMs,
      incidentId: receipt.objectId ?? null,
      details: { linkId: receipt.linkId ?? null, receiptId: receipt.id ?? null },
    });
  }
  return signals;
}

/** Convierte señales en eventos de anomalía sellados y los correlaciona si hay observaciones. */
export async function correlateRuntimeAnomalies(execution, { observations = [], sourceProfiles = {}, nowMs = Date.now() } = {}) {
  const signals = anomalySignalsFromExecution(execution, { atMs: nowMs });
  const anomalyEvents = [];
  for (const signal of signals) anomalyEvents.push(await createAnomalyEvent(signal));
  if (observations.length === 0) {
    return Object.freeze({ anomalyEvents, correlation: null, signals });
  }
  const correlation = await correlateSituationalAnomalies({
    anomalies: signals, observations, sourceProfiles, nowMs,
  });
  return Object.freeze({ anomalyEvents, correlation, signals });
}

/**
 * Device Assist → capacidad desplegable. En compilaciones públicas el asistente remoto está
 * apagado: solo se declara la cola local de estado, nunca actuación física remota.
 * @param {{deviceId:string, platform?:string, actions?:string[], now?:number}} device
 */
export function capabilityFromDeviceAssist(device) {
  if (!isStr(device?.deviceId)) throw new Error('capabilityFromDeviceAssist: deviceId requerido');
  const requested = Array.isArray(device.actions) ? device.actions : [];
  const unknown = requested.filter((a) => !ALLOWED_ASSIST_ACTIONS.includes(a));
  if (unknown.length) throw new Error(`capabilityFromDeviceAssist: acciones desconocidas: ${unknown.join(', ')}`);
  const deployable = Boolean(/** @type {any} */ (PUBLIC_DEVICE_ASSIST_ENABLED));
  const services = requested.map((action) => ({
    id: `assist-${action.toLowerCase()}`,
    capability: `DEVICE_ASSIST_${action}`,
    classification: deployable ? 'AVAILABLE' : 'DISABLED_PUBLIC_BUILD',
  }));
  const descriptor = createCapabilityDescriptor({
    nodeId: device.deviceId,
    nodeClass: 'SENDA_NATIVE',
    label: `Device assist ${device.deviceId}`,
    platform: { os: device.platform ?? 'unknown', runtime: 'SENDA_DEVICE_ASSIST' },
    interfaces: [{
      id: 'local-queue', protocol: 'SENDA_QUEUE', direction: 'BIDIRECTIONAL', maxPayloadBytes: 65536,
      latencyMs: 0, energyJ: 0, costEUR: 0, availability: 'AVAILABLE', encryptionAllowed: true,
    }],
    services,
    availability: 'AVAILABLE',
    trustTier: 2,
  });
  return Object.freeze({
    schema: INTEGRATION_SCHEMA,
    deployable,
    publicAssistEnabled: PUBLIC_DEVICE_ASSIST_ENABLED,
    descriptor,
    services,
    limitations: deployable
      ? ['La actuación física depende de permiso del SO y gesto del usuario; no se simula.']
      : ['Compilación pública: ninguna actuación remota está habilitada; solo cola local de estado.'],
  });
}

/**
 * Operator UI → snapshot unificado con datos reales del runtime durable, descubrimiento y
 * anomalías. No inventa topología ni actividad.
 * @param {{runtime?:any, durable?:any, discovery?:any, anomalies?:any, now?:number}} sources
 */
export function buildOperatorSnapshot({ runtime = null, durable = null, discovery = null, anomalies = null, now = Date.now() } = {}) {
  const base = durable?.snapshot ? durable.snapshot(now) : runtime?.snapshot ? runtime.snapshot(now) : null;
  const discovered = discovery?.list ? discovery.list({ at: now }) : [];
  const domains = [...new Set(discovered.map((a) => a.domain))].sort();
  return Object.freeze({
    schema: 'senda.operator-propagation-view/v1',
    generatedAt: now,
    basis: base ? 'RUNTIME_WITH_DURABLE_STATE' : 'NO_RUNTIME',
    runtime: base,
    discovery: Object.freeze({
      domains,
      advertisements: discovered.map((a) => ({
        nodeId: a.nodeId, domain: a.domain, fingerprint: a.fingerprint,
        expiresAtMs: a.expiresAtMs, endpoints: a.endpoints,
      })),
      stats: discovery?.stats ? discovery.stats() : null,
    }),
    anomalies: anomalies ? Object.freeze({ ...anomalies }) : null,
    health: base?.health ?? null,
    limitations: Object.freeze([
      'El snapshot refleja el proceso local; no es una vista distribuida global.',
      'Los anuncios descubiertos son declaraciones, no pruebas de conectividad.',
      'La persistencia es local; no se declara replicación entre nodos.',
    ]),
  });
}

/** Hash determinista de un objeto de información para deduplicación externa. */
export function informationDedupeKey(object, targetId = null) {
  return sha256Hex(enc.encode(canonicalJson({ objectId: object.id, targetId: targetId ?? object.destination?.id ?? null })));
}
