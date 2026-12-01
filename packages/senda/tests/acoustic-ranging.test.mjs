// Señales de PRUEBA generadas con retrasos conocidos (no son grabaciones reales): validan el algoritmo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeChirp, detectChirps, twoWayDistance, calibrateAcoustic, soundSpeed } from '../src/acoustic-ranging.mjs';
import { locateByRanges } from '../src/rf-hud.mjs';

const fs = 48000, chirp = makeChirp({ fs, f0: 2000, f1: 6000, durS: 0.02 });
function recording(len, events, noise = 0.02, seed = 3) {
  const r = new Float32Array(len); let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * noise;
  for (let i = 0; i < len; i++) r[i] = rnd();
  for (const { at, gain } of events) { const i0 = Math.floor(at), fr = at - i0; for (let j = 0; j < chirp.length; j++) { const v = gain * chirp[j]; if (i0 + j < len) r[i0 + j] += v * (1 - fr); if (i0 + j + 1 < len) r[i0 + j + 1] += v * fr; } }
  return r;
}

test('filtro adaptado: encuentra los dos pitidos con precisión sub-muestra', () => {
  const rec = recording(20000, [{ at: 3000.4, gain: 1 }, { at: 12345.7, gain: 0.3 }]);
  const p = detectChirps(rec, chirp, { k: 2 });
  assert.equal(p.length, 2);
  assert.ok(Math.abs(p[0].at - 3000.4) < 0.5 && Math.abs(p[1].at - 12345.7) < 0.5, JSON.stringify(p));
});

test('eco de dos vías: 3,00 m a 20 °C con relojes desalineados y altavoz-micro de 10 cm', () => {
  const c = soundSpeed(20), D = 3.0, dAA = 0.1, dBB = 0.1, flight = (D / c) * fs, self = (0.1 / c) * fs;
  // A emite en su muestra 4000; B emite 0,25 s después (sus relojes no están sincronizados: da igual)
  const A = recording(40000, [{ at: 4000 + self, gain: 1 }, { at: 4000 + 0.25 * fs + 777 + flight, gain: 0.4 }]);
  const B = recording(40000, [{ at: 1500 + flight, gain: 0.4 }, { at: 1500 + 0.25 * fs + 777 + self, gain: 1 }]);
  const [a1, a2] = detectChirps(A, chirp), [b1, b2] = detectChirps(B, chirp);
  const r = twoWayDistance({ aSelf: a1.at, aOther: a2.at, bOther: b1.at, bSelf: b2.at }, { fs, tempC: 20, kM: (dAA + dBB) / 2, tMinC: 0, tMaxC: 35 });
  assert.ok(Math.abs(r.dM - D) < 0.02, `medido ${r.dM} m`);
  const r2 = twoWayDistance({ aSelf: a1.at, aOther: a2.at, bOther: b1.at, bSelf: b2.at }, { fs, kM: 0.1, tMinC: 0, tMaxC: 35 });
  assert.equal(r2.basis, 'TEMPERATURA_NO_MEDIDA_INTERVALO'); assert.ok(r2.lo <= D && r2.hi >= D);
});

test('calibración con distancias conocidas recupera K y la velocidad efectiva', () => {
  const c = soundSpeed(18), K = 0.1; const cal = calibrateAcoustic([1, 2, 4].map((d) => ({ dKnownM: d, deltaS: 2 * (d - K) / c })));
  assert.ok(Math.abs(cal.kM - K) < 1e-3 && Math.abs(cal.soundSpeed - c) < 0.2);
  assert.equal(calibrateAcoustic([{ dKnownM: 1, deltaS: 0.005 }]), null);
});

test('localización con distancias medidas (RTT/UWB/eco): error ≤ región 95 %', () => {
  const E = { x: 3, y: 4 }; const pts = [[0, 0], [2, 0], [4, 0], [4, 2], [4, 4]].map(([x, y]) => ({ x, y, dM: Math.hypot(E.x - x, E.y - y) + 0.3, sdM: 1 }));
  const r = locateByRanges(pts, { minPlaces: 3, minSpreadM: 2, stepM: 0.1, searchM: 15 });
  assert.equal(r.state, 'LOCALIZADO'); assert.ok(Math.hypot(r.x - E.x, r.y - E.y) <= r.errorM, JSON.stringify(r));
  assert.equal(locateByRanges([{ x: 0, y: 0, dM: 5, sdM: 1 }], { minPlaces: 3, minSpreadM: 2, stepM: 0.1, searchM: 15 }).state, 'SOLO_DISTANCIA');
});
