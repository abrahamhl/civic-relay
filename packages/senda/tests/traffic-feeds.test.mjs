// Cargas de EJEMPLO con la estructura documentada por cada proveedor (no son respuestas reales: falta clave).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTomTom, parseHere, parseWazeFeed, fuseIncidents } from '../src/traffic-feeds.mjs';
import { fromDatex } from '../src/report-style.mjs';

const tt = { incidents: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: [[-0.42, 39.42], [-0.421, 39.421]] }, properties: { id: 'a1', iconCategory: 1, magnitudeOfDelay: 3, events: [{ description: 'Accidente' }], roadNumbers: ['V-31'], startTime: '2026-12-01T07:00:00Z' } },
  { type: 'Feature', geometry: { type: 'Point', coordinates: [-0.5, 39.5] }, properties: { id: 'a2', iconCategory: 14 } }] };
const here = { results: [{ location: { shape: { links: [{ points: [{ lat: 39.4201, lng: -0.4201 }] }] } }, incidentDetails: { id: 'h1', type: 'accident', description: { value: 'Accident' }, criticality: 'major' } }] };
const waze = { alerts: [{ uuid: 'w1', type: 'ACCIDENT', subtype: 'ACCIDENT_MAJOR', location: { x: -0.4202, y: 39.4202 }, street: 'V-31', pubMillis: 1764572400000, reliability: 8 },
  { uuid: 'w2', type: 'HAZARD', subtype: 'HAZARD_ON_SHOULDER_CAR_STOPPED', location: { x: -0.6, y: 39.6 } },
  { uuid: 'w3', type: 'POLICE', location: { x: -0.7, y: 39.7 } }],
  jams: [{ uuid: 'j1', level: 4, street: 'V-30', line: [{ x: -0.38, y: 39.45 }, { x: -0.381, y: 39.451 }] }] };

test('TomTom → forma DATEX: accidente y vehículo averiado', () => {
  const r = parseTomTom(tt);
  assert.equal(r.length, 2);
  assert.equal(fromDatex(r[0]), 'ACCIDENTE'); assert.equal(r[0].road, 'V-31'); assert.equal(r[0].lat, 39.42);
  assert.equal(fromDatex(r[1]), 'PARADO');
});
test('HERE → accidente con coordenadas', () => {
  const r = parseHere(here); assert.equal(fromDatex(r[0]), 'ACCIDENTE'); assert.equal(r[0].lon, -0.4201);
});
test('Waze for Cities → accidente, coche parado, policía y atasco', () => {
  const r = parseWazeFeed(waze);
  assert.equal(r.length, 4);
  assert.equal(fromDatex(r.find((x) => x.id === 'WAZE:w1')), 'ACCIDENTE');
  assert.equal(fromDatex(r.find((x) => x.id === 'WAZE:w2')), 'PARADO');
  assert.equal(fromDatex(r.find((x) => x.id === 'WAZE:jam:j1')), 'TRAFICO');
});
test('fusión: el mismo accidente visto por DGT, TomTom, HERE y Waze queda en una sola entrada con 4 fuentes', () => {
  const dgt = [{ id: 'D1', feed: 'DGT', cause: 'accident', lat: 39.4200, lon: -0.4200, road: 'V-31' }];
  const f = fuseIncidents([dgt, parseTomTom(tt), parseHere(here), parseWazeFeed(waze)], { radiusM: 150 });
  const acc = f.filter((x) => x.cause === 'accident');
  assert.equal(acc.length, 1);
  assert.equal(acc[0].id, 'D1', 'manda el dato oficial');
  assert.deepEqual(acc[0].sources.sort(), ['DGT', 'HERE', 'TOMTOM', 'WAZE']);
  assert.equal(acc[0].admiralty.find((a) => a.source === 'DGT').reliability, 'A');
  assert.equal(acc[0].independentOfficial, 1);
  assert.throws(() => fuseIncidents([dgt], {}), /radiusM/);
});
test('entradas rotas no rompen: sin coordenadas se marcan y no se funden', () => {
  const r = parseTomTom({ incidents: [{ properties: { id: 'x' }, geometry: {} }] });
  assert.ok(r[0].issues.includes('SIN_COORDENADAS'));
  assert.equal(fuseIncidents([r], { radiusM: 100 }).length, 0);
  assert.deepEqual(parseHere(null), []); assert.deepEqual(parseWazeFeed({}), []);
});
