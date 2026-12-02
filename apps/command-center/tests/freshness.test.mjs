/** Auditoría P2-5: antigüedad visible de la instantánea y filas accesibles por teclado. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { snapshotFreshness, selectableRowProps } from '../src/data/freshness.mjs';

const NOW = Date.parse('2026-12-02T08:00:00Z');
test('instantánea antigua se marca STALE con su edad; sin fecha → UNKNOWN', () => {
  const r = snapshotFreshness('2026-11-23T13:21:50.142Z', NOW);
  assert.equal(r.state, 'STALE'); assert.equal(r.ageDays, 8); assert.match(r.label, /no es un dato en vivo/);
  assert.equal(snapshotFreshness('2026-12-01T09:00:00Z', NOW).state, 'SNAPSHOT');
  assert.equal(snapshotFreshness('basura', NOW).state, 'UNKNOWN');
  assert.equal(snapshotFreshness(undefined, NOW).ageDays, null);
});
test('Enter y Espacio activan la fila; otras teclas no', () => {
  let n = 0; const p = selectableRowProps(() => n++, true);
  const ev = (key) => ({ key, preventDefault() {} });
  p.onKeyDown(ev('Enter')); p.onKeyDown(ev(' ')); p.onKeyDown(ev('a'));
  assert.equal(n, 2); assert.equal(p.tabIndex, 0); assert.equal(p['aria-pressed'], true);
});
