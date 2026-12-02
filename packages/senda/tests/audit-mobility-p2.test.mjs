/** Auditoría 7c7f8a9 — P2-4 (movilidad). Datos SINTÉTICOS de prueba. */
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { buildGraph, onewayOf } from '../src/route-planner.mjs';
import { buildRailEmergencyBeacon, verifyRailEmergencyBeacon } from '../src/rail-advanced-safety.mjs';
import { fusePosition } from '../src/vehicle-link.mjs';

const net = { coords: [[0, 0], [0.001, 0], [0.002, 0]], ways: [
  { n: [0, 1], hw: 'residential', oneway: 'yes' },
  { n: [1, 2], hw: 'residential', oneway: '-1' },
] };

test('P2-4: en coche se respeta oneway (yes / -1); a pie no', () => {
  const car = buildGraph(net, 'car');
  const has = (g, a, b) => (g.adj.get(a) ?? []).some((e) => e.to === b);
  assert.equal(has(car, 0, 1), true); assert.equal(has(car, 1, 0), false, 'antes: se podía ir contra dirección');
  assert.equal(has(car, 2, 1), true); assert.equal(has(car, 1, 2), false);
  const foot = buildGraph(net, 'foot');
  assert.equal(has(foot, 1, 0), true);
  assert.equal(car.onewayUnknownWays, 0);
  assert.equal(buildGraph({ ...net, ways: [{ n: [0, 1], hw: 'residential' }] }, 'car').onewayUnknownWays, 1, 'desconocido se declara');
  assert.equal(onewayOf({ oneway: 'no' }), 0);
});

test('P2-4: la baliza ferroviaria exige clave explícita y rechaza la publicada', () => {
  const data = { trainId: 'T1', pk: 1000, lat: 40, lon: -3, trappedCount: 1, severeCount: 0, seq: 2 };
  assert.throws(() => buildRailEmergencyBeacon(data), /obligatoria/);
  assert.throws(() => buildRailEmergencyBeacon({ ...data, sharedKey: 'SENDA-RAIL-AUTH-KEY-2026' }), /publicada/);
  assert.throws(() => buildRailEmergencyBeacon({ ...data, sharedKey: 'corta' }), /16 bytes/);
  const key = randomBytes(24).toString('base64url'); // generada en ejecución (sin literal tipo secreto)
  const b = buildRailEmergencyBeacon({ ...data, sharedKey: key });
  assert.equal(b.security.macBits, 32);
  assert.equal(verifyRailEmergencyBeacon(b.rawHex, key, 1).valid, true);
  assert.equal(verifyRailEmergencyBeacon(b.rawHex, undefined, 1).reason, 'CLAVE_AUSENTE_O_DEBIL');
});

test('P2-4: fusePosition con una sola distancia (no observable) no devuelve NaN/Infinity', () => {
  const r = fusePosition([{ kind: 'range', lat: 40, lon: -3, rangeM: 100, sdM: 1 }]);
  assert.equal(r.observable, false);
  assert.equal(r.lat, null);
  const ok = fusePosition([{ kind: 'gnss', lat: 40, lon: -3, sdM: 5 }]);
  assert.equal(ok.observable, true);
  assert.ok(Number.isFinite(ok.lat) && Number.isFinite(ok.majorM));
});
