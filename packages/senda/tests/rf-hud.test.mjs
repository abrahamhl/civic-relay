import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitPathLoss, rssiToRange, locateJoint, learnEnvironment, motionState, calibrateStep, warmer, classifyDevice, stepForward, bearingTo } from '../src/rf-hud.mjs';

// Escenario de PRUEBA: el «mundo» tiene un modelo que el algoritmo NO conoce; debe recuperarlo de las medidas.
const TRUE = { p1m: -47, n: 2.8 };
const rssiAt = (e, p) => TRUE.p1m - 10 * TRUE.n * Math.log10(Math.max(0.3, Math.hypot(e.x - p.x, e.y - p.y)));
const OPT = { minPlaces: 5, minSpreadM: 3, stepM: 0.25, nMin: 1.5, nMax: 6, searchM: 15 };
let seed = 11; const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) { seed = (seed * 16807) % 2147483647; u += seed / 2147483647; } return (u - 3) * 1.41; };

test('regresión exacta: recupera P1m y n con distancias conocidas', () => {
  const f = fitPathLoss([1, 2, 3, 5, 8].map((d) => ({ d, rssi: TRUE.p1m - 10 * TRUE.n * Math.log10(d) })));
  assert.ok(Math.abs(f.p1m - TRUE.p1m) < 1e-6 && Math.abs(f.n - TRUE.n) < 1e-6);
  assert.ok(f.sigmaDb < 1e-6);
  assert.equal(fitPathLoss([{ d: 2, rssi: -60 }, { d: 2, rssi: -61 }]), null, 'misma distancia: indeterminado');
});

test('posición y modelo a la vez, sin parámetros supuestos (A → B → C …)', () => {
  const e = { x: 5, y: 7 };
  const path = [[0, 0], [2, 0], [4, 0], [6, 0], [6, 2], [6, 4], [4, 4]].map(([x, y]) => ({ x, y, rssi: rssiAt(e, { x, y }) }));
  const r = locateJoint(path, OPT);
  assert.equal(r.state, 'LOCALIZADO', JSON.stringify(r));
  assert.ok(Math.hypot(r.x - e.x, r.y - e.y) < 0.6, JSON.stringify(r));
  assert.ok(Math.abs(r.model.n - TRUE.n) < 0.3, `n estimado ${r.model.n}`);
  assert.ok(Math.abs(r.model.p1m - TRUE.p1m) < 2.5, `P1m estimado ${r.model.p1m}`);
  assert.equal(r.model.basis, 'MEDIDO_EN_ESTA_SESION');
});

test('con ruido real de 4 dB: σ medida ≈ ruido y solución dentro del área de búsqueda', () => {
  const e = { x: -3, y: 6 }; const path = [];
  for (let i = 0; i <= 16; i++) { const p = i <= 8 ? { x: i * 0.75, y: 0 } : { x: 6, y: (i - 8) * 0.75 }; for (let k = 0; k < 3; k++) path.push({ ...p, rssi: rssiAt(e, p) + 4 * gauss() }); }
  const r = locateJoint(path, OPT);
  assert.ok(['LOCALIZADO', 'FUERA_DE_ALCANCE'].includes(r.state), JSON.stringify(r));
  if (r.state === 'LOCALIZADO') assert.ok(r.model.sigmaDb > 1.5 && r.model.sigmaDb < 6, `σ medida ${r.model.sigmaDb}`);
});

test('sin geometría suficiente no inventa posición: MIDIENDO con lo que falta', () => {
  const r = locateJoint([{ x: 0, y: 0, rssi: -60 }, { x: 0.4, y: 0, rssi: -61 }], OPT);
  assert.equal(r.state, 'MIDIENDO'); assert.equal(r.needPlaces, 5);
  assert.throws(() => locateJoint([], {}), /declarado/);
});

test('entorno aprendido de emisores localizados; distancia solo con modelo medido', () => {
  const env = learnEnvironment([{ state: 'LOCALIZADO', places: 6, model: { n: 2.8, sigmaDb: 4 } }, { state: 'LOCALIZADO', places: 4, model: { n: 2.4, sigmaDb: 3 } }, { state: 'MIDIENDO' }]);
  assert.equal(env.emitters, 2); assert.ok(Math.abs(env.n - 2.64) < 0.01);
  assert.equal(learnEnvironment([{ state: 'MIDIENDO' }]), null);
  const r = rssiToRange(-75, { p1m: -47, n: 2.8, sigmaDb: 4 }); assert.ok(r.d > 9 && r.d < 11);
});

test('movimiento por estadística (t de la pendiente y varianza frente al reposo medido)', () => {
  const still = Array.from({ length: 12 }, (_, i) => ({ t: i * 1000, rssi: -60 + 2 * gauss() }));
  const coming = Array.from({ length: 12 }, (_, i) => ({ t: i * 1000, rssi: -82 + 1.5 * i + gauss() }));
  assert.equal(motionState(still, { observerMovedM: 0, stillMaxM: 0.5, restSdDb: 2 }).state, 'QUIETO');
  const m = motionState(coming, { observerMovedM: 0, stillMaxM: 0.5 }); assert.equal(m.state, 'SE_MUEVE'); assert.equal(m.why, 'se acerca');
  assert.equal(motionState(coming, { observerMovedM: 2, stillMaxM: 0.5 }).state, 'INCIERTO');
});

test('paso calibrado con distancia medida; frío/caliente', () => {
  assert.deepEqual(calibrateStep({ distanceM: 14, steps: 20 }).stepM, 0.7);
  assert.equal(calibrateStep({ distanceM: 14, steps: 2 }), null);
  assert.equal(warmer(-70, -64, 2).trend, 'MAS_CERCA'); assert.equal(warmer(-70, -69, 2).trend, 'IGUAL');
  const p = stepForward({ x: 0, y: 0 }, 90, 0.7); assert.ok(Math.abs(p.x - 0.7) < 1e-9);
  assert.equal(bearingTo({ x: 0, y: 0 }, { x: 0, y: 5 }).bearingDeg, 0);
});

test('clasificación con motivo y confianza', () => {
  assert.equal(classifyDevice({ kind: 'ble', company: 76, appleType: 0x12 }).type, 'LOCALIZADOR');
  assert.equal(classifyDevice({ kind: 'ble', services: ['FE2C'] }).type, 'DISPOSITIVO_ANDROID');
  assert.equal(classifyDevice({ kind: 'wifi', hotspot: true }).type, 'MOVIL_HOTSPOT');
  assert.equal(classifyDevice({ kind: 'ble' }).confidence, 'BAJA');
});

test('Monte Carlo: la región del 95 % cubre la posición real en ≥ 90 % de 120 casos aleatorios', () => {
  let s2 = 42; const u = () => (s2 = (s2 * 16807) % 2147483647) / 2147483647; const g = () => { let s = 0; for (let i = 0; i < 6; i++) s += u(); return (s - 3) * 1.41; };
  let inside = 0, tot = 0;
  for (let t = 0; t < 120; t++) {
    const M = { p1m: -40 - 15 * u(), n: 1.8 + 2 * u() }, e = { x: -6 + 12 * u(), y: 2 + 8 * u() }, sig = 2 + 4 * u();
    const path = []; for (let i = 0; i <= 16; i++) { const p = i <= 8 ? { x: i * 0.75, y: 0 } : { x: 6, y: (i - 8) * 0.75 }; for (let k = 0; k < 3; k++) path.push({ ...p, rssi: M.p1m - 10 * M.n * Math.log10(Math.max(0.3, Math.hypot(e.x - p.x, e.y - p.y))) + sig * g() }); }
    const r = locateJoint(path, { ...OPT, stepM: 0.5 }); if (r.state !== 'LOCALIZADO') continue;
    tot++; if (Math.hypot(r.x - e.x, r.y - e.y) <= r.errorM) inside++;
    assert.ok(r.ellipse.a >= r.ellipse.b);
  }
  assert.ok(tot >= 80, `casos localizados ${tot}`);
  assert.ok(inside / tot >= 0.9, `cobertura ${(inside / tot).toFixed(3)}`);
});
