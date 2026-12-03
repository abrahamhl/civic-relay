// @ts-check
/**
 * SENDA · Localización por RSSI con incertidumbre HONESTA: información de Fisher con parámetros de molestia y
 * estimador de máxima verosimilitud con elipse de confianza.
 *
 * Modelo (log-distancia con sombra log-normal, el estándar de libro de texto; p. ej. Rappaport, «Wireless
 * Communications», cap. 4 — no releído en esta sesión):   r_j = P0 − 10·n·log10‖p − a_j‖ + w_j,  w_j ~ N(0, σ²).
 *
 * Qué corrige: `drive-field-lab.mjs` calcula la cota de Cramér-Rao de la posición suponiendo P0 y n
 * CONOCIDOS. En el terreno se estiman de las mismas lecturas, y eso solo puede empeorar la cota:
 *       CRLB(p | P0, n desconocidos) = [ (I⁻¹)_pp ] = ( I_pp − I_pν I_νν⁻¹ I_νp )⁻¹  ⪰  I_pp⁻¹
 * (complemento de Schur: la información sobre p se reduce por lo que hay que gastar en estimar ν = (P0, n)).
 * Este módulo da las dos cotas para que se vea cuánto se perdía, y no fija ningún parámetro físico: σ, n y P0
 * los aporta quien llama (para la cota) o salen de los datos (para la estimación).
 *
 * Estimador: Levenberg-Marquardt sobre (p, P0, n) con varios arranques, σ̂² = RSS/(N − q),
 * covarianza σ̂²(JᵀJ)⁻¹ y región del 95 % para la posición 2D con el cuantil F(2, N − q) (`rf-hud.mjs › f95p2`).
 * La cobertura real de esa región se comprueba por Monte Carlo en las pruebas (simulación declarada).
 */
import { f95p2 } from './rf-hud.mjs';

const LN10 = Math.LN10;

function invert(M) {
  const n = M.length, A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let piv = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    if (Math.abs(A[piv][c]) < 1e-12) return null;
    [A[c], A[piv]] = [A[piv], A[c]];
    const d = A[c][c]; for (let j = 0; j < 2 * n; j++) A[c][j] /= d;
    for (let r = 0; r < n; r++) if (r !== c && A[r][c]) { const f = A[r][c]; for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j]; }
  }
  return A.map((r) => r.slice(n));
}

/** Gradiente de r_j respecto a (p…, P0, n). */
function grad(p, a, n) {
  const diff = p.map((v, i) => v - a[i]);
  const d2 = diff.reduce((s, v) => s + v * v, 0), d = Math.sqrt(d2);
  return { g: [...diff.map((v) => (-10 * n / LN10) * v / d2), 1, -10 * Math.log10(d)], d };
}

/**
 * Cotas de Cramér-Rao de la posición (raíz de la traza, m) con P0 y n conocidos y desconocidos.
 * @param {number[][]} anchors posiciones de lectura  @param {number[]} p posición verdadera
 * @param {{sigmaDb:number, n:number}} model valores declarados por quien llama
 */
export function positionCrlb(anchors, p, { sigmaDb, n }) {
  if (!(sigmaDb > 0 && n > 0)) throw new RangeError('sigmaDb y n son obligatorios y > 0 (valores declarados)');
  const dim = p.length, q = dim + 2;
  const I = Array.from({ length: q }, () => new Array(q).fill(0));
  for (const a of anchors) { const { g } = grad(p, a, n); for (let i = 0; i < q; i++) for (let j = 0; j < q; j++) I[i][j] += (g[i] * g[j]) / (sigmaDb * sigmaDb); }
  const Ipp = I.slice(0, dim).map((r) => r.slice(0, dim));
  const known = invert(Ipp), full = invert(I);
  const tr = (M, k) => (M ? Math.sqrt(Array.from({ length: k }, (_, i) => M[i][i]).reduce((s, v) => s + v, 0)) : Infinity);
  return { knownModelM: tr(known, dim), unknownModelM: full ? tr(full, dim) : Infinity, fisher: I };
}

/**
 * Máxima verosimilitud de (posición, P0, n) solo con lecturas. Requiere N > dim + 2.
 * @param {{pos:number[], rssi:number}[]} reads  @param {{starts:number[][], maxIter:number}} opts
 */
export function locateMle(reads, { starts, maxIter }) {
  if (!Array.isArray(starts) || !starts.length || !(Number.isInteger(maxIter) && maxIter > 0)) throw new RangeError('starts y maxIter obligatorios (opciones del algoritmo)');
  const dim = reads[0].pos.length, q = dim + 2, N = reads.length;
  if (N <= q) return null;
  const fitLinear = (p) => { // P0 y n exactos por mínimos cuadrados para una posición dada
    const xs = reads.map((r) => -10 * Math.log10(Math.max(1e-6, Math.hypot(...p.map((v, i) => v - r.pos[i]))))), ys = reads.map((r) => r.rssi);
    const mx = xs.reduce((s, v) => s + v, 0) / N, my = ys.reduce((s, v) => s + v, 0) / N;
    let sxx = 0, sxy = 0; xs.forEach((x, i) => { sxx += (x - mx) ** 2; sxy += (x - mx) * (ys[i] - my); });
    const n = sxx > 1e-12 ? sxy / sxx : 2; return [my - n * mx, n];
  };
  const rss = (th) => reads.reduce((s, r) => { const p = th.slice(0, dim), d = Math.hypot(...p.map((v, i) => v - r.pos[i])); const e = r.rssi - (th[dim] - 10 * th[dim + 1] * Math.log10(Math.max(1e-6, d))); return s + e * e; }, 0);
  let best = null;
  for (const s of starts) {
    let th = [...s, ...fitLinear(s)], lam = 1e-2, cur = rss(th);
    for (let it = 0; it < maxIter; it++) {
      const JtJ = Array.from({ length: q }, () => new Array(q).fill(0)), Jtr = new Array(q).fill(0);
      for (const r of reads) {
        const p = th.slice(0, dim), { g, d } = grad(p, r.pos, th[dim + 1]);
        const e = r.rssi - (th[dim] - 10 * th[dim + 1] * Math.log10(Math.max(1e-6, d)));
        for (let i = 0; i < q; i++) { Jtr[i] += g[i] * e; for (let j = 0; j < q; j++) JtJ[i][j] += g[i] * g[j]; }
      }
      const A = JtJ.map((row, i) => row.map((v, j) => (i === j ? v * (1 + lam) + 1e-12 : v)));
      const Ai = invert(A); if (!Ai) break;
      const step = Ai.map((row) => row.reduce((s, v, j) => s + v * Jtr[j], 0));
      const cand = th.map((v, i) => v + step[i]), c2 = rss(cand);
      if (c2 < cur) { th = cand; lam = Math.max(1e-9, lam / 3); if (cur - c2 < 1e-12 * (1 + cur)) { cur = c2; break; } cur = c2; } else lam *= 4;
      if (lam > 1e9) break;
    }
    if (!best || cur < best.rss) best = { th, rss: cur };
  }
  const { th, rss: R } = best, p = th.slice(0, dim);
  const JtJ = Array.from({ length: q }, () => new Array(q).fill(0));
  for (const r of reads) { const { g } = grad(p, r.pos, th[dim + 1]); for (let i = 0; i < q; i++) for (let j = 0; j < q; j++) JtJ[i][j] += g[i] * g[j]; }
  const s2 = R / (N - q), inv = invert(JtJ);
  if (!inv) return null;
  const cov = inv.map((row) => row.map((v) => v * s2));
  const out = { pos: p, p0: th[dim], n: th[dim + 1], sigmaDb: Math.sqrt(s2), cov, dof: N - q, basis: 'CALCULADO_DE_LECTURAS' };
  if (dim === 2) {
    const [[a, b], [, c]] = cov, tr = a + c, det = a * c - b * b, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
    const scale = 2 * f95p2(N - q); // región conjunta 95 % con σ estimada: (Δp)ᵀC⁻¹(Δp) ≤ 2·F(2, N−q)
    out.ellipse95 = { semiMajorM: Math.sqrt(scale * (tr / 2 + disc)), semiMinorM: Math.sqrt(scale * Math.max(0, tr / 2 - disc)), angleRad: 0.5 * Math.atan2(2 * b, a - c), scale };
    out.inside95 = (truth) => { const dx = truth[0] - p[0], dy = truth[1] - p[1]; return (c * dx * dx - 2 * b * dx * dy + a * dy * dy) / det <= scale; };
  }
  return out;
}
