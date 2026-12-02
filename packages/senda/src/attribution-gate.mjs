// @ts-check
/**
 * SENDA · Puerta de atribución para extracciones hechas por IA: ¿cada dato está en la fuente?
 *
 * Problema: un modelo de lenguaje que resume reportes o boletines puede inventar una cifra, un lugar o
 * una hora (alucinación). En emergencias eso es peligroso. Antecedente: la evaluación de atribución
 * (AIS, Rashkin et al., 2021) y la generación con citas. Aquí la regla es mecánica y verificable, sin
 * otra IA de juez: cada campo extraído debe traer un tramo [inicio, fin) del texto fuente que lo
 * contenga literalmente (tras normalizar mayúsculas, acentos y separadores numéricos). Además, toda
 * cifra que aparezca en la salida y no exista en la fuente se marca como cifra inventada.
 *
 * Funciona con cualquier modelo (local o en la nube): no confía en él, lo comprueba. Qué campos pueden
 * publicarse con verificación parcial lo decide un comité (`committeeReview`).
 */
const norm = (s) => String(s).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const numbers = (s) => (String(s).match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(',', '.')).map(Number);

/**
 * @param {string} source  texto original
 * @param {Record<string, {value:any, span?:[number, number]}>} extraction
 */
export function verifyAttribution(source, extraction) {
  if (typeof source !== 'string') throw new TypeError('source debe ser texto');
  const srcNums = new Set(numbers(source));
  const fields = {};
  for (const [name, f] of Object.entries(extraction ?? {})) {
    const value = f?.value;
    if (!Array.isArray(f?.span) || f.span.length !== 2) { fields[name] = { status: 'NO_SPAN', value }; continue; }
    const [a, b] = f.span;
    if (!(Number.isInteger(a) && Number.isInteger(b) && 0 <= a && a < b && b <= source.length)) { fields[name] = { status: 'BAD_SPAN', value }; continue; }
    const quote = source.slice(a, b);
    const ok = norm(quote).includes(norm(value)) || (typeof value === 'number' && numbers(quote).includes(value));
    fields[name] = { status: ok ? 'SUPPORTED' : 'SPAN_DOES_NOT_SUPPORT', value, quote };
  }
  const outNums = Object.values(extraction ?? {}).flatMap((f) => numbers(f?.value ?? ''));
  const inventedNumbers = [...new Set(outNums.filter((n) => !srcNums.has(n)))];
  const total = Object.keys(fields).length, supported = Object.values(fields).filter((f) => f.status === 'SUPPORTED').length;
  return {
    fields, supported, total, inventedNumbers,
    publishable: total > 0 && supported === total && inventedNumbers.length === 0,
    committeeReview: ['Qué campos pueden mostrarse con verificación parcial', 'Si se exige revisión humana para cifras de víctimas o evacuaciones'],
  };
}
