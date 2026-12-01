/**
 * SENDA vs Waze · comparación de avisos en un mismo viaje (caja negra `senda-blackbox/v1`).
 *
 * Cómo se obtiene el dato: el conductor lleva Waze en OTRO móvil y, cuando Waze avisa, toca «Waze avisó: X»
 * en SENDA (fila `waze`). SENDA registra lo que anunció (`say`) y sus avisos de corredor (`corridor`).
 * Aquí se emparejan por tipo, tiempo y distancia.
 *
 * Veracidad (CLAUDE.md):
 *  - No hay API de Waze: el lado Waze es una ANOTACIÓN MANUAL con el retraso de reacción del conductor.
 *    Por eso «quién avisó antes» solo se da si la diferencia supera el margen de reacción declarado.
 *  - La ventana de tiempo, el radio y el margen NO tienen valor por defecto: los aporta quien llama y se
 *    copian en la salida como parámetros declarados (no calibrados).
 *  - El resultado describe ESTE archivo (n pequeño); no es una tasa de acierto general de ninguna app.
 */
import { haversineM } from './route-planner.mjs';

export const COMPARE_SCHEMA = 'senda-vs-waze/1';

/** Tipos que el conductor puede anotar al ver un aviso de Waze. */
export const WAZE_TYPES = Object.freeze({
  POLICIA: { es: 'Policía / control', re: /polic|control|guardia/i },
  ACCIDENTE: { es: 'Accidente', re: /accident|choque|colisi|siniestr/i },
  OBRAS: { es: 'Obras', re: /obra|trabajos/i },
  ATASCO: { es: 'Atasco / retención', re: /atasco|retenci|cola|congest|tr[aá]fico lento/i },
  RADAR: { es: 'Radar', re: /radar|cinem[oó]metro|tramo|velocidad m[aá]xima/i },
  PELIGRO: { es: 'Peligro en la vía', re: /peligro|objeto|calzada|parado|animal|niebla|hielo|nieve|agua|bache/i },
  CIERRE: { es: 'Corte / cierre', re: /cort|cerrad|cierre/i },
});

function need(v, name) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw new Error(`compareWithWaze: falta el parámetro declarado «${name}» (número ≥ 0)`);
  return v;
}

/** Posición GPS más cercana en el tiempo (sin interpolar). null si no hay GPS a menos de `maxGapMs`. */
export function posAt(gps, t, maxGapMs = 5000) {
  let best = null, bd = Infinity;
  for (const g of gps) { if (g.lat == null || g.lon == null) continue; const d = Math.abs(g.t - t); if (d < bd) { bd = d; best = g; } }
  return best && bd <= maxGapMs ? [best.lon, best.lat] : null;
}

/** Tipo de un aviso de SENDA a partir de su texto/etiqueta; null si no encaja con ningún tipo de Waze. */
export function classifySenda(text) {
  if (!text) return null;
  for (const [k, v] of Object.entries(WAZE_TYPES)) if (v.re.test(text)) return k;
  return null;
}

/**
 * @param {Array<object>} rows filas de la caja negra (las de `createBlackbox().rows`)
 * @param {{windowS:number, radiusM:number, reactionS:number}} params declarados por quien llama
 */
export function compareWithWaze(rows, { windowS, radiusM, reactionS } = {}) {
  need(windowS, 'windowS'); need(radiusM, 'radiusM'); need(reactionS, 'reactionS');
  const gps = rows.filter((r) => r.k === 'gps');
  const waze = rows.filter((r) => r.k === 'waze' && WAZE_TYPES[r.type]);
  const senda = rows
    .filter((r) => (r.k === 'say' && !r.ui) || r.k === 'corridor') // ui: confirmaciones de la propia app («Anotado…»), no son avisos
    .map((r) => ({ t: r.t, text: r.k === 'say' ? r.text : `${r.label ?? ''} ${r.src ?? ''}`, src: r.k }))
    .map((s) => ({ ...s, type: classifySenda(s.text), pos: posAt(gps, s.t) }))
    .filter((s) => s.type);

  const used = new Set();
  const pairs = waze.map((w) => {
    const wp = w.lat != null && w.lon != null ? [w.lon, w.lat] : posAt(gps, w.t);
    let best = null;
    senda.forEach((s, i) => {
      if (used.has(i) || s.type !== w.type) return;
      const dt = (s.t - w.t) / 1000;
      if (Math.abs(dt) > windowS) return;
      const dM = wp && s.pos ? haversineM(wp, s.pos) : null;
      if (dM != null && dM > radiusM) return;
      if (!best || Math.abs(dt) < Math.abs(best.dt)) best = { i, dt, dM };
    });
    if (!best) return { atS: +(w.t / 1000).toFixed(1), type: w.type, result: 'SOLO_WAZE', sendaText: null, dtS: null, distM: null };
    used.add(best.i);
    const s = senda[best.i];
    const who = best.dt < -reactionS ? 'SENDA_ANTES' : best.dt > reactionS ? 'WAZE_ANTES' : 'EMPATE_DENTRO_DEL_MARGEN';
    return { atS: +(w.t / 1000).toFixed(1), type: w.type, result: 'AMBOS', who, dtS: +best.dt.toFixed(1), distM: best.dM != null ? Math.round(best.dM) : null, sendaText: s.text.trim() };
  });
  const sendaOnly = senda.filter((_, i) => !used.has(i)).map((s) => ({ atS: +(s.t / 1000).toFixed(1), type: s.type, result: 'SOLO_SENDA', sendaText: s.text.trim() }));

  const count = (f) => pairs.filter(f).length;
  return {
    schema: COMPARE_SCHEMA,
    basis: 'ANOTACION_MANUAL_DEL_CONDUCTOR_VS_REGISTRO_SENDA',
    params: { windowS, radiusM, reactionS, note: 'parámetros declarados por la app, no calibrados' },
    totals: {
      wazeMarks: waze.length,
      both: count((p) => p.result === 'AMBOS'),
      onlyWaze: count((p) => p.result === 'SOLO_WAZE'),
      onlySenda: sendaOnly.length,
      sendaFirst: count((p) => p.who === 'SENDA_ANTES'),
      wazeFirst: count((p) => p.who === 'WAZE_ANTES'),
      tie: count((p) => p.who === 'EMPATE_DENTRO_DEL_MARGEN'),
    },
    pairs,
    sendaOnly,
    limits: [
      'El lado Waze es una anotación manual: incluye el tiempo que tardas en tocar el botón.',
      'Solo se comparan avisos de SENDA cuyo texto encaja con un tipo de Waze; el resto no cuenta.',
      'Un solo viaje no permite afirmar qué app avisa mejor: hacen falta muchos viajes y revisión con el vídeo.',
    ],
  };
}
