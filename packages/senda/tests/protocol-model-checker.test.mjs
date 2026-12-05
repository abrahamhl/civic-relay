import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  exploreProtocol,
  PROTOCOL_INVARIANTS,
  PROTOCOL_MUTATIONS,
  PROTOCOL_OPERATIONS,
  PROTOCOL_STATES,
} from '../src/protocol-model-checker.mjs';

test('modelo seguro: cero violaciones dentro de la cota declarada', () => {
  const result = exploreProtocol({ maxSteps: 6, maxObjects: 2, objectLifetimes: [4, null] });
  assert.equal(result.basis, 'BOUNDED_MODEL_CHECK');
  assert.equal(result.violations.length, 0);
  assert.equal(result.counterexample, null);
  assert.ok(result.statesExplored > 10, `estados explorados: ${result.statesExplored}`);
  assert.ok(result.transitions > 0);
  assert.deepEqual(result.invariantsChecked, PROTOCOL_INVARIANTS.map((i) => i.id));
});

test('modelo seguro: el checker es determinista', () => {
  const a = exploreProtocol({ maxSteps: 5, maxObjects: 2, objectLifetimes: [3, null] });
  const b = exploreProtocol({ maxSteps: 5, maxObjects: 2, objectLifetimes: [3, null] });
  assert.equal(a.statesExplored, b.statesExplored);
  assert.equal(a.transitions, b.transitions);
  assert.equal(a.violations.length, b.violations.length);
});

test('mutación ALLOW_FOREIGN_RECEIPT: detecta recibo ajeno con contraejemplo', () => {
  const result = exploreProtocol({ maxSteps: 4, maxObjects: 2, mutations: ['ALLOW_FOREIGN_RECEIPT'] });
  assert.ok(result.violations.length > 0);
  assert.ok(['RECEIPT_COHERENCE', 'DELIVERY_REQUIRES_RECEIPT'].includes(result.counterexample.violation.invariant));
  const types = result.counterexample.trace.map((o) => o.type);
  assert.ok(types.includes('wrong_object_receipt') || types.includes('deliver'), types.join(','));
});

test('mutación ALLOW_EXPIRED_REVIVAL: un EXPIRED no revive ni se reutiliza', () => {
  const result = exploreProtocol({ maxSteps: 5, maxObjects: 1, mutations: ['ALLOW_EXPIRED_REVIVAL'] });
  assert.ok(result.violations.length > 0);
  assert.equal(result.counterexample.violation.invariant, 'NO_EXPIRED_REVIVAL');
  const types = result.counterexample.trace.map((o) => o.type);
  assert.ok(types.includes('expire'), types.join(','));
  assert.ok(types.some((t) => ['deliver', 'segment', 'defer', 'drop'].includes(t)), types.join(','));
});

test('mutación SKIP_RECEIPT: DELIVERED sin recibo se detecta', () => {
  const result = exploreProtocol({ maxSteps: 3, maxObjects: 1, mutations: ['SKIP_RECEIPT'] });
  assert.ok(result.violations.length > 0);
  assert.equal(result.counterexample.violation.invariant, 'DELIVERY_REQUIRES_RECEIPT');
});

test('mutación ALLOW_DOUBLE_DELIVERED: no hay dos transiciones DELIVERED', () => {
  const result = exploreProtocol({ maxSteps: 5, maxObjects: 1, mutations: ['ALLOW_DOUBLE_DELIVERED'] });
  assert.ok(result.violations.length > 0);
  assert.equal(result.counterexample.violation.invariant, 'NO_DOUBLE_DELIVERED');
});

test('mutación ALLOW_TERMINAL_MUTATION: DELIVERED es terminal', () => {
  const result = exploreProtocol({ maxSteps: 5, maxObjects: 1, mutations: ['ALLOW_TERMINAL_MUTATION'] });
  assert.ok(result.violations.length > 0);
  assert.equal(result.counterexample.violation.invariant, 'DELIVERED_TERMINAL');
});

test('mutación RECOVER_INVENTS_STATE: recuperar no inventa estado', () => {
  const result = exploreProtocol({ maxSteps: 4, maxObjects: 1, mutations: ['RECOVER_INVENTS_STATE'] });
  assert.ok(result.violations.length > 0);
  assert.equal(result.counterexample.violation.invariant, 'RECOVERY_PRESERVES_STATE');
});

test('mutación DISABLE_TTL: un objeto activo no sobrevive a su vida declarada', () => {
  const result = exploreProtocol({ maxSteps: 3, maxObjects: 1, objectLifetimes: [2], mutations: ['DISABLE_TTL'] });
  assert.ok(result.violations.length > 0);
  assert.equal(result.counterexample.violation.invariant, 'TTL_ENFORCED');
});

test('catálogos: estados, operaciones, invariantes y mutaciones están declarados', () => {
  for (const s of ['QUEUED', 'IN_TRANSIT', 'DEFERRED', 'DELIVERED', 'EXPIRED', 'DROPPED', 'FAILED']) {
    assert.ok(PROTOCOL_STATES.includes(s), s);
  }
  for (const op of ['enqueue', 'checkpoint', 'segment', 'receipt', 'deliver', 'defer', 'fail', 'expire', 'drop', 'crash', 'recover', 'duplicate_deliver', 'wrong_object_receipt']) {
    assert.ok(PROTOCOL_OPERATIONS.includes(op), op);
  }
  assert.ok(PROTOCOL_MUTATIONS.includes('ALLOW_FOREIGN_RECEIPT'));
});

test('cotas: rechaza valores fuera de rango y mutaciones desconocidas', () => {
  assert.throws(() => exploreProtocol({ maxSteps: 0 }), RangeError);
  assert.throws(() => exploreProtocol({ maxSteps: 13 }), RangeError);
  assert.throws(() => exploreProtocol({ maxObjects: 4 }), RangeError);
  assert.throws(() => exploreProtocol({ mutations: ['NOPE'] }), /mutación desconocida/);
  const bounded = exploreProtocol({ maxSteps: 1, maxObjects: 1 });
  assert.equal(bounded.bounds.maxSteps, 1);
  assert.equal(bounded.counterexample, null);
});
