import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeliveryRecord, transitionDelivery, ticksFor, describeDelivery, isTerminal, DELIVERY_STATES } from '../src/delivery-state.mjs';

const T = 1_700_000_000_000;
const rec = () => createDeliveryRecord({ messageId: 'm1', now: T });

test('el estado inicial no tiene ticks y no afirma entrega', () => {
  const d = describeDelivery(rec());
  assert.equal(d.ticks.count, 0);
  assert.equal(d.canConfirmDelivery, false);
  assert.match(d.note, /No es una entrega confirmada/);
});

test('no hay camino sin prueba de camino y no hay ticks', () => {
  const r = transitionDelivery(rec(), 'PATH_FOUND', { now: T + 1, pathFeasible: false });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'PATH_NOT_FEASIBLE');
  const lost = transitionDelivery(rec(), 'PATH_LOST', { now: T + 1 });
  assert.equal(lost.ok, true);
  assert.equal(lost.record.state, 'NO_PATH');
  assert.equal(ticksFor(lost.record.state).count, 0);
});

test('camino factible da un tick gris, nunca azul', () => {
  const r = transitionDelivery(rec(), 'PATH_FOUND', { now: T + 1, pathFeasible: true });
  assert.equal(r.ok, true);
  assert.equal(r.record.state, 'QUEUED_PATH');
  const ticks = ticksFor(r.record.state);
  assert.equal(ticks.count, 1);
  assert.equal(ticks.color, 'gray');
  assert.notEqual(ticks.color, 'blue');
});

test('custodia sin verificación no cambia el estado; con verificación da un tick gris', () => {
  const bad = transitionDelivery(rec(), 'CUSTODY_RECEIPT', { now: T + 1, custodyVerified: false });
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'CUSTODY_NOT_VERIFIED');
  const ok = transitionDelivery(rec(), 'CUSTODY_RECEIPT', { now: T + 2, custodyVerified: true });
  assert.equal(ok.ok, true);
  assert.equal(ok.record.state, 'CUSTODY');
  assert.equal(ticksFor(ok.record.state).count, 1);
  assert.equal(ticksFor(ok.record.state).color, 'gray');
});

test('el acuse sin verificación no produce dos ticks azules; con verificación sí', () => {
  const bad = transitionDelivery(rec(), 'DELIVERY_ACK', { now: T + 1, ackVerified: false });
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'ACK_NOT_VERIFIED');
  const ok = transitionDelivery(rec(), 'DELIVERY_ACK', { now: T + 2, ackVerified: true });
  assert.equal(ok.ok, true);
  assert.equal(ok.record.state, 'DELIVERED');
  const ticks = ticksFor('DELIVERED');
  assert.equal(ticks.count, 2);
  assert.equal(ticks.color, 'blue');
  assert.equal(describeDelivery(ok.record).canConfirmDelivery, true);
});

test('DELIVERED es terminal: no se caduca, no se rebaja y no se pierde', () => {
  const d = transitionDelivery(rec(), 'DELIVERY_ACK', { now: T + 1, ackVerified: true }).record;
  for (const ev of ['EXPIRE', 'FAIL', 'PATH_LOST', 'CUSTODY_RECEIPT']) {
    const r = transitionDelivery(d, ev, { now: T + 2, custodyVerified: true });
    assert.equal(r.ok, false, ev);
    assert.equal(r.reason, 'TERMINAL_DELIVERED');
  }
  assert.equal(isTerminal('DELIVERED'), true);
});

test('caducar y fallar son terminales y no muestran ticks', () => {
  const e = transitionDelivery(rec(), 'EXPIRE', { now: T + 1 }).record;
  assert.equal(e.state, 'EXPIRED');
  assert.equal(ticksFor(e.state).count, 0);
  assert.equal(isTerminal(e.state), true);
  const f = transitionDelivery(rec(), 'FAIL', { now: T + 1 }).record;
  assert.equal(f.state, 'FAILED');
  assert.equal(ticksFor(f.state).count, 0);
});

test('el historial conserva cada transición con hora y motivo', () => {
  let r = rec();
  r = transitionDelivery(r, 'PATH_FOUND', { now: T + 1, pathFeasible: true }).record;
  r = transitionDelivery(r, 'CUSTODY_RECEIPT', { now: T + 2, custodyVerified: true }).record;
  r = transitionDelivery(r, 'DELIVERY_ACK', { now: T + 3, ackVerified: true }).record;
  assert.equal(r.history.length, 4);
  assert.deepEqual(r.history.map((h) => h.to), ['LOCAL', 'QUEUED_PATH', 'CUSTODY', 'DELIVERED']);
  assert.ok(r.history.every((h) => Number.isFinite(h.at)));
});

test('todos los estados tienen etiqueta y tick definidos; solo DELIVERED es azul', () => {
  for (const [id, s] of Object.entries(DELIVERY_STATES)) {
    assert.ok(s.label && s.tone);
    const t = ticksFor(id);
    assert.ok(t.count === 0 || t.count === 1 || t.count === 2);
    if (t.color === 'blue') assert.equal(id, 'DELIVERED');
  }
});

test('entradas inválidas fallan en voz alta', () => {
  assert.throws(() => createDeliveryRecord({ messageId: '' }), /messageId/);
  assert.throws(() => transitionDelivery(rec(), 'MAGIC'), /evento/);
  assert.throws(() => ticksFor('NOPE'), /estado/);
});
