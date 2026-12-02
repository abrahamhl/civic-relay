/**
 * SENDA · Estadística de calibración para TODOS los motores: ¿la cobertura observada de un intervalo es
 * compatible con su nivel nominal, y cuánto nos dice con tan pocos casos?
 *
 *  - Intervalo de Wilson (95 %) para la proporción de aciertos k/n (Wilson, 1927): bien comportado con n pequeño.
 *  - Test binomial exacto bilateral H0: p = nominal (suma de probabilidades ≤ la observada).
 *  - `informative`: el IC de Wilson es lo bastante estrecho (≤ maxWidth) como para distinguir calibración de
 *    descalibración. Con n pequeño casi nunca lo es: se dice, en vez de presentar «100 %» como logro.
 */
export function wilsonInterval(k, n, z = 1.959964) {
  if (!Number.isInteger(k) || !Number.isInteger(n) || n <= 0 || k < 0 || k > n) throw new RangeError('k/n inválidos');
  const p = k / n, d = 1 + (z * z) / n, c = p + (z * z) / (2 * n), h = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return { lo: Math.max(0, (c - h) / d), hi: Math.min(1, (c + h) / d) };
}

function logChoose(n, k) { let s = 0; for (let i = 1; i <= k; i++) s += Math.log((n - k + i) / i); return s; }
/** P exacta bilateral: suma de P(X=j) para todo j con P(X=j) ≤ P(X=k), X ~ Bin(n, p0). */
export function binomialTwoSidedP(k, n, p0) {
  const pmf = (j) => Math.exp(logChoose(n, j) + j * Math.log(p0) + (n - j) * Math.log(1 - p0));
  const pk = pmf(k); let s = 0;
  for (let j = 0; j <= n; j++) { const pj = pmf(j); if (pj <= pk * (1 + 1e-9)) s += pj; }
  return Math.min(1, s);
}

/** Resumen de calibración de un intervalo con nivel nominal `nominal` y k de n observaciones dentro. */
export function coverageReport(k, n, nominal, { maxWidth = 0.2 } = {}) {
  const ci = wilsonInterval(k, n), p = binomialTwoSidedP(k, n, nominal);
  const informative = ci.hi - ci.lo <= maxWidth;
  const verdict = p < 0.05 ? (k / n < nominal ? 'INFRACOBERTURA' : 'SOBRECOBERTURA') : informative ? 'COMPATIBLE_CON_NOMINAL' : 'NO_CONCLUYENTE_POCOS_CASOS';
  return {
    nominal, k, n, observed: +(k / n).toFixed(3),
    wilson95: { lo: +ci.lo.toFixed(3), hi: +ci.hi.toFixed(3) },
    binomialP: +p.toFixed(4), informative, verdict,
    casesNeededFor: Math.ceil((4 * 1.96 ** 2 * nominal * (1 - nominal)) / maxWidth ** 2),
  };
}
