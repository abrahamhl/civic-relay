// Validación del propio simulador: el Monte Carlo reproduce la binomial exacta y los nodos reales coinciden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkRs, epidemic, rsAnalytic } from './_dtn-sim.mjs';

test('simulador RS: Monte Carlo ≈ binomial exacta (|Δ| < 0,01) y nodos reales dentro de 4 errores típicos', async () => {
  const r = await linkRs({ k: 8, m: 4, losses: [0.2, 0.33], trials: 50000, realTrials: 120 });
  for (const row of r.rows) {
    assert.ok(Math.abs(row.monteCarlo - row.analytic) < 0.01, JSON.stringify(row));
    const se = Math.sqrt((row.analytic * (1 - row.analytic)) / 120);
    assert.ok(Math.abs(row.realNodes - row.analytic) < 4 * se + 1e-9, JSON.stringify(row));
  }
  assert.ok(Math.abs(rsAnalytic(8, 12, 0) - 1) < 1e-12);
});
test('simulador epidémico: con pérdida del 20 % la alerta llega a todos; con partición la CRL acaba revocando la falsa', async () => {
  const a = await epidemic({ nodes: 12, rounds: 40, q: 0.5, p: 0.2, roundSec: 600 });
  assert.ok(a.roundAllReal != null);
  const b = await epidemic({ nodes: 12, rounds: 60, q: 0.5, p: 0.2, roundSec: 600, partition: { from: 0, to: 20, injectFakeAt: 3, compromiseRound: 2, crlAt: 5 } });
  assert.ok(b.roundNoFakeActive != null && b.roundNoFakeActive >= 20);
});
