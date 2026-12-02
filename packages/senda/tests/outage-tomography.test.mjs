// Mapa del apagón por tomografía de acuses. Las garantías se comprueban; el estudio aleatorio es un
// ESCENARIO declarado (topología y tasas inventadas para probar), no una medida de campo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inferOutage, publishCounts, STATUS, MAX_EXACT_UNKNOWN } from '../src/outage-tomography.mjs';

const W = { fromMs: 0, toMs: 3_600_000 };
const base = { window: W, priorDown: 0.1, lossNoise: 0.05, downThreshold: 0.9 };
const ob = (path, outcome, atMs = 1000) => ({ path, outcome, atMs });

test('T1: una entrega demuestra que toda su ruta funcionaba; nada sale operativo sin prueba', () => {
  const r = inferOutage({ ...base, segments: ['cel-sur', 'lora-3', 'sat'], observations: [ob(['cel-sur', 'sat'], 'DELIVERED')] });
  const st = Object.fromEntries(r.segments.map((s) => [s.segment, s.status]));
  assert.equal(st['cel-sur'], STATUS.PROVEN_UP);
  assert.equal(st.sat, STATUS.PROVEN_UP);
  assert.equal(st['lora-3'], STATUS.NO_DATA, 'sin datos no se supone operativo');
  assert.throws(() => inferOutage({ segments: ['a'], observations: [], window: W, lossNoise: 0.05, downThreshold: 0.9 }), /priorDown/);
});

test('T2: el posterior exacto coincide con el cálculo a mano', () => {
  // un tramo incierto con 3 pérdidas: P(down|D) = π / (π + (1-π)·ε³)
  const r = inferOutage({ ...base, segments: ['x'], observations: [ob(['x'], 'LOST'), ob(['x'], 'LOST'), ob(['x'], 'LOST')] });
  const exp = 0.1 / (0.1 + 0.9 * 0.05 ** 3);
  assert.ok(Math.abs(r.segments[0].pDown - exp) < 1e-12);
  assert.equal(r.segments[0].status, STATUS.LIKELY_DOWN);
  // una sola pérdida no basta: P = 0.1/(0.1+0.9·0.05) ≈ 0.69 < 0.9
  const one = inferOutage({ ...base, segments: ['x'], observations: [ob(['x'], 'LOST')] });
  assert.equal(one.segments[0].status, STATUS.UNCERTAIN);
});

test('T2: la pérdida en una ruta con un tramo probado culpa al otro tramo', () => {
  const r = inferOutage({ ...base, segments: ['a', 'b'], observations: [ob(['a'], 'DELIVERED'), ob(['a', 'b'], 'LOST'), ob(['a', 'b'], 'LOST'), ob(['a', 'b'], 'LOST')] });
  const st = Object.fromEntries(r.segments.map((s) => [s.segment, s]));
  assert.equal(st.a.status, STATUS.PROVEN_UP);
  assert.equal(st.b.status, STATUS.LIKELY_DOWN);
  // si todos los tramos están probados, la pérdida es solo ruido
  const noise = inferOutage({ ...base, segments: ['a'], observations: [ob(['a'], 'DELIVERED'), ob(['a'], 'LOST')] });
  assert.equal(noise.lossesExplainedOnlyByNoise, 1);
});

test('T3: dos tramos que siempre van juntos no se separan: grupo ambiguo', () => {
  const r = inferOutage({ ...base, segments: ['gw-1', 'backhaul-1'], observations: [ob(['gw-1', 'backhaul-1'], 'LOST'), ob(['gw-1', 'backhaul-1'], 'LOST'), ob(['gw-1', 'backhaul-1'], 'LOST')] });
  assert.ok(r.segments.every((s) => s.status === STATUS.AMBIGUOUS_GROUP));
  assert.deepEqual(r.segments[0].group, ['backhaul-1', 'gw-1']);
});

test('ventana y límites: fuera de ventana no cuenta; demasiados inciertos → se dice, no se aproxima', () => {
  const r = inferOutage({ ...base, segments: ['a'], observations: [ob(['a'], 'DELIVERED', W.toMs + 1)] });
  assert.equal(r.segments[0].status, STATUS.NO_DATA);
  const segs = Array.from({ length: MAX_EXACT_UNKNOWN + 1 }, (_, i) => `s${i}`);
  const big = inferOutage({ ...base, segments: segs, observations: segs.map((s) => ob([s], 'LOST')) });
  assert.match(big.note, /no se aproxima/);
});

test('estudio declarado: cero falsos «operativo» y menos falsas caídas que el recuento ingenuo', () => {
  let r0 = 17, naiveFP = 0, bayesFP = 0, bayesTP = 0, trueDownTotal = 0, falseUp = 0;
  const rand = () => { r0 = (r0 * 1103515245 + 12345) % 2 ** 31; return r0 / 2 ** 31; };
  for (let trial = 0; trial < 200; trial++) {
    const segs = Array.from({ length: 8 }, (_, i) => `t${i}`);
    const down = new Set(segs.filter(() => rand() < 0.15));
    trueDownTotal += down.size;
    const observations = [];
    for (let k = 0; k < 30; k++) {
      const path = [...new Set(Array.from({ length: 1 + Math.floor(rand() * 3) }, () => segs[Math.floor(rand() * 8)]))];
      const anyDown = path.some((s) => down.has(s));
      const delivered = !anyDown && rand() > 0.05;
      observations.push(ob(path, delivered ? 'DELIVERED' : 'LOST', 1000 + k));
    }
    const r = inferOutage({ ...base, segments: segs, observations });
    for (const s of r.segments) {
      if (s.status === STATUS.PROVEN_UP && down.has(s.segment)) falseUp++;
      if (s.status === STATUS.LIKELY_DOWN) (down.has(s.segment) ? bayesTP++ : bayesFP++);
    }
    // ingenuo: «caído» si la mayoría de sus rutas se perdieron
    for (const s of segs) {
      const mine = observations.filter((o) => o.path.includes(s));
      if (mine.length && mine.filter((o) => o.outcome === 'LOST').length / mine.length > 0.5 && !down.has(s)) naiveFP++;
    }
  }
  assert.equal(falseUp, 0, 'T1: nunca operativo si estaba caído');
  assert.ok(bayesFP < naiveFP, `falsas caídas: bayes ${bayesFP} vs ingenuo ${naiveFP}`);
  assert.ok(bayesTP > 0.3 * trueDownTotal, `detecta ${bayesTP}/${trueDownTotal}`);
});

test('T4: privacidad diferencial — exige parámetros, suprime recuentos pequeños y es reproducible', () => {
  assert.throws(() => publishCounts({ counts: [], maxPerDevice: 1, kMin: 5, seed: 1 }), /epsilonDp/);
  const counts = [{ segment: 'a', delivered: 40, lost: 10 }, { segment: 'b', delivered: 1, lost: 1 }];
  const p1 = publishCounts({ counts, epsilonDp: 1, maxPerDevice: 2, kMin: 5, seed: 7 });
  const p2 = publishCounts({ counts, epsilonDp: 1, maxPerDevice: 2, kMin: 5, seed: 7 });
  assert.deepEqual(p1, p2);
  assert.equal(p1.rows[1].suppressed, true);
  assert.equal(p1.laplaceScale, 2);
  // el ruido tiene media ~0 (10 000 sorteos, |media| < 0,1)
  let sum = 0;
  for (let s = 0; s < 10000; s++) sum += publishCounts({ counts: [{ segment: 'a', delivered: 1000, lost: 0 }], epsilonDp: 1, maxPerDevice: 1, kMin: 1, seed: s }).rows[0].delivered - 1000;
  assert.ok(Math.abs(sum / 10000) < 0.1, `media ${sum / 10000}`);
});
