/**
 * Lectura del mapa de conducción de un vistazo: qué va encima, qué se agrupa y qué significa cada capa.
 *
 * - Orden de capas: lo peligroso SIEMPRE encima (accidente y corte arriba; cámaras abajo del todo).
 * - Agrupado: las cámaras y los radares (miles de puntos) se agrupan con los clusters de fuente GeoJSON de
 *   MapLibre (se calculan en su worker); los avisos de peligro (pocos, pero importantes) se «despejan» en
 *   pantalla con `declutter`: en cada celda queda el más grave y se cuenta cuántos tapa.
 * - Leyenda: cada capa dice qué es, de dónde sale, cuándo se obtuvo y si es en vivo, una copia (instantánea),
 *   un aviso ciudadano sin verificar o una simulación. Nada se inventa: si falta la fecha, se dice «sin fecha».
 *
 * Módulo puro (sin DOM ni MapLibre): se prueba en Node y se copia a /senda/core con sync-web.
 */

/** Prioridad de dibujo (más alto = más encima). Elección de diseño: gravedad para quien conduce. */
export const DRAW_PRIORITY = Object.freeze({
  ACCIDENTE: 100, CORTE: 95, PARADO: 80, ANIMAL: 78, PELIGRO: 75, TRAFICO: 60, OBRAS: 50, CLIMA: 45,
  RADAR: 20, CAMARA: 10,
});
const prio = (cat) => DRAW_PRIORITY[cat] ?? DRAW_PRIORITY.PELIGRO;

/** z-index CSS para el marcador DOM de una categoría (los marcadores DOM ya van sobre el lienzo WebGL). */
export function markerZIndex(cat) { return 100 + prio(cat); }

/** Copia ordenada para dibujar: de menos a más grave (lo último dibujado queda encima). Estable. */
export function sortForDrawing(items, catOf = (x) => x.cat) {
  return items.map((x, i) => [x, i]).sort((a, b) => prio(catOf(a[0])) - prio(catOf(b[0])) || a[1] - b[1]).map(([x]) => x);
}

/** Capas visibles por defecto: cámaras APAGADAS (eran cientos de iconos tapando la ciudad); avisos siempre. */
export const DEFAULT_LAYERS = Object.freeze({ inc: true, senda: true, radar: true, cams: false, b3d: true });
export const LAYERS_VERSION = 2;

/**
 * Preferencias guardadas → capas efectivas. Las guardadas antes de la versión 2 traían `cams: true` por defecto
 * (no por elección), así que en esa migración se descarta solo ese valor.
 */
export function resolveLayers(saved) {
  const s = saved && typeof saved === 'object' ? { ...saved } : {};
  if (s.v !== LAYERS_VERSION) delete s.cams;
  const out = { ...DEFAULT_LAYERS };
  for (const k of Object.keys(DEFAULT_LAYERS)) if (typeof s[k] === 'boolean') out[k] = s[k];
  return out;
}
export function storeLayers(layers) { return { ...resolveLayers({ ...layers, v: LAYERS_VERSION }), v: LAYERS_VERSION }; }

/**
 * Despeje en pantalla de marcadores DOM: rejilla de `cellPx`; en cada celda se queda el más grave y se cuenta
 * cuántos esconde. `project(item) → {x, y}` en píxeles. Devuelve `{ shown: [{item, hidden, hiddenCats}], hiddenTotal }`
 * ordenado para dibujar (lo grave al final, encima).
 */
export function declutter(items, project, { cellPx = 40, catOf = (x) => x.cat } = {}) {
  if (!(cellPx > 0)) throw new RangeError('cellPx debe ser > 0');
  const cells = new Map();
  for (const it of items) {
    const p = project(it); if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const key = `${Math.floor(p.x / cellPx)}:${Math.floor(p.y / cellPx)}`;
    const c = cells.get(key);
    if (!c) { cells.set(key, { item: it, hidden: 0, hiddenCats: {} }); continue; }
    const loser = prio(catOf(it)) > prio(catOf(c.item)) ? c.item : it;
    if (loser === c.item) c.item = it;
    c.hidden++; const lc = catOf(loser); c.hiddenCats[lc] = (c.hiddenCats[lc] ?? 0) + 1;
  }
  const shown = sortForDrawing([...cells.values()], (c) => catOf(c.item));
  return { shown, hiddenTotal: shown.reduce((s, c) => s + c.hidden, 0) };
}

/** Puntos → GeoJSON FeatureCollection (descarta coordenadas no finitas). `props(p)` añade propiedades. */
export function toFeatureCollection(points, props = () => ({})) {
  const features = [];
  points.forEach((p, i) => {
    if (!Number.isFinite(p?.lon) || !Number.isFinite(p?.lat)) return;
    features.push({ type: 'Feature', id: i, geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { i, ...props(p, i) } });
  });
  return { type: 'FeatureCollection', features };
}

/** Fuente GeoJSON agrupada de MapLibre (radio en px de pantalla; por encima de `clusterMaxZoom` se ven sueltos). */
export function clusterSource(fc, { radius = 52, clusterMaxZoom = 14 } = {}) {
  return { type: 'geojson', data: fc, cluster: true, clusterRadius: radius, clusterMaxZoom };
}

/**
 * Capas MapLibre para una fuente agrupada: grupos discretos (círculo con número si el estilo tiene tipografías)
 * y puntos sueltos pequeños. Van DEBAJO de la ruta y de los avisos (que son marcadores DOM, siempre encima).
 */
export function clusterLayers(prefix, { color, minzoom = 9, withCounts = true } = {}) {
  const src = prefix;
  const layers = [
    { id: `${prefix}-groups`, type: 'circle', source: src, minzoom, filter: ['has', 'point_count'],
      paint: { 'circle-color': color, 'circle-opacity': 0.78, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5,
        'circle-radius': ['step', ['get', 'point_count'], 11, 10, 14, 50, 18] } },
    { id: `${prefix}-one`, type: 'circle', source: src, minzoom, filter: ['!', ['has', 'point_count']],
      paint: { 'circle-color': color, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4, 16, 7], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5 } },
  ];
  if (withCounts) layers.push({ id: `${prefix}-count`, type: 'symbol', source: src, minzoom, filter: ['has', 'point_count'],
    layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-allow-overlap': true },
    paint: { 'text-color': '#ffffff' } });
  return layers;
}

/** Edad legible de una fecha ISO respecto a `now` («hace 3 min», «hace 17 días»); null si no hay fecha válida. */
export function ageText(iso, now = Date.now()) {
  const t = Date.parse(iso ?? ''); if (!Number.isFinite(t)) return null;
  const m = Math.round((now - t) / 60000);
  if (m < 0) return 'fecha futura';
  if (m < 1) return 'ahora';
  if (m < 60) return `hace ${m} min`;
  if (m < 48 * 60) return `hace ${Math.round(m / 60)} h`;
  return `hace ${Math.round(m / 1440)} días`;
}

/** Etiqueta de veracidad de una capa. */
export const BASIS = Object.freeze({
  LIVE: { label: 'En vivo', color: '#34c759' },
  SNAPSHOT: { label: 'Copia guardada', color: '#8e8e93' },
  CITIZEN: { label: 'Aviso de personas, sin verificar', color: '#ff9500' },
  SIMULATION: { label: 'Simulación', color: '#af52de' },
});

/**
 * Entradas de la leyenda («qué ves en el mapa»), con procedencia. Todo sale de los metadatos de los propios archivos;
 * lo que falta se dice («sin fecha», «sin cargar»).
 * meta = { incidents: {label, atUtc, live, count}, cams: {atUtc, count, sources}, radars: {atUtc, count},
 *          reports: {count, verified}, demo: boolean }
 */
export function legendEntries(meta = {}, now = Date.now()) {
  const d = (iso) => { const t = Date.parse(iso ?? ''); return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10).split('-').reverse().join('-') : null; };
  const when = (iso, live) => { if (live) return `actualizado ${ageText(iso, now) ?? 'sin fecha'}`; const dd = d(iso); return dd ? `datos del ${dd} (${ageText(iso, now)})` : 'sin fecha'; };
  const inc = meta.incidents ?? {}, cams = meta.cams ?? {}, rad = meta.radars ?? {}, rep = meta.reports ?? {};
  const out = [
    { id: 'inc', cats: ['ACCIDENTE', 'CORTE', 'TRAFICO', 'OBRAS', 'PELIGRO'], title: 'Incidencias de tráfico',
      what: 'Accidentes, cortes, retenciones y obras que publica el organismo de tráfico.',
      origin: inc.label || 'DGT (España) · NDW (Países Bajos)', freshness: inc.count == null ? 'sin cargar' : `${inc.count} incidencias · ${when(inc.atUtc, inc.live)}`,
      basis: inc.live ? 'LIVE' : 'SNAPSHOT',
      caution: inc.live ? null : 'Es una copia guardada en la app: puede que ya no estén ahí. En el coche, la app Android las pide en vivo.' },
    { id: 'senda', cats: ['ACCIDENTE', 'PARADO', 'ANIMAL'], title: 'Avisos SENDA',
      what: 'Lo que avisan personas con SENDA (tú u otros móviles cercanos por Bluetooth o QR).',
      origin: 'Este móvil y móviles SENDA cercanos', freshness: `${rep.count ?? 0} en este móvil${rep.verified ? ` · ${rep.verified} vistos con cámara` : ''}`,
      basis: 'CITIZEN', caution: 'Un aviso de un solo móvil es probable, no confirmado. Con varios móviles distintos pasa a «confirmado».' },
    { id: 'radar', cats: ['RADAR'], title: 'Radares fijos y de tramo',
      what: 'Solo los publicados oficialmente. Nunca controles móviles.',
      origin: 'España: DGT, SCT, Euskadi, Navarra y ayuntamientos · Países Bajos: European Camera Index NL (CC BY 4.0)', freshness: rad.count == null ? 'sin cargar' : `${rad.count} puntos · ${when(rad.atUtc, false)}`,
      basis: 'SNAPSHOT', caution: null },
    { id: 'cams', cats: ['CAMARA'], title: 'Cámaras de tráfico',
      what: 'Cámaras públicas. Toca una para ver su imagen (la imagen es la del momento, si hay red).',
      origin: cams.sources || 'DGT y otras fuentes oficiales', freshness: cams.count == null ? 'sin cargar' : `${cams.count} ubicaciones · ${when(cams.atUtc, false)}`,
      basis: 'SNAPSHOT', caution: 'Apagadas por defecto para que no tapen los avisos; al alejar se agrupan con un número.' },
  ];
  if (meta.demo) out.unshift({ id: 'demo', cats: [], title: 'Posición de demostración', what: 'El punto morado «Ejemplo» NO es tu posición: es un ejemplo para enseñar la pantalla sin GPS.',
    origin: 'Elegida por la app', freshness: 'no se guarda ni se envía nada', basis: 'SIMULATION', caution: null });
  return out;
}

/**
 * Estado de ubicación para quien no sabe qué es «sin GPS». `code` = GeolocationPositionError.code
 * (1 permiso denegado, 2 sin señal, 3 tiempo agotado) o 'NO_API' si el navegador no la ofrece.
 */
export function gpsHelp(code) {
  switch (code) {
    case 1: return { state: 'DENIED', title: 'La app no tiene permiso para tu ubicación',
      body: 'Sin ubicación no puede avisarte de lo que hay por delante. El mapa está centrado en Madrid solo como ejemplo.',
      how: 'Activa el permiso de ubicación para esta página (candado de la barra de direcciones → Ubicación → Permitir) o en Ajustes del móvil → Apps → SENDA → Permisos.', retry: true };
    case 2: return { state: 'UNAVAILABLE', title: 'El móvil no encuentra tu posición',
      body: 'Suele pasar en interiores, túneles o con la ubicación del móvil apagada. El mapa está centrado en Madrid como ejemplo.',
      how: 'Enciende la ubicación del móvil y acércate a una ventana o sal al exterior.', retry: true };
    case 3: return { state: 'TIMEOUT', title: 'La posición está tardando',
      body: 'El GPS aún no ha respondido. El mapa está centrado en Madrid como ejemplo.',
      how: 'Espera unos segundos al aire libre o vuelve a intentarlo.', retry: true };
    case 'NO_API': return { state: 'NO_API', title: 'Este navegador no da la ubicación',
      body: 'Puedes usar el mapa y ver los avisos, pero no te avisará de lo que hay por delante.', how: 'Prueba con Chrome o con la app Android de SENDA.', retry: false };
    default: return { state: 'WAITING', title: 'Buscando tu posición…', body: 'Mientras tanto el mapa está centrado en Madrid como ejemplo.', how: '', retry: false };
  }
}
