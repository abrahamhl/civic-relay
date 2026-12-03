import test from 'node:test';
import assert from 'node:assert/strict';
import { positionCrlb, locateMle } from '../src/rf-fisher.mjs';

// SIMULACIÓN DECLARADA: σ = 4 dB, n = 2.7, P0 = −62 dBm son valores de escenario, no medidas.
const SCN = { sigmaDb: 4, n: 2.7, p0: -62 };
function gauss(seed) { let s = seed >>> 0; const u = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) + 1) / 4294967297; return () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()); }
const walk = Array.from({ length: 30 }, (_, i) => [-12 + i * 0.9, (i % 5) * 2.5 - 5]); // recorrido del buscador
const truth = [3, 4];
const readsFor = (g) => walk.map((a) => ({ pos: a, rssi: SCN.p0 - 10 * SCN.n * Math.log10(Math.hypot(truth[0] - a[0], truth[1] - a[1])) + SCN.sigmaDb * g() }));
const starts = [[0, 0], [5, 8], [-5, 8], [5, -8], [-8, -2]];

test('Schur: desconocer P0 y n nunca mejora la cota; aquí la empeora de forma medible', () => {
  const c = positionCrlb(walk, truth, SCN);
  assert.ok(c.unknownModelM >= c.knownModelM - 1e-12);
  assert.ok(c.unknownModelM > 1.05 * c.knownModelM, `${c.knownModelM} vs ${c.unknownModelM}`);
  assert.throws(() => positionCrlb(walk, truth, { n: 2 }), /obligatorios/);
});

test('cota de Fisher: oráculo por diferencias finitas de la log-verosimilitud gaussiana', () => {
  const { fisher } = positionCrlb(walk.slice(0, 6), truth, SCN);
  const model = (th, a) => th[2] - 10 * th[3] * Math.log10(Math.hypot(th[0] - a[0], th[1] - a[1]));
  const th0 = [...truth, SCN.p0, SCN.n], h = 1e-5;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    let s = 0;
    for (const a of walk.slice(0, 6)) {
      const di = (model(th0.map((v, k) => v + (k === i ? h : 0)), a) - model(th0.map((v, k) => v - (k === i ? h : 0)), a)) / (2 * h);
      const dj = (model(th0.map((v, k) => v + (k === j ? h : 0)), a) - model(th0.map((v, k) => v - (k === j ? h : 0)), a)) / (2 * h);
      s += di * dj / SCN.sigmaDb ** 2;
    }
    assert.ok(Math.abs(s - fisher[i][j]) < 1e-4 * (1 + Math.abs(s)), `I[${i}][${j}]`);
  }
});

test('sin ruido, el estimador recupera posición, P0 y n exactos (sin ningún valor supuesto)', () => {
  const r = locateMle(readsFor(() => 0), { starts, maxIter: 200 });
  assert.ok(Math.hypot(r.pos[0] - 3, r.pos[1] - 4) < 1e-4);
  assert.ok(Math.abs(r.p0 - SCN.p0) < 1e-3 && Math.abs(r.n - SCN.n) < 1e-4);
});

test('Monte Carlo (simulación declarada, 300 ensayos): la región del 95 % contiene la verdad ≈ 95 % de las veces', () => {
  let inside = 0, se = 0; const T = 300;
  for (let t = 0; t < T; t++) {
    const r = locateMle(readsFor(gauss(17 + t * 7919)), { starts, maxIter: 100 });
    if (r.inside95(truth)) inside++;
    se += (r.pos[0] - 3) ** 2 + (r.pos[1] - 4) ** 2;
  }
  const cov = inside / T, rmse = Math.sqrt(se / T), crlb = positionCrlb(walk, truth, SCN);
  console.log(`cobertura 95 %: ${(cov * 100).toFixed(1)} % · RMSE ${rmse.toFixed(2)} m · CRLB conocido ${crlb.knownModelM.toFixed(2)} m · CRLB real ${crlb.unknownModelM.toFixed(2)} m (simulación)`);
  assert.ok(cov > 0.9 && cov < 0.99, `cobertura ${cov}`);
  // El error real respeta la cota con modelo desconocido (dentro del margen de 300 ensayos) y supera la optimista.
  assert.ok(rmse > 0.85 * crlb.unknownModelM);
  assert.ok(rmse > crlb.knownModelM);
});

test('parámetros del algoritmo obligatorios; con pocas lecturas no estima', () => {
  assert.throws(() => locateMle(readsFor(() => 0), {}), /obligatorios/);
  assert.equal(locateMle(readsFor(() => 0).slice(0, 4), { starts, maxIter: 10 }), null);
});
