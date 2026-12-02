/**
 * SENDA · Escáner RF 3D: dónde está cada emisor Wi-Fi / Bluetooth, si se mueve y qué es (100 % en el móvil).
 *
 * Física (sin adornos): un móvil mide INTENSIDAD (RSSI), no dirección. La posición se CALCULA midiendo desde varios
 * puntos mientras la persona se mueve (multilateración por mínimos cuadrados con el modelo log-distancia).
 *   RSSI(d) = P1m − 10·n·log10(d)  ·  sombra log-normal σ (dB)  →  intervalo de distancia [d·10^(−σ/10n), d·10^(σ/10n)]
 * Con un solo punto de medida solo hay DISTANCIA (anillo), nunca dirección: se dice («SOLO_DISTANCIA»).
 * Paredes interiores: no se conocen (OSM solo da el contorno); por eso el error es grande y se muestra.
 *
 * Veracidad (CLAUDE.md): NADA supuesto. P1m, n y σ se ESTIMAN de las medidas (junto con la posición) y del entorno
 * ya medido; el paso se calibra con distancia medida; el movimiento se decide con estadística sobre la dispersión medida.
 * El tipo de dispositivo es una inferencia con confianza y motivo.
 * Privacidad: se trabaja con identificadores con sal de sesión (Android nunca entrega MAC ni nombre de red a la web).
 */
/**
 * Cuantil 0,95 de la F de Snedecor con (2, ν) grados de libertad, EXACTO: para p = 2 la cola es 1 − F(x) = (1 + 2x/ν)^(−ν/2),
 * así que x = ν/2 · (α^(−2/ν) − 1) con α = 0,05. Tabla de referencia: ν=1 → 199,5; 3 → 9,55; 10 → 4,10; ∞ → 3,00.
 */
export const f95p2 = (nu) => (nu / 2) * (0.05 ** (-2 / nu) - 1);
const need = (o, keys, fn) => { for (const k of keys) if (typeof o?.[k] !== 'number' || !Number.isFinite(o[k])) throw new Error(`${fn}: falta el parámetro declarado «${k}»`); };

/**
 * Ajuste lineal exacto de RSSI = P1m − 10·n·log10(d) con distancias conocidas (mínimos cuadrados ordinarios).
 * Sirve para calibrar con medidas a distancia conocida y, dentro de `locateJoint`, para cada posición candidata.
 * @param {Array<{d:number, rssi:number, w?:number}>} pairs
 * @returns {{p1m:number, n:number, sigmaDb:number, r2:number, count:number}|null}
 */
export function fitPathLoss(pairs) {
  const ps = pairs.filter((p) => p.d > 0 && Number.isFinite(p.rssi));
  if (ps.length < 2) return null;
  let W = 0, sx = 0, sy = 0; for (const p of ps) { const w = p.w ?? 1, x = -10 * Math.log10(p.d); W += w; sx += w * x; sy += w * p.rssi; }
  const mx = sx / W, my = sy / W; let sxx = 0, sxy = 0, syy = 0;
  for (const p of ps) { const w = p.w ?? 1, x = -10 * Math.log10(p.d) - mx, y = p.rssi - my; sxx += w * x * x; sxy += w * x * y; syy += w * y * y; }
  if (sxx <= 1e-9) return null;                              // todas a la misma distancia: no se puede separar P1m de n
  const n = sxy / sxx, p1m = my - n * mx;
  let sse = 0; for (const p of ps) { const e = p.rssi - (p1m - 10 * n * Math.log10(p.d)); sse += (p.w ?? 1) * e * e; }
  const dof = Math.max(1, ps.length - 2);
  return { p1m, n, sigmaDb: Math.sqrt(sse / W * ps.length / dof), r2: syy > 0 ? 1 - sse / syy : 0, count: ps.length };
}

/** Distancia e intervalo (±1σ) con un modelo CALIBRADO (p1m, n, sigmaDb medidos). */
export function rssiToRange(rssi, model) {
  need(model, ['p1m', 'n', 'sigmaDb'], 'rssiToRange');
  if (!(model.n > 0) || !(model.sigmaDb >= 0)) throw new Error('rssiToRange: n debe ser > 0 y σ ≥ 0 (modelo medido)');
  const d = 10 ** ((model.p1m - rssi) / (10 * model.n)), k = 10 ** (model.sigmaDb / (10 * model.n));
  return { d, lo: d / k, hi: d * k };
}

/** Media por punto de medida (rejilla de 0,5 m): una estación de medida = un punto, aunque haya muchas lecturas. */
export function poolByPlace(obs) {
  const m = new Map();
  for (const o of obs) { const k = `${Math.round(o.x * 2)}:${Math.round(o.y * 2)}`; const v = m.get(k) ?? { x: 0, y: 0, rssi: 0, n: 0, r2: 0 }; v.x += o.x; v.y += o.y; v.rssi += o.rssi; v.r2 += o.rssi * o.rssi; v.n++; m.set(k, v); }
  return [...m.values()].map((v) => ({ x: v.x / v.n, y: v.y / v.n, rssi: v.rssi / v.n, n: v.n, sdDb: v.n > 1 ? Math.sqrt(Math.max(0, v.r2 / v.n - (v.rssi / v.n) ** 2)) : null }));
}

/**
 * Posición del emisor Y modelo de propagación estimados A LA VEZ, solo con medidas (sin parámetros supuestos).
 * Para cada posición candidata, P1m y n salen por regresión exacta (fitPathLoss); se elige la que mejor explica las
 * lecturas. La incertidumbre es la región donde el error cuadrático no empeora más que la dispersión MEDIDA.
 * Opciones del algoritmo (no son física): rejilla de búsqueda y geometría mínima para que el problema esté determinado.
 * Límites físicos de n: espacio libre n = 2; en interiores se publican valores entre ~1,6 (pasillos) y ~6; fuera de
 * [nMin, nMax] la solución se descarta por imposible.
 * @param {Array<{x:number,y:number,rssi:number}>} obs
 * @param {{minPlaces:number, minSpreadM:number, stepM:number, nMin:number, nMax:number, searchM:number}} opts
 */
export function locateJoint(obs, opts) {
  need(opts, ['minPlaces', 'minSpreadM', 'stepM', 'nMin', 'nMax', 'searchM'], 'locateJoint');
  const pts = poolByPlace(obs.filter((o) => Number.isFinite(o.x) && Number.isFinite(o.y) && Number.isFinite(o.rssi)));
  if (!pts.length) return { state: 'SIN_DATOS', places: 0 };
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length, cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const spread = Math.max(0, ...pts.map((p) => Math.hypot(p.x - cx, p.y - cy))) * 2;
  const best = pts.reduce((a, b) => (b.rssi > a.rssi ? b : a));
  if (pts.length < opts.minPlaces || spread < opts.minSpreadM) {
    return { state: 'MIDIENDO', places: pts.length, needPlaces: opts.minPlaces, spreadM: +spread.toFixed(1), needSpreadM: opts.minSpreadM, strongest: { x: best.x, y: best.y, rssi: +best.rssi.toFixed(1) } };
  }
  const cells = []; let top = null;
  for (let x = cx - opts.searchM; x <= cx + opts.searchM; x += opts.stepM) for (let y = cy - opts.searchM; y <= cy + opts.searchM; y += opts.stepM) {
    const f = fitPathLoss(pts.map((p) => ({ d: Math.max(0.3, Math.hypot(x - p.x, y - p.y)), rssi: p.rssi, w: p.n })));
    if (!f || f.n < opts.nMin || f.n > opts.nMax) continue;
    const c = { x, y, ...f }; cells.push(c);
    if (!top || f.sigmaDb < top.sigmaDb) top = c;
  }
  if (!top) return { state: 'SIN_SOLUCION_FISICA', places: pts.length, spreadM: +spread.toFixed(1) };
  // Región de confianza del 95 % para (x, y) (Draper & Smith, regresión no lineal): SSE ≤ SSEmín·(1 + p/ν·F(p,ν;0,95)),
  // p = 2 parámetros de interés, ν = lugares − 4 (x, y, P1m, n). F(2,ν;0,95) EXACTO en forma cerrada (f95p2).
  // (Auditoría 2026-12-01: la aproximación anterior «3 + 12/ν» daba 15 en vez de 199,5 con ν = 1 → región 26× pequeña.)
  const dof = pts.length - 4;
  if (dof < 1) return { state: 'MIDIENDO', places: pts.length, needPlaces: Math.max(5, opts.minPlaces), spreadM: +spread.toFixed(1), needSpreadM: opts.minSpreadM, strongest: { x: best.x, y: best.y, rssi: +best.rssi.toFixed(1) } };
  const lim = top.sigmaDb ** 2 * (1 + 2 / dof * f95p2(dof));
  const ok = cells.filter((c) => c.sigmaDb ** 2 <= lim);
  // Si la región toca el borde de la búsqueda, su tamaño real es MAYOR que lo que se ve: se marca «abierta».
  const clipped = ok.some((c) => Math.abs(c.x - cx) >= opts.searchM - opts.stepM || Math.abs(c.y - cy) >= opts.searchM - opts.stepM);
  const errM = Math.max(opts.stepM, ...ok.map((c) => Math.hypot(c.x - top.x, c.y - top.y)));
  // Forma real de la región: ejes principales (la intensidad fija bien la distancia y peor el ángulo → elipse alargada).
  let sxx = 0, syy = 0, sxy = 0; for (const c of ok) { const dx = c.x - top.x, dy = c.y - top.y; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy), ux = Math.cos(ang), uy = Math.sin(ang);
  let a = opts.stepM, b = opts.stepM; for (const c of ok) { const dx = c.x - top.x, dy = c.y - top.y; a = Math.max(a, Math.abs(dx * ux + dy * uy)); b = Math.max(b, Math.abs(-dx * uy + dy * ux)); }
  let angDeg = ang * 180 / Math.PI; if (b > a) { [a, b] = [b, a]; angDeg += 90; }
  const ellipse = { a: +a.toFixed(1), b: +b.toFixed(1), angleDeg: +(((angDeg % 180) + 180) % 180).toFixed(0), conf: 0.95, clipped }; // ángulo desde el eje x (este)
  const atEdge = Math.abs(top.x - cx) >= opts.searchM - opts.stepM || Math.abs(top.y - cy) >= opts.searchM - opts.stepM;
  return {
    state: atEdge ? 'FUERA_DE_ALCANCE' : 'LOCALIZADO', places: pts.length, spreadM: +spread.toFixed(1),
    x: +top.x.toFixed(1), y: +top.y.toFixed(1), errorM: +errM.toFixed(1), ellipse,
    model: { p1m: +top.p1m.toFixed(1), n: +top.n.toFixed(2), sigmaDb: +top.sigmaDb.toFixed(1), r2: +top.r2.toFixed(2), basis: 'MEDIDO_EN_ESTA_SESION' },
  };
}

/**
 * Perfil de propagación del ENTORNO aprendido de emisores ya localizados (media ponderada por lugares medidos).
 * Solo con este perfil se puede dar distancia a un emisor medido desde un único sitio.
 */
export function learnEnvironment(located) {
  const ok = located.filter((l) => l?.state === 'LOCALIZADO' && l.model && !l.ellipse?.clipped); // región abierta: modelo poco determinado
  if (!ok.length) return null;
  const W = ok.reduce((s, l) => s + l.places, 0);
  const avg = (k) => ok.reduce((s, l) => s + l.model[k] * l.places, 0) / W;
  return { n: +avg('n').toFixed(2), sigmaDb: +avg('sigmaDb').toFixed(1), emitters: ok.length, places: W, basis: 'MEDIDO_EN_ESTA_SESION' };
}

/**
 * ¿Se mueve el emisor? Estadística, no umbrales inventados: con el observador quieto, pendiente del RSSI frente al
 * tiempo con su estadístico t; y dispersión comparada con la medida en reposo para ese mismo emisor (si existe).
 * Solo decide con el observador quieto (si no, la variación es nuestra).
 * @param {Array<{t:number,rssi:number}>} series
 * @param {{observerMovedM:number, stillMaxM:number, restSdDb?:number|null}} ctx
 */
export function motionState(series, ctx) {
  need(ctx, ['observerMovedM', 'stillMaxM'], 'motionState');
  if (ctx.observerMovedM > ctx.stillMaxM) return { state: 'INCIERTO', why: 'te estás moviendo tú' };
  const s = (series ?? []).filter((p) => Number.isFinite(p.rssi) && Number.isFinite(p.t));
  if (s.length < 5) return { state: 'INCIERTO', why: `pocas lecturas (${s.length}/5)` };
  const mt = s.reduce((a, p) => a + p.t, 0) / s.length, mr = s.reduce((a, p) => a + p.rssi, 0) / s.length;
  let sxy = 0, sxx = 0, sr = 0; for (const p of s) { sxy += (p.t - mt) * (p.rssi - mr); sxx += (p.t - mt) ** 2; sr += (p.rssi - mr) ** 2; }
  const slope = sxx > 0 ? sxy / sxx : 0, sd = Math.sqrt(sr / (s.length - 1));
  let res = 0; for (const p of s) { const e = p.rssi - (mr + slope * (p.t - mt)); res += e * e; }
  const se = sxx > 0 ? Math.sqrt(res / Math.max(1, s.length - 2) / sxx) : Infinity, tStat = se > 0 ? slope / se : 0;
  const out = { slopeDbPerS: +(slope * 1000).toFixed(2), tStat: +tStat.toFixed(1), sdDb: +sd.toFixed(1), n: s.length };
  // |t| > 3 ≈ p < 0,01 con n ≥ 5: tendencia real, no ruido.
  if (Math.abs(tStat) > 3) return { state: 'SE_MUEVE', why: slope > 0 ? 'se acerca' : 'se aleja', ...out };
  // Dispersión > 2× la medida en reposo (F de varianzas ≈ 4): cambia de sitio aunque no haya tendencia.
  if (ctx.restSdDb != null && sd > 2 * ctx.restSdDb) return { state: 'SE_MUEVE', why: 'señal mucho más inestable que en reposo', ...out };
  return { state: 'QUIETO', why: ctx.restSdDb != null ? 'estable respecto a su reposo medido' : 'sin tendencia significativa', ...out };
}

/**
 * Largo de paso calibrado: distancia medida (GPS bueno o cinta) / pasos contados.
 * `distanceSdM` (opcional): incertidumbre de la distancia (p. ej. √(acc₀² + acc₁²) con GPS). Sin ella, sdM = null
 * («no medida»), nunca 0. El mínimo de 5 pasos es una regla de la app (contar 1–2 pasos no promedia nada).
 */
export function calibrateStep({ distanceM, steps, distanceSdM = null }) {
  if (!(distanceM > 0) || !(steps >= 5)) return null;
  const sdM = Number.isFinite(distanceSdM) && distanceSdM >= 0 ? +(distanceSdM / steps).toFixed(3) : null;
  return { stepM: +(distanceM / steps).toFixed(3), sdM, relErr: sdM != null ? +(distanceSdM / distanceM).toFixed(3) : null, steps, distanceM: +distanceM.toFixed(2), basis: distanceSdM != null ? 'MEDIDO_GPS' : 'MEDIDO_A_MANO' };
}

/**
 * Guía «frío/caliente» entre dos estaciones de medida del mismo emisor (A → B).
 * El umbral es el ruido MEDIDO en reposo de ese emisor; sin él no se decide (antes se suponían 3 dB sin fuente).
 */
export function warmer(prevRssi, nowRssi, restSdDb) {
  const d = nowRssi - prevRssi;
  if (!(restSdDb > 0)) return { trend: 'SIN_RUIDO_MEDIDO', deltaDb: +d.toFixed(1) };
  if (Math.abs(d) <= restSdDb) return { trend: 'IGUAL', deltaDb: +d.toFixed(1) };
  return { trend: d > 0 ? 'MAS_CERCA' : 'MAS_LEJOS', deltaDb: +d.toFixed(1), noiseDb: restSdDb };
}

// Identificadores de compañía del Bluetooth SIG (Assigned Numbers, documento público).
const COMPANY = { 6: 'Microsoft', 76: 'Apple', 117: 'Samsung', 224: 'Google', 135: 'Garmin', 301: 'Sony', 158: 'Bose', 911: 'Xiaomi', 637: 'Huawei' };
// Tipos de mensaje Apple Continuity (primer byte de los datos del fabricante; investigación pública, p. ej. furiousMAC).
const APPLE_TYPE = { 0x12: ['LOCALIZADOR', 'Red Buscar (AirTag u objeto con Buscar)'], 0x07: ['AURICULARES', 'AirPods / Beats (emparejamiento)'], 0x10: ['MOVIL', 'iPhone, iPad o Mac (Nearby Info)'], 0x0c: ['MOVIL', 'Handoff (iPhone/iPad/Mac)'], 0x09: ['TV', 'AirPlay (Apple TV o altavoz)'], 0x02: ['BALIZA', 'iBeacon'] };
// Servicios de 16 bits conocidos.
const SERVICE = { 'fe2c': ['DISPOSITIVO_ANDROID', 'Google Fast Pair'], 'fd6f': ['MOVIL', 'Notificación de exposición'], 'feaa': ['BALIZA', 'Eddystone'], 'feed': ['LOCALIZADOR', 'Tile'], 'feec': ['LOCALIZADOR', 'Tile'], 'fd5a': ['LOCALIZADOR', 'Samsung SmartTag'] };

/**
 * Qué es el emisor (inferencia con confianza y motivo; nunca identidad de la persona).
 * @param {{kind:'wifi'|'ble', company?:number, appleType?:number, services?:string[], band?:string, open?:boolean, hotspot?:boolean, senda?:boolean, connectable?:boolean}} d
 */
export function classifyDevice(d) {
  const why = [];
  if (d.senda) return { type: 'SENDA', maker: null, confidence: 'ALTA', why: ['anuncia el servicio de SENDA'] };
  if (d.kind === 'wifi') {
    if (d.hotspot) return { type: 'MOVIL_HOTSPOT', maker: null, confidence: 'MEDIA', why: ['red con nombre típico de móvil compartiendo datos (el nombre no sale del móvil)'] };
    why.push(`Wi-Fi ${d.band ?? '?'} GHz`, d.open ? 'red abierta' : 'red con contraseña');
    return { type: 'ROUTER', maker: null, confidence: 'MEDIA', why };
  }
  const maker = COMPANY[d.company] ?? null;
  if (maker) why.push(`fabricante Bluetooth: ${maker}`);
  if (d.company === 76 && APPLE_TYPE[d.appleType]) { const [t, w] = APPLE_TYPE[d.appleType]; return { type: t, maker, confidence: 'MEDIA', why: [...why, w] }; }
  for (const u of d.services ?? []) { const s = SERVICE[String(u).toLowerCase()]; if (s) return { type: s[0], maker, confidence: 'MEDIA', why: [...why, s[1]] }; }
  if (d.company === 6) return { type: 'PORTATIL', maker, confidence: 'BAJA', why: [...why, 'Microsoft Swift Pair u ordenador Windows'] };
  if (maker) return { type: 'DESCONOCIDO', maker, confidence: 'BAJA', why };
  return { type: 'DESCONOCIDO', maker: null, confidence: 'BAJA', why: [d.connectable ? 'admite conexión' : 'solo anuncia'] };
}

/**
 * Paso a paso del observador (dead reckoning): cada paso detectado avanza `stepM` CALIBRADO en el rumbo.
 * @returns {{x:number,y:number}}
 */
export function stepForward(pos, headingDeg, stepM) {
  if (!(stepM > 0)) throw new Error('stepForward: falta stepM declarado');
  const r = headingDeg * Math.PI / 180;
  return { x: pos.x + Math.sin(r) * stepM, y: pos.y + Math.cos(r) * stepM };
}

/** Rumbo (0 = norte) y distancia desde el observador hasta un punto local. */
export function bearingTo(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  return { distM: Math.hypot(dx, dy), bearingDeg: (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360 };
}

/**
 * Posición con DISTANCIAS MEDIDAS (Wi-Fi RTT 802.11mc / UWB / eco acústico), no con intensidad: mínimos cuadrados
 * ponderados por 1/σ² de cada medida; región del 95 % por χ² con 2 grados de libertad (Δχ² ≤ 5,99).
 * @param {Array<{x:number,y:number,dM:number,sdM:number}>} obs
 * @param {{minPlaces:number, minSpreadM:number, stepM:number, searchM:number}} opts
 */
export function locateByRanges(obs, opts) {
  need(opts, ['minPlaces', 'minSpreadM', 'stepM', 'searchM'], 'locateByRanges');
  const pts = obs.filter((o) => Number.isFinite(o.x) && Number.isFinite(o.y) && o.dM >= 0 && o.sdM > 0);
  if (!pts.length) return { state: 'SIN_DATOS', places: 0 };
  const places = new Set(pts.map((p) => `${Math.round(p.x * 2)}:${Math.round(p.y * 2)}`)).size;
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length, cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const spread = Math.max(0, ...pts.map((p) => Math.hypot(p.x - cx, p.y - cy))) * 2;
  const near = pts.reduce((a, b) => (b.dM < a.dM ? b : a));
  if (places < opts.minPlaces || spread < opts.minSpreadM) return { state: 'SOLO_DISTANCIA', places, spreadM: +spread.toFixed(1), from: { x: near.x, y: near.y }, dM: near.dM, sdM: near.sdM, basis: 'DISTANCIA_MEDIDA' };
  const chi = (x, y) => pts.reduce((s, p) => s + ((Math.hypot(x - p.x, y - p.y) - p.dM) / p.sdM) ** 2, 0);
  let best = null; const cells = [];
  for (let x = cx - opts.searchM; x <= cx + opts.searchM; x += opts.stepM) for (let y = cy - opts.searchM; y <= cy + opts.searchM; y += opts.stepM) { const c = chi(x, y); cells.push([x, y, c]); if (!best || c < best[2]) best = [x, y, c]; }
  const ok = cells.filter((c) => c[2] <= best[2] + 5.99);
  const errM = Math.max(opts.stepM, ...ok.map((c) => Math.hypot(c[0] - best[0], c[1] - best[1])));
  const dof = Math.max(1, pts.length - 2);
  const edge = (x, y) => Math.abs(x - cx) >= opts.searchM - opts.stepM || Math.abs(y - cy) >= opts.searchM - opts.stepM;
  const clipped = ok.some((c) => edge(c[0], c[1]));
  return { state: edge(best[0], best[1]) ? 'FUERA_DE_ALCANCE' : 'LOCALIZADO', places, spreadM: +spread.toFixed(1), x: +best[0].toFixed(2), y: +best[1].toFixed(2), errorM: +errM.toFixed(2), ellipse: { a: +errM.toFixed(2), b: +errM.toFixed(2), angleDeg: 0, conf: 0.95, clipped }, chi2PerDof: +(best[2] / dof).toFixed(2), basis: 'DISTANCIA_MEDIDA' };
}
