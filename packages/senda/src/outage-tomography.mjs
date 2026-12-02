// @ts-check
/**
 * SENDA · Mapa del apagón a partir de acuses: ¿qué vías de comunicación están caídas, y dónde, sin un
 * solo dato del operador?
 *
 * Cada mensaje viaja por una ruta de TRAMOS (p. ej. «celular zona Sur», «pasarela LoRa 3», «satélite»).
 * Las familias ya generan acuses criptográficos (SNA1, courier.mjs) y pérdidas con evidencia positiva
 * (hueco en el acuse selectivo). Esto es tomografía booleana de redes (inferir el estado interno a partir
 * de rutas de extremo a extremo), con una diferencia que cambia sus límites:
 *
 *  T1 Prueba de funcionamiento: un acuse autenticado no se puede falsificar, así que una entrega
 *     DEMUESTRA que cada tramo de su ruta funcionaba en ese momento. Nunca se marca un tramo como
 *     operativo sin esa prueba (cero «falsos operativos» por construcción).
 *  T2 Las pérdidas sí son ruidosas (una pérdida puede ser ruido aunque todo funcione): posterior
 *     bayesiano EXACTO por enumeración, con el prior de caída y el ruido de pérdida DECLARADOS.
 *  T3 Identificabilidad: si dos tramos aparecen siempre juntos en las rutas perdidas, son
 *     indistinguibles con estos datos; se publican como grupo ambiguo, nunca por separado.
 *  T4 Publicación con privacidad diferencial (Laplace) y supresión de recuentos pequeños.
 *
 * Límites: el estado es el de la ventana de tiempo analizada; una prueba de funcionamiento caduca;
 * con más de MAX_EXACT_UNKNOWN tramos inciertos no se aproxima: se dice.
 */

export const STATUS = Object.freeze({
  PROVEN_UP: 'PROVEN_UP',             // demostrado operativo por un acuse autenticado en la ventana
  LIKELY_DOWN: 'LIKELY_DOWN',         // posterior de caída ≥ umbral declarado
  UNCERTAIN: 'UNCERTAIN',
  AMBIGUOUS_GROUP: 'AMBIGUOUS_GROUP', // indistinguible de otros tramos con estos datos
  NO_DATA: 'NO_DATA',
});
export const MAX_EXACT_UNKNOWN = 18;

function req(v, name, pred) {
  if (!pred(v)) throw new RangeError(`parámetro requerido y válido: ${name}`);
  return v;
}

/**
 * @param {{segments:string[], observations:{path:string[], outcome:'DELIVERED'|'LOST', atMs:number}[],
 *   window:{fromMs:number, toMs:number}, priorDown:number, lossNoise:number, downThreshold:number}} p
 *   priorDown: probabilidad previa de que un tramo esté caído (escenario declarado).
 *   lossNoise: probabilidad de perder un mensaje con TODOS los tramos operativos (declarada o medida).
 */
export function inferOutage(p) {
  const segments = req(p.segments, 'segments', (v) => Array.isArray(v) && v.length > 0);
  const prior = req(p.priorDown, 'priorDown (declarado)', (v) => Number.isFinite(v) && v > 0 && v < 1);
  const eps = req(p.lossNoise, 'lossNoise (declarado o medido)', (v) => Number.isFinite(v) && v >= 0 && v < 1);
  const thr = req(p.downThreshold, 'downThreshold', (v) => Number.isFinite(v) && v > 0 && v < 1);
  const { fromMs, toMs } = req(p.window, 'window', (v) => v && Number.isFinite(v.fromMs) && Number.isFinite(v.toMs) && v.toMs > v.fromMs);
  const known = new Set(segments);
  const obs = (p.observations ?? []).filter((o) => o && o.atMs >= fromMs && o.atMs <= toMs && Array.isArray(o.path) && o.path.length && o.path.every((s) => known.has(s)));

  // T1: pruebas de funcionamiento
  const provenAt = new Map();
  for (const o of obs) if (o.outcome === 'DELIVERED') for (const s of o.path) provenAt.set(s, Math.max(provenAt.get(s) ?? -Infinity, o.atMs));

  // Rutas perdidas reducidas a sus tramos NO demostrados operativos
  const lost = obs.filter((o) => o.outcome === 'LOST').map((o) => [...new Set(o.path.filter((s) => !provenAt.has(s)))]);
  const explainedByNoiseOnly = lost.filter((u) => u.length === 0).length; // pérdidas con todos los tramos probados: ruido
  const lostU = lost.filter((u) => u.length > 0);
  const unknown = [...new Set(lostU.flat())];

  // T3: clases de equivalencia por firma de incidencia
  const sig = new Map();
  for (const s of unknown) {
    const key = lostU.map((u) => (u.includes(s) ? '1' : '0')).join('');
    if (!sig.has(key)) sig.set(key, []);
    sig.get(key).push(s);
  }
  const groupOf = new Map();
  for (const g of sig.values()) for (const s of g) groupOf.set(s, g);

  let posterior = null;
  let note = null;
  if (unknown.length > MAX_EXACT_UNKNOWN) {
    note = `Demasiados tramos inciertos (${unknown.length} > ${MAX_EXACT_UNKNOWN}) para el cálculo exacto: no se aproxima.`;
  } else if (unknown.length) {
    // T2: enumeración exacta de los 2^m estados
    const m = unknown.length, idx = new Map(unknown.map((s, i) => [s, i]));
    const masks = lostU.map((u) => u.reduce((acc, s) => acc | (1 << idx.get(s)), 0));
    let Z = 0; const marg = new Array(m).fill(0);
    for (let st = 0; st < 1 << m; st++) {
      let downCount = 0; for (let i = 0; i < m; i++) if (st & (1 << i)) downCount++;
      let w = prior ** downCount * (1 - prior) ** (m - downCount);
      for (const mk of masks) w *= (st & mk) ? 1 : eps; // pérdida explicada por un tramo caído, o ruido
      Z += w;
      for (let i = 0; i < m; i++) if (st & (1 << i)) marg[i] += w;
    }
    posterior = Object.fromEntries(unknown.map((s, i) => [s, Z > 0 ? marg[i] / Z : null]));
  }

  const result = segments.map((s) => {
    if (provenAt.has(s)) return { segment: s, status: STATUS.PROVEN_UP, provenAtMs: provenAt.get(s) };
    if (!unknown.includes(s)) return { segment: s, status: STATUS.NO_DATA };
    const g = groupOf.get(s);
    const pd = posterior ? posterior[s] : null;
    if (g.length > 1) return { segment: s, status: STATUS.AMBIGUOUS_GROUP, group: [...g].sort(), pDownGroupMember: pd };
    if (pd != null && pd >= thr) return { segment: s, status: STATUS.LIKELY_DOWN, pDown: pd };
    return { segment: s, status: STATUS.UNCERTAIN, pDown: pd };
  });
  return {
    basis: 'INFERENCE_FROM_AUTHENTICATED_ACKS',
    window: { fromMs, toMs },
    assumptions: { priorDown: prior, lossNoise: eps, downThreshold: thr },
    observationsUsed: obs.length,
    lossesExplainedOnlyByNoise: explainedByNoiseOnly,
    segments: result,
    note,
  };
}

/** Generador determinista (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * T4: publicación agregada con privacidad diferencial.
 * Cada dispositivo aporta como mucho `maxPerDevice` observaciones por ventana (sensibilidad), ruido de
 * Laplace de escala maxPerDevice/epsilonDp en cada recuento y supresión si el recuento real < kMin.
 * @param {{counts:{segment:string, delivered:number, lost:number}[], epsilonDp:number, maxPerDevice:number, kMin:number, seed:number}} p
 */
export function publishCounts({ counts, epsilonDp, maxPerDevice, kMin, seed }) {
  req(epsilonDp, 'epsilonDp', (v) => Number.isFinite(v) && v > 0);
  req(maxPerDevice, 'maxPerDevice', (v) => Number.isInteger(v) && v >= 1);
  req(kMin, 'kMin', (v) => Number.isInteger(v) && v >= 1);
  req(seed, 'seed', Number.isInteger);
  const r = rng(seed), b = maxPerDevice / epsilonDp;
  const lap = () => { const u = r() - 0.5; return -b * Math.sign(u) * Math.log(1 - 2 * Math.abs(u)); };
  return {
    basis: 'DIFFERENTIALLY_PRIVATE_AGGREGATE',
    epsilonDp, laplaceScale: b, kMin,
    rows: counts.map((c) => (c.delivered + c.lost < kMin
      ? { segment: c.segment, suppressed: true }
      : { segment: c.segment, delivered: Math.max(0, Math.round(c.delivered + lap())), lost: Math.max(0, Math.round(c.lost + lap())), suppressed: false })),
  };
}
