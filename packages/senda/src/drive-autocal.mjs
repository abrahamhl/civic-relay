/**
 * SENDA Drive · autocalibración por uso propio (100 % en el móvil, sin red).
 *
 * Cada viaje grabado en la caja negra (`senda-blackbox/v1`) enseña a la app cómo son TU coche, TU móvil y TUS rutas:
 *  - Ruido de cabina por tramo de velocidad (dBFS del micro): base para detectar sonidos anómalos (claxon, golpe, sirena)
 *    como «X dB por encima de lo normal a esta velocidad», sin modelo entrenado ajeno.
 *  - Suelo de vibración del IMU parado y en marcha: escala el detector de choque a este soporte y este coche.
 *  - Precisión GPS por celda de ~500 m: dónde el GPS de este móvil falla (túneles, cañones urbanos).
 *  - Latencia del detector de objetos en este móvil: cadencia de IA sostenible.
 *
 * Veracidad (CLAUDE.md): todo es MEDIDO en tus viajes y lleva n. Con n por debajo del mínimo que declara quien llama,
 * el perfil dice «sin datos suficientes» (null) en vez de inventar. Los umbrales de uso (margen en dB, n mínimo)
 * no tienen valor por defecto: los aporta quien llama y se devuelven con la decisión.
 * Agregación con estadística en línea (Welford) + histograma fijo para percentiles: el perfil no guarda tu recorrido,
 * solo contadores por tramo y por celda redondeada (privacidad: no se puede reconstruir el trayecto en orden).
 */
export const AUTOCAL_SCHEMA = 'senda-drive-autocal/1';
const SPEED_BIN_KMH = 10;           // tramos de velocidad (diseño del perfil, no un dato)
const DB_LO = -100, DB_HI = 0;      // rango del histograma de dBFS (1 dB por casilla)
const CELL_DEG = 0.005;             // ≈ 550 m en latitud: celda de precisión GPS (privacidad: no hay orden temporal)

const emptyStat = () => ({ n: 0, mean: 0, m2: 0 });
function push(s, x) { s.n++; const d = x - s.mean; s.mean += d / s.n; s.m2 += d * (x - s.mean); }
const sd = (s) => (s.n > 1 ? Math.sqrt(s.m2 / (s.n - 1)) : null);
function histPush(h, x) { const i = Math.max(0, Math.min(DB_HI - DB_LO, Math.round(x - DB_LO))); h[i] = (h[i] ?? 0) + 1; }
function histPct(h, q) {
  const tot = h.reduce((a, b) => a + (b ?? 0), 0); if (!tot) return null;
  let acc = 0; for (let i = 0; i < h.length; i++) { acc += h[i] ?? 0; if (acc >= q * tot) return i + DB_LO; }
  return DB_HI;
}

export function emptyProfile() {
  return { schema: AUTOCAL_SCHEMA, trips: 0, seconds: 0, audio: {}, imu: { still: emptyStat(), moving: emptyStat() }, gps: {}, det: emptyStat(), updatedIso: null };
}

/**
 * Perfil guardado → perfil válido. Un perfil de otro esquema o dañado (localStorage) no debe romper la interfaz ni
 * mezclarse: se empieza de cero (auditoría 2026-12-01: `describeProfile` lanzaba con un perfil incompleto).
 */
export function normalizeProfile(p) {
  if (!p || p.schema !== AUTOCAL_SCHEMA || typeof p.audio !== 'object' || !p.imu?.still || !p.imu?.moving || !p.det || typeof p.gps !== 'object') return emptyProfile();
  return p;
}

/** Pasa las filas de un viaje al perfil (devuelve un perfil nuevo; no muta el anterior). */
export function learnTrip(profile, rows, { nowIso = new Date().toISOString() } = {}) {
  const p = structuredClone(normalizeProfile(profile));
  if (!Array.isArray(rows) || rows.length < 2) return p;
  let v = null, tEnd = 0;
  for (const r of rows) {
    if (typeof r.t === 'number') tEnd = Math.max(tEnd, r.t);
    if (r.k === 'gps') {
      if (typeof r.v === 'number' && Number.isFinite(r.v) && r.v >= 0) v = r.v; // velocidad negativa = «no disponible» en algunos GPS
      if (r.lat != null && r.lon != null && typeof r.acc === 'number') {
        const key = `${Math.round(r.lat / CELL_DEG)}:${Math.round(r.lon / CELL_DEG)}`;
        push(p.gps[key] ??= emptyStat(), r.acc);
      }
    } else if (r.k === 'audio' && typeof r.dbfs === 'number' && r.dbfs > DB_LO && v != null) {
      const bin = String(Math.floor((v * 3.6) / SPEED_BIN_KMH) * SPEED_BIN_KMH);
      const a = (p.audio[bin] ??= { ...emptyStat(), hist: [] }); push(a, r.dbfs); histPush(a.hist, r.dbfs);
    } else if (r.k === 'imu' && typeof r.a === 'number' && v != null) {
      push(v < 0.5 ? p.imu.still : p.imu.moving, r.a);
    } else if (r.k === 'det' && typeof r.ms === 'number') {
      push(p.det, r.ms);
    }
  }
  p.trips++; p.seconds += Math.round(tEnd / 1000); p.updatedIso = nowIso;
  return p;
}

/**
 * Resumen legible del perfil; `minN` (obligatorio) decide desde cuántas muestras un tramo cuenta.
 * `poorAccM` (opcional) es el corte de presentación «GPS pobre»; sin él, `poorCells` = null (antes 20 m fijos sin fuente).
 * `progress` dice cuánto falta en el tramo de velocidad con más muestras (guía para quien no es técnico).
 */
export function describeProfile(p, { minN, poorAccM = null } = {}) {
  if (!(minN > 0)) throw new Error('describeProfile: falta minN declarado');
  p = normalizeProfile(p);
  const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
  const audio = Object.entries(p.audio).sort((a, b) => +a[0] - +b[0]).map(([k, a]) => ({
    kmh: `${k}–${+k + SPEED_BIN_KMH}`, n: a.n, enough: a.n >= minN,
    p50: a.n >= minN ? histPct(a.hist, 0.5) : null, p95: a.n >= minN ? histPct(a.hist, 0.95) : null,
  }));
  const cells = Object.values(p.gps).filter((s) => s.n >= minN);
  const badCells = poorAccM > 0 ? cells.filter((s) => s.mean > poorAccM).length : null;
  const top = audio.reduce((a, b) => (!a || b.n > a.n ? b : a), null);
  return {
    basis: 'MEDIDO_EN_TUS_VIAJES', trips: p.trips, minutes: r1(p.seconds / 60), minN,
    cabinNoise: audio,
    progress: { audioBinsReady: audio.filter((b) => b.enough).length, bestBin: top ? top.kmh : null, bestBinN: top ? top.n : 0, needN: minN, missingN: top ? Math.max(0, minN - top.n) : minN },
    imu: { stillMean: p.imu.still.n >= minN ? r1(p.imu.still.mean) : null, stillSd: p.imu.still.n >= minN ? r1(sd(p.imu.still)) : null, movingSd: p.imu.moving.n >= minN ? r1(sd(p.imu.moving)) : null, n: p.imu.still.n + p.imu.moving.n },
    gps: { cells: cells.length, poorCells: badCells, poorAccM },
    detector: { n: p.det.n, msMean: p.det.n >= minN ? r1(p.det.mean) : null, msSd: p.det.n >= minN ? r1(sd(p.det)) : null },
  };
}

/**
 * ¿Este segundo de audio es anómalo para TU coche a esta velocidad?
 * @returns {{state:'ANOMALO'|'NORMAL'|'SIN_DATOS', excessDb:number|null, refP95:number|null, n:number, marginDb:number}}
 */
export function audioAnomaly(p, { dbfs, speedMs }, { marginDb, minN } = {}) {
  if (!(marginDb >= 0) || !(minN > 0)) throw new Error('audioAnomaly: faltan marginDb y minN declarados');
  if (typeof dbfs !== 'number' || typeof speedMs !== 'number') return { state: 'SIN_DATOS', excessDb: null, refP95: null, n: 0, marginDb };
  if (!Number.isFinite(dbfs) || !Number.isFinite(speedMs) || speedMs < 0) return { state: 'SIN_DATOS', excessDb: null, refP95: null, n: 0, marginDb };
  const bin = String(Math.floor((speedMs * 3.6) / SPEED_BIN_KMH) * SPEED_BIN_KMH), a = normalizeProfile(p).audio[bin];
  if (!a || a.n < minN) return { state: 'SIN_DATOS', excessDb: null, refP95: null, n: a?.n ?? 0, marginDb };
  const ref = histPct(a.hist, 0.95), ex = Math.round((dbfs - ref) * 10) / 10;
  return { state: ex > marginDb ? 'ANOMALO' : 'NORMAL', excessDb: ex, refP95: ref, n: a.n, marginDb };
}

/** Cadencia de IA sostenible en este móvil: la que deja `budgetFrac` del tiempo al detector (declarado por quien llama). */
export function sustainableAiHz(p, { budgetFrac, minN } = {}) {
  if (!(budgetFrac > 0 && budgetFrac <= 1) || !(minN > 0)) throw new Error('sustainableAiHz: faltan budgetFrac y minN declarados');
  p = normalizeProfile(p);
  if (p.det.n < minN || !(p.det.mean > 0)) return null;
  return Math.round((budgetFrac * 1000) / (p.det.mean + (sd(p.det) ?? 0)) * 10) / 10;
}
