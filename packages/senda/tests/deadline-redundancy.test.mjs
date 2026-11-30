import test from 'node:test';
import assert from 'node:assert/strict';
import {
  binomialCapped, probabilityFor, allocateExact, allocateGreedy, bruteForceAllocation,
  minBudgetForTarget, deadlineFrontier, assignShards, fsdDominates,
} from '../src/deadline-redundancy.mjs';
import { encodeShards, decodeShards } from '../src/erasure.mjs';

const choose = (n, j) => {
  let r = 1;
  for (let i = 1; i <= j; i++) r = (r * (n - j + i)) / i;
  return r;
};
const lcg = (seed) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };

test('binomialCapped coincide con la binomial exacta, incluidos q=0 y q=1', () => {
  for (const [c, q, k] of [[5, 0.3, 2], [10, 0.9, 4], [8, 0.5, 8], [3, 0, 2], [3, 1, 2]]) {
    const got = binomialCapped(c, q, k);
    const want = new Array(k + 1).fill(0);
    for (let j = 0; j <= c; j++) {
      const p = q === 0 ? (j === 0 ? 1 : 0) : q === 1 ? (j === c ? 1 : 0) : choose(c, j) * q ** j * (1 - q) ** (c - j);
      want[Math.min(k, j)] += p;
    }
    for (let j = 0; j <= k; j++) assert.ok(Math.abs(got[j] - want[j]) < 1e-12, `c=${c} q=${q} k=${k} j=${j}: ${got[j]} vs ${want[j]}`);
  }
});

test('probabilityFor coincide con enumeración directa en ambos modelos de fallo', () => {
  const paths = [
    { id: 'A', successProbability: 0.5, latencyMs: 10 },
    { id: 'B', successProbability: 0.8, latencyMs: 20 },
  ];
  const counts = [2, 1];
  // Independiente: enumera los 3 fragmentos.
  let wantInd = 0;
  for (let mask = 0; mask < 8; mask++) {
    let prob = 1, succ = 0;
    for (let e = 0; e < 3; e++) {
      const q = e < 2 ? 0.5 : 0.8;
      const ok = (mask >> e) & 1;
      prob *= ok ? q : 1 - q;
      succ += ok;
    }
    if (succ >= 2) wantInd += prob;
  }
  assert.ok(Math.abs(probabilityFor({ paths, counts, k: 2, failureModel: 'INDEPENDENT_SHARDS' }) - wantInd) < 1e-12);
  // Correlacionado: enumera qué portadores caen.
  let wantCor = 0;
  for (let mask = 0; mask < 4; mask++) {
    const okA = !!(mask & 1), okB = !!(mask & 2);
    const prob = (okA ? 0.5 : 0.5) * (okB ? 0.8 : 0.2);
    if ((okA ? 2 : 0) + (okB ? 1 : 0) >= 2) wantCor += prob;
  }
  assert.ok(Math.abs(probabilityFor({ paths, counts, k: 2, failureModel: 'CORRELATED_PATH_OUTAGE' }) - wantCor) < 1e-12);
});

test('DP exacto con poda FSD coincide con fuerza bruta en instancias pequeñas', () => {
  const rand = lcg(12345);
  for (let t = 0; t < 60; t++) {
    const paths = Array.from({ length: 3 }, (_, i) => ({
      id: `P${i}`, successProbability: 0.05 + 0.9 * rand(), latencyMs: 50 + 1000 * rand(),
    }));
    for (const failureModel of ['INDEPENDENT_SHARDS', 'CORRELATED_PATH_OUTAGE']) {
      const a = allocateExact({ paths, k: 2, budget: 5, failureModel });
      const b = bruteForceAllocation({ paths, k: 2, budget: 5, failureModel });
      assert.equal(a.feasible, true);
      assert.equal(b.feasible, true);
      assert.ok(Math.abs(a.probability - b.probability) < 1e-12, `${failureModel} t=${t}: ${a.probability} vs ${b.probability}`);
    }
  }
});

test('el plazo excluye portadores lentos y no inventa una entrega sin camino', () => {
  const paths = [
    { id: 'BLE', successProbability: 0.9, latencyMs: 100 },
    { id: 'SAT', successProbability: 0.95, latencyMs: 5000 },
  ];
  const r = allocateExact({ paths, k: 2, budget: 4, deadlineMs: 1000 });
  assert.equal(r.feasible, true);
  assert.equal(r.counts.find((c) => c.id === 'SAT').count, 0);
  assert.ok(r.maxLatencyMs <= 1000);
  const none = allocateExact({ paths, k: 2, budget: 4, deadlineMs: 50 });
  assert.equal(none.feasible, false);
  assert.equal(none.reason, 'NO_PATH_WITHIN_DEADLINE');
});

test('la probabilidad de ≥k NO es submodular: el greedy no tiene garantía (1−1/e)', () => {
  // Contraejemplo determinista: q=1, k=2. S=∅, T={A}, se añade B.
  const paths = [
    { id: 'A', successProbability: 1, latencyMs: 1 },
    { id: 'B', successProbability: 1, latencyMs: 1 },
  ];
  const f = (counts) => probabilityFor({ paths, counts, k: 2 });
  const margSmall = f([0, 1]) - f([0, 0]);
  const margLarge = f([1, 1]) - f([1, 0]);
  assert.equal(margSmall, 0);
  assert.equal(margLarge, 1);
  assert.ok(margSmall < margLarge, 'la ganancia marginal crece: no hay submodularidad');
});

test('el DP funciona con el código Reed-Solomon MDS real (cualquier k fragmentos)', () => {
  const paths = [
    { id: 'LTE', successProbability: 0.9, latencyMs: 100 },
    { id: 'SAT', successProbability: 0.8, latencyMs: 200 },
    { id: 'BLE', successProbability: 0.7, latencyMs: 300 },
  ];
  const r = allocateExact({ paths, k: 3, budget: 6, deadlineMs: 1000 });
  assert.equal(r.feasible, true);
  assert.ok(r.totalBlocks >= 3 && r.totalBlocks <= 6);
  const data = Uint8Array.from({ length: 300 }, (_, i) => (i * 17) & 255);
  const enc = encodeShards(data, 3, r.totalBlocks);
  const idx = [enc.n - 1, 0, Math.max(1, enc.n - 2)];
  const got = decodeShards(idx.map((index) => ({ index, data: enc.shards[index] })), { k: 3, len: data.length });
  assert.deepEqual(got, data);
  assert.throws(() => decodeShards(idx.slice(0, 2).map((index) => ({ index, data: enc.shards[index] })), { k: 3, len: data.length }), /faltan fragmentos/);
});

test('presupuesto mínimo para un objetivo y frontera de plazos', () => {
  const paths = [
    { id: 'A', successProbability: 0.9, latencyMs: 100 },
    { id: 'B', successProbability: 0.8, latencyMs: 200 },
  ];
  const r = minBudgetForTarget({ paths, k: 2, target: 0.99, maxBudget: 8 });
  assert.equal(r.feasible, true);
  assert.ok(r.probability >= 0.99 - 1e-12);
  assert.ok(r.minBudget >= 2);
  const impossible = minBudgetForTarget({ paths, k: 2, target: 1, maxBudget: 6 });
  assert.equal(impossible.feasible, false);
  assert.equal(impossible.reason, 'TARGET_NOT_REACHED');
  const front = deadlineFrontier({ paths, k: 2, budget: 4, deadlines: [150, 1000] });
  assert.equal(front.length, 2);
  assert.ok(front[1].probability >= front[0].probability - 1e-12);
});

test('assignShards reparte exactamente n fragmentos y valida la entrada', () => {
  assert.deepEqual(assignShards([2, 0, 3]), [0, 0, 2, 2, 2]);
  assert.deepEqual(assignShards([{ count: 1 }, { count: 2 }]), [0, 1, 1]);
  assert.throws(() => assignShards([1.5]), /entero/);
});

test('entradas inválidas fallan en voz alta', () => {
  assert.throws(() => allocateExact({ paths: [{ id: 'A', successProbability: 1.2, latencyMs: 1 }], k: 1, budget: 1 }), /successProbability/);
  assert.throws(() => allocateExact({ paths: [{ id: 'A', successProbability: 0.5, latencyMs: 1 }], k: 1, budget: 1, failureModel: 'MAGIC' }), /failureModel/);
  assert.equal(allocateExact({ paths: [{ id: 'A', successProbability: 0.5, latencyMs: 1 }], k: 3, budget: 2 }).reason, 'BUDGET_BELOW_K');
  assert.throws(() => probabilityFor({ paths: [{ id: 'A', successProbability: 0.5, latencyMs: 1 }], counts: [1, 0], k: 1 }), /counts/);
});

test('la poda FSD es conservadora: una distribución dominada nunca gana', () => {
  const a = Float64Array.from([0, 0, 1]); // ≥2 con prob 1
  const b = Float64Array.from([0.2, 0.3, 0.5]);
  assert.equal(fsdDominates(a, b, 2), true);
  assert.equal(fsdDominates(b, a, 2), false);
  const g = allocateGreedy({
    paths: [{ id: 'A', successProbability: 0.9, latencyMs: 1 }, { id: 'B', successProbability: 0.8, latencyMs: 1 }],
    k: 2, budget: 4,
  });
  assert.equal(g.feasible, true);
  assert.ok(g.probability > 0 && g.probability <= 1);
});

test('en apagón correlacionado, capar cada portador en k no cambia la probabilidad', () => {
  const paths = [
    { id: 'A', successProbability: 0.8, latencyMs: 1 },
    { id: 'B', successProbability: 0.6, latencyMs: 2 },
  ];
  for (const counts of [[7, 0], [5, 3], [9, 9], [1, 7]]) {
    const capped = counts.map((c) => Math.min(c, 3));
    const p1 = probabilityFor({ paths, counts, k: 3, failureModel: 'CORRELATED_PATH_OUTAGE' });
    const p2 = probabilityFor({ paths, counts: capped, k: 3, failureModel: 'CORRELATED_PATH_OUTAGE' });
    assert.ok(Math.abs(p1 - p2) < 1e-12, `${counts} vs ${capped}: ${p1} vs ${p2}`);
  }
  const r = allocateExact({ paths, k: 3, budget: 9, failureModel: 'CORRELATED_PATH_OUTAGE' });
  assert.ok(r.counts.every((c) => c.count <= 3), 'ningún portador debe superar k bajo apagón correlacionado');
});

test('empate exacto de probabilidad: gana el portador de menor latencia sea cual sea el orden de entrada', () => {
  const fast = { id: 'FAST', successProbability: 0.6, latencyMs: 200 };
  const slow = { id: 'SLOW', successProbability: 0.6, latencyMs: 800 };
  for (const paths of [[fast, slow], [slow, fast]]) {
    const r = allocateExact({ paths, k: 1, budget: 1, deadlineMs: 1000 });
    assert.equal(r.counts.find((c) => c.id === 'FAST').count, 1);
    assert.equal(r.counts.find((c) => c.id === 'SLOW').count, 0);
    assert.equal(r.maxLatencyMs, 200);
  }
});
