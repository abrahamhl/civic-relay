// @ts-check
/**
 * SENDA · Atestación múltiple entre dominios sin autoridad central (UF-11).
 *
 * Idea: un hecho (p. ej. una entrega) se corrobora con atestaciones de dominios independientes.
 * La confianza es la INTERSECCIÓN de atestaciones verificables, no una autoridad única.
 *
 * Reglas de honestidad:
 *  - `confirmed: true` significa «se cumple la política declarada», NO «el hecho es verdad».
 *  - Este módulo NO inventa PKI ni criptografía. Las firmas son opacas; la verificación solo
 *    ocurre si el llamador inyecta `policy.verifier`. Sin verificador, la confianza es
 *    `UNVERIFIED_ATTESTATION`.
 *  - La independencia se basa en `independentOriginId`/`domainId` DECLARADOS. Un atacante Sybil
 *    puede declarar muchos orígenes; sin un anclaje de identidad fuera de banda (PKI, decisión
 *    humana) no se puede demostrar independencia real.
 *  - Atestaciones del mismo origen o del mismo dominio cuentan una sola vez.
 */

export const ATTESTATION_SCHEMA = 'senda.multi-domain-attestation/v1';

export const ATTESTATION_STATUSES = Object.freeze([
  'CONFIRMED', 'INSUFFICIENT', 'NO_ATTESTATIONS', 'FACT_MISMATCH', 'UNVERIFIED_ATTESTATION',
]);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isInt = (v) => Number.isSafeInteger(v);
const isPosInt = (v) => Number.isSafeInteger(v) && v >= 1;

function verifyOne(attestation, verifier) {
  if (typeof verifier !== 'function') {
    // Sin verificador inyectado no hay forma de validar una firma: se declara no verificada.
    return { verified: false, basis: 'UNVERIFIED_ATTESTATION' };
  }
  let result;
  try {
    result = verifier(attestation);
  } catch {
    return { verified: false, basis: 'VERIFIER_ERROR' };
  }
  const verified = result === true || result === 'VERIFIED';
  return { verified, basis: verified ? 'VERIFIED_BY_INJECTED_VERIFIER' : 'VERIFIER_REJECTED' };
}

/**
 * Evalúa una política de atestación múltiple.
 *
 * @param {{fact:{id:string,digest?:string|null,subjectId?:string|null,statement?:string|null},
 *          attestations?:any[],
 *          policy?:{requiredIndependentDomains?:number,minDistinctOrigins?:number,
 *                   requireVerifiedSignature?:boolean,verifier?:((a:any)=>boolean|string)|null},
 *          now?:number}} params
 */
export function evaluateMultiDomainAttestation({
  fact,
  attestations = [],
  policy = {},
  now = Date.now(),
} = /** @type {any} */ ({})) {
  if (!isObj(fact) || !isStr(fact.id)) throw new TypeError('evaluateMultiDomainAttestation: fact.id requerido');
  if (!Array.isArray(attestations)) throw new TypeError('evaluateMultiDomainAttestation: attestations debe ser lista');
  const requiredIndependentDomains = policy.requiredIndependentDomains ?? 2;
  const minDistinctOrigins = policy.minDistinctOrigins ?? requiredIndependentDomains;
  if (!isPosInt(requiredIndependentDomains)) throw new RangeError('requiredIndependentDomains >= 1');
  if (!isPosInt(minDistinctOrigins)) throw new RangeError('minDistinctOrigins >= 1');
  const requireVerifiedSignature = policy.requireVerifiedSignature === true;

  const matching = [];
  for (const attestation of attestations) {
    if (!isObj(attestation)) continue;
    if (attestation.factId !== fact.id) continue;
    if (fact.digest !== undefined && fact.digest !== null && attestation.factDigest !== undefined && attestation.factDigest !== fact.digest) continue;
    if (fact.subjectId !== undefined && fact.subjectId !== null && attestation.subjectId !== undefined && attestation.subjectId !== fact.subjectId) continue;
    matching.push(attestation);
  }

  const counted = [];
  const ignored = [];
  const seenOrigins = new Set();
  const seenDomains = new Set();

  for (const attestation of matching) {
    const domainId = isStr(attestation.domainId) ? attestation.domainId : null;
    const originId = isStr(attestation.independentOriginId) ? attestation.independentOriginId : domainId;
    if (!domainId || !originId) {
      ignored.push({ domainId, originId, reason: 'MISSING_ORIGIN' });
      continue;
    }
    const verification = verifyOne(attestation, policy.verifier ?? null);
    if (typeof policy.verifier === 'function' && !verification.verified) {
      ignored.push({ domainId, originId, reason: verification.basis === 'VERIFIER_ERROR' ? 'VERIFIER_ERROR' : 'VERIFIER_REJECTED', verificationBasis: verification.basis });
      continue;
    }
    if (requireVerifiedSignature && !verification.verified) {
      ignored.push({ domainId, originId, reason: 'UNVERIFIED_ATTESTATION', verificationBasis: verification.basis });
      continue;
    }
    if (seenOrigins.has(originId)) {
      ignored.push({ domainId, originId, reason: 'DUPLICATE_ORIGIN' });
      continue;
    }
    if (seenDomains.has(domainId)) {
      ignored.push({ domainId, originId, reason: 'DUPLICATE_DOMAIN' });
      continue;
    }
    seenOrigins.add(originId);
    seenDomains.add(domainId);
    counted.push({
      domainId,
      originId,
      attestedAtMs: isInt(attestation.attestedAtMs) ? attestation.attestedAtMs : null,
      statement: isStr(attestation.statement) ? attestation.statement : null,
      verified: verification.verified,
      trustBasis: verification.basis,
    });
  }

  const distinctDomains = new Set(counted.map((c) => c.domainId)).size;
  const independentOrigins = counted.length;
  let status;
  const reasons = [];
  if (matching.length === 0) {
    status = attestations.length > 0 ? 'FACT_MISMATCH' : 'NO_ATTESTATIONS';
    reasons.push(status);
  } else if (counted.length === 0) {
    status = ignored.some((i) => i.reason === 'UNVERIFIED_ATTESTATION') ? 'UNVERIFIED_ATTESTATION' : 'INSUFFICIENT';
    reasons.push(status);
  } else if (independentOrigins < requiredIndependentDomains) {
    status = 'INSUFFICIENT';
    reasons.push('INSUFFICIENT_INDEPENDENT_ORIGINS');
  } else if (distinctDomains < minDistinctOrigins) {
    status = 'INSUFFICIENT';
    reasons.push('INSUFFICIENT_DOMAIN_DIVERSITY');
  } else {
    status = 'CONFIRMED';
  }

  const confirmed = status === 'CONFIRMED';
  const verifiedCount = counted.filter((c) => c.verified).length;
  let trustBasis;
  if (counted.length === 0) trustBasis = 'UNVERIFIED_ATTESTATION';
  else if (verifiedCount === counted.length) trustBasis = typeof policy.verifier === 'function' ? 'VERIFIED_BY_INJECTED_VERIFIER' : 'DECLARED_VERIFICATION_NO_PKI';
  else if (verifiedCount > 0) trustBasis = 'PARTIAL_VERIFIER';
  else trustBasis = 'UNVERIFIED_ATTESTATION';

  return Object.freeze({
    schema: ATTESTATION_SCHEMA,
    factId: fact.id,
    confirmed,
    status,
    factualTruth: 'NOT_ESTABLISHED',
    corroborationLevel: counted.length,
    policy: Object.freeze({
      requiredIndependentDomains,
      minDistinctOrigins,
      requireVerifiedSignature,
      verifierInjected: typeof policy.verifier === 'function',
    }),
    counts: Object.freeze({
      provided: attestations.length,
      matching: matching.length,
      counted: counted.length,
      ignored: ignored.length,
      distinctDomains,
      independentOrigins,
      verified: verifiedCount,
    }),
    counted: Object.freeze(counted),
    ignored: Object.freeze(ignored),
    trustBasis,
    sybilRisk: 'DECLARED_ORIGINS_NOT_PROVEN',
    reasons,
    note: 'confirmed = política cumplida; NO es prueba de verdad factual ni PKI. Sin verificador inyectado la confianza es no verificada.',
  });
}
