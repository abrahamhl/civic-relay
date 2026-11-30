import test from 'node:test';
import assert from 'node:assert/strict';
import { buildScenario, simulateRun, BEARERS, DEFAULT_TEXT, seedFromNow } from '../src/redundancy-scenario.mjs';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('escenario por defecto: exacto, greedy y uniforme reproducen la resolución', () => {
  const s = buildScenario();
  close(s.exact.probability, 0.9712045);
  close(s.greedy.probability, 0.926128);
  close(s.uniform.probability, 0.8545645);
  assert.equal(s.exact.counts.find((c) => c.id === 'LTE').count, 7);
  assert.equal(s.exact.counts.find((c) => c.id === 'ACU').count, 0);
  assert.ok(s.excluded.some((e) => e.id === 'ACU'));
  assert.ok(s.improvedVsGreedy > 0);
  assert.ok(s.improvedVsUniform > 0);
});

test('apagón correlacionado: el exacto reparte y el greedy naive se hunde', () => {
  const s = buildScenario({ failureModel: 'CORRELATED_PATH_OUTAGE' });
  close(s.exact.probability, 0.865);
  close(s.greedy.probability, 0.4);
  assert.equal(s.exact.counts.find((c) => c.id === 'SAT').count, 3);
  assert.equal(s.exact.counts.find((c) => c.id === 'LTE').count, 3);
  assert.equal(s.greedy.counts.find((c) => c.id === 'BLE').count, 7);
});

test('simulación con q=1 reconstruye el texto con Reed-Solomon real', () => {
  const bearers = [{ id: 'ONE', label: 'Único', q: 1, latencyMs: 100, color: '#fff', kind: 'lte' }];
  const s = buildScenario({ bearers, k: 3, budget: 3, deadlineMs: 1000 });
  close(s.exact.probability, 1);
  const r = simulateRun({ scenario: s, seed: 7, text: 'hola mundo' });
  assert.equal(r.ok, true);
  assert.equal(r.decodedText, 'hola mundo');
  assert.equal(r.received, 3);
  assert.equal(r.needed, 3);
  assert.equal(r.decodeError, null);
});

test('simulación con q=0.5 produce éxitos y fallos, y nunca afirma de más', () => {
  const bearers = [{ id: 'ONE', label: 'Único', q: 0.5, latencyMs: 100, color: '#fff', kind: 'lte' }];
  const s = buildScenario({ bearers, k: 2, budget: 2, deadlineMs: 1000 });
  close(s.exact.probability, 0.25);
  let successes = 0, failures = 0;
  for (let seed = 1; seed <= 50; seed++) {
    const r = simulateRun({ scenario: s, seed });
    if (r.ok) { successes++; assert.equal(r.decodedText, DEFAULT_TEXT); assert.ok(r.received >= 2); assert.equal(r.decodeError, null); }
    else { failures++; assert.ok(r.received < 2 || r.decodeError); assert.equal(r.decodedText, null); }
  }
  assert.ok(successes > 0, 'debe haber al menos un éxito en 50 semillas');
  assert.ok(failures > 0, 'debe haber al menos un fallo en 50 semillas');
});

test('misma semilla = misma simulación; el modelo y el MDS quedan declarados', () => {
  const s = buildScenario({ failureModel: 'CORRELATED_PATH_OUTAGE' });
  const a = simulateRun({ scenario: s, seed: 123 });
  const b = simulateRun({ scenario: s, seed: 123 });
  assert.deepEqual(a.arrivals, b.arrivals);
  assert.equal(a.ok, b.ok);
  assert.equal(a.correlation, 'CORRELATED_PATH_OUTAGE');
  assert.equal(a.mds, 'Reed-Solomon GF(256)');
  assert.ok(a.modelProbability >= 0 && a.modelProbability <= 1);
  assert.equal(typeof seedFromNow(1), 'number');
});

test('sin camino dentro del plazo el escenario es infeasible y no se inventa nada', () => {
  const s = buildScenario({ deadlineMs: 50 });
  assert.equal(s.exact.feasible, false);
  assert.equal(s.exact.reason, 'NO_PATH_WITHIN_DEADLINE');
  assert.equal(s.uniform.probability, 0);
  const r = simulateRun({ scenario: s, seed: 1 });
  assert.equal(r.ok, false);
  assert.equal(r.received, 0);
});

test('todos los portadores por defecto están declarados como escenario', () => {
  assert.equal(BEARERS.length, 4);
  assert.ok(BEARERS.every((b) => b.q >= 0 && b.q <= 1 && b.latencyMs >= 0 && b.color && b.label));
});
