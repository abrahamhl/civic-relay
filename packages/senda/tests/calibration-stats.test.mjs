/** Estadística de calibración: valores de referencia calculables a mano y el caso real de incendios (LOFO). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { wilsonInterval, binomialTwoSidedP, coverageReport } from '../src/calibration-stats.mjs';

test('Wilson y binomial exacto: referencias conocidas', () => {
  const w = wilsonInterval(7, 7); assert.ok(Math.abs(w.lo - 0.6457) < 1e-3 && w.hi === 1);
  assert.equal(binomialTwoSidedP(7, 7, 0.9), 1, 'k=7 es la moda de Bin(7; 0,9): todo resultado es ≤ de probable → p = 1');
  // Bin(7; 0,9): P(X=4) = C(7,4)·0,9⁴·0,1³ = 0,02296; los resultados igual o menos probables son X ≤ 4.
  const manual = [0, 1, 2, 3, 4].reduce((s, j) => s + [1, 7, 21, 35, 35][j] * 0.9 ** j * 0.1 ** (7 - j), 0);
  assert.ok(Math.abs(binomialTwoSidedP(4, 7, 0.9) - manual) < 1e-12);
  assert.ok(Math.abs(binomialTwoSidedP(5, 10, 0.5) - 1) < 1e-9);
  assert.throws(() => wilsonInterval(8, 7), RangeError);
});

test('con n = 7, «7 de 7 al 90 %» y «5 de 7 al 80 %» son NO CONCLUYENTES (no un logro ni un fallo)', () => {
  const a = coverageReport(7, 7, 0.9), b = coverageReport(5, 7, 0.8);
  assert.equal(a.verdict, 'NO_CONCLUYENTE_POCOS_CASOS'); assert.equal(b.verdict, 'NO_CONCLUYENTE_POCOS_CASOS');
  assert.ok(a.casesNeededFor > 30, `hacen falta ≈${a.casesNeededFor} casos para un IC de ±10 pp`);
  assert.equal(coverageReport(40, 100, 0.9).verdict, 'INFRACOBERTURA');
  assert.equal(coverageReport(180, 200, 0.9).verdict, 'COMPATIBLE_CON_NOMINAL');
});

test('motor de incendios: la cobertura LOFO lleva su veredicto estadístico (puntos sintéticos de forma conocida)', async () => {
  const { looCoverage } = await import('../src/fire-cases.mjs');
  const pts = [['a', 20, 2.1], ['a', 30, 3.3], ['b', 25, 2.4], ['c', 40, 4.6], ['d', 15, 1.4], ['e', 35, 3.9], ['e', 22, 2.0]].map(([caso, u10Kmh, rosKmh]) => ({ caso, u10Kmh, rosKmh }));
  const r = looCoverage(pts, { level: 0.9 });
  assert.equal(r.n, 7); assert.ok(r.calibracion);
  assert.equal(r.calibracion.verdict, 'NO_CONCLUYENTE_POCOS_CASOS');
});
