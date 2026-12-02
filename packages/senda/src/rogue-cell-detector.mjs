// @ts-check
/**
 * SENDA · Antenas falsas o clonadas a partir de medidas colaborativas y física de propagación.
 *
 * Problema: una estación base falsa (IMSI catcher) suele anunciar el identificador de una celda real
 * para que los móviles se enganchen. Antecedente: SeaGlass (Ney et al., PETS 2017) detectó anomalías
 * con sensores en vehículos. Aquí se añade un contraste FÍSICO con un modelo de pérdida log-distancia:
 *   RSRP(d) = P₀ − 10·η·log₁₀(d/d₀) + ruido(σ)
 * Para cada identificador de celda se compara, por máxima verosimilitud en rejilla, la hipótesis
 * «un transmisor» frente a «dos transmisores con el mismo identificador». Si el segundo explica las
 * medidas mucho mejor (cociente de verosimilitud por encima del umbral DECLARADO), se marca como
 * candidata a clon. También se marca la imposibilidad espacial: el mismo identificador oído en dos
 * puntos separados más del doble del alcance máximo declarado.
 *
 * Todo resultado es una ALERTA PARA REVISIÓN, nunca una acusación: la confirmación exige al operador
 * o al regulador. Umbrales, alcance y η los fija quien opera (`committeeReview`).
 * Las medidas son de zona y anónimas; el módulo no recibe identificadores de personas.
 */

function req(v, name, pred) {
  if (!pred(v)) throw new RangeError(`parámetro requerido y válido: ${name}`);
  return v;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Ajuste por rejilla de un transmisor: devuelve log-verosimilitud gaussiana máxima y posición. */
function fitOne(ms, { eta, sigma, grid }) {
  let best = { ll: -Infinity };
  for (const p of grid) {
    // P₀ óptimo en forma cerrada: media de RSRP + 10η·log10(d)
    const terms = ms.map((m) => m.rsrp + 10 * eta * Math.log10(Math.max(1, dist(p, m))));
    const P0 = terms.reduce((a, b) => a + b, 0) / terms.length;
    const ss = terms.reduce((a, t) => a + (t - P0) ** 2, 0);
    const ll = -ss / (2 * sigma * sigma);
    if (ll > best.ll) best = { ll, pos: p, P0 };
  }
  return best;
}

/**
 * @param {{cellId:string, x:number, y:number, rsrp:number}[]} measurements  coordenadas en metros (plano local)
 * @param {{eta:number, sigma:number, maxRangeM:number, llrThreshold:number, gridStepM:number, extentM:number}} p
 */
export function detectRogueCells(measurements, p) {
  const eta = req(p.eta, 'eta (exponente de pérdida declarado)', (v) => v > 1 && v < 6);
  const sigma = req(p.sigma, 'sigma (dB, declarado)', (v) => v > 0);
  const maxRange = req(p.maxRangeM, 'maxRangeM (declarado)', (v) => v > 0);
  const thr = req(p.llrThreshold, 'llrThreshold (lo fija el comité)', (v) => v > 0);
  const step = req(p.gridStepM, 'gridStepM', (v) => v > 0), ext = req(p.extentM, 'extentM', (v) => v > 0);
  const grid = [];
  for (let x = 0; x <= ext; x += step) for (let y = 0; y <= ext; y += step) grid.push({ x, y });
  const byCell = new Map();
  for (const m of measurements) { if (!byCell.has(m.cellId)) byCell.set(m.cellId, []); byCell.get(m.cellId).push(m); }
  const out = [];
  for (const [cellId, ms] of byCell) {
    const reasons = [];
    let maxSep = 0;
    for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) maxSep = Math.max(maxSep, dist(ms[i], ms[j]));
    if (maxSep > 2 * maxRange) reasons.push('SPATIALLY_IMPOSSIBLE');
    let llr = 0;
    if (ms.length >= 8) {
      const one = fitOne(ms, { eta, sigma, grid });
      // Dos transmisores: arranque con cortes rectos por cada eje y después asignación iterativa
      // (cada medida al transmisor que mejor la explica, reajuste; como k-medias con el modelo físico).
      let best2 = -Infinity;
      const resid = (m, f) => (m.rsrp - (f.P0 - 10 * eta * Math.log10(Math.max(1, dist(f.pos, m))))) ** 2;
      for (const axis of ['x', 'y']) {
        const sorted = [...ms].sort((a, b) => a[axis] - b[axis]);
        for (let k = 3; k <= sorted.length - 3; k += 2) {
          let A = sorted.slice(0, k), B = sorted.slice(k);
          for (let it = 0; it < 6; it++) {
            const fa = fitOne(A, { eta, sigma, grid }), fb = fitOne(B, { eta, sigma, grid });
            best2 = Math.max(best2, fa.ll + fb.ll);
            const nA = [], nB = [];
            for (const m of ms) (resid(m, fa) <= resid(m, fb) ? nA : nB).push(m);
            if (nA.length < 3 || nB.length < 3 || (nA.length === A.length && nA.every((m, i) => m === A[i]))) break;
            A = nA; B = nB;
          }
        }
      }
      llr = best2 - one.ll;
      if (llr > thr) reasons.push('TWO_TRANSMITTERS_EXPLAIN_BETTER');
    }
    out.push({ cellId, measurements: ms.length, maxSeparationM: Math.round(maxSep), llr: +llr.toFixed(2), flagged: reasons.length > 0, reasons, status: reasons.length ? 'REVIEW_REQUIRED' : 'CONSISTENT' });
  }
  return {
    cells: out,
    committeeReview: ['Umbral del cociente de verosimilitud (falsas alarmas frente a detección)', 'Alcance máximo y η por entorno (urbano/rural)', 'Procedimiento de confirmación con el operador o el regulador'],
    basis: 'MODEL_BASED_SCREENING',
  };
}
