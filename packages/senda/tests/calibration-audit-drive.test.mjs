// Auditoría de calibración 2026-12-01 · conducción (drive-autocal.mjs, drive-community-calibration.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyProfile, learnTrip, describeProfile, audioAnomaly, sustainableAiHz, normalizeProfile } from '../src/drive-autocal.mjs';
import { describeSignalProximity, translateCopilotForHumans } from '../src/drive-community-calibration.mjs';
import { createDriveCopilotEngine, PUBLISHED_SURFACE_PRESETS } from '../src/drive-copilot-physics.mjs';

const trip = (n, { v = 20, acc = 30 } = {}) => {
  const rows = [{ k: 'head', t0: 0 }];
  for (let i = 0; i < n; i++) rows.push({ k: 'gps', t: i * 1000, v, lat: 40.4, lon: -3.7, acc }, { k: 'audio', t: i * 1000 + 500, dbfs: -40 + (i % 5) });
  return rows;
};

test('perfil dañado o de otro esquema no rompe la interfaz: se empieza de cero', () => {
  for (const bad of [null, {}, { schema: 'otro' }, { schema: 'senda-drive-autocal/1', audio: {} }]) {
    const d = describeProfile(bad, { minN: 5 });
    assert.equal(d.trips, 0);
  }
  assert.deepEqual(normalizeProfile({ schema: 'x' }), emptyProfile());
  assert.equal(sustainableAiHz({}, { budgetFrac: 0.4, minN: 3 }), null);
  assert.equal(audioAnomaly({}, { dbfs: -30, speedMs: 10 }, { marginDb: 12, minN: 3 }).state, 'SIN_DATOS');
});

test('«GPS pobre» sin corte declarado queda null (antes 20 m fijos sin fuente)', () => {
  const p = learnTrip(emptyProfile(), trip(10), { nowIso: 'x' });
  assert.equal(describeProfile(p, { minN: 5 }).gps.poorCells, null);
  assert.equal(describeProfile(p, { minN: 5, poorAccM: 20 }).gps.poorCells, 1);
});

test('progreso guiado: cuánto falta en el tramo con más muestras', () => {
  const p = learnTrip(emptyProfile(), trip(25), { nowIso: 'x' });
  const d = describeProfile(p, { minN: 60 });
  assert.equal(d.progress.bestBin, '70–80'); assert.equal(d.progress.bestBinN, 25); assert.equal(d.progress.missingN, 35); assert.equal(d.progress.audioBinsReady, 0);
  assert.equal(d.cabinNoise[0].p50, null, 'sin n suficiente no se muestra referencia');
});

test('velocidad negativa (GPS «no disponible») no crea un tramo «-10 km/h»', () => {
  const p = learnTrip(emptyProfile(), trip(5, { v: -1 }), { nowIso: 'x' });
  assert.deepEqual(Object.keys(p.audio), []);
  assert.equal(audioAnomaly(p, { dbfs: -30, speedMs: -1 }, { marginDb: 12, minN: 1 }).state, 'SIN_DATOS');
});

test('intensidad Bluetooth: franja de señal sin distancias ni «calidad %» inventadas', () => {
  for (const r of [-50, -70, -85, -95]) {
    const d = describeSignalProximity(r);
    assert.equal(d.approxRangeM, null); assert.equal(d.qualityPct, null);
    assert.doesNotMatch(d.label, /\d+\s*–\s*\d+\s*m|~/, d.label);
    assert.match(d.label, /dBm/);
  }
  assert.equal(describeSignalProximity(null).basis, 'NO_DATA');
});

const res = () => createDriveCopilotEngine({ voiceCooldownMs: 0 }).evaluateTick({
  nowMs: 1, gripInput: { speedMs: 20, axMs2: 0, ayMs2: 0, surfaceMu: PUBLISHED_SURFACE_PRESETS.dry_asphalt?.muLong ?? Object.values(PUBLISHED_SURFACE_PRESETS)[0].muLong, tirePressureBar: 2.2, standingWaterMm: 0, gradePct: 0, reactionTimeS: 1.5, visibilityM: 500 },
});

test('convoy sin RSSI medido: no se inventan −74 dBm', () => {
  const h = translateCopilotForHumans({ copilotResult: { ...res(), shadowConvoy: { convoyCount: 2, convoyAlerts: [] } }, radioScan: null });
  assert.equal(h.directChannel.proximity.band, 'SIN_SENAL');
  assert.match(h.directChannel.detail, /no medida/);
});

test('GPS sin precisión: no muestra ±15 m ni ±0 m inventados', () => {
  const a = translateCopilotForHumans({ copilotResult: res(), ekfView: { mode: 'GNSS', sigmaM: null } });
  assert.doesNotMatch(a.sensorSummary.gps.detail, /±/); assert.match(a.sensorSummary.gps.label, /sin precisión/);
  const b = translateCopilotForHumans({ copilotResult: res(), ekfView: { mode: 'DEAD_RECKONING_IMU' } });
  assert.doesNotMatch(b.sensorSummary.gps.detail, /±0/);
  const c = translateCopilotForHumans({ copilotResult: res(), ekfView: { mode: 'GNSS', sigmaM: 4.2 } });
  assert.match(c.sensorSummary.gps.detail, /±4,2|±4\.2/);
});
