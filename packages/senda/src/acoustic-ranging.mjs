/**
 * SENDA · Eco acústico de dos vías entre dos móviles con SENDA (método BeepBeep, Peng et al., ACM SenSys 2007).
 *
 * Cada móvil emite un pitido (chirp) y GRABA a la vez: se oye a sí mismo y oye al otro. Con los instantes de llegada
 * medidos EN MUESTRAS de cada grabación (no con relojes del sistema, que tienen retrasos variables):
 *   D = c/2 · [ (tA(B) − tA(A)) − (tB(B) − tB(A)) ] / fs  +  K
 * tX(Y) = muestra en la que el móvil X oye el pitido de Y; K = (dAA + dBB)/2 (altavoz→micrófono de cada móvil).
 * Precisión publicada: 1–2 cm hasta > 10 m en dos modelos de teléfono (autores; sin réplica independiente encontrada).
 *
 * Nada supuesto: la velocidad del sonido depende de la temperatura, c = 331,3 + 0,606·T (m/s, T en °C). Sin temperatura
 * MEDIDA se devuelve un INTERVALO para el rango declarado [tMinC, tMaxC]. K se calibra con distancias conocidas.
 */
export const soundSpeed = (tC) => 331.3 + 0.606 * tC;

/** Chirp lineal f0→f1 de `durS` s a `fs` Hz con ventana de Hann (lo emite el altavoz). */
export function makeChirp({ fs, f0, f1, durS }) {
  const n = Math.round(fs * durS), out = new Float32Array(n), k = (f1 - f0) / durS;
  for (let i = 0; i < n; i++) { const t = i / fs; out[i] = Math.sin(2 * Math.PI * (f0 * t + 0.5 * k * t * t)) * 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1))); }
  return out;
}

/**
 * Detecta el chirp en una grabación con filtro adaptado (correlación cruzada normalizada) e interpolación parabólica
 * del pico (precisión sub-muestra). Devuelve los `k` picos más fuertes separados al menos la duración del chirp.
 */
export function detectChirps(rec, chirp, { k = 2, minScore = 0.3 } = {}) {
  const n = chirp.length, L = rec.length - n; if (L <= 0) return [];
  let ce = 0; for (const v of chirp) ce += v * v;
  const score = new Float32Array(L + 1);
  for (let i = 0; i <= L; i++) {
    let s = 0, e = 0; for (let j = 0; j < n; j++) { const r = rec[i + j]; s += r * chirp[j]; e += r * r; }
    score[i] = e > 0 ? s / Math.sqrt(e * ce) : 0;
  }
  const peaks = [];
  const used = new Uint8Array(L + 1);
  for (let it = 0; it < k; it++) {
    let bi = -1, bv = minScore; for (let i = 1; i < L; i++) if (!used[i] && score[i] > bv && score[i] >= score[i - 1] && score[i] >= score[i + 1]) { bv = score[i]; bi = i; }
    if (bi < 0) break;
    const a = score[bi - 1], b = score[bi], c = score[bi + 1], den = a - 2 * b + c;
    peaks.push({ at: bi + (den !== 0 ? 0.5 * (a - c) / den : 0), score: +b.toFixed(3) });
    for (let i = Math.max(0, bi - n); i <= Math.min(L, bi + n); i++) used[i] = 1;
  }
  return peaks.sort((x, y) => x.at - y.at);
}

/**
 * Distancia por eco de dos vías.
 * @param {{aSelf:number,aOther:number,bSelf:number,bOther:number}} t instantes (muestras) en cada grabación
 * @param {{fs:number, kM?:number|null, tempC?:number|null, tMinC:number, tMaxC:number}} o
 */
export function twoWayDistance(t, o) {
  for (const f of ['aSelf', 'aOther', 'bSelf', 'bOther']) if (!Number.isFinite(t[f])) throw new Error(`twoWayDistance: falta ${f}`);
  if (!(o.fs > 0) || !Number.isFinite(o.tMinC) || !Number.isFinite(o.tMaxC)) throw new Error('twoWayDistance: faltan fs y el rango de temperatura declarado');
  const deltaS = ((t.aOther - t.aSelf) - (t.bSelf - t.bOther)) / o.fs; // tA(B)−tA(A) − (tB(B)−tB(A)): ida y vuelta acústica
  const K = o.kM ?? 0;
  if (Number.isFinite(o.tempC)) { const d = soundSpeed(o.tempC) / 2 * deltaS + K; return { dM: +d.toFixed(3), lo: +d.toFixed(3), hi: +d.toFixed(3), basis: 'TEMPERATURA_MEDIDA', kCalibrated: o.kM != null }; }
  const lo = soundSpeed(o.tMinC) / 2 * deltaS + K, hi = soundSpeed(o.tMaxC) / 2 * deltaS + K;
  return { dM: +((lo + hi) / 2).toFixed(3), lo: +Math.min(lo, hi).toFixed(3), hi: +Math.max(lo, hi).toFixed(3), basis: 'TEMPERATURA_NO_MEDIDA_INTERVALO', kCalibrated: o.kM != null };
}

/** Calibra K (y la velocidad efectiva) con ≥ 2 distancias conocidas: d = a·Δ + K por mínimos cuadrados. */
export function calibrateAcoustic(samples) {
  const ps = samples.filter((p) => p.dKnownM > 0 && Number.isFinite(p.deltaS));
  if (ps.length < 2) return null;
  const mx = ps.reduce((s, p) => s + p.deltaS, 0) / ps.length, my = ps.reduce((s, p) => s + p.dKnownM, 0) / ps.length;
  let sxx = 0, sxy = 0; for (const p of ps) { sxx += (p.deltaS - mx) ** 2; sxy += (p.deltaS - mx) * (p.dKnownM - my); }
  if (sxx <= 0) return null;
  const a = sxy / sxx, K = my - a * mx;
  return { halfSpeed: +a.toFixed(2), soundSpeed: +(2 * a).toFixed(1), kM: +K.toFixed(3), n: ps.length, basis: 'MEDIDO' };
}
