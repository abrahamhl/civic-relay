// @ts-check
/**
 * SENDA · Anomaly Intelligence — convierte señales de transporte/almacenamiento en eventos y las cruza con
 * observaciones situacionales, sin borrar datos ni decidir culpabilidad.
 *
 * Innovación de convergencia: una anomalía detectada por la capa de comunicaciones (firma inválida, replay,
 * equivocación, Merkle roto, relé no autorizado) se convierte en un evento del Event Fabric; el motor de
 * confianza la usa para bajar la confianza de las observaciones de esa fuente; el grafo de evidencia marca
 * contradicciones; y el operador recibe un resumen con la incertidumbre y la acción recomendada.
 *
 * Distinciones que se mantienen:
 *  - Una anomalía de transporte no demuestra que la observación sea falsa.
 *  - Un mensaje firmado no demuestra que el incidente sea real.
 *  - Una contradicción se preserva; no se resuelve por mayoría ni por borrado.
 */

import { createEvent } from './event-fabric.mjs';
import { assessEvent } from './trust-evidence-engine.mjs';
import { createEvidenceGraph } from './evidence-graph.mjs';
import { detectCoordination } from './coordination-detector.mjs';

export const ANOMALY_KINDS = Object.freeze([
  'BAD_SIGNATURE',
  'BAD_RELAY_SIGNATURE',
  'MERKLE_MISMATCH',
  'TTL_INFLATION',
  'UNKNOWN_RELAY',
  'REVOKED_RELAY',
  'REVOKED_SOURCE',
  'UNKNOWN_SOURCE',
  'TRUST_TIER_MISMATCH',
  'HOP_SEQUENCE_ANOMALY',
  'HOP_CHAIN_TAMPER',
  'HOP_CLOCK_ANOMALY',
  'HOP_LIMIT_EXCEEDED',
  'MISSING_HOP_ATTESTATION',
  'CLOCK_ANOMALY',
  'MALFORMED_PACKET',
  'EXPIRED_PACKET',
  'REPLAY_DETECTED',
  'EQUIVOCATION_REJECTED',
  'QUOTA_EXCEEDED',
  'STORAGE_CORRUPTION',
  'DELIVERY_ACK_INVALID',
  'DUPLICATE_FLOOD',
  'FEED_UNAVAILABLE',
  'COORDINATED_REPORTING_SUSPECTED',
  'TRANSPORT_VERIFICATION_FAILURE',
]);

export const SEVERITY = Object.freeze({ LOW: 0.25, MEDIUM: 0.5, HIGH: 0.75, CRITICAL: 1 });

const VERIFICATION_MAP = Object.freeze({
  BAD_ORIGIN_SIGNATURE: ['BAD_SIGNATURE', SEVERITY.CRITICAL],
  BAD_RECEIPT_SIGNATURE: ['DELIVERY_ACK_INVALID', SEVERITY.HIGH],
  BAD_SHARD_MERKLE_PROOF: ['MERKLE_MISMATCH', SEVERITY.CRITICAL],
  HOP_TTL_INFLATION_OR_EXHAUSTED: ['TTL_INFLATION', SEVERITY.HIGH],
  HEADER_TTL_CEILING_VIOLATED: ['TTL_INFLATION', SEVERITY.HIGH],
  UNKNOWN_RELAY_KID: ['UNKNOWN_RELAY', SEVERITY.HIGH],
  REVOKED_RELAY_KID: ['REVOKED_RELAY', SEVERITY.HIGH],
  SENDER_REVOKED: ['REVOKED_SOURCE', SEVERITY.CRITICAL],
  UNKNOWN_SENDER_KID: ['UNKNOWN_SOURCE', SEVERITY.HIGH],
  SENDER_TRUST_TIER_MISMATCH: ['TRUST_TIER_MISMATCH', SEVERITY.HIGH],
  HOP_SEQUENCE_BROKEN: ['HOP_SEQUENCE_ANOMALY', SEVERITY.HIGH],
  HOP_PREV_HASH_MISMATCH: ['HOP_CHAIN_TAMPER', SEVERITY.CRITICAL],
  GENESIS_CHAIN_HASH_MISMATCH: ['HOP_CHAIN_TAMPER', SEVERITY.CRITICAL],
  BAD_HOP_SIGNATURE: ['BAD_RELAY_SIGNATURE', SEVERITY.CRITICAL],
  HOP_CLOCK_NON_MONOTONIC: ['HOP_CLOCK_ANOMALY', SEVERITY.HIGH],
  MAX_HOPS_EXCEEDED: ['HOP_LIMIT_EXCEEDED', SEVERITY.MEDIUM],
  MISSING_REQUIRED_HOP_ATTESTATION: ['MISSING_HOP_ATTESTATION', SEVERITY.MEDIUM],
  PACKET_TTL_EXPIRED: ['EXPIRED_PACKET', SEVERITY.LOW],
  ISSUED_IN_FUTURE: ['CLOCK_ANOMALY', SEVERITY.MEDIUM],
  MALFORMED_PACKET: ['MALFORMED_PACKET', SEVERITY.MEDIUM],
  INVALID_HEADER_FIELDS: ['MALFORMED_PACKET', SEVERITY.MEDIUM],
  INVALID_ERASURE_PARAMS: ['MALFORMED_PACKET', SEVERITY.MEDIUM],
  SHARD_INDEX_OUT_OF_RANGE: ['MALFORMED_PACKET', SEVERITY.MEDIUM],
  INVALID_BASE64: ['MALFORMED_PACKET', SEVERITY.MEDIUM],
});

function severityNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.min(1, value));
  if (typeof value === 'string' && value in SEVERITY) return SEVERITY[value];
  return SEVERITY.MEDIUM;
}

/**
 * Traduce un resultado de verificación de transporte a una anomalía accionable.
 * No decide malicia: describe el fallo observado.
 *
 * @param {{ok?:boolean, reason?:string}} verification
 * @param {{sourceId?:string, relayKid?:string, atMs?:number, incidentId?:string, details?:any}} [ctx]
 */
export function anomalyFromVerification(verification, ctx = {}) {
  const reason = verification?.reason ?? 'TRANSPORT_VERIFICATION_FAILURE';
  const [kind, severity] = VERIFICATION_MAP[reason] ?? ['TRANSPORT_VERIFICATION_FAILURE', SEVERITY.MEDIUM];
  return {
    kind,
    severity,
    reason,
    sourceId: ctx.sourceId ?? ctx.relayKid ?? 'unknown-transport-source',
    relayKid: ctx.relayKid ?? null,
    atMs: ctx.atMs ?? Date.now(),
    incidentId: ctx.incidentId ?? null,
    details: { ...(ctx.details ?? {}), verificationReason: reason, verificationOk: verification?.ok ?? false },
  };
}

/**
 * Crea un evento de anomalía sellado con SHA-256 (integridad del registro de auditoría).
 * @param {{kind:string, sourceId:string, severity?:number|string, atMs?:number, incidentId?:string|null, reason?:string|null, details?:any, sourceKind?:string}} p
 */
export async function createAnomalyEvent(p) {
  const kind = ANOMALY_KINDS.includes(p.kind) ? p.kind : 'TRANSPORT_VERIFICATION_FAILURE';
  const atMs = Number.isSafeInteger(p.atMs) ? p.atMs : Date.now();
  const severity = severityNumber(p.severity);
  const event = await createEvent({
    type: 'TRANSPORT_ANOMALY',
    eventClass: 'DERIVED',
    originSubsystem: 'COMMUNICATIONS_EVIDENCE',
    source: { id: p.sourceId, kind: p.sourceKind ?? 'RELAY' },
    observedAtMs: atMs,
    receivedAtMs: atMs,
    geography: null,
    confidence: severity >= SEVERITY.HIGH ? 0.9 : 0.6,
    confidenceBasis: 'registro de verificación criptográfica o de almacenamiento; mide el fallo observado, no la intención de la fuente',
    provenance: [p.sourceId],
    integrity: { algorithm: 'SHA-256', verified: true },
    expiresAtMs: atMs + 24 * 60 * 60 * 1000,
    classification: 'RESTRICTED',
    authorization: null,
    payload: {
      anomalyKind: kind,
      severity,
      incidentId: p.incidentId ?? null,
      reason: p.reason ?? null,
      details: p.details ?? null,
      summary: `Anomalía ${kind} en ${p.sourceId}`,
    },
    status: 'RAW',
  });
  return event;
}

function observationInput(o, nowMs) {
  const atMs = Number.isSafeInteger(o.atMs) ? o.atMs : nowMs;
  const sourceId = o.sourceId ?? o.source?.id;
  const incidentId = o.incidentId ?? o.subject ?? 'incident-unknown';
  const status = String(o.status ?? o.object ?? o.summary ?? 'UNKNOWN');
  return {
    atMs,
    sourceId,
    incidentId,
    status,
    text: o.text ?? null,
    key: o.key ?? sourceId,
    sourceKind: o.sourceKind ?? 'REPORTING_SOURCE',
    eventClass: o.eventClass ?? 'HUMAN_REPORT',
    geography: o.geography ?? null,
    confidence: typeof o.confidence === 'number' ? o.confidence : 0.5,
    confidenceBasis: o.confidenceBasis ?? 'declaración de fuente; el sobre no la convierte en hecho verificado',
    summary: o.summary ?? status,
    classification: o.classification ?? 'RESTRICTED',
  };
}

/**
 * Cruza anomalías de comunicaciones con observaciones situacionales.
 *
 * @param {{
 *   anomalies?: Array<any>,
 *   observations?: Array<any>,
 *   sourceProfiles?: Record<string, any>,
 *   confirmRoots?: number,
 *   nowMs?: number,
 *   derivesFrom?: ((source:string)=>string|null)|Map<string,string>|null,
 *   coordination?: {similarity?:number, minKeys?:number, windowMs?:number, reports?:Array<{id:string,text:string,key:string,tMs:number}>}|null
 * }} [input]
 */
export async function correlateSituationalAnomalies(input = {}) {
  const nowMs = Number.isSafeInteger(input.nowMs) ? input.nowMs : Date.now();
  const confirmRoots = Number.isInteger(input.confirmRoots) && input.confirmRoots >= 1 ? input.confirmRoots : 2;
  const sourceProfiles = input.sourceProfiles ?? {};

  const anomalyEvents = [];
  for (const a of input.anomalies ?? []) {
    anomalyEvents.push(a?.eventId ? a : await createAnomalyEvent(a));
  }

  let coordinationResult = null;
  if (input.coordination?.reports?.length) {
    coordinationResult = detectCoordination(input.coordination.reports, {
      similarity: input.coordination.similarity,
      minKeys: input.coordination.minKeys,
      windowMs: input.coordination.windowMs,
    });
    for (const group of coordinationResult.flagged) {
      anomalyEvents.push(
        await createAnomalyEvent({
          kind: 'COORDINATED_REPORTING_SUSPECTED',
          sourceId: 'coordination-detector',
          sourceKind: 'ANALYTICS',
          severity: SEVERITY.MEDIUM,
          atMs: nowMs,
          reason: 'POSSIBLE_COORDINATION_REVIEW',
          details: { reportIds: group.reportIds, distinctKeysInWindow: group.distinctKeysInWindow },
        }),
      );
    }
  }

  const affected = new Map();
  for (const event of anomalyEvents) {
    const sourceId = event.payload?.details?.sourceId ?? event.source.id;
    const list = affected.get(sourceId) ?? [];
    list.push({ kind: event.payload?.anomalyKind, severity: event.payload?.severity, eventId: event.eventId });
    affected.set(sourceId, list);
  }

  const graph = createEvidenceGraph({ functionalPredicates: ['INCIDENT_STATUS'], confirmRoots });
  const normalised = (input.observations ?? []).map((o) => observationInput(o, nowMs));
  const observationEvents = [];
  for (const o of normalised) {
    if (!o.sourceId) throw new Error('observation sin sourceId');
    const event = await createEvent({
      type: 'INCIDENT_STATUS',
      eventClass: o.eventClass,
      originSubsystem: 'SITUATIONAL_AWARENESS',
      source: { id: o.sourceId, kind: o.sourceKind },
      observedAtMs: o.atMs,
      receivedAtMs: o.atMs,
      geography: o.geography,
      confidence: o.confidence,
      confidenceBasis: o.confidenceBasis,
      provenance: [o.sourceId],
      integrity: { algorithm: 'NONE' },
      expiresAtMs: o.atMs + 24 * 60 * 60 * 1000,
      classification: o.classification,
      authorization: null,
      payload: { summary: o.summary, incidentId: o.incidentId, status: o.status, text: o.text },
      status: 'RAW',
    });
    observationEvents.push(event);
    graph.observe({ id: event.eventId, source: o.sourceId, subject: o.incidentId, predicate: 'INCIDENT_STATUS', object: o.status });
  }

  const incidents = new Map();
  for (const o of normalised) {
    if (!incidents.has(o.incidentId)) incidents.set(o.incidentId, graph.assess(o.incidentId, 'INCIDENT_STATUS'));
  }

  const assessed = [];
  for (let i = 0; i < observationEvents.length; i++) {
    const event = observationEvents[i];
    const o = normalised[i];
    const incident = incidents.get(o.incidentId);
    const conflictVersions = (incident?.versions ?? []).filter((v) => v.object !== o.status);
    const conflicts = conflictVersions.map((v) => ({
      eventId: v.minimalJustification[0] ?? null,
      sourceId: v.roots[0] ?? null,
      summary: v.object,
      observedAtMs: null,
    }));
    const corroboratingEvents = observationEvents.filter(
      (e) => e !== event &&
        e.payload?.incidentId === o.incidentId &&
        e.payload?.status === o.status &&
        e.source.id !== o.sourceId,
    );
    const assessment = await assessEvent(event, {
      evidence: [],
      sourceProfile: sourceProfiles[o.sourceId] ?? null,
      conflicts,
      corroboratingEvents,
      sourceAnomalies: affected.get(o.sourceId) ?? [],
      derivesFrom: input.derivesFrom ?? null,
      confirmRoots,
      nowMs,
    });
    assessed.push(Object.freeze({ event, observation: o, assessment }));
  }

  const contestedIncidents = [...incidents.entries()]
    .filter(([, assessment]) => assessment.status === 'CONTESTED')
    .map(([incidentId, assessment]) => ({ incidentId, status: assessment.status, versions: assessment.versions.length }));

  const flags = [];
  if (affected.size) flags.push('SOURCE_ANOMALY');
  if (contestedIncidents.length) flags.push('CONTESTED_OBSERVATIONS');
  if (coordinationResult?.flagged?.length) flags.push('COORDINATED_REPORTING_SUSPECTED');

  const headlineParts = [
    `${anomalyEvents.length} anomalía(s) de comunicaciones`,
    `${affected.size} fuente(s) afectada(s)`,
    `${contestedIncidents.length} incidente(s) contestado(s)`,
    `${observationEvents.length} observación(es) preservada(s)`,
  ];
  const operatorSummary = Object.freeze({
    headline: headlineParts.join(' · '),
    affectedSources: Object.freeze([...affected.keys()]),
    contestedIncidents: Object.freeze(contestedIncidents),
    preservedObservations: observationEvents.length,
    flags: Object.freeze(flags),
    recommendedAction: 'Revisar la integridad de las fuentes afectadas y exigir corroboración independiente. No borrar observaciones ni resolver la contradicción automáticamente.',
    authorityRequired: true,
    uncertainty: 'Una anomalía de transporte no demuestra que la observación sea falsa; una firma válida no demuestra que el incidente sea real.',
  });

  return Object.freeze({
    anomalyEvents: Object.freeze(anomalyEvents),
    observations: Object.freeze(assessed),
    incidents: Object.freeze([...incidents.entries()].map(([incidentId, assessment]) => Object.freeze({ incidentId, ...assessment }))),
    coordination: coordinationResult,
    operatorSummary,
    assessedAtMs: nowMs,
  });
}
