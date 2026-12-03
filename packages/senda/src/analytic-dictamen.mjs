// @ts-check
/**
 * SENDA · Dictamen analítico normalizado: el formato en que un servicio de inteligencia exige que se
 * presente un hallazgo, aplicado a las salidas de los módulos de investigación.
 *
 * Normas de oficio que sigue (referencias públicas; NO se afirma cumplimiento ni certificación de nadie):
 *  - Lenguaje de estimación con bandas de probabilidad fijas: ODNI, Intelligence Community Directive
 *    203 «Analytic Standards» (2015). Se traducen las siete bandas al español.
 *  - Calificación de fuentes en la escala del Almirantazgo (fiabilidad A–F × credibilidad 1–6, doctrina
 *    OTAN), ya implementada en intel-core.mjs.
 *  - Supuestos explícitos, alternativas consideradas y decisiones reservadas a un comité.
 *  - Cadena de custodia: cada dictamen lleva SHA-256 de su contenido canónico y del anterior; alterar
 *    uno rompe la cadena desde ese punto.
 * Reglas duras: sin fuentes no hay probabilidad (se devuelve SIN_BASE); la confianza se DERIVA de la
 * calidad e independencia de las fuentes, no la elige quien redacta.
 */
import { RELIABILITY, CREDIBILITY } from './intel-core.mjs';

/** Bandas ICD 203 (probabilidad → término). Límites inclusivos por arriba. */
export const ESTIMATIVE_BANDS = Object.freeze([
  { max: 0.05, term: 'Casi sin posibilidad', icd203: 'almost no chance' },
  { max: 0.20, term: 'Muy improbable', icd203: 'very unlikely' },
  { max: 0.45, term: 'Improbable', icd203: 'unlikely' },
  { max: 0.55, term: 'Aproximadamente igual de probable que no', icd203: 'roughly even chance' },
  { max: 0.80, term: 'Probable', icd203: 'likely' },
  { max: 0.95, term: 'Muy probable', icd203: 'very likely' },
  { max: 1.00, term: 'Casi seguro', icd203: 'almost certain' },
]);

export function estimativeTerm(p) {
  if (!(Number.isFinite(p) && p >= 0 && p <= 1)) throw new RangeError('probabilidad en [0, 1]');
  return ESTIMATIVE_BANDS.find((b) => p <= b.max);
}

/** Confianza derivada: ALTA solo con ≥ 2 raíces independientes calificadas A/B y credibilidad 1–2. */
export function deriveConfidence(sources) {
  const valid = (sources ?? []).filter((s) => s && /^[A-F][1-6]$/.test(s.admiralty ?? ''));
  const roots = new Set(valid.map((s) => s.root ?? s.id));
  const strong = valid.filter((s) => 'AB'.includes(s.admiralty[0]) && '12'.includes(s.admiralty[1]));
  const strongRoots = new Set(strong.map((s) => s.root ?? s.id));
  if (!valid.length || valid.every((s) => s.admiralty === 'F6')) return 'BAJA';
  if (strongRoots.size >= 2) return 'ALTA';
  if (roots.size >= 2 || strongRoots.size === 1) return 'MODERADA';
  return 'BAJA';
}

/** Serialización canónica (claves ordenadas) compartida con otras cadenas de auditoría (device-assist.mjs). */
export const canon = (v) => (Array.isArray(v) ? `[${v.map(canon).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}` : JSON.stringify(v));
export async function sha256Hex(s) {
  const d = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * @param {{question:string, finding:string, probability?:number|null, basis:string, module:string,
 *   sources:{id:string, admiralty:string, root?:string}[], assumptions:string[], alternatives?:string[],
 *   committeeReview:string[], prevHash?:string|null, issuedAt:string,
 *   kind?:'PROBABILITY'|'INTERVAL'|'DETERMINISTIC', contested?:boolean}} d
 *   kind: INTERVAL = el hallazgo es un intervalo (no una probabilidad); DETERMINISTIC = comprobación sin
 *   incertidumbre estadística. contested: hay versiones contradictorias → la confianza no pasa de MODERADA.
 */
export async function makeDictamen(d) {
  for (const k of ['question', 'finding', 'basis', 'module', 'issuedAt']) if (typeof d?.[k] !== 'string' || !d[k]) throw new TypeError(`dictamen sin ${k}`);
  if (!Array.isArray(d.assumptions) || !Array.isArray(d.committeeReview)) throw new TypeError('supuestos y decisiones del comité son obligatorios (pueden ir vacíos, pero declarados)');
  const sources = (d.sources ?? []).map((s) => ({ id: s.id, root: s.root ?? s.id, admiralty: s.admiralty, reliability: RELIABILITY[s.admiralty?.[0]] ?? null, credibility: CREDIBILITY[s.admiralty?.[1]] ?? null }));
  const hasBase = sources.length > 0;
  const kind = d.kind ?? 'PROBABILITY';
  if (!['PROBABILITY', 'INTERVAL', 'DETERMINISTIC'].includes(kind)) throw new RangeError('kind inválido');
  const p = hasBase && kind === 'PROBABILITY' && d.probability != null ? d.probability : null;
  let confidence = deriveConfidence(sources);
  if (d.contested && confidence === 'ALTA') confidence = 'MODERADA';
  const estimate = !hasBase ? { status: 'SIN_BASE', term: 'Sin base para estimar' }
    : kind === 'DETERMINISTIC' ? { status: 'DETERMINISTA', term: 'Comprobación determinista' }
      : kind === 'INTERVAL' ? { status: 'INTERVALO', term: 'Estimación por intervalo (ver hallazgo)' }
        : p == null ? { status: 'SIN_BASE', term: 'Sin base para estimar' } : { status: 'ESTIMADO', probability: p, ...estimativeTerm(p) };
  const body = {
    schema: 'senda-dictamen/1',
    question: d.question, finding: d.finding, module: d.module, basis: d.basis, issuedAt: d.issuedAt,
    estimate, confidence, contested: !!d.contested,
    sources, assumptions: d.assumptions, alternatives: d.alternatives ?? [], committeeReview: d.committeeReview,
    prevHash: d.prevHash ?? null,
  };
  return { ...body, hash: await sha256Hex(canon(body)) };
}

/** Verifica la cadena: cada hash coincide con su contenido y enlaza con el anterior. */
export async function verifyChain(chain) {
  for (let i = 0; i < chain.length; i++) {
    const { hash, ...body } = chain[i];
    if ((await sha256Hex(canon(body))) !== hash) return { ok: false, brokenAt: i, reason: 'CONTENT_ALTERED' };
    if (i > 0 && body.prevHash !== chain[i - 1].hash) return { ok: false, brokenAt: i, reason: 'LINK_BROKEN' };
  }
  return { ok: true, length: chain.length };
}
