// @ts-check
/**
 * SENDA · Reloj de testigos: saber qué hora es sin red, aunque algunos mientan.
 *
 * Bloqueo real: sin NTP ni red celular, la hora del móvil deriva o se reinicia. Todo lo que depende de
 * ella se rompe: la caducidad de las alertas, las citas secretas y el orden de los mensajes.
 *
 * Reinterpretación: cada móvil que te cruzas es un testigo de la hora. Su afirmación firmada llega con
 * una incertidumbre conocida (desfase propio declarado + deriva × tiempo desde que la oíste). Con n
 * intervalos y como mucho f testigos mentirosos, se toma la región cubierta por al menos n − f
 * intervalos: el algoritmo de Marzullo (1984), aquí aplicado a encuentros de móvil a móvil.
 *
 * Garantía (tests/witness-clock.test.mjs, contra un oráculo por barrido de puntos):
 *  W1 Si como mucho f intervalos son falsos y la hora real está en todos los honestos, la hora real
 *     está en el intervalo devuelto.
 *  W2 Si no hay región cubierta por n − f intervalos, se devuelve NO_QUORUM (no se inventa una hora).
 * Se usa como suelo y techo del reloj de offline-alert.mjs (G5) y para estrechar la guarda de las citas.
 */

function req(v, name, pred) {
  if (!pred(v)) throw new RangeError(`parámetro requerido y válido: ${name}`);
  return v;
}

/**
 * Intervalo de un testigo a partir de su afirmación (la firma la verifica quien llama).
 * @param {{claimedMs:number, heardAtLocalMs:number, nowLocalMs:number, skewMs:number, driftPpm:number}} c
 */
export function witnessInterval({ claimedMs, heardAtLocalMs, nowLocalMs, skewMs, driftPpm }) {
  req(skewMs, 'skewMs (declarado)', (v) => Number.isFinite(v) && v >= 0);
  req(driftPpm, 'driftPpm (declarado)', (v) => Number.isFinite(v) && v >= 0);
  const elapsed = nowLocalMs - heardAtLocalMs;
  if (!(elapsed >= 0)) throw new RangeError('el instante local de escucha no puede ser futuro');
  const center = claimedMs + elapsed, u = skewMs + driftPpm * 1e-6 * elapsed;
  return { lo: center - u, hi: center + u };
}

/**
 * Marzullo: región de máxima cobertura con al menos n − f intervalos.
 * @param {{lo:number, hi:number}[]} intervals
 * @param {number} f  máximo de testigos que pueden mentir
 */
export function marzullo(intervals, f) {
  req(f, 'f', (v) => Number.isInteger(v) && v >= 0);
  const n = intervals.length;
  if (n === 0 || n - f < 1) return { status: 'NO_QUORUM', n, f };
  const ev = [];
  for (const { lo, hi } of intervals) { if (!(hi >= lo)) throw new RangeError('intervalo inválido'); ev.push([lo, -1], [hi, +1]); }
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]); // a igual instante, primero las entradas (intervalos cerrados)
  let cnt = 0, best = 0, lo = null, hi = null;
  for (let i = 0; i < ev.length; i++) {
    cnt -= ev[i][1];
    if (cnt > best) { best = cnt; lo = ev[i][0]; hi = ev[i + 1][0]; }
  }
  if (best < n - f) return { status: 'NO_QUORUM', n, f, maxAgreement: best };
  // Con varias regiones de igual cobertura, la unión conservadora: [primera, última] con cobertura ≥ n − f.
  cnt = 0; let first = null, last = null;
  for (let i = 0; i < ev.length; i++) {
    cnt -= ev[i][1];
    if (cnt >= n - f) { if (first === null) first = ev[i][0]; last = ev[i + 1][0]; }
  }
  return { status: 'OK', lo: first, hi: last, agreement: best, n, f, bestRegion: { lo, hi } };
}
