import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DRAW_PRIORITY, markerZIndex, sortForDrawing, DEFAULT_LAYERS, resolveLayers, storeLayers, declutter,
  toFeatureCollection, clusterSource, clusterLayers, ageText, legendEntries, gpsHelp, BASIS,
} from '../src/map-cluster.mjs';

test('lo peligroso va encima: accidente > corte > obras > radar > cámara', () => {
  assert.ok(markerZIndex('ACCIDENTE') > markerZIndex('CORTE'));
  assert.ok(markerZIndex('CORTE') > markerZIndex('OBRAS'));
  assert.ok(markerZIndex('OBRAS') > markerZIndex('RADAR'));
  assert.ok(markerZIndex('RADAR') > markerZIndex('CAMARA'));
  assert.equal(markerZIndex('DESCONOCIDO'), markerZIndex('PELIGRO'));
  const order = sortForDrawing([{ cat: 'ACCIDENTE' }, { cat: 'CAMARA' }, { cat: 'OBRAS', n: 1 }, { cat: 'OBRAS', n: 2 }]).map((x) => x.cat + (x.n ?? ''));
  assert.deepEqual(order, ['CAMARA', 'OBRAS1', 'OBRAS2', 'ACCIDENTE']); // estable y lo grave al final
  assert.ok(Object.isFrozen(DRAW_PRIORITY));
});

test('cámaras apagadas por defecto; migración v1 descarta solo el cams=true heredado', () => {
  assert.equal(DEFAULT_LAYERS.cams, false);
  assert.deepEqual(resolveLayers(null), { ...DEFAULT_LAYERS });
  assert.equal(resolveLayers({ inc: true, radar: true, cams: true, senda: true, b3d: false }).cams, false);
  assert.equal(resolveLayers({ b3d: false }).b3d, false);
  const stored = storeLayers({ ...DEFAULT_LAYERS, cams: true });
  assert.equal(stored.v, 2);
  assert.equal(resolveLayers(stored).cams, true); // elección explícita tras la v2: se respeta
  assert.equal(resolveLayers({ v: 2, inc: 'sí' }).inc, true); // valores no booleanos se ignoran
});

test('declutter: una celda conserva el más grave y cuenta lo que tapa', () => {
  const items = [
    { id: 'obras', cat: 'OBRAS', x: 10, y: 10 },
    { id: 'acc', cat: 'ACCIDENTE', x: 15, y: 12 },
    { id: 'clima', cat: 'CLIMA', x: 20, y: 20 },
    { id: 'lejos', cat: 'OBRAS', x: 200, y: 200 },
    { id: 'malo', cat: 'OBRAS', x: NaN, y: 0 },
  ];
  const r = declutter(items, (it) => ({ x: it.x, y: it.y }), { cellPx: 40 });
  assert.equal(r.shown.length, 2);
  const top = r.shown.at(-1);
  assert.equal(top.item.id, 'acc'); // el accidente se dibuja el último (encima)
  assert.equal(top.hidden, 2);
  assert.deepEqual(top.hiddenCats, { OBRAS: 1, CLIMA: 1 });
  assert.equal(r.hiddenTotal, 2);
  assert.throws(() => declutter(items, () => ({ x: 0, y: 0 }), { cellPx: 0 }), RangeError);
});

test('GeoJSON y capas agrupadas de MapLibre', () => {
  const fc = toFeatureCollection([{ lon: -3.7, lat: 40.4 }, { lon: null, lat: 1 }, { lon: 4.9, lat: 52.3 }]);
  assert.equal(fc.features.length, 2);
  assert.deepEqual(fc.features[1].properties, { i: 2 }); // el índice apunta al array original
  const src = clusterSource(fc, { radius: 40, clusterMaxZoom: 13 });
  assert.equal(src.cluster, true); assert.equal(src.clusterRadius, 40); assert.equal(src.clusterMaxZoom, 13);
  const withText = clusterLayers('cams', { color: '#0a84ff' });
  assert.deepEqual(withText.map((l) => l.id), ['cams-groups', 'cams-one', 'cams-count']);
  assert.ok(withText.every((l) => l.source === 'cams' && l.minzoom === 9));
  assert.equal(clusterLayers('cams', { color: '#000', withCounts: false }).length, 2); // sin tipografías: sin número
});

test('edad legible de los datos', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  assert.equal(ageText('2026-12-01T11:57:00Z', now), 'hace 3 min');
  assert.equal(ageText('2026-12-01T02:00:00Z', now), 'hace 10 h');
  assert.equal(ageText('2026-11-14T14:05:47Z', now), 'hace 17 días');
  assert.equal(ageText(null, now), null);
  assert.equal(ageText('2026-12-02T00:00:00Z', now), 'fecha futura');
});

test('leyenda: copia guardada frente a en vivo, sin inventar fechas', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const snap = legendEntries({ incidents: { label: 'DGT, copia', atUtc: '2026-11-14T14:05:47Z', live: false, count: 838 } }, now);
  const inc = snap.find((e) => e.id === 'inc');
  assert.equal(inc.basis, 'SNAPSHOT');
  assert.match(inc.freshness, /838 incidencias · datos del 14-11-2026 \(hace 17 días\)/);
  assert.ok(inc.caution);
  assert.equal(snap.find((e) => e.id === 'cams').freshness, 'sin cargar');
  const live = legendEntries({ incidents: { atUtc: '2026-12-01T11:59:00Z', live: true, count: 5 } }, now).find((e) => e.id === 'inc');
  assert.equal(live.basis, 'LIVE'); assert.equal(live.caution, null);
  assert.equal(legendEntries({ radars: { count: 3 } }, now).find((e) => e.id === 'radar').freshness, '3 puntos · sin fecha');
  assert.equal(legendEntries({ demo: true }, now)[0].basis, 'SIMULATION');
  for (const e of legendEntries({ demo: true }, now)) assert.ok(BASIS[e.basis], e.id);
});

test('ayuda sin GPS: cada código dice qué pasa y qué hacer', () => {
  assert.equal(gpsHelp(1).state, 'DENIED'); assert.ok(gpsHelp(1).retry); assert.match(gpsHelp(1).how, /Permitir/);
  assert.equal(gpsHelp(2).state, 'UNAVAILABLE');
  assert.equal(gpsHelp(3).state, 'TIMEOUT');
  assert.equal(gpsHelp('NO_API').retry, false);
  assert.equal(gpsHelp(undefined).state, 'WAITING');
  for (const c of [1, 2, 3]) assert.match(gpsHelp(c).body, /ejemplo/); // el mapa de Madrid se declara como ejemplo
});
