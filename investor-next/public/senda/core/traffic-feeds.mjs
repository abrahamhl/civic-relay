/**
 * SENDA · conectores de incidencias de tráfico de terceros → misma forma que `parseDatex2` (lo que ya entiende
 * el corredor, los marcadores y el aviso hablado), y fusión sin duplicados entre fuentes.
 *
 * Fuentes legítimas (documentación oficial de cada proveedor; ver docs/research/FUENTES_TRAFICO_Y_AFLUENCIA_2026-12.md):
 *  - TomTom Traffic API · Incident Details v5 (clave propia del usuario; cuota gratuita según su panel).
 *  - HERE Traffic API v7 · /incidents (clave propia).
 *  - Waze for Cities · Data Feed JSON (URL por polígono que da el Partner Hub a un organismo socio; actualiza cada 2 min).
 *
 * Veracidad: los formatos siguen la documentación pública de cada proveedor. Las pruebas usan cargas de ejemplo
 * con esa estructura (marcadas como tales); falta probar con respuestas reales de cada servicio (requiere clave).
 * Nada se inventa: un campo ausente queda en null.
 */
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : (typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : null));
const okLat = (v) => v != null && v >= -90 && v <= 90, okLon = (v) => v != null && v >= -180 && v <= 180;
const mid = (pts) => (pts.length ? pts[Math.floor(pts.length / 2)] : null);

function base(feed, id) {
  return { id: `${feed}:${id}`, feed, type: null, cause: null, detail: null, road: null, comment: null, lat: null, lon: null, line: [], start: null, end: null, status: 'active', v16: false, subtypes: {}, issues: [] };
}

// TomTom iconCategory → causa DATEX II equivalente (para reutilizar fromDatex/report-style).
const TT = { 1: 'accident', 2: 'poorEnvironment', 3: 'obstruction', 4: 'poorEnvironment', 5: 'poorEnvironment', 6: 'abnormalTraffic', 7: 'roadOrCarriagewayOrLaneManagement', 8: 'roadOrCarriagewayOrLaneManagement', 9: 'roadMaintenance', 10: 'poorEnvironment', 11: 'poorEnvironment', 14: 'vehicleObstruction' };
export function parseTomTom(json) {
  const out = [];
  for (const f of json?.incidents ?? []) {
    const p = f?.properties ?? {}, g = f?.geometry ?? {};
    const pts = g.type === 'Point' ? [g.coordinates] : g.type === 'LineString' ? g.coordinates ?? [] : [];
    const line = pts.map((c) => ({ lon: num(c?.[0]), lat: num(c?.[1]) })).filter((q) => okLat(q.lat) && okLon(q.lon));
    const r = base('TOMTOM', p.id ?? `${line[0]?.lat},${line[0]?.lon}`);
    r.cause = TT[p.iconCategory] ?? null; r.type = r.cause === 'abnormalTraffic' ? 'AbnormalTraffic' : 'TomTomIncident';
    r.detail = p.events?.[0]?.description ?? null; r.road = p.roadNumbers?.[0] ?? null; r.comment = [p.from, p.to].filter(Boolean).join(' → ') || null;
    r.line = line; const m = line[0]; r.lat = m?.lat ?? null; r.lon = m?.lon ?? null; r.start = p.startTime ?? null; r.end = p.endTime ?? null;
    r.subtypes = { magnitudeOfDelay: p.magnitudeOfDelay != null ? [String(p.magnitudeOfDelay)] : [] };
    if (r.lat == null) r.issues.push('SIN_COORDENADAS');
    out.push(r);
  }
  return out;
}

const HERE_T = { accident: 'accident', construction: 'roadMaintenance', congestion: 'abnormalTraffic', disabledVehicle: 'vehicleObstruction', roadHazard: 'obstruction', laneRestriction: 'roadOrCarriagewayOrLaneManagement', roadClosure: 'roadOrCarriagewayOrLaneManagement', weather: 'poorEnvironment', massTransit: null, plannedEvent: null, other: null };
export function parseHere(json) {
  const out = [];
  for (const it of json?.results ?? []) {
    const d = it?.incidentDetails ?? {}, links = it?.location?.shape?.links ?? [];
    const line = links.flatMap((l) => l?.points ?? []).map((q) => ({ lat: num(q?.lat), lon: num(q?.lng) })).filter((q) => okLat(q.lat) && okLon(q.lon));
    const r = base('HERE', d.id ?? `${line[0]?.lat},${line[0]?.lon}`);
    r.cause = HERE_T[d.type] ?? null; r.type = r.cause === 'abnormalTraffic' ? 'AbnormalTraffic' : 'HereIncident';
    r.detail = d.description?.value ?? d.summary?.value ?? null; r.road = it?.location?.description?.value ?? null;
    r.line = line; r.lat = line[0]?.lat ?? null; r.lon = line[0]?.lon ?? null; r.start = d.startTime ?? null; r.end = d.endTime ?? null;
    r.subtypes = { criticality: d.criticality ? [d.criticality] : [] };
    if (r.lat == null) r.issues.push('SIN_COORDENADAS');
    out.push(r);
  }
  return out;
}

const WAZE_T = { ACCIDENT: 'accident', HAZARD: 'obstruction', WEATHERHAZARD: 'obstruction', ROAD_CLOSED: 'roadOrCarriagewayOrLaneManagement', JAM: 'abnormalTraffic', CONSTRUCTION: 'roadMaintenance', POLICE: null };
export function parseWazeFeed(json) {
  const out = [];
  for (const a of json?.alerts ?? []) {
    const lat = num(a?.location?.y), lon = num(a?.location?.x);
    const r = base('WAZE', a.uuid ?? `${lat},${lon}`);
    const stopped = /STOPPED|CAR_STOPPED/.test(a.subtype ?? '');
    r.cause = stopped ? 'vehicleObstruction' : (a.subtype ?? '').includes('CONSTRUCTION') ? 'roadMaintenance' : WAZE_T[a.type] ?? null;
    r.type = r.cause === 'abnormalTraffic' ? 'AbnormalTraffic' : a.type === 'POLICE' ? 'WazePolice' : 'WazeAlert';
    r.detail = a.subtype || a.type || null; r.road = a.street ?? null;
    if (okLat(lat) && okLon(lon)) { r.lat = lat; r.lon = lon; r.line = [{ lat, lon }]; } else r.issues.push('SIN_COORDENADAS');
    r.start = num(a.pubMillis) != null ? new Date(num(a.pubMillis)).toISOString() : null;
    r.subtypes = { reliability: a.reliability != null ? [String(a.reliability)] : [], confidence: a.confidence != null ? [String(a.confidence)] : [] };
    out.push(r);
  }
  for (const j of json?.jams ?? []) {
    const line = (j?.line ?? []).map((q) => ({ lat: num(q?.y), lon: num(q?.x) })).filter((q) => okLat(q.lat) && okLon(q.lon));
    if (!line.length) continue;
    const r = base('WAZE', `jam:${j.uuid ?? j.id ?? `${line[0].lat},${line[0].lon}`}`);
    r.cause = 'abnormalTraffic'; r.type = 'AbnormalTraffic'; r.road = j.street ?? null; r.line = line; r.lat = line[0].lat; r.lon = line[0].lon;
    r.detail = j.level != null ? `atasco nivel ${j.level}/5` : 'atasco';
    out.push(r);
  }
  return out;
}

/**
 * Fiabilidad de cada fuente (Código del Almirantazgo A–F). VALORACIÓN DEL ANALISTA, declarada y editable, no medida:
 * organismo con obligación legal de publicar → A; proveedor comercial con flota y control de calidad → B;
 * avisos de usuarios agregados por la plataforma → C; aviso suelto de otro móvil SENDA sin verificar → D.
 * La credibilidad del dato (1–6) se decide por aviso con el gate de intel-core (corroboración independiente).
 */
export const SOURCE_ADMIRALTY = Object.freeze({
  DGT: { r: 'A', why: 'Autoridad de tráfico; publicación oficial en el NAP' },
  NDW: { r: 'A', why: 'Autoridad de tráfico de Países Bajos' },
  TOMTOM: { r: 'B', why: 'Proveedor comercial: flota y sondeo de dispositivos con control de calidad propio' },
  HERE: { r: 'B', why: 'Proveedor comercial: flota y sondeo de dispositivos con control de calidad propio' },
  WAZE: { r: 'C', why: 'Avisos de usuarios agregados (fiabilidad propia de Waze en el campo reliability)' },
  SENDA: { r: 'D', why: 'Aviso de otro móvil SENDA aún sin verificar' },
  basis: 'VALORACION_DEL_ANALISTA',
});

function hav(a, b) {
  const R = 6371008.8, t = Math.PI / 180, dLat = (b.lat - a.lat) * t, dLon = (b.lon - a.lon) * t;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/**
 * Funde incidencias de varias fuentes: misma causa a menos de `radiusM` → una sola, con `sources` (todas las que la ven).
 * `radiusM` sin valor por defecto (parámetro declarado por quien llama). Prioridad de la entrada conservada:
 * oficial (DGT/NDW) > resto, para que el texto y el id sean los del organismo cuando existe.
 */
export function fuseIncidents(lists, { radiusM } = {}) {
  if (!(radiusM > 0)) throw new Error('fuseIncidents: falta radiusM declarado');
  const all = lists.flat().filter((i) => i && i.lat != null && i.lon != null);
  const official = (i) => !i.feed || i.feed === 'DGT' || i.feed === 'NDW';
  all.sort((a, b) => Number(official(b)) - Number(official(a)));
  const out = [];
  for (const i of all) {
    const src = i.feed ?? 'DGT';
    const hit = out.find((o) => (o.cause ?? null) === (i.cause ?? null) && hav(o, i) <= radiusM);
    if (hit) { if (!hit.sources.includes(src)) hit.sources.push(src); if (i.v16) hit.v16 = true; continue; }
    out.push({ ...i, sources: [src] });
  }
  for (const o of out) {
    o.admiralty = o.sources.map((k) => ({ source: k, reliability: SOURCE_ADMIRALTY[k]?.r ?? 'F' }));
    o.independentOfficial = o.sources.filter((k) => SOURCE_ADMIRALTY[k]?.r === 'A').length;
  }
  return out;
}
