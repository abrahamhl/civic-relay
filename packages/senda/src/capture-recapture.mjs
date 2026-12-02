// @ts-check
/**
 * SENDA · Captura-recaptura sobre bocetos fusionables: ¿cuántas personas de la zona NO han dado señal?
 *
 * El censo «Estoy bien» (welfare-census.mjs) cuenta quién ha respondido. A un equipo de rescate le
 * importa lo contrario: cuántos faltan. Con dos canales de registro independientes (p. ej. A = «estoy
 * bien» por la red de móvil a móvil; B = registro con QR en un punto de acogida), la estadística de
 * captura-recaptura estima el total, incluido quien no aparece en ninguno:
 *   Chapman (1951):  N̂ = (n₁+1)(n₂+1)/(m+1) − 1,   m = |A ∩ B|
 *   Varianza de Seber (1970): (n₁+1)(n₂+1)(n₁−m)(n₂−m) / ((m+1)²(m+2))
 * Aquí n₁, n₂ y m salen de bocetos HyperLogLog: m = |A| + |B| − |A ∪ B| (inclusión-exclusión), sin
 * juntar nunca las listas de seudónimos. El error del boceto se suma a la varianza.
 *
 * Supuestos que DEBE valorar un comité (se devuelven en `committeeReview`):
 *  - Población cerrada durante la ventana; canales independientes (si quien usa la red también va al
 *    punto de acogida con más probabilidad, N̂ se subestima).
 *  - Con m pequeño la intersección por inclusión-exclusión es muy ruidosa: se devuelve LOW_OVERLAP.
 * Lo que NO hace: decir quién falta ni dónde está. Es una cifra por zona para priorizar, no una lista.
 */
import { estimate, merge, M } from './welfare-census.mjs';

const SE_SKETCH = 1.04 / Math.sqrt(M);

/** Estimador de Chapman con IC normal; n1, n2, m enteros. */
export function chapman(n1, n2, m) {
  if (![n1, n2, m].every((v) => Number.isFinite(v) && v >= 0)) throw new RangeError('n1, n2, m ≥ 0');
  m = Math.min(m, n1, n2);
  const N = ((n1 + 1) * (n2 + 1)) / (m + 1) - 1;
  const v = ((n1 + 1) * (n2 + 1) * (n1 - m) * (n2 - m)) / ((m + 1) ** 2 * (m + 2));
  return { N, variance: v };
}

/**
 * @param {Uint8Array} sketchA  boceto del canal A
 * @param {Uint8Array} sketchB  boceto del canal B
 * @param {{minOverlap:number}} opts  solapamiento mínimo declarado para dar cifra
 */
export function unaccountedFromSketches(sketchA, sketchB, { minOverlap }) {
  if (!(Number.isInteger(minOverlap) && minOverlap >= 1)) throw new RangeError('minOverlap (declarado) requerido');
  const nA = estimate(sketchA).estimate, nB = estimate(sketchB).estimate, nU = estimate(merge(sketchA, sketchB)).estimate;
  const m = Math.max(0, nA + nB - nU);
  const review = [
    'Independencia de los dos canales (sesgo si están correlacionados)',
    'Población cerrada durante la ventana (sin llegadas ni salidas)',
    `Umbral de solapamiento mínimo (${minOverlap}) y uso solo para priorizar, no para dar por desaparecida a nadie`,
  ];
  if (m < minOverlap) return { status: 'LOW_OVERLAP', nA, nB, union: nU, overlap: m, committeeReview: review, basis: 'PROBABILISTIC_ESTIMATE' };
  const { N, variance } = chapman(nA, nB, m);
  // Error de los bocetos por el método delta sobre N ≈ nA·nB/m. La intersección m = nA + nB − nU acumula
  // el error de TRES bocetos sobre un número menor: σ²(m) ≈ σ²(nA) + σ²(nB) + σ²(nU), con σ(x) = SE·x.
  // (Cota conservadora: ignora la correlación positiva entre nU y nA, nB, que reduciría σ(m).)
  const sA = SE_SKETCH * nA, sB = SE_SKETCH * nB, sU = SE_SKETCH * nU;
  const sM2 = sA * sA + sB * sB + sU * sU;
  const relVar = (sA / nA) ** 2 + (sB / nB) ** 2 + sM2 / (m * m);
  const sketchVar = N * N * relVar;
  const sd = Math.sqrt(variance + sketchVar);
  const unaccounted = Math.max(0, N - nU);
  return {
    status: 'OK', nA, nB, union: nU, overlap: m,
    totalEstimate: Math.round(N), totalCi95: [Math.max(nU, Math.round(N - 1.96 * sd)), Math.round(N + 1.96 * sd)],
    unaccountedEstimate: Math.round(unaccounted), unaccountedCi95: [Math.max(0, Math.round(N - 1.96 * sd - nU)), Math.max(0, Math.round(N + 1.96 * sd - nU))],
    committeeReview: review, basis: 'PROBABILISTIC_ESTIMATE',
  };
}
