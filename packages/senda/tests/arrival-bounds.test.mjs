import test from 'node:test';
import assert from 'node:assert/strict';
import { solveStp, boundSpan } from '../src/arrival-bounds.mjs';

const EV = ['envio', 'firma', 'llegada'];
const ORDER = [['envio', 'firma'], ['firma', 'llegada']];

test('caso de camino por correo: el envío dice 0 ± 2 s, DKIM t=30 s ± 1 s, llegada 31 s ± 120 s → latencia acotada por DKIM', () => {
  const r = boundSpan({ events: EV, order: ORDER, stamps: [
    { event: 'envio', valueMs: 0, maxErrMs: 2000, clock: 'movil-emisor' },
    { event: 'firma', valueMs: 30000, maxErrMs: 1000, clock: 'dkim-t' },
    { event: 'llegada', valueMs: 31000, maxErrMs: 120000, clock: 'movil-destino' },
  ] }, { from: 'envio', to: 'llegada' });
  assert.equal(r.consistent, true);
  // Mínimo: la llegada no puede ser antes de la firma (≥ 29 s) y el envío como muy tarde a 2 s → 27 s.
  assert.equal(r.loMs, 27000);
  assert.equal(r.hiMs, 151000 + 2000);
});

test('oráculo por fuerza bruta en rejilla entera: los extremos calculados son exactamente el mín. y máx. factibles', () => {
  const rnd = (() => { let s = 42; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) % 1000) / 1000; })();
  for (let trial = 0; trial < 60; trial++) {
    const stamps = EV.map((e, i) => ({ event: e, valueMs: Math.round(rnd() * 12) + i * 2, maxErrMs: Math.round(rnd() * 4), clock: e }));
    const r = boundSpan({ events: EV, order: ORDER, stamps }, { from: 'envio', to: 'llegada' });
    let lo = Infinity, hi = -Infinity;
    const rng = (s) => { const o = []; for (let v = s.valueMs - s.maxErrMs; v <= s.valueMs + s.maxErrMs; v++) o.push(v); return o; };
    for (const a of rng(stamps[0])) for (const b of rng(stamps[1])) for (const c of rng(stamps[2])) if (a <= b && b <= c) { lo = Math.min(lo, c - a); hi = Math.max(hi, c - a); }
    if (lo === Infinity) assert.equal(r.consistent, false, `ensayo ${trial}`);
    else { assert.equal(r.consistent, true); assert.equal(r.loMs, lo); assert.equal(r.hiMs, hi); }
  }
});

test('reloj que miente: el centro de SMS sella ANTES del envío → incoherente y se señala al sospechoso', () => {
  const r = boundSpan({ events: EV, order: ORDER, stamps: [
    { event: 'envio', valueMs: 100000, maxErrMs: 1000, clock: 'movil-emisor' },
    { event: 'firma', valueMs: 10000, maxErrMs: 1000, clock: 'smsc-scts' },
    { event: 'llegada', valueMs: 105000, maxErrMs: 1000, clock: 'movil-destino' },
  ] }, { from: 'envio', to: 'llegada' });
  assert.equal(r.consistent, false);
  assert.deepEqual(r.suspects, ['movil-emisor', 'smsc-scts']);
});

test('sin error de reloj declarado no se calcula nada', () => {
  assert.throws(() => boundSpan({ events: EV, order: ORDER, stamps: [{ event: 'envio', valueMs: 0, clock: 'x' }] }, { from: 'envio', to: 'llegada' }), /obligatorio/);
});

test('STP: red mínima, transitividad y ciclo negativo', () => {
  const r = solveStp(['A', 'B', 'C'], [{ a: 'A', b: 'B', lo: 1, hi: 5 }, { a: 'B', b: 'C', lo: 2, hi: 3 }]);
  assert.deepEqual(r.between('A', 'C'), { lo: 3, hi: 8 });
  assert.equal(solveStp(['A', 'B'], [{ a: 'A', b: 'B', lo: 5, hi: 6 }, { a: 'B', b: 'A', lo: 0, hi: 10 }]).consistent, false);
});
