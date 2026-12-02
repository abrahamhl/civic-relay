import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDeliveryRecord, transitionDelivery,
  createExtendedRecord, transitionExtended, ticksForExtended, describeExtended,
  checkExtendedInvariants, isExtendedTerminal, EXTENDED_DELIVERY_STATES,
} from '../src/delivery-state.mjs';

const T = 1_700_000_000_000;

function custodyBase() {
  let r = createDeliveryRecord({ messageId: 'm-dup', now: T });
  r = transitionDelivery(r, 'PATH_FOUND', { now: T + 1, pathFeasible: true }).record;
  r = transitionDelivery(r, 'CUSTODY_RECEIPT', { now: T + 2, custodyVerified: true }).record;
  return r;
}

test('regresión: perder la ruta NO borra la custodia ya firmada', () => {
  const r = custodyBase();
  assert.equal(r.state, 'CUSTODY');
  for (const ev of ['PATH_LOST', 'PATH_FOUND']) {
    const out = transitionDelivery(r, ev, { now: T + 3, pathFeasible: true });
    assert.equal(out.ok, false, ev);
    assert.equal(out.reason, 'CUSTODY_IS_DURABLE', ev);
    assert.equal(out.record.state, 'CUSTODY', ev);
  }
});

function walkExtended() {
  let r = createExtendedRecord({ messageId: 'x1', now: T });
  const steps = [
    ['PATH_FOUND', { now: T + 1, pathFeasible: true }],
    ['HOP_ACCEPTED', { now: T + 2, custodyVerified: true, peerAcceptedVerified: true }],
    ['HOP_STORED', { now: T + 3, custodyVerified: true, storageAckVerified: true }],
    ['GATEWAY_RECEIVED', { now: T + 4, gatewaySignatureVerified: true }],
    ['NETWORK_SUBMITTED', { now: T + 5, networkAckVerified: true }],
  ];
  for (const [ev, proof] of steps) {
    const out = transitionExtended(r, ev, proof);
    assert.equal(out.ok, true, `${ev}: ${out.reason}`);
    r = out.record;
  }
  return r;
}

test('ciclo extendido completo hasta NETWORK_SUBMITTED con invariantes intactas', () => {
  const r = walkExtended();
  assert.equal(r.state, 'NETWORK_SUBMITTED');
  const d = describeExtended(r);
  assert.equal(d.ticks.count, 1, 'enviado a la red no es entregado');
  assert.equal(d.canConfirmDelivery, false);
  assert.equal(d.terminal, false);
  assert.equal(checkExtendedInvariants(r).ok, true);
  assert.equal(EXTENDED_DELIVERY_STATES.DESTINATION_RECEIVED.tick, 'TWO_BLUE');
});

test('un acuse local o de red no produce dos ticks azules', () => {
  const r = walkExtended();
  for (const ackScope of ['LOCAL', 'NETWORK']) {
    const out = transitionExtended(r, 'DELIVERY_ACK', { now: T + 6, ackVerified: true, ackScope });
    assert.equal(out.ok, false, ackScope);
    assert.equal(out.reason, 'ACK_NOT_REMOTE', ackScope);
    assert.equal(out.record.state, 'NETWORK_SUBMITTED', ackScope);
  }
});

test('solo un acuse remoto verificado llega a DESTINATION_RECEIVED y es terminal', () => {
  const r = walkExtended();
  const out = transitionExtended(r, 'DELIVERY_ACK', { now: T + 6, ackVerified: true, remoteAckVerified: true });
  assert.equal(out.ok, true, out.reason);
  assert.equal(out.record.state, 'DESTINATION_RECEIVED');
  assert.equal(ticksForExtended(out.record.state).count, 2);
  assert.equal(ticksForExtended(out.record.state).color, 'blue');
  assert.equal(describeExtended(out.record).canConfirmDelivery, true);
  assert.equal(isExtendedTerminal(out.record.state), true);
  assert.equal(checkExtendedInvariants(out.record).ok, true);
  const after = transitionExtended(out.record, 'EXPIRE', { now: T + 7 });
  assert.equal(after.ok, false);
  assert.equal(after.reason, 'TERMINAL_DESTINATION_RECEIVED');
});

test('cada estado exige su prueba: sin custodia, sin almacenamiento, sin firma o sin ACK se rechaza', () => {
  let r = createExtendedRecord({ messageId: 'x2', now: T });
  assert.equal(transitionExtended(r, 'HOP_ACCEPTED', { now: T + 1, peerAcceptedVerified: true }).reason, 'CUSTODY_NOT_VERIFIED');
  assert.equal(transitionExtended(r, 'HOP_ACCEPTED', { now: T + 1, custodyVerified: true }).reason, 'PEER_ACCEPTANCE_NOT_VERIFIED');
  assert.equal(transitionExtended(r, 'HOP_STORED', { now: T + 1, custodyVerified: true, storageAckVerified: true }).reason, 'HOP_STORED_REQUIRES_ACCEPTANCE');
  assert.equal(transitionExtended(r, 'GATEWAY_RECEIVED', { now: T + 1, gatewaySignatureVerified: true }).reason, 'GATEWAY_REQUIRES_CUSTODY');
  assert.equal(transitionExtended(r, 'NETWORK_SUBMITTED', { now: T + 1, networkAckVerified: true }).reason, 'NETWORK_SUBMIT_REQUIRES_GATEWAY');
  r = transitionExtended(r, 'HOP_ACCEPTED', { now: T + 1, custodyVerified: true, peerAcceptedVerified: true }).record;
  assert.equal(transitionExtended(r, 'HOP_STORED', { now: T + 2, custodyVerified: true }).reason, 'STORAGE_NOT_CONFIRMED');
  assert.equal(transitionExtended(r, 'GATEWAY_RECEIVED', { now: T + 2 }).reason, 'GATEWAY_SIGNATURE_NOT_VERIFIED');
  assert.equal(transitionExtended(r, 'DELIVERY_ACK', { now: T + 2, ackVerified: true }).reason, 'ACK_NOT_REMOTE');
});

test('entrega directa LOCAL→DESTINATION_RECEIVED con acuse remoto sigue siendo válida', () => {
  const r = createExtendedRecord({ messageId: 'x-direct', now: T });
  const out = transitionExtended(r, 'DELIVERY_ACK', { now: T + 1, ackVerified: true, remoteAckVerified: true });
  assert.equal(out.ok, true, out.reason);
  assert.equal(out.record.state, 'DESTINATION_RECEIVED');
  assert.equal(checkExtendedInvariants(out.record).ok, true);
});

test('un recibo de custodia tardío no rebaja NETWORK_SUBMITTED pero queda registrado', () => {
  const r = walkExtended();
  const out = transitionExtended(r, 'CUSTODY_RECEIPT', { now: T + 6, custodyVerified: true });
  assert.equal(out.ok, true, out.reason);
  assert.equal(out.record.state, 'NETWORK_SUBMITTED');
  assert.equal(checkExtendedInvariants(out.record).ok, true);
});

test('el reloj no retrocede y el eventId repetido es idempotente', () => {
  let r = createExtendedRecord({ messageId: 'x3', now: T });
  assert.equal(transitionExtended(r, 'PATH_FOUND', { now: T - 1, pathFeasible: true }).reason, 'CLOCK_ROLLBACK');
  const first = transitionExtended(r, 'PATH_FOUND', { now: T + 1, pathFeasible: true, eventId: 'e1' });
  assert.equal(first.ok, true);
  r = first.record;
  const again = transitionExtended(r, 'PATH_FOUND', { now: T + 2, pathFeasible: true, eventId: 'e1' });
  assert.equal(again.ok, true);
  assert.equal(again.replayed, true);
  assert.equal(again.record.history.length, r.history.length);
});

test('una llamada al 112 se rechaza explícitamente y no cambia el estado', () => {
  const r = createExtendedRecord({ messageId: 'x4', now: T });
  const out = transitionExtended(r, 'CALL_112', { now: T + 1 });
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'CALL_112_NOT_A_SENDA_DELIVERY');
  assert.equal(out.record.state, 'LOCAL');
});

test('historial roto o estado sin prueba se detectan en la auditoría', () => {
  const r = createExtendedRecord({ messageId: 'x5', now: T });
  const broken = {
    ...r,
    state: 'NETWORK_SUBMITTED',
    history: [
      { at: T + 3, event: 'CREATE', from: null, to: 'LOCAL', evidence: null },
      { at: T + 1, event: 'PATH_FOUND', from: 'LOCAL', to: 'QUEUED_PATH', evidence: { pathFeasible: true } },
    ],
    updatedAt: T + 1,
  };
  const report = checkExtendedInvariants(broken);
  assert.equal(report.ok, false);
  const codes = new Set(report.violations.map((v) => v.code));
  for (const expected of ['TIME_REGRESSION', 'LAST_EVENT_MISMATCH', 'NO_CUSTODY_PROOF', 'NO_GATEWAY_PROOF', 'NO_NETWORK_SUBMIT_PROOF']) {
    assert.equal(codes.has(expected), true, `falta ${expected}`);
  }
});
