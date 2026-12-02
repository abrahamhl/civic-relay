// Auditoría de calibración 2026-12-01 · escáner de radio (rf-hud.mjs). Pruebas de regresión de los fallos encontrados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { f95p2, locateJoint, locateByRanges, learnEnvironment, warmer, calibrateStep, rssiToRange } from '../src/rf-hud.mjs';

// Generador determinista (Park–Miller) y gaussiana aproximada (suma de 6 uniformes): la simulación es reproducible.
const rng = (seed) => { let s = seed; const u = () => (s = (s * 16807) % 2147483647) / 2147483647; return { u, g: () => { let t = 0; for (let i = 0; i < 6; i++) t += u(); return (t - 3) * 1.41; } }; };
const inEllipse = (r, e) => {
  const dx = e.x - r.x, dy = e.y - r.y, a = (r.ellipse.angleDeg * Math.PI) / 180;
  const p = dx * Math.cos(a) + dy * Math.sin(a), q = -dx * Math.sin(a) + dy * Math.cos(a);
  return (p / r.ellipse.a) ** 2 + (q / r.ellipse.b) ** 2 <= 1;
};
// Mismo escenario que la pieza viva de /senda/medir (SIMULACIÓN): P1m −47 dBm, n 2,8, σ 4 dB; RTT σ 1 m.
const MEDIR = { p1m: -47, n: 2.8, sigmaDb: 4, rttSdM: 1 };
const OPT_MEDIR = { minPlaces: 5, minSpreadM: 3, stepM: 0.5, nMin: 1.5, nMax: 6, searchM: 14 };

test('F(2,ν;0,95) exacta coincide con la tabla publicada (antes «3 + 12/ν» daba 15 con ν = 1)', () => {
  // Valores de tabla F (α = 0,05, 2 grados en el numerador).
  for (const [nu, ref] of [[1, 199.5], [2, 19.0], [3, 9.55], [4, 6.94], [5, 5.79], [10, 4.10], [20, 3.49], [120, 3.07]]) {
    assert.ok(Math.abs(f95p2(nu) - ref) / ref < 0.005, `ν=${nu}: ${f95p2(nu)} frente a ${ref}`);
  }
});

test('con pocos lugares la región del 95 % no se encoge de forma ficticia: cubre la verdad y avisa si queda abierta', () => {
  const { u, g } = rng(7);
  let tot = 0, inside = 0, clipped = 0;
  for (let t = 0; t < 200; t++) {
    const e = { x: 13 + u() * 9, y: 4 + u() * 9 }; const pts = [];
    for (let k = 0; k < 5; k++) { const x = 1 + u() * 22, y = 1 + u() * 13, d = Math.max(0.3, Math.hypot(e.x - x, e.y - y)); for (let j = 0; j < 3; j++) pts.push({ x, y, rssi: MEDIR.p1m - 10 * MEDIR.n * Math.log10(d) + MEDIR.sigmaDb * g() }); }
    const r = locateJoint(pts, OPT_MEDIR); if (r.state !== 'LOCALIZADO') continue;
    tot++; if (inEllipse(r, e)) inside++; if (r.ellipse.clipped) clipped++;
  }
  assert.ok(tot >= 150, `casos ${tot}`);
  // Con 5 lugares (ν = 1) el fallo antiguo daba cobertura 91 % (< 95 % prometido). Ahora ≥ 95 %.
  assert.ok(inside / tot >= 0.95, `cobertura ${(inside / tot).toFixed(3)}`);
  // Y casi siempre la región toca el borde de búsqueda: se marca abierta en vez de fingir precisión.
  assert.ok(clipped / tot > 0.5, `abiertas ${clipped}/${tot}`);
});

test('cifra publicada en /senda/medir: cobertura con 10 puntos al azar (calculada aquí, no supuesta)', () => {
  let tot = 0, inside = 0;
  const { u: u2, g: g2 } = rng(20261201);
  for (let t = 0; t < 200; t++) {
    const e = { x: 13 + u2() * 9, y: 4 + u2() * 9 }; const pts = [];
    for (let k = 0; k < 10; k++) { const x = 1 + u2() * 22, y = 1 + u2() * 13, d = Math.max(0.3, Math.hypot(e.x - x, e.y - y)); for (let j = 0; j < 3; j++) pts.push({ x, y, rssi: MEDIR.p1m - 10 * MEDIR.n * Math.log10(d) + MEDIR.sigmaDb * g2() }); }
    const r = locateJoint(pts, OPT_MEDIR); if (r.state !== 'LOCALIZADO') continue;
    tot++; if (inEllipse(r, e)) inside++;
  }
  // Si cambia el algoritmo, esta prueba falla y hay que actualizar el texto de medir.html (veracidad).
  console.log(`# medir.cobertura: ${inside}/${tot} = ${(100 * inside / tot).toFixed(1)} %`);
  assert.deepEqual({ tot, inside }, MEDIR_COVERAGE);
});
const MEDIR_COVERAGE = { tot: 194, inside: 185 }; // 95,4 % (citado en medir.html)

test('cifra publicada en /senda/medir: error mediano con intensidad frente a tiempo de vuelo (recorrido en L, simulación)', () => {
  const { u, g } = rng(424242);
  const path = [[2, 2], [4, 2], [6, 2], [8, 2], [10, 2], [12, 2], [14, 2], [14, 4], [14, 6], [14, 8]];
  const eR = [], eT = [];
  for (let t = 0; t < 100; t++) {
    const e = { x: 13 + u() * 9, y: 4 + u() * 9 }, pts = [];
    for (const [x, y] of path) { const d = Math.max(0.3, Math.hypot(e.x - x, e.y - y)); for (let k = 0; k < 3; k++) pts.push({ x, y, rssi: MEDIR.p1m - 10 * MEDIR.n * Math.log10(d) + MEDIR.sigmaDb * g(), dM: Math.max(0, d + MEDIR.rttSdM * g()), sdM: MEDIR.rttSdM }); }
    const a = locateJoint(pts, OPT_MEDIR), b = locateByRanges(pts, { minPlaces: 3, minSpreadM: 2, stepM: 0.25, searchM: 14 });
    if (a.state === 'LOCALIZADO') eR.push(Math.hypot(a.x - e.x, a.y - e.y));
    if (b.state === 'LOCALIZADO') eT.push(Math.hypot(b.x - e.x, b.y - e.y));
  }
  const med = (v) => { const s = [...v].sort((p, q) => p - q); return +s[Math.floor(s.length / 2)].toFixed(1); };
  console.log(`# medir.mediana: intensidad ${med(eR)} m (n=${eR.length}) · RTT ${med(eT)} m (n=${eT.length})`);
  assert.deepEqual({ rssi: med(eR), rtt: med(eT), nR: eR.length, nT: eT.length }, MEDIR_MEDIANS);
  assert.ok(med(eT) < med(eR), 'el tiempo de vuelo debe mejorar a la intensidad');
});
const MEDIR_MEDIANS = { rssi: 3, rtt: 0.4, nR: 79, nT: 100 }; // citado en medir.html

test('región abierta: no alimenta el «entorno aprendido» (su n está mal determinado)', () => {
  const env = learnEnvironment([
    { state: 'LOCALIZADO', places: 6, model: { n: 2.8, sigmaDb: 4 }, ellipse: { clipped: false } },
    { state: 'LOCALIZADO', places: 5, model: { n: 5.9, sigmaDb: 1 }, ellipse: { clipped: true } },
  ]);
  assert.equal(env.emitters, 1); assert.equal(env.n, 2.8);
});

test('con 4 lugares (ν = 0) no hay región posible: sigue MIDIENDO aunque quien llama pida menos', () => {
  const { g } = rng(3); const e = { x: 4, y: 6 }, pts = [];
  for (const [x, y] of [[0, 0], [5, 0], [5, 5], [0, 5]]) for (let k = 0; k < 3; k++) pts.push({ x, y, rssi: -47 - 28 * Math.log10(Math.hypot(e.x - x, e.y - y)) + g() });
  const r = locateJoint(pts, { ...OPT_MEDIR, minPlaces: 3 });
  assert.equal(r.state, 'MIDIENDO'); assert.equal(r.needPlaces, 5);
});

test('RTT: emisor fuera del área de búsqueda se dice FUERA_DE_ALCANCE, no «localizado»', () => {
  const e = { x: 60, y: 0 }, pts = [];
  for (const [x, y] of [[0, 0], [3, 0], [3, 3], [0, 3]]) pts.push({ x, y, dM: Math.hypot(e.x - x, e.y - y), sdM: 0.5 });
  const r = locateByRanges(pts, { minPlaces: 3, minSpreadM: 2, stepM: 0.5, searchM: 10 });
  assert.equal(r.state, 'FUERA_DE_ALCANCE'); assert.equal(r.ellipse.clipped, true);
});

test('frío/caliente sin ruido medido no decide con 3 dB inventados', () => {
  assert.equal(warmer(-70, -64, null).trend, 'SIN_RUIDO_MEDIDO');
  assert.equal(warmer(-70, -64, undefined).deltaDb, 6);
  assert.equal(warmer(-70, -64, 2).trend, 'MAS_CERCA');
});

test('paso calibrado: incertidumbre propagada desde la del GPS; a mano queda «no medida» (null, nunca 0)', () => {
  const gps = calibrateStep({ distanceM: 20, steps: 28, distanceSdM: Math.hypot(5, 5) });
  assert.equal(gps.basis, 'MEDIDO_GPS'); assert.ok(Math.abs(gps.sdM - 7.071 / 28) < 0.002); assert.ok(gps.relErr > 0.3, 'GPS ±5 m en 20 m: > 30 % de error');
  const tape = calibrateStep({ distanceM: 10, steps: 14 });
  assert.equal(tape.sdM, null); assert.equal(tape.basis, 'MEDIDO_A_MANO');
});

test('distancia con modelo: n ≤ 0 se rechaza (antes devolvía Infinity/NaN a la ficha)', () => {
  assert.throws(() => rssiToRange(-70, { p1m: -45, n: 0, sigmaDb: 3 }), /n debe ser/);
});
