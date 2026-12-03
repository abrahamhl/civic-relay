// @ts-check
/**
 * SENDA · Cuándo pasó de verdad: cotas de tiempo a partir de relojes que no se fían entre sí.
 *
 * Problema: en un camino ajeno cada sello lo pone un reloj distinto — el móvil emisor, el servidor que firma
 * DKIM (t=), el centro de SMS (TP-SCTS, TP-DT), el móvil destinatario — y ninguno es fiable por sí solo.
 * `foreign-path.mjs` calculaba la latencia restando dos relojes. Aquí se calcula lo que REALMENTE se puede
 * afirmar: el intervalo más estrecho compatible con todos los sellos, cada uno con su error máximo declarado,
 * y con el orden causal (no se firma antes de enviar, no se entrega antes de firmar).
 *
 * Es un Problema Temporal Simple (Dechter, Meiri y Pearl, «Temporal constraint networks», Artificial
 * Intelligence 1991 — no releído en esta sesión): restricciones lo ≤ T_b − T_a ≤ hi; la red mínima sale de
 * Floyd-Warshall sobre el grafo de distancias y un ciclo negativo = sellos incompatibles. En ese caso se
 * señala qué sello o sellos, quitados de uno en uno, devuelven la coherencia: el reloj que miente.
 *
 * El error máximo de cada reloj no tiene valor por defecto: lo declara quien conoce la fuente (p. ej. el error
 * de un SMSC no está publicado; si no se sabe, se pone uno amplio y se dice).
 */

/**
 * @param {string[]} vars  @param {{a:string, b:string, lo:number, hi:number, tag?:string}[]} cons  (lo ≤ T_b − T_a ≤ hi)
 */
export function solveStp(vars, cons) {
  const V = ['Z', ...vars], ix = new Map(V.map((v, i) => [v, i])), n = V.length;
  const D = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : Infinity)));
  for (const c of cons) {
    const a = ix.get(c.a), b = ix.get(c.b);
    if (a === undefined || b === undefined) throw new RangeError(`variable desconocida en ${c.tag ?? ''}`);
    if (c.hi < Infinity) D[a][b] = Math.min(D[a][b], c.hi);
    if (c.lo > -Infinity) D[b][a] = Math.min(D[b][a], -c.lo);
  }
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) { const dik = D[i][k]; if (dik === Infinity) continue; for (let j = 0; j < n; j++) if (dik + D[k][j] < D[i][j]) D[i][j] = dik + D[k][j]; }
  for (let i = 0; i < n; i++) if (D[i][i] < -1e-9) return { consistent: false };
  const between = (a, b) => ({ lo: -D[ix.get(b)][ix.get(a)], hi: D[ix.get(a)][ix.get(b)] });
  return { consistent: true, between, absolute: (v) => between('Z', v) };
}

/**
 * @param {{events:string[], stamps:{event:string, valueMs:number, maxErrMs:number, clock:string}[], order:[string,string][]}} p
 *   `order`: pares [antes, después] que impone la causalidad.
 * @param {{from:string, to:string}} span  intervalo que se quiere acotar (p. ej. envío → llegada)
 */
export function boundSpan({ events, stamps, order }, span) {
  for (const s of stamps) if (!(Number.isFinite(s.maxErrMs) && s.maxErrMs >= 0)) throw new RangeError(`error máximo del reloj «${s.clock}» obligatorio`);
  const build = (skip) => [
    ...stamps.filter((_, i) => i !== skip).map((s) => ({ a: 'Z', b: s.event, lo: s.valueMs - s.maxErrMs, hi: s.valueMs + s.maxErrMs, tag: s.clock })),
    ...order.map(([x, y]) => ({ a: x, b: y, lo: 0, hi: Infinity, tag: `${x}<${y}` })),
  ];
  const r = solveStp(events, build(-1));
  if (r.consistent) { const b = r.between(span.from, span.to); return { consistent: true, loMs: b.lo, hiMs: b.hi, basis: 'CALCULADO_DE_SELLOS_DECLARADOS' }; }
  const suspects = stamps.map((s, i) => (solveStp(events, build(i)).consistent ? s.clock : null)).filter(Boolean);
  return { consistent: false, suspects, note: suspects.length ? 'Quitar uno de estos sellos devuelve la coherencia' : 'Ningún sello por sí solo explica la incoherencia' };
}
