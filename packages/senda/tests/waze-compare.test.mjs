import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareWithWaze, classifySenda, WAZE_TYPES } from '../src/waze-compare.mjs';
import { createBlackbox, KINDS } from '../src/blackbox.mjs';

const P = { windowS: 120, radiusM: 600, reactionS: 3 };

function trip() {
  let t = 1_000_000; const bb = createBlackbox({ now: () => t });
  for (let i = 0; i <= 300; i++) { t = 1_000_000 + i * 1000; bb.add('gps', { lat: 39.40 + i * 0.0002, lon: -0.40, acc: 5, v: 20 }, t); }
  bb.add('say', { text: 'Radar fijo a 400 metros, máximo 80' }, 1_000_000 + 40_000);
  bb.add('waze', { type: 'RADAR' }, 1_000_000 + 50_000);            // SENDA 10 s antes
  bb.add('waze', { type: 'POLICIA' }, 1_000_000 + 100_000);         // solo Waze
  bb.add('corridor', { label: 'Obras en la calzada', urgency: 'ALTA', src: 'DGT' }, 1_000_000 + 200_000); // solo SENDA
  bb.add('say', { text: 'Accidente delante' }, 1_000_000 + 251_000);
  bb.add('waze', { type: 'ACCIDENTE' }, 1_000_000 + 250_000);       // empate (1 s < 3 s)
  return bb.rows;
}

test('blackbox acepta los tipos que antes se descartaban', () => {
  for (const k of ['voice', 'surround', 'insight', 'field_lab', 'audio', 'waze', 'say', 'seg']) assert.ok(KINDS.includes(k), k);
  const bb = createBlackbox();
  assert.equal(bb.add('voice', { text: 'nota' }), true);
  assert.equal(bb.add('audio', { dbfs: -30 }), true);
  const s = bb.summary();
  assert.equal(s.voice, 1);
  assert.equal(s.audio.samples, 1);
  assert.match(s.audio.unit, /sin calibrar/);
});

test('empareja por tipo y reparte SENDA antes / solo Waze / solo SENDA / empate', () => {
  const r = compareWithWaze(trip(), P);
  assert.equal(r.totals.wazeMarks, 3);
  assert.equal(r.totals.both, 2);
  assert.equal(r.totals.onlyWaze, 1);
  assert.equal(r.totals.onlySenda, 1);
  assert.equal(r.totals.sendaFirst, 1);
  assert.equal(r.totals.tie, 1);
  const radar = r.pairs.find((p) => p.type === 'RADAR');
  assert.equal(radar.who, 'SENDA_ANTES'); assert.equal(radar.dtS, -10);
  assert.deepEqual(r.params.windowS, 120);
});

test('sin parámetros declarados no compara (no hay valores por defecto inventados)', () => {
  assert.throws(() => compareWithWaze(trip(), {}), /windowS/);
  assert.throws(() => compareWithWaze(trip(), { windowS: 60, radiusM: 100 }), /reactionS/);
});

test('fuera de radio no empareja aunque coincida el tipo', () => {
  const rows = trip();
  const far = compareWithWaze(rows, { ...P, radiusM: 1 });
  // el radar de SENDA está a ~10 muestras (≈220 m) del toque en Waze: con 1 m no empareja
  assert.equal(far.pairs.find((p) => p.type === 'RADAR').result, 'SOLO_WAZE');
});

test('clasificación de textos de SENDA', () => {
  assert.equal(classifySenda('Control de policía'), 'POLICIA');
  assert.equal(classifySenda('Retención en la A-7'), 'ATASCO');
  assert.equal(classifySenda('Hola'), null);
  assert.equal(Object.keys(WAZE_TYPES).length, 7);
});

test('las confirmaciones de la app (ui) no cuentan como aviso de SENDA', () => {
  let t = 0; const bb = createBlackbox({ now: () => t });
  bb.add('gps', { lat: 39.4, lon: -0.4, acc: 5 }, 0);
  bb.add('waze', { type: 'RADAR' }, 1000);
  bb.add('say', { text: 'Anotado: Waze, Radar', ui: true }, 1000);
  const r = compareWithWaze(bb.rows, P);
  assert.equal(r.totals.both, 0); assert.equal(r.totals.onlyWaze, 1);
});

// ── Regresión con datos REALES del NAP (2026-12-01): la causa y la baliza V16 deben llegar a la app ──
import { readFileSync } from 'node:fs';
import { parseDatex2 } from '../src/datex2.mjs';
import { fromDatex } from '../src/report-style.mjs';
test('DATEX II real: accidente, obras y V16 se clasifican bien (antes todo era «peligro»)', () => {
  const xml = readFileSync(new URL('./fixtures/dgt-datex2-v37-muestra-2026-12-01.xml', import.meta.url), 'utf8');
  const r = parseDatex2(xml);
  const cats = r.map((x) => fromDatex(x));
  assert.ok(cats.includes('ACCIDENTE'), cats.join());
  assert.ok(cats.includes('OBRAS'), cats.join());
  const v = r.find((x) => x.v16);
  assert.ok(v, 'debe detectar la baliza V16');
  assert.equal(fromDatex(v), 'PARADO');
  assert.equal(v.detail, 'vehicleStuck');
  assert.match(v.creationRef, /^V16_/);
});
