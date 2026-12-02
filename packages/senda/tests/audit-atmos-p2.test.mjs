/** Auditoría 7c7f8a9 — P2-3: la GFS no extrapola fuera de la rejilla; los campos rellenados se declaran. Rejilla sintética. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { gfsProfile } from '../src/atmos3d.mjs';

const grid = { lats: [41, 40], lons: [-4, -3] };
const F = (v) => [[v, v], [v, v]];
const time = { validUTC: '2026-11-30T12:00Z', fields: { 'HGT@1000 mb': F(100), 'TMP@1000 mb': F(290), 'HGT@surface': F(0) } };

test('P2-3: dentro de la rejilla interpola y declara los campos rellenados', () => {
  const p = gfsProfile(time, grid, 40.5, -3.5);
  assert.equal(p.all.length, 1);
  assert.ok(p.assumedFields.includes('RH@1000 mb'), 'la HR rellenada se declara');
  assert.ok(!p.assumedFields.includes('TMP@1000 mb'));
});

test('P2-3: fuera de la rejilla lanza en lugar de extrapolar', () => {
  assert.throws(() => gfsProfile(time, grid, 45, -3.5), /fuera de la rejilla/);
  assert.throws(() => gfsProfile(time, grid, 40.5, 0), /fuera de la rejilla/);
  assert.doesNotThrow(() => gfsProfile(time, grid, 40, -3), 'el borde exacto es válido');
});
