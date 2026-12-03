import test from 'node:test';
import assert from 'node:assert/strict';
import { clopperPearsonLower, deliveryByDeadline, optimalForDeadline, channelAt } from '../src/deadline-curve.mjs';

// Trazas de ESCENARIO (simulación declarada), con la forma exacta que produce foreign-path › channelStats.
const STATS = {
  SMS: { received: 18, notReported: 2, latenciesS: [5, 6, 8, 9, 10, 12, 14, 15, 20, 22, 25, 30, 40, 55, 60, 90, 120, 600] },
  EMAIL: { received: 9, notReported: 1, latenciesS: [30, 45, 60, 70, 80, 120, 200, 300, 900] },
  QR_PAPER: { received: 4, notReported: 0, latenciesS: [1800, 2400, 3000, 3600] },
};

test('Clopper-Pearson: valores de referencia conocidos (x = n → α^(1/n); x = 0 → 0)', () => {
  assert.ok(Math.abs(clopperPearsonLower(10, 10, 0.05) - 0.05 ** (1 / 10)) < 1e-9);
  assert.equal(clopperPearsonLower(0, 10, 0.05), 0);
  // Monotonía en x
  for (let x = 1; x < 20; x++) assert.ok(clopperPearsonLower(x + 1, 20, 0.05) > clopperPearsonLower(x, 20, 0.05));
});

test('Clopper-Pearson: oráculo por cobertura exacta — P(X ≥ x | p = cota) = α', () => {
  const binomTail = (x, n, p) => { let s = 0, c = 1; for (let i = 0; i <= n; i++) { if (i > 0) c = (c * (n - i + 1)) / i; if (i >= x) s += c * p ** i * (1 - p) ** (n - i); } return s; };
  for (const [x, n] of [[3, 10], [7, 20], [15, 18], [1, 5]]) assert.ok(Math.abs(binomTail(x, n, clopperPearsonLower(x, n, 0.05)) - 0.05) < 1e-9, `${x}/${n}`);
});

test('CDF empírica cuenta lo no constatado como no entregado', () => {
  assert.deepEqual(channelAt(STATS.SMS, 60), { ok: 15, trials: 20, p: 0.75 });
  assert.equal(channelAt(STATS.QR_PAPER, 60).p, 0);
});

test('la cota inferior nunca supera la estimación puntual y la probabilidad crece con el plazo', () => {
  let prev = -1;
  for (const t of [10, 30, 60, 120, 600, 3600]) {
    const r = deliveryByDeadline(STATS, { SMS: 3, EMAIL: 2, QR_PAPER: 1 }, { k: 2, deadlineS: t, alpha: 0.05 });
    assert.ok(r.lower <= r.point + 1e-12);
    assert.ok(r.point >= prev - 1e-12); prev = r.point;
    assert.ok(Math.abs(r.simultaneousConfidence - 0.85) < 1e-12);
  }
});

test('reparto óptimo exacto = búsqueda independiente por fuerza bruta con evaluación propia', () => {
  const q = { k: 2, deadlineS: 120, alpha: 0.05, target: 0.95, maxShards: 9 };
  const r = optimalForDeadline(STATS, q);
  assert.ok(r.n !== null);
  // Oráculo: recalcula la cola Poisson-binomial con convolución directa y recorre todos los repartos.
  const lowers = Object.fromEntries(Object.entries(STATS).map(([c, s]) => { const a = channelAt(s, q.deadlineS); return [c, clopperPearsonLower(a.ok, a.trials, q.alpha)]; }));
  const tail = (ps, k) => { let d = [1]; for (const p of ps) { const nx = new Array(d.length + 1).fill(0); d.forEach((v, i) => { nx[i] += v * (1 - p); nx[i + 1] += v * p; }); d = nx; } return d.slice(k).reduce((s, v) => s + v, 0); };
  let bestN = null, bestP = -1;
  for (let n = q.k; n <= q.maxShards && bestN === null; n++) {
    let bp = -1;
    for (let a = 0; a <= n; a++) for (let b = 0; a + b <= n; b++) { const c = n - a - b; bp = Math.max(bp, tail([...Array(a).fill(lowers.SMS), ...Array(b).fill(lowers.EMAIL), ...Array(c).fill(lowers.QR_PAPER)], q.k)); }
    if (bp >= q.target) { bestN = n; bestP = bp; }
  }
  assert.equal(r.n, bestN);
  assert.ok(Math.abs(r.lower - bestP) < 1e-12);
});

test('plazo imposible con las trazas disponibles: lo dice en vez de prometer', () => {
  const r = optimalForDeadline(STATS, { k: 3, deadlineS: 4, alpha: 0.05, target: 0.9, maxShards: 8 });
  assert.equal(r.reason, 'NO_ALCANZA');
  assert.throws(() => deliveryByDeadline(STATS, { SMS: 1 }, { k: 1, deadlineS: 10 }), /alpha obligatorio/);
});
