// @ts-check
/**
 * SENDA · Identidad declarada vs identidad verificada.
 *
 * Un extremo que devuelve `{verified:true}` está haciendo una DECLARACIÓN. No es una
 * verificación criptográfica. Solo un verificador de confianza configurado (que valide una
 * credencial, firma o atestación real) puede elevar la declaración a IDENTITY_VERIFIED.
 *
 * Este módulo NO implementa una PKI ni valida firmas por sí mismo. Sin verificador, el estado
 * máximo es IDENTITY_CLAIMED.
 */

export const IDENTITY_STATUSES = Object.freeze([
  'IDENTITY_CLAIMED',
  'IDENTITY_VERIFIED',
  'IDENTITY_UNKNOWN',
]);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;

/** Extrae una declaración de identidad de un cuerpo/resultado. No la valida. */
export function identityClaimFrom(input) {
  const source = isObj(input?.identity) ? input.identity
    : isObj(input?.endpoint?.identity) ? input.endpoint.identity
      : isObj(input?.receipt?.endpoint?.identity) ? input.receipt.endpoint.identity
        : null;
  if (!source) return null;
  const claimedTrue = source.verified === true || source.claimed === true || isStr(source.credential) || isStr(source.attestation);
  if (!claimedTrue) return null;
  return Object.freeze({
    claimed: true,
    subject: isStr(source.subject) ? source.subject : null,
    method: isStr(source.method) ? source.method : null,
    credential: isStr(source.credential) ? source.credential : null,
    attestation: isStr(source.attestation) ? source.attestation : null,
    raw: source,
  });
}

/**
 * Resuelve el estado de identidad.
 * @param {any} input cuerpo/resultado o claim ya extraída
 * @param {{verifier?:Function|null, context?:any}} [options]
 */
export async function resolveIdentity(input, { verifier = null, context = {} } = {}) {
  const claim = isObj(input?.claimed) ? input : identityClaimFrom(input);
  if (!claim) {
    return Object.freeze({
      status: 'IDENTITY_UNKNOWN', verified: false, claimed: false,
      subject: null, method: null, reason: 'NO_IDENTITY_CLAIM',
    });
  }
  if (typeof verifier !== 'function') {
    return Object.freeze({
      status: 'IDENTITY_CLAIMED', verified: false, claimed: true,
      subject: claim.subject, method: claim.method, reason: 'NO_TRUST_VERIFIER',
    });
  }
  let outcome;
  try {
    outcome = await verifier(claim, context);
  } catch (error) {
    return Object.freeze({
      status: 'IDENTITY_CLAIMED', verified: false, claimed: true,
      subject: claim.subject, method: claim.method, reason: `VERIFIER_ERROR:${String(error?.message ?? error)}`,
    });
  }
  if (outcome === true || outcome?.ok === true || outcome?.verified === true) {
    return Object.freeze({
      status: 'IDENTITY_VERIFIED', verified: true, claimed: true,
      subject: outcome?.subject ?? claim.subject, method: outcome?.method ?? claim.method,
      reason: outcome?.reason ?? 'VERIFIER_ACCEPTED',
    });
  }
  return Object.freeze({
    status: 'IDENTITY_CLAIMED', verified: false, claimed: true,
    subject: claim.subject, method: claim.method, reason: outcome?.reason ?? 'VERIFIER_REJECTED',
  });
}

export function identityStatusOf(result) {
  const status = result?.identityStatus ?? result?.identity?.status ?? null;
  return IDENTITY_STATUSES.includes(status) ? status : 'IDENTITY_UNKNOWN';
}

export function identityVerified(result) {
  return identityStatusOf(result) === 'IDENTITY_VERIFIED';
}
