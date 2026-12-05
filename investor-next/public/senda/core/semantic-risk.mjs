// @ts-check
/**
 * SENDA · Semántica probabilística de pérdida y confianza (UF-08).
 *
 * Extiende UF-06 (campos booleanos preservado/perdido) a probabilidades DECLARADAS:
 *  - por transformación: `pPreserve(field)`, `lowerBound`, `confidence`, `basis`;
 *  - por ruta: producto de preservación por campo, pérdida esperada agregada y cota
 *    inferior conservadora.
 *
 * Regla epistémica: NO se inventan distribuciones ni intervalos. Si un campo requerido
 * no declara datos, cota inferior o `basis`, la decisión falla en cerrado. La composición
 * por transformaciones asume independencia declarada (`INDEPENDENCE_DECLARED`); no es una
 * medición estadística ni un intervalo de confianza inferido.
 *
 * La cota inferior de una ruta es el producto de las cotas declaradas por transformación.
 * Si falta cualquier cota, la cota de la ruta es `null` (no se sustituye por la media).
 */

export const SEMANTIC_RISK_SCHEMA = 'senda.semantic-risk/v1';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isProb = (v) => isNum(v) && v >= 0 && v <= 1;
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function readFieldEntry(transform, field) {
  if (isObj(transform?.fieldPreservation) && hasOwn(transform.fieldPreservation, field)) return transform.fieldPreservation[field];
  if (isObj(transform?.pPreserve) && hasOwn(transform.pPreserve, field)) return transform.pPreserve[field];
  return undefined;
}

function normalizeEntry(entry, transform) {
  const transformBasis = isStr(transform?.basis) ? transform.basis : null;
  if (isProb(entry)) {
    return { pPreserve: entry, lowerBound: null, confidence: null, basis: transformBasis, errors: [] };
  }
  if (!isObj(entry)) return { pPreserve: null, lowerBound: null, confidence: null, basis: transformBasis, errors: ['INVALID_ENTRY'] };
  const errors = [];
  const pPreserve = isProb(entry.pPreserve) ? entry.pPreserve : null;
  if (pPreserve === null) errors.push('INVALID_P_PRESERVE');
  const lbRaw = hasOwn(entry, 'lowerBound') ? entry.lowerBound : entry.lower;
  const lowerBound = isProb(lbRaw) ? lbRaw : null;
  if (lbRaw !== undefined && lbRaw !== null && lowerBound === null) errors.push('INVALID_LOWER_BOUND');
  const confidence = entry.confidence === undefined || entry.confidence === null ? null : isProb(entry.confidence) ? entry.confidence : null;
  if (entry.confidence !== undefined && entry.confidence !== null && confidence === null) errors.push('INVALID_CONFIDENCE');
  const basis = isStr(entry.basis) ? entry.basis : transformBasis;
  if (lowerBound !== null && pPreserve !== null && lowerBound > pPreserve) errors.push('LOWER_BOUND_ABOVE_POINT_ESTIMATE');
  return { pPreserve, lowerBound, confidence, basis, errors };
}

function product(values) {
  return values.reduce((acc, v) => acc * v, 1);
}

function mean(values) {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function mergeBasis(bases) {
  const clean = bases.filter((b) => b !== null && b !== undefined);
  if (clean.length !== bases.length) return null;
  if (clean.length === 0) return null;
  return clean.every((b) => b === clean[0]) ? clean[0] : 'MIXED_DECLARED';
}

/**
 * Analiza la preservación probabilística declarada de una ruta.
 *
 * @param {{path:any, requiredFields?:string[], minPreservation?:number, minConfidence?:number|null}} params
 */
export function evaluatePathRisk({
  path,
  requiredFields = [],
  minPreservation = 0.9,
  minConfidence = null,
} = /** @type {any} */ ({})) {
  if (!isProb(minPreservation)) throw new RangeError('minPreservation debe estar en [0,1]');
  if (minConfidence !== null && !isProb(minConfidence)) throw new RangeError('minConfidence debe estar en [0,1] o null');
  if (!Array.isArray(requiredFields)) throw new TypeError('requiredFields debe ser una lista');
  const required = [...new Set(requiredFields)];
  const transforms = Array.isArray(path?.transforms) ? path.transforms : [];

  const perTransform = transforms.map((t, index) => {
    const fields = {};
    const losses = [];
    const confidences = [];
    for (const field of required) {
      const entry = normalizeEntry(readFieldEntry(t, field), t);
      if (entry.pPreserve !== null) {
        fields[field] = {
          pPreserve: entry.pPreserve,
          lowerBound: entry.lowerBound,
          confidence: entry.confidence,
          basis: entry.basis,
          errors: entry.errors,
        };
        losses.push(1 - entry.pPreserve);
        if (entry.confidence !== null) confidences.push(entry.confidence);
      } else {
        fields[field] = {
          pPreserve: null, lowerBound: null, confidence: entry.confidence,
          basis: entry.basis, errors: entry.errors.length ? entry.errors : ['MISSING_FIELD_DATA'],
        };
      }
    }
    return {
      index,
      fromProtocol: isStr(t?.fromProtocol) ? t.fromProtocol : null,
      toProtocol: isStr(t?.toProtocol) ? t.toProtocol : null,
      fields,
      expectedLoss: mean(losses),
      confidence: confidences.length ? Math.min(...confidences) : null,
      basis: mergeBasis(Object.values(fields).map((f) => f.basis)),
    };
  });

  const perField = {};
  const reasons = [];
  for (const field of required) {
    const parts = [];
    let failed = false;
    transforms.forEach((t, index) => {
      if (failed) return;
      const raw = readFieldEntry(t, field);
      if (raw === undefined) {
        reasons.push(`${field}:MISSING_FIELD_DATA`);
        failed = true;
        return;
      }
      const entry = normalizeEntry(raw, t);
      if (entry.errors.length > 0) {
        for (const err of entry.errors) reasons.push(`${field}:${err}`);
        failed = true;
        return;
      }
      parts.push({ ...entry, index });
    });
    if (failed || parts.length === 0) {
      perField[field] = Object.freeze({
        available: false,
        pPreserve: null,
        lowerBound: null,
        expectedLoss: null,
        confidence: null,
        basis: null,
        transforms: parts.map((p) => p.index),
      });
      continue;
    }
    const pPreserve = product(parts.map((p) => p.pPreserve));
    const allLower = parts.every((p) => p.lowerBound !== null);
    const lowerBound = allLower ? product(parts.map((p) => p.lowerBound)) : null;
    const confidences = parts.map((p) => p.confidence);
    const confidence = confidences.every((c) => c !== null) ? Math.min(...confidences) : null;
    const basis = mergeBasis(parts.map((p) => p.basis));
    if (basis === null) reasons.push(`${field}:MISSING_BASIS`);
    if (lowerBound === null) reasons.push(`${field}:MISSING_LOWER_BOUND`);
    else if (lowerBound < minPreservation) reasons.push(`${field}:LOWER_BOUND_BELOW_THRESHOLD`);
    if (minConfidence !== null && (confidence === null || confidence < minConfidence)) {
      reasons.push(`${field}:CONFIDENCE_BELOW_THRESHOLD`);
    }
    perField[field] = Object.freeze({
      available: true,
      pPreserve,
      lowerBound,
      expectedLoss: 1 - pPreserve,
      confidence,
      basis,
      transforms: parts.map((p) => p.index),
    });
  }

  let expectedLoss;
  let conservativeLowerBound;
  let confidence;
  let basis;
  if (required.length === 0) {
    expectedLoss = 0;
    conservativeLowerBound = 1;
    confidence = null;
    basis = 'TRIVIAL_EMPTY_REQUIRED_SET';
  } else {
    const losses = required.map((f) => perField[f].expectedLoss).filter((v) => v !== null);
    expectedLoss = losses.length === required.length ? mean(losses) : null;
    const lowers = required.map((f) => perField[f].lowerBound);
    conservativeLowerBound = lowers.every((v) => v !== null) ? Math.min(...lowers) : null;
    const confs = required.map((f) => perField[f].confidence);
    confidence = confs.every((v) => v !== null) ? Math.min(...confs) : null;
    basis = mergeBasis(required.map((f) => perField[f].basis));
    if (basis === null && !reasons.includes('MISSING_BASIS')) reasons.push('MISSING_BASIS');
  }

  const uniqueReasons = [...new Set(reasons)];
  const accepted = uniqueReasons.length === 0;
  return Object.freeze({
    schema: SEMANTIC_RISK_SCHEMA,
    basis,
    requiredFields: required,
    thresholds: Object.freeze({ minPreservation, minConfidence }),
    composition: 'INDEPENDENCE_DECLARED',
    perTransform,
    perField,
    expectedLoss,
    conservativeLowerBound,
    confidence,
    accepted,
    reasons: uniqueReasons,
    note: 'Probabilidades/cotas DECLARADAS por el escenario; no se infieren de datos ni se inventan intervalos.',
  });
}

/**
 * Integración opcional con UF-06: solo se usa cuando el router recibe `minFieldPreservation`.
 * Devuelve razones de rechazo listas para añadir a un candidato de ruta.
 */
export function semanticRiskReasons(path, { requiredFields = [], minPreservation = 0.9, minConfidence = null } = {}) {
  const risk = evaluatePathRisk({ path, requiredFields, minPreservation, minConfidence });
  return { risk, reasons: risk.accepted ? [] : uniqueRiskReasons(risk.reasons) };
}

function uniqueRiskReasons(reasons) {
  return [...new Set(reasons.map((r) => `SEMANTIC_RISK:${r}`))];
}
