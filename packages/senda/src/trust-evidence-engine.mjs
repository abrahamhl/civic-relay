// @ts-check
/**
 * SENDA · Trust & Evidence Engine — separa integridad, autenticidad, fiabilidad de fuente y confianza factual.
 *
 * Reglas duras:
 *  - Una firma válida prueba ORIGEN criptográfico, no veracidad.
 *  - Un hash válido prueba INTEGRIDAD del sobre, no autenticidad.
 *  - Una fuente fiable puede equivocarse; una fuente poco fiable puede acertar.
 *  - Dos fuentes que copian del mismo origen NO son corroboración independiente.
 *  - Una contradicción no se resuelve sola: se preservan las versiones y se marca CONTESTED.
 *  - Una anomalía de transporte baja la confianza, pero no borra ni invalida por sí sola la observación.
 *
 * Este motor no crea verdades: produce una evaluación explicable y deja la decisión a un operador.
 */

import { RELIABILITY, CREDIBILITY } from './intel-core.mjs';
import { verifyEventDigest, validateEvent, EVENT_STATUSES } from './event-fabric.mjs';

export const EVIDENCE_KINDS = Object.freeze([
  'SIGNATURE',
  'HASH',
  'SOURCE_ARTIFACT',
  'TRANSPORT_RECEIPT',
  'INDEPENDENT_OBSERVATION',
  'HUMAN_CONFIRMATION',
  'ANOMALY',
]);

export const CONFIDENCE_LEVELS = Object.freeze(['HIGH', 'MEDIUM', 'LOW', 'UNKNOWN']);

const SEVERITY = Object.freeze({ LOW: 0.25, MEDIUM: 0.5, HIGH: 0.75, CRITICAL: 1 });

function severityNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.min(1, value));
  if (typeof value === 'string' && value in SEVERITY) return SEVERITY[value];
  return 0;
}

function resolveRoot(value, derivesFrom) {
  let root = value?.independentRoot ?? value?.root ?? value?.source?.root ?? value?.sourceId ?? value?.source?.id ?? null;
  if (!root) return null;
  let guard = 0;
  const next = (x) => {
    if (typeof derivesFrom === 'function') return derivesFrom(x);
    if (derivesFrom instanceof Map) return derivesFrom.get(x);
    return null;
  };
  let n = next(root);
  while (n && n !== root && guard++ < 64) {
    root = n;
    n = next(root);
  }
  return root;
}

function normaliseAdmiralty(sourceProfile, event) {
  const reliability = sourceProfile?.reliability ?? event?.source?.reliability ?? 'F';
  const credibility = Number(sourceProfile?.credibility ?? event?.source?.credibility ?? 6);
  return {
    sourceReliability: reliability in RELIABILITY ? reliability : 'F',
    infoCredibility: String(credibility) in CREDIBILITY ? credibility : 6,
  };
}

/**
 * Evalúa un evento con la evidencia disponible. Todo es explicable y se devuelve por separado.
 *
 * @param {any} event
 * @param {{
 *   evidence?: Array<{kind:string, verified?:boolean, signerKid?:string, independentRoot?:string, sourceId?:string, atMs?:number, details?:any}>,
 *   sourceProfile?: {id?:string, reliability?:string, credibility?:number|string, root?:string, revokedAtMs?:number}|null,
 *   conflicts?: Array<{eventId?:string, sourceId?:string, summary?:string, observedAtMs?:number}>,
 *   corroboratingEvents?: Array<any>,
 *   sourceAnomalies?: Array<{kind?:string, severity?:number|string, eventId?:string}>,
 *   derivesFrom?: ((source:string)=>string|null)|Map<string,string>|null,
 *   confirmRoots?: number,
 *   nowMs?: number
 * }} [ctx]
 */
export async function assessEvent(event, ctx = {}) {
  const nowMs = ctx.nowMs ?? Date.now();
  const confirmRoots = Number.isInteger(ctx.confirmRoots) && ctx.confirmRoots >= 1 ? ctx.confirmRoots : 2;
  const shape = validateEvent(event);
  if (!shape.ok) {
    return Object.freeze({
      eventId: event?.eventId ?? null,
      status: 'INVALID_EVENT',
      integrity: { status: 'UNKNOWN', algorithm: event?.integrity?.algorithm ?? null, digestOk: null, signatureVerified: false },
      authenticity: { status: 'UNKNOWN', signerKid: null, revoked: false, reasons: ['evento inválido'] },
      sourceReliability: { admiralty: { sourceReliability: 'F', infoCredibility: 6 }, strongSource: false, independentRoots: 0, echoDetected: false },
      factualConfidence: { level: 'UNKNOWN', basis: `evento inválido: ${shape.errors.join('; ')}` },
      corroboration: { independentRoots: 0, confirmRoots, roots: [] },
      conflicts: [],
      anomalies: [],
      flags: ['INVALID_EVENT'],
      operatorSummary: `Evento inválido; no debe mostrarse como observación operativa (${shape.errors.join('; ')})`,
      authorityRequired: false,
      assessedAtMs: nowMs,
    });
  }

  const evidence = Array.isArray(ctx.evidence) ? ctx.evidence : [];
  const signatureEvidence = evidence.filter(
    (e) => e?.verified === true && ['SIGNATURE', 'Ed25519', 'COSE_Sign1'].includes(e.kind),
  );
  const independentEvidence = evidence.filter(
    (e) => e?.verified === true && ['INDEPENDENT_OBSERVATION', 'HUMAN_CONFIRMATION', 'SOURCE_ARTIFACT'].includes(e.kind),
  );

  const digest = event.integrity.algorithm === 'SHA-256' ? await verifyEventDigest(event) : null;
  const signatureVerified = signatureEvidence.length > 0;
  const signatureKid = signatureEvidence.map((e) => e.signerKid).find(Boolean) ?? null;

  let integrityStatus;
  if (event.integrity.algorithm === 'SHA-256') integrityStatus = digest?.ok ? 'VERIFIED' : 'FAILED';
  else if (event.integrity.algorithm === 'NONE') integrityStatus = 'UNVERIFIED';
  else integrityStatus = signatureVerified ? 'VERIFIED' : 'UNVERIFIED';

  const expiresMs = event.expiresAtMs;
  const expired = nowMs > expiresMs;
  const sourceProfile = ctx.sourceProfile ?? null;
  const revokedAt = sourceProfile?.revokedAtMs;
  const revoked = Number.isFinite(revokedAt) && revokedAt <= event.observedAtMs;

  let authenticityStatus = 'UNKNOWN';
  const authenticityReasons = [];
  if (revoked) {
    authenticityStatus = 'REVOKED';
    authenticityReasons.push(`fuente revocada desde ${new Date(revokedAt).toISOString()}`);
  } else if (signatureEvidence.length > 0) {
    const expectedSigner = sourceProfile?.id ?? event.source.id;
    if (signatureKid && signatureKid !== expectedSigner && signatureKid !== event.source.id) {
      authenticityStatus = 'SIGNER_MISMATCH';
      authenticityReasons.push(`firma de ${signatureKid}, no de ${expectedSigner}`);
    } else {
      authenticityStatus = 'AUTHENTIC';
      authenticityReasons.push('firma criptográfica verificada y ligada a la fuente declarada');
    }
  } else if (event.integrity.algorithm !== 'NONE') {
    authenticityReasons.push('hay descriptor de integridad firmada, pero no evidencia de firma verificada');
  } else {
    authenticityReasons.push('sin firma verificada: la integridad del sobre no demuestra autoría');
  }

  const admiralty = normaliseAdmiralty(sourceProfile, event);
  const strongSource = ['A', 'B', 'C'].includes(admiralty.sourceReliability) && admiralty.infoCredibility <= 3;
  const veryStrong = ['A', 'B'].includes(admiralty.sourceReliability) && admiralty.infoCredibility <= 2;

  const roots = new Set();
  const ownRoot = sourceProfile?.root && (sourceProfile.id === undefined || sourceProfile.id === event.source.id)
    ? resolveRoot({ root: sourceProfile.root }, ctx.derivesFrom)
    : resolveRoot(event, ctx.derivesFrom);
  if (ownRoot) roots.add(ownRoot);
  for (const e of independentEvidence) {
    const r = resolveRoot(e, ctx.derivesFrom);
    if (r) roots.add(r);
  }
  const corroboratingEvents = Array.isArray(ctx.corroboratingEvents) ? ctx.corroboratingEvents : [];
  for (const c of corroboratingEvents) {
    const r = resolveRoot(c, ctx.derivesFrom);
    if (r) roots.add(r);
  }
  const observationsCount = 1 + independentEvidence.length + corroboratingEvents.length;
  const echoDetected = observationsCount > roots.size && roots.size > 0;

  const conflicts = Array.isArray(ctx.conflicts) ? ctx.conflicts.map((c) => Object.freeze({ ...c })) : [];
  const contested = conflicts.length > 0;
  const sourceAnomalies = Array.isArray(ctx.sourceAnomalies) ? ctx.sourceAnomalies.map((a) => Object.freeze({ ...a })) : [];
  const anomalyAffected = sourceAnomalies.some((a) => severityNumber(a.severity) >= 0.6);

  const reasons = [];
  let level = 'UNKNOWN';
  if (expired) {
    level = 'LOW';
    reasons.push('evento caducado');
  } else if (revoked) {
    level = 'LOW';
    reasons.push('fuente revocada');
  } else if (integrityStatus === 'FAILED') {
    level = 'LOW';
    reasons.push('sello de integridad no coincide');
  } else if (contested) {
    level = 'LOW';
    reasons.push(`${conflicts.length} versión(es) contradictoria(s) preservada(s)`);
  } else if (anomalyAffected) {
    level = 'LOW';
    reasons.push(`anomalía de fuente/transporte: ${sourceAnomalies.map((a) => a.kind ?? 'ANOMALY').join(', ')}`);
  } else if (integrityStatus === 'VERIFIED' && authenticityStatus === 'AUTHENTIC' && veryStrong && roots.size >= 2) {
    level = 'HIGH';
    reasons.push('integridad y autenticidad verificadas, fuente A/B con credibilidad 1–2 y ≥2 raíces independientes');
  } else if (integrityStatus === 'VERIFIED' && strongSource && roots.size >= 1) {
    level = 'MEDIUM';
    reasons.push('integridad verificada, fuente A–C con credibilidad 1–3; falta corroboración más fuerte');
  } else if (integrityStatus === 'VERIFIED' && roots.size >= 2) {
    level = 'MEDIUM';
    reasons.push('integridad verificada y ≥2 raíces independientes, pero fiabilidad de fuente insuficiente para HIGH');
  } else if (integrityStatus === 'VERIFIED') {
    level = 'LOW';
    reasons.push('integridad verificada pero sin corroboración independiente suficiente');
  } else if (strongSource && roots.size >= 2) {
    level = 'MEDIUM';
    reasons.push('sin sello criptográfico del sobre, pero fuente A–C con credibilidad 1–3 y ≥2 raíces independientes');
  } else if (strongSource && roots.size >= 1) {
    level = 'LOW';
    reasons.push('sin sello criptográfico del sobre; solo fiabilidad declarada de la fuente');
  } else {
    level = 'UNKNOWN';
    reasons.push('sin integridad verificada ni evidencia suficiente');
  }

  const flags = [];
  if (contested) flags.push('CONTESTED');
  if (anomalyAffected) flags.push('SOURCE_ANOMALY');
  if (echoDetected) flags.push('ECHO_CHAMBER');
  if (expired) flags.push('EXPIRED');
  if (revoked) flags.push('REVOKED');
  if (integrityStatus === 'FAILED') flags.push('INTEGRITY_FAILED');

  let status = 'RAW';
  if (expired) status = 'EXPIRED';
  else if (revoked) status = 'REVOKED';
  else if (integrityStatus === 'FAILED') status = 'INTEGRITY_FAILED';
  else if (contested) status = 'CONTESTED';
  else if (anomalyAffected) status = 'SOURCE_ANOMALY';
  else if (roots.size >= confirmRoots && ['HIGH', 'MEDIUM'].includes(level) && integrityStatus === 'VERIFIED') status = 'CORROBORATED';
  else if (authenticityStatus === 'AUTHENTIC') status = 'AUTHENTIC_UNVERIFIED';
  else if (integrityStatus === 'VERIFIED') status = 'INTEGRITY_VERIFIED';
  if (!EVENT_STATUSES.includes(status)) status = 'RAW';

  const summaryParts = [
    `Integridad ${integrityStatus}`,
    `autenticidad ${authenticityStatus}`,
    `fuente ${admiralty.sourceReliability}${admiralty.infoCredibility}`,
    `${roots.size} raíz(es) independiente(s)`,
    contested ? `${conflicts.length} contradicción(es)` : 'sin contradicciones',
    `confianza factual ${level}`,
  ];
  if (anomalyAffected) summaryParts.push(`anomalías: ${sourceAnomalies.map((a) => a.kind ?? 'ANOMALY').join(', ')}`);
  if (echoDetected) summaryParts.push('posible cámara de eco');

  return Object.freeze({
    eventId: event.eventId,
    status,
    integrity: Object.freeze({
      status: integrityStatus,
      algorithm: event.integrity.algorithm,
      digestOk: digest ? digest.ok : null,
      signatureVerified,
      signerKid: signatureKid,
    }),
    authenticity: Object.freeze({
      status: authenticityStatus,
      signerKid: signatureKid,
      revoked,
      reasons: Object.freeze([...authenticityReasons]),
    }),
    sourceReliability: Object.freeze({
      admiralty: Object.freeze({ ...admiralty }),
      strongSource,
      independentRoots: roots.size,
      echoDetected,
    }),
    factualConfidence: Object.freeze({ level, basis: reasons.join('; ') }),
    corroboration: Object.freeze({
      independentRoots: roots.size,
      confirmRoots,
      roots: Object.freeze([...roots]),
    }),
    conflicts: Object.freeze(conflicts),
    anomalies: Object.freeze(sourceAnomalies),
    flags: Object.freeze(flags),
    operatorSummary: summaryParts.join(' · '),
    authorityRequired: Boolean(event.authorization?.requiredRole),
    assessedAtMs: nowMs,
  });
}
