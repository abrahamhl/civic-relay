// @ts-check
/**
 * SENDA · Router oportunista interdominio semánticamente consciente (UF-09).
 *
 * Une en una sola decisión cuatro motores existentes, sin duplicarlos:
 *  1. `cross-domain-federation.mjs`   — sobres de oportunidad, validación y caducidad.
 *  2. `opportunistic-contact-graph.mjs` — ventanas temporales y store-carry-forward.
 *  3. `semantic-survivability-router.mjs` — campos requeridos, evidencia y presupuesto de pérdida.
 *  4. `failure-domain-cuts.mjs` (vía el router semántico) — cortes SRLG declarados N-1/N-2.
 *
 * No hay autoridad central: cada oportunidad la aporta un dominio y se valida de forma local.
 * Todo es un MODELO DECLARADO: no mide red, radio ni campo. Si no hay contactos en ventana,
 * no hay plan. Si una oportunidad caduca, se rechaza. Si una ruta no preserva los campos, se
 * rechaza. Ningún resultado aquí es una entrega ni una garantía de disponibilidad.
 */

import { validateFederationEnvelope, federationEnvelopeFresh } from './cross-domain-federation.mjs';
import { createContactGraph, earliestContactArrival } from './opportunistic-contact-graph.mjs';
import { chooseSemanticSurvivableRoute } from './semantic-survivability-router.mjs';

export const INTERDOMAIN_PLAN_SCHEMA = 'senda.interdomain-opportunistic-plan/v1';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isSafeInteger(v);

function assertEndpoint(endpoint, label) {
  if (!isObj(endpoint) || !isStr(endpoint.nodeId) || !isStr(endpoint.domainId)) {
    throw new TypeError(`planInterdomainOpportunisticRoute: ${label} requiere nodeId y domainId`);
  }
}

function linkFailureDomain(link) {
  if (!isObj(link)) return null;
  if (isStr(link.failureDomain)) return link.failureDomain;
  if (Array.isArray(link.riskDomains) && isStr(link.riskDomains[0])) return link.riskDomains[0];
  return null;
}

function summarizeContactPlan(plan) {
  return Object.freeze({
    feasible: plan.feasible === true,
    reason: plan.reason ?? null,
    departAtMs: plan.departAtMs ?? null,
    arrivalMs: plan.arrivalMs ?? null,
    waitingMs: plan.waitingMs ?? null,
    totalLatencyMs: plan.totalLatencyMs ?? null,
    costEUR: plan.costEUR ?? null,
    energyJ: plan.energyJ ?? null,
    evidenceClass: plan.evidenceClass ?? null,
    basis: plan.basis ?? null,
    contacts: plan.contacts ?? [],
    path: plan.path ?? [],
  });
}

function summarizeFailureCuts(cuts) {
  if (!cuts) return null;
  return Object.freeze({
    status: cuts.status ?? null,
    declaredTopologyComplete: cuts.declaredTopologyComplete ?? null,
    singleDomainCuts: cuts.singleDomainCuts?.length ?? null,
    doubleDomainCuts: cuts.doubleDomainCuts?.length ?? null,
    smallestObservedCutSize: cuts.smallestObservedCutSize ?? null,
  });
}

/**
 * Construye un plan interdominio a partir de oportunidades federadas y contactos temporales.
 *
 * @param {{origin:{nodeId:string,domainId:string}, target:{nodeId:string,domainId:string},
 *          opportunities?:any[], contacts?:any[], requiredFields?:string[], deadlineMs?:number,
 *          maxLossRatio?:number, linkPolicy?:'NONE'|'N-1'|'N-2', requiredSurvivingPaths?:number,
 *          permissionsDeclared?:boolean, minFieldPreservation?:number|null,
 *          minRiskConfidence?:number|null, now?:number, contactGraph?:any}} params
 */
export function planInterdomainOpportunisticRoute({
  origin,
  target,
  opportunities = [],
  contacts = [],
  requiredFields = [],
  deadlineMs = Infinity,
  maxLossRatio = 1,
  linkPolicy = 'N-1',
  requiredSurvivingPaths = 1,
  permissionsDeclared = false,
  minFieldPreservation = null,
  minRiskConfidence = null,
  now = Date.now(),
  contactGraph = null,
} = /** @type {any} */ ({})) {
  assertEndpoint(origin, 'origin');
  assertEndpoint(target, 'target');
  if (!Array.isArray(opportunities)) throw new TypeError('opportunities debe ser una lista');
  if (!Array.isArray(contacts)) throw new TypeError('contacts debe ser una lista');
  if (deadlineMs !== Infinity && !isNum(deadlineMs)) throw new TypeError('deadlineMs inválido');
  if (!isInt(now)) throw new TypeError('now debe ser entero');

  const limitations = Object.freeze([
    'Modelo DECLARADO: contactos, dominios, latencias y campos los aporta el escenario.',
    'No se mide red, radio, satélite ni campo; no es una entrega.',
    'La independencia SRLG es declarada; no se infiere de la topología real.',
    'Sin autoridad central: cada dominio aporta oportunidades; no hay consenso global.',
  ]);

  const graph = contactGraph ?? createContactGraph(contacts, { now: () => now });
  const contactPlan = earliestContactArrival({
    graph,
    originId: origin.nodeId,
    targetId: target.nodeId,
    departAtMs: now,
    deadlineMs,
    now,
  });

  const rejected = [];
  const paths = [];
  const linkMap = new Map();
  const envelopeByKey = new Map();

  for (const envelope of opportunities) {
    const envelopeId = envelope?.envelopeId ?? null;
    const check = validateFederationEnvelope(envelope);
    if (!check.ok) {
      rejected.push({ opportunityId: envelopeId, reason: 'INVALID_ENVELOPE', errors: check.errors });
      continue;
    }
    if (envelope.type !== 'ROUTE_OPPORTUNITY') {
      rejected.push({ opportunityId: envelopeId, reason: 'WRONG_ENVELOPE_TYPE', type: envelope.type });
      continue;
    }
    if (!federationEnvelopeFresh(envelope, now)) {
      rejected.push({ opportunityId: envelopeId, reason: 'OPPORTUNITY_EXPIRED', expiresAtMs: envelope.expiresAtMs });
      continue;
    }
    const payload = envelope.payload ?? {};
    if (payload.targetDomainId !== target.domainId) {
      rejected.push({ opportunityId: envelopeId, reason: 'TARGET_DOMAIN_MISMATCH', expected: target.domainId, actual: payload.targetDomainId ?? null });
      continue;
    }
    if (payload.sourceDomainId !== origin.domainId) {
      rejected.push({ opportunityId: envelopeId, reason: 'SOURCE_DOMAIN_MISMATCH', expected: origin.domainId, actual: payload.sourceDomainId ?? null });
      continue;
    }
    const links = Array.isArray(payload.links) ? payload.links : [];
    if (links.length === 0) {
      rejected.push({ opportunityId: envelopeId, reason: 'MISSING_DECLARED_LINKS' });
      continue;
    }
    const durationMs = isNum(payload.durationMs) ? payload.durationMs : 0;
    if (contactPlan.feasible && isNum(contactPlan.arrivalMs) && deadlineMs !== Infinity
      && contactPlan.arrivalMs + durationMs > deadlineMs) {
      rejected.push({ opportunityId: envelopeId, reason: 'OPPORTUNITY_MISSES_DEADLINE', arrivalMs: contactPlan.arrivalMs + durationMs, deadlineMs });
      continue;
    }
    for (const link of links) {
      if (!isObj(link) || !isStr(link.id)) {
        rejected.push({ opportunityId: envelopeId, reason: 'INVALID_DECLARED_LINK' });
        continue;
      }
      linkMap.set(link.id, { id: link.id, failureDomain: linkFailureDomain(link) });
    }
    const path = {
      key: envelopeId,
      nodes: [origin.nodeId, ...(Array.isArray(payload.nodes) ? payload.nodes : []), target.nodeId],
      protocols: Array.isArray(payload.protocols) ? payload.protocols : [],
      hops: isInt(payload.hops) ? payload.hops : links.length,
      latencyMs: isNum(payload.latencyMs) ? payload.latencyMs : 0,
      costEUR: isNum(payload.costEUR) ? payload.costEUR : null,
      energyJ: isNum(payload.energyJ) ? payload.energyJ : null,
      deliveryProbability: isNum(payload.deliveryProbability) ? payload.deliveryProbability : null,
      evidenceClass: isStr(payload.evidenceClass) ? payload.evidenceClass : 'UNKNOWN',
      transforms: Array.isArray(payload.transforms) ? payload.transforms : [],
      forwards: links.map((link) => ({ linkId: link.id })),
      endpointRiskDomains: Array.isArray(payload.endpointRiskDomains) ? payload.endpointRiskDomains : [],
    };
    envelopeByKey.set(envelopeId, envelope);
    paths.push(path);
  }

  const semanticDeadlineMs = deadlineMs === Infinity ? Infinity : Math.max(0, deadlineMs - now);
  const semanticDecision = chooseSemanticSurvivableRoute({
    paths,
    resolveLink: (id) => linkMap.get(id) ?? null,
    requiredFields,
    maxLossRatio,
    linkPolicy,
    requiredSurvivingPaths,
    permissionsDeclared,
    deadlineMs: semanticDeadlineMs,
    now,
    minFieldPreservation,
    minRiskConfidence,
  });

  const rejectedFromSemantic = semanticDecision.rejected.map((candidate) => ({
    opportunityId: candidate.key,
    reason: 'SEMANTIC_OR_SURVIVABILITY_REJECTED',
    reasons: candidate.reasons,
  }));

  const toPlan = (candidate) => {
    const envelope = envelopeByKey.get(candidate.key) ?? null;
    const payload = envelope?.payload ?? {};
    const domains = new Set([origin.domainId, target.domainId]);
    for (const d of candidate.pathFailureDomains ?? []) if (isStr(d)) domains.add(d);
    const semantic = {
      complete: candidate.profile?.complete ?? null,
      requiredFieldsPreserved: candidate.profile?.requiredFieldsPreserved ?? null,
      lossRatio: candidate.profile?.lossRatio ?? null,
      preserved: candidate.profile?.preserved ?? [],
      lost: candidate.profile?.lost ?? [],
      probabilistic: candidate.semanticRisk ?? null,
    };
    return Object.freeze({
      opportunityId: candidate.key,
      sourceDomainId: payload.sourceDomainId ?? origin.domainId,
      targetDomainId: payload.targetDomainId ?? target.domainId,
      domains: [...domains].sort(),
      protocols: Array.isArray(payload.protocols) ? payload.protocols : [],
      contactPlan: summarizeContactPlan(contactPlan),
      semantic,
      survival: Object.freeze({
        linkPolicy,
        declaredSetN1: candidate.declaredSetN1 ?? null,
        declaredSetN2: candidate.declaredSetN2 ?? null,
        failureCuts: summarizeFailureCuts(semanticDecision.failureCuts),
      }),
      evidenceClass: candidate.evidenceClass,
      latencyMs: candidate.latencyMs,
      costEUR: candidate.costEUR,
      energyJ: candidate.energyJ,
      deliveryProbability: candidate.deliveryProbability,
    });
  };

  const selected = semanticDecision.selected ? toPlan(semanticDecision.selected) : null;
  const feasible = selected !== null && contactPlan.feasible === true;
  const primaryReasons = [];
  if (!contactPlan.feasible) primaryReasons.push(contactPlan.reason ?? 'NO_TEMPORAL_PATH');
  if (semanticDecision.selected === null) primaryReasons.push('NO_SEMANTICALLY_VALID_OPPORTUNITY');

  return Object.freeze({
    schema: INTERDOMAIN_PLAN_SCHEMA,
    basis: 'DECLARED_MODEL',
    feasible,
    origin: Object.freeze({ ...origin }),
    target: Object.freeze({ ...target }),
    contactPlan: summarizeContactPlan(contactPlan),
    selected,
    alternatives: semanticDecision.candidates
      .filter((c) => c.key !== semanticDecision.selected?.key)
      .map((c) => ({ opportunityId: c.key, reasons: c.reasons, survives: c.survives })),
    rejected: Object.freeze([...rejected, ...rejectedFromSemantic]),
    failureCuts: summarizeFailureCuts(semanticDecision.failureCuts),
    cutError: semanticDecision.cutError ?? null,
    explanation: feasible
      ? [
        `Plan ${selected.opportunityId}: ${origin.domainId}→${target.domainId} con ${selected.contactPlan.contacts.length} contacto(s).`,
        `Llegada ${selected.contactPlan.arrivalMs} ms; pérdida semántica ${selected.semantic.lossRatio}; supervivencia ${linkPolicy}.`,
        'Modelo declarado; no es una entrega, una medición de campo ni una autorización de operador.',
      ]
      : [
        'No hay plan interdominio viable bajo el modelo declarado.',
        ...primaryReasons,
        ...rejected.slice(0, 3).map((r) => `${r.opportunityId ?? 'op'}: ${r.reason}`),
        ...rejectedFromSemantic.slice(0, 3).map((r) => `${r.opportunityId ?? 'op'}: ${r.reasons.join(', ')}`),
      ],
    limitations,
  });
}
