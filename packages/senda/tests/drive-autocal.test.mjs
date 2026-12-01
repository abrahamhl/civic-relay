import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyProfile, learnTrip, describeProfile, audioAnomaly, sustainableAiHz } from '../src/drive-autocal.mjs';

function rows({ n = 300, kmh = 50, db = -40, jitter = 2 } = {}) {
  const out = [{ k: 'head', t0: 0 }];
  for (let i = 0; i < n; i++) {
    const t = i * 1000;
    out.push({ k: 'gps', t, lat: 39.4 + i * 1e-5, lon: -0.4, acc: 5, v: kmh / 3.6 });
    out.push({ k: 'audio', t: t + 10, dbfs: db + ((i % 5) - 2) * jitter / 2 });
    out.push({ k: 'imu', t: t + 20, a: 9.81 + (i % 3) * 0.1 });
    out.push({ k: 'det', t: t + 30, ms: 60 + (i % 4) });
  }
  return out;
}

test('aprende ruido de cabina por tramo de velocidad y lo acumula entre viajes', () => {
  let p = learnTrip(emptyProfile(), rows({ kmh: 55, db: -40 }));
  p = learnTrip(p, rows({ kmh: 115, db: -28 }));
  const d = describeProfile(p, { minN: 30 });
  assert.equal(d.trips, 2);
  const city = d.cabinNoise.find((b) => b.kmh === '50–60'), road = d.cabinNoise.find((b) => b.kmh === '110–120');
  assert.ok(city.enough && road.enough);
  assert.ok(road.p50 > city.p50, 'más ruido a más velocidad');
  assert.equal(d.basis, 'MEDIDO_EN_TUS_VIAJES');
});

test('anomalía de audio relativa a TU coche; sin datos no decide', () => {
  const p = learnTrip(emptyProfile(), rows({ kmh: 55, db: -40 }));
  const opts = { marginDb: 10, minN: 30 };
  assert.equal(audioAnomaly(p, { dbfs: -39, speedMs: 55 / 3.6 }, opts).state, 'NORMAL');
  assert.equal(audioAnomaly(p, { dbfs: -12, speedMs: 55 / 3.6 }, opts).state, 'ANOMALO');
  assert.equal(audioAnomaly(p, { dbfs: -12, speedMs: 130 / 3.6 }, opts).state, 'SIN_DATOS');
  assert.throws(() => audioAnomaly(p, { dbfs: -12, speedMs: 10 }, {}), /declarados/);
});

test('con pocas muestras el perfil dice null en vez de inventar', () => {
  const p = learnTrip(emptyProfile(), rows({ n: 5 }));
  const d = describeProfile(p, { minN: 30 });
  assert.equal(d.cabinNoise[0].p50, null);
  assert.equal(d.detector.msMean, null);
  assert.equal(sustainableAiHz(p, { budgetFrac: 0.4, minN: 30 }), null);
});

test('cadencia de IA sostenible a partir de la latencia medida', () => {
  const p = learnTrip(emptyProfile(), rows());
  const hz = sustainableAiHz(p, { budgetFrac: 0.4, minN: 30 });
  assert.ok(hz > 5 && hz < 7, String(hz)); // 400 ms / ~62 ms
});

test('no muta el perfil de entrada y no guarda el orden del recorrido', () => {
  const p0 = emptyProfile(); const p1 = learnTrip(p0, rows());
  assert.equal(p0.trips, 0);
  assert.ok(!JSON.stringify(p1).includes('"t":'));
});
