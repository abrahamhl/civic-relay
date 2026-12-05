// @ts-check
/**
 * SENDA · Enrutamiento con presupuesto semántico y supervivencia declarada (UF-06).
 *
 * Une conceptos que estaban separados:
 *  - `information-object` / `capability-model`: qué campos se preservan o se pierden al transformar.
 *  - `failure-domain-cuts`: qué dominios de fallo compartidos cortan las rutas.
 *  - `propagation-intelligence`: disponibilidad temporal de los enlaces.
 *  - `propagation-planner`: rutas candidatas con evidencia, coste, latencia y energía.
 *
 * Novedad: una ruta no solo debe ser alcanzable y diversa; debe preservar los campos semánticos
 * exigidos y sobrevivir a fallos declarados. El resultado es una decisión determinista y explicable.
 *
 * Límites:
 *  - Los campos y dominios son DECLARADOS; no se infieren de la red.
 *  - La supervivencia es sobre el inventario declarado y hasta 2 fallos simultáneos.
 *  - No se afirma disponibilidad real, permiso de operador ni validación de campo.
 */

import { enumerateDeclaredFailureCuts } from './failure-domain-cuts.mjs';
import { temporalAvailability } from './propagation-intelligence.mjs';
import { evaluatePathRisk } from './semantic-risk.mjs';

export const SEMANTIC_SURVIVABILITY_SCHEMA = 'senda.semantic-survivability-decision/v1';

const EVIDENCE_RANK = Object.freeze({
  UNKNOWN: 0, SIMULATED_MODEL: 1, UNVERIFIED: 2, OBSERVED_STALE: 3, OBSERVED_RECENT: 4, VERIFIED_LIVE: 5,
});
const BASES = Object.freeze(['NONE', 'N-1', 'N-2']);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Perfil semántico de una ruta: campos preservados, perdidos y desconocidos. */
export function semanticProfile(path, { requiredFields = [] } = {}) {
  const transforms = Array.isArray(path?.transforms) ? path.transforms : [];
  const preserved = new Set();
  const lost = new Set();
  for (const t of transforms) {
    for (const f of t.fieldsPreserved ?? []) preserved.add(f);
    for (const f of t.fieldsLost ?? []) lost.add(f);
  }
  for (const f of lost) preserved.delete(f);
  const known = new Set([...preserved, ...lost]);
  const required = [...new Set(requiredFields)];
  const unknown = required.filter((f) => !known.has(f));
  const missing = required.filter((f) => !preserved.has(f));
  const lossRatio = known.size === 0 ? 0 : +(lost.size / known.size).toFixed(6);
  const complete = lost.size === 0 && unknown.length === 0;
  return Object.freeze({
    preserved: [...preserved].sort(),
    lost: [...lost].sort(),
    unknownRequired: unknown.sort(),
    missingRequired: missing.sort(),
    requiredFieldsPreserved: missing.length === 0 && unknown.length === 0,
    lossRatio,
    complete,
    transforms: transforms.map((t) => ({ fromProtocol: t.fromProtocol, toProtocol: t.toProtocol, lossless: t.lossless !== false, fieldsLost: t.fieldsLost ?? [] })),
  });
}

function linkRiskDomains(link) {
  const domains = [];
  if (isStr(link?.failureDomain)) domains.push(link.failureDomain);
  return domains;
}

function buildCutInput(paths, resolveLink, permissionsDeclared) {
  const linkMap = new Map();
  const cutPaths = [];
  for (const path of paths) {
    const linkIds = [];
    for (const f of path?.forwards ?? []) {
      if (!isStr(f.linkId)) continue;
      linkIds.push(f.linkId);
      if (!linkMap.has(f.linkId)) {
        const link = resolveLink(f.linkId);
        linkMap.set(f.linkId, { id: f.linkId, riskDomains: linkRiskDomains(link) });
      }
    }
    const endpointDomains = Array.isArray(path?.endpointRiskDomains) ? path.endpointRiskDomains : [];
    cutPaths.push({
      id: path.key ?? `path-${cutPaths.length}`,
      linkIds,
      endpointRiskDomains: endpointDomains,
      consentDeclared: permissionsDeclared === true,
      linkAuthorizedDeclared: permissionsDeclared === true,
    });
  }
  return { links: [...linkMap.values()], paths: cutPaths };
}

/**
 * Decide entre rutas candidatas por semántica + supervivencia declarada + evidencia/recursos.
 * @param {{paths:any[], resolveLink:(linkId:string)=>any, requiredFields?:string[],
 *          maxLossRatio?:number, linkPolicy?:'NONE'|'N-1'|'N-2', requiredSurvivingPaths?:number,
 *          permissionsDeclared?:boolean, deadlineMs?:number, now?:number,
 *          maxLatencyMs?:number, maxCostEUR?:number, maxEnergyJ?:number,
 *          minFieldPreservation?:number|null, minRiskConfidence?:number|null}} params
 */
export function chooseSemanticSurvivableRoute({
  paths, resolveLink, requiredFields = [], maxLossRatio = 1, linkPolicy = 'N-1',
  requiredSurvivingPaths = 1, permissionsDeclared = false, deadlineMs = Infinity,
  now = Date.now(), maxLatencyMs = Infinity, maxCostEUR = Infinity, maxEnergyJ = Infinity,
  minFieldPreservation = null, minRiskConfidence = null,
} = /** @type {any} */ ({})) {
  if (!Array.isArray(paths)) throw new TypeError('chooseSemanticSurvivableRoute: paths requerido');
  if (typeof resolveLink !== 'function') throw new TypeError('chooseSemanticSurvivableRoute: resolveLink requerido');
  if (!BASES.includes(linkPolicy)) throw new Error(`linkPolicy inválida: ${linkPolicy}`);
  if (!isNum(maxLossRatio) || maxLossRatio < 0 || maxLossRatio > 1) throw new RangeError('maxLossRatio en [0,1]');
  if (minFieldPreservation !== null && (!isNum(minFieldPreservation) || minFieldPreservation < 0 || minFieldPreservation > 1)) {
    throw new RangeError('minFieldPreservation en [0,1] o null');
  }
  if (minRiskConfidence !== null && (!isNum(minRiskConfidence) || minRiskConfidence < 0 || minRiskConfidence > 1)) {
    throw new RangeError('minRiskConfidence en [0,1] o null');
  }

  const candidates = [];
  const rejected = [];
  for (const path of paths) {
    const reasons = [];
    const profile = semanticProfile(path, { requiredFields });
    if (!profile.requiredFieldsPreserved) reasons.push('REQUIRED_FIELDS_NOT_PRESERVED');
    if (profile.lossRatio > maxLossRatio) reasons.push('SEMANTIC_LOSS_BUDGET_EXCEEDED');
    const latencyMs = isNum(path.latencyMs) ? path.latencyMs : Infinity;
    if (latencyMs > maxLatencyMs) reasons.push('EXCEEDS_MAX_LATENCY');
    if (latencyMs > deadlineMs) reasons.push('EXCEEDS_DEADLINE');
    if (isNum(path.costEUR) && path.costEUR > maxCostEUR) reasons.push('EXCEEDS_COST');
    if (isNum(path.energyJ) && path.energyJ > maxEnergyJ) reasons.push('EXCEEDS_ENERGY');
    const links = (path.forwards ?? []).map((f) => resolveLink(f.linkId)).filter(Boolean);
    if (links.length !== (path.forwards ?? []).length) reasons.push('LINK_NOT_FOUND');
    for (const link of links) {
      if (!temporalAvailability(link, now).available) reasons.push('LINK_TEMPORALLY_UNAVAILABLE');
    }
    let risk = null;
    if (minFieldPreservation !== null) {
      risk = evaluatePathRisk({ path, requiredFields, minPreservation: minFieldPreservation, minConfidence: minRiskConfidence });
      if (!risk.accepted) for (const r of risk.reasons) reasons.push(`SEMANTIC_RISK:${r}`);
    }
    candidates.push({ path, profile, links, reasons, risk });
  }

  const cutInput = buildCutInput(paths, resolveLink, permissionsDeclared);
  let cutResult = null;
  let cutError = null;
  try {
    cutResult = enumerateDeclaredFailureCuts(/** @type {any} */ ({
      links: cutInput.links,
      paths: cutInput.paths,
      requiredSurvivingPaths,
      maxSimultaneousFailures: linkPolicy === 'N-2' ? 2 : 1,
    }));
  } catch (error) {
    cutError = String(error?.message ?? error);
  }

  const evaluated = candidates.map((c) => {
    const key = c.path.key ?? null;
    const setN1 = cutResult?.declaredN1Resilience === true;
    const setN2 = cutResult?.declaredN2Resilience === true;
    const survives = linkPolicy === 'NONE' ? true : linkPolicy === 'N-2' ? setN2 : setN1;
    const reasons = [...c.reasons];
    if (linkPolicy !== 'NONE' && !permissionsDeclared) reasons.push('PERMISSIONS_NOT_DECLARED');
    if (linkPolicy !== 'NONE' && cutResult === null) reasons.push('FAILURE_CUT_MODEL_UNAVAILABLE');
    else if (linkPolicy !== 'NONE' && !survives) reasons.push(`SURVIVABILITY_${linkPolicy}_NOT_MET`);
    const failureDomains = new Set();
    for (const link of c.links) if (isStr(link?.failureDomain)) failureDomains.add(link.failureDomain);
    return {
      key,
      profile: c.profile,
      latencyMs: isNum(c.path.latencyMs) ? c.path.latencyMs : null,
      costEUR: isNum(c.path.costEUR) ? c.path.costEUR : null,
      energyJ: isNum(c.path.energyJ) ? c.path.energyJ : null,
      evidenceClass: c.path.evidenceClass ?? 'UNKNOWN',
      deliveryProbability: isNum(c.path.deliveryProbability) ? c.path.deliveryProbability : null,
      pathFailureDomains: [...failureDomains].sort(),
      declaredSetN1: setN1,
      declaredSetN2: setN2,
      survives,
      semanticRisk: c.risk ? Object.freeze({
        accepted: c.risk.accepted,
        expectedLoss: c.risk.expectedLoss,
        conservativeLowerBound: c.risk.conservativeLowerBound,
        confidence: c.risk.confidence,
        basis: c.risk.basis,
        reasons: c.risk.reasons,
      }) : null,
      reasons,
    };
  });

  const admissible = evaluated.filter((e) => e.reasons.length === 0);
  const evidenceRank = (e) => EVIDENCE_RANK[e.evidenceClass] ?? 0;
  admissible.sort((a, b) => {
    if (a.profile.complete !== b.profile.complete) return a.profile.complete ? -1 : 1;
    if (a.profile.lossRatio !== b.profile.lossRatio) return a.profile.lossRatio - b.profile.lossRatio;
    if (minFieldPreservation !== null) {
      const la = a.semanticRisk?.conservativeLowerBound ?? -1;
      const lb = b.semanticRisk?.conservativeLowerBound ?? -1;
      if (la !== lb) return lb - la;
    }
    const s = Number(b.survives) - Number(a.survives);
    if (s !== 0) return s;
    if ((b.pathFailureDomains?.length ?? 0) !== (a.pathFailureDomains?.length ?? 0)) {
      return (b.pathFailureDomains?.length ?? 0) - (a.pathFailureDomains?.length ?? 0);
    }
    if (evidenceRank(a) !== evidenceRank(b)) return evidenceRank(b) - evidenceRank(a);
    const pa = a.deliveryProbability ?? -1;
    const pb = b.deliveryProbability ?? -1;
    if (pa !== pb) return pb - pa;
    if (a.latencyMs !== b.latencyMs) return (a.latencyMs ?? Infinity) - (b.latencyMs ?? Infinity);
    if (a.costEUR !== b.costEUR) return (a.costEUR ?? Infinity) - (b.costEUR ?? Infinity);
    if (a.energyJ !== b.energyJ) return (a.energyJ ?? Infinity) - (b.energyJ ?? Infinity);
    return (a.key ?? '') < (b.key ?? '') ? -1 : (a.key ?? '') > (b.key ?? '') ? 1 : 0;
  });
  const best = admissible[0] ?? null;
  const rejectedAll = evaluated.filter((e) => e.reasons.length > 0);
  return Object.freeze({
    schema: SEMANTIC_SURVIVABILITY_SCHEMA,
    basis: 'DETERMINISTIC_DECLARED_MODEL',
    policy: Object.freeze({ linkPolicy, requiredFields: [...requiredFields], maxLossRatio, requiredSurvivingPaths, permissionsDeclared, deadlineMs, minFieldPreservation, minRiskConfidence }),
    selected: best,
    feasible: best !== null,
    candidates: evaluated,
    rejected: rejectedAll,
    failureCuts: cutResult ? Object.freeze({
      status: cutResult.status,
      declaredTopologyComplete: cutResult.declaredTopologyComplete,
      singleDomainCuts: cutResult.singleDomainCuts,
      doubleDomainCuts: cutResult.doubleDomainCuts,
      smallestObservedCutSize: cutResult.smallestObservedCutSize,
    }) : null,
    cutError,
    explanation: best
      ? [
        `Seleccionada ${best.key}: campos requeridos preservados, pérdida ${best.profile.lossRatio}, supervivencia ${linkPolicy}.`,
        `Evidencia ${best.evidenceClass}; latencia ${best.latencyMs} ms; coste ${best.costEUR}; energía ${best.energyJ} J.`,
        'Modelo declarado; no es una medición de campo ni una autorización de operador.',
      ]
      : ['Ninguna ruta cumple semántica, recursos y supervivencia declarada.', ...rejectedAll.slice(0, 4).map((r) => `${r.key}: ${r.reasons.join(', ')}.`)],
  });
}
