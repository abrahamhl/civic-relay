// @ts-check
/**
 * SENDA · Probabilidad de entrega ANTES DE UN PLAZO con latencias medidas, cota inferior de confianza y
 * reparto óptimo exacto de fragmentos entre canales.
 *
 * Qué amplía: `bearers.mjs` y `delivery-assurance.mjs` responden «¿llegará?» con una probabilidad por portador.
 * En una emergencia la pregunta es «¿llegará en 10 minutos?». Aquí la probabilidad de que el canal i entregue
 * un fragmento antes de t es la CDF EMPÍRICA de las latencias demostradas (trazas verificadas de
 * `foreign-path.mjs › channelStats`), contando como no entregado todo lo que no consta:
 *       F_i(t) = #{latencias ≤ t} / (recibidos + no constatados)
 * y la entrega del mensaje k-de-n es la cola de la Poisson-binomial agrupada (`bearers.deliveryProbability`).
 *
 * Incertidumbre: con pocas trazas F_i(t) es ruidosa. Para cada canal se toma la cota inferior de
 * Clopper-Pearson (cuantil de la Beta, exacta para la binomial). Como la probabilidad de entrega es creciente
 * en cada p_i, sustituir las cotas inferiores da una cota inferior del total que se cumple con confianza
 * simultánea ≥ 1 − m·α (desigualdad de Bonferroni, m = canales usados). No se usan priors: sin trazas de un
 * canal, su cota inferior es 0 y no aporta.
 */
import { deliveryProbability } from './bearers.mjs';
import { betaQuantile } from './delivery-assurance.mjs';

/** Cota inferior de Clopper-Pearson unilateral al nivel 1 − α. */
export function clopperPearsonLower(x, n, alpha) {
  if (!(Number.isInteger(x) && Number.isInteger(n) && x >= 0 && n >= x)) throw new RangeError('x, n enteros, 0 ≤ x ≤ n');
  if (x === 0 || n === 0) return 0;
  return betaQuantile(alpha, x, n - x + 1);
}

/** Por canal: éxitos antes de t y ensayos (de `channelStats`). */
export function channelAt(stat, tS) {
  const trials = stat.received + stat.notReported;
  const ok = stat.latenciesS.filter((l) => l <= tS).length;
  return { ok, trials, p: trials ? ok / trials : 0 };
}

/**
 * @param {Record<string, {received:number, notReported:number, latenciesS:number[]}>} stats
 * @param {Record<string, number>} allocation fragmentos por canal (cada uno en un mensaje independiente)
 * @param {{k:number, deadlineS:number, alpha:number}} q  α obligatorio (nivel de la cota por canal)
 */
export function deliveryByDeadline(stats, allocation, { k, deadlineS, alpha }) {
  if (!(alpha > 0 && alpha < 1)) throw new RangeError('alpha obligatorio en (0, 1)');
  const used = Object.entries(allocation).filter(([, q]) => q > 0);
  const point = [], lower = [], per = {};
  for (const [ch, q] of used) {
    const st = stats[ch]; if (!st) throw new RangeError(`sin trazas verificadas del canal ${ch}`);
    const c = channelAt(st, deadlineS), lo = clopperPearsonLower(c.ok, c.trials, alpha);
    per[ch] = { ...c, lower: lo, shards: q };
    for (let i = 0; i < q; i++) { point.push({ p: c.p, shards: 1 }); lower.push({ p: lo, shards: 1 }); }
  }
  return { point: deliveryProbability(point, k), lower: deliveryProbability(lower, k), simultaneousConfidence: Math.max(0, 1 - used.length * alpha), perChannel: per, basis: 'CALCULADO_DE_TRAZAS_VERIFICADAS' };
}

function* compositions(total, parts) {
  if (parts === 1) { yield [total]; return; }
  for (let i = 0; i <= total; i++) for (const rest of compositions(total - i, parts - 1)) yield [i, ...rest];
}

/**
 * Reparto óptimo EXACTO: el menor número total de fragmentos n (k ≤ n ≤ maxShards) cuya mejor asignación a
 * canales alcanza `target` en la COTA INFERIOR; a igual n, la de mayor cota. Búsqueda exhaustiva de
 * composiciones (pensada para pocos canales: con 5 canales y n = 20 son 10 626 repartos).
 */
export function optimalForDeadline(stats, { k, deadlineS, alpha, target, maxShards }) {
  if (!(Number.isInteger(maxShards) && maxShards >= k)) throw new RangeError('maxShards obligatorio ≥ k');
  if (!(target > 0 && target < 1)) throw new RangeError('target obligatorio en (0, 1)');
  const chans = Object.keys(stats);
  for (let n = k; n <= maxShards; n++) {
    let best = null;
    for (const comp of compositions(n, chans.length)) {
      const allocation = Object.fromEntries(chans.map((c, i) => [c, comp[i]]));
      const r = deliveryByDeadline(stats, allocation, { k, deadlineS, alpha });
      if (!best || r.lower > best.lower) best = { allocation, ...r };
    }
    if (best && best.lower >= target) return { n, ...best };
  }
  return { n: null, reason: 'NO_ALCANZA', note: 'Ningún reparto hasta maxShards alcanza el objetivo con las trazas disponibles' };
}
