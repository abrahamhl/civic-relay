import test from 'node:test';
import assert from 'node:assert/strict';
import { contactDeliveryProbability, probabilityDelivery } from '../src/contact-uncertainty.mjs';

const base = { nodes: ['A', 'B', 'C', 'D'], source: 'A', sink: 'D', startTime: 0, deadline: 100, messageBytes: 100 };
const c = (id, from, to, tStart, tEnd, capacity, probability, failureGroup) => ({ id, from, to, tStart, tEnd, capacity, probability, ...(failureGroup ? { failureGroup } : {}) });
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('un solo contacto tiene la probabilidad declarada y una distribución exacta', () => {
  const r = contactDeliveryProbability({ ...base, contacts: [c('x', 'A', 'D', 1, 10, 100, 0.7)] });
  assert.equal(r.method, 'EXACT_ENUMERATION');
  close(r.deliveryProbability, 0.7);
  assert.equal(r.p05, 0);
  assert.equal(r.p50, 100);
  assert.equal(r.p95, 100);
  close(r.meanFlow, 70);
  assert.equal(r.scenarios, 2);
});

test('dos contactos en serie multiplican su probabilidad', () => {
  const r = contactDeliveryProbability({ ...base, contacts: [
    c('ab', 'A', 'B', 1, 10, 100, 0.9), c('bd', 'B', 'D', 20, 30, 100, 0.9),
  ] });
  close(r.deliveryProbability, 0.81);
});

test('dos contactos en paralelo independientes se complementan', () => {
  const r = contactDeliveryProbability({ ...base, contacts: [
    c('p1', 'A', 'D', 1, 10, 100, 0.5), c('p2', 'A', 'D', 2, 20, 100, 0.6),
  ] });
  close(r.deliveryProbability, 0.8);
});

test('el mismo grupo de fallo cae junto y no se multiplica', () => {
  const r = contactDeliveryProbability({ ...base, contacts: [
    c('g1', 'A', 'D', 1, 10, 100, 0.5, 'TOWER-1'), c('g2', 'A', 'D', 20, 30, 100, 0.5, 'TOWER-1'),
  ] });
  close(r.deliveryProbability, 0.5);
});

test('con energía, la probabilidad de entrega respeta el presupuesto', () => {
  const contacts = [c('x', 'A', 'D', 1, 10, 100, 1)];
  contacts[0].energyPerByte = 2;
  const ok = contactDeliveryProbability({ ...base, contacts, messageBytes: 50, energyBudget: 100 });
  close(ok.deliveryProbability, 1);
  const no = contactDeliveryProbability({ ...base, contacts: [{ ...contacts[0] }], messageBytes: 51, energyBudget: 100 });
  close(no.deliveryProbability, 0);
});

test('Monte Carlo coincide con la probabilidad exacta dentro de tolerancia', () => {
  const contacts = [
    c('p1', 'A', 'D', 1, 10, 100, 0.5), c('p2', 'A', 'D', 2, 20, 100, 0.6),
    c('p3', 'A', 'D', 3, 30, 100, 0.4), c('p4', 'A', 'D', 4, 40, 100, 0.3),
  ];
  const exact = contactDeliveryProbability({ ...base, contacts, maxExactGroups: 14 });
  const mc = contactDeliveryProbability({ ...base, contacts, maxExactGroups: 0, samples: 8000, seed: 123 });
  assert.equal(exact.method, 'EXACT_ENUMERATION');
  assert.equal(mc.method, 'MONTE_CARLO');
  assert.ok(Math.abs(mc.deliveryProbability - exact.deliveryProbability) < 0.05, `${mc.deliveryProbability} vs ${exact.deliveryProbability}`);
  assert.ok(mc.ci95.low <= exact.deliveryProbability && exact.deliveryProbability <= mc.ci95.high);
});

test('sin contactos la probabilidad es 0; entradas inválidas fallan', () => {
  assert.equal(probabilityDelivery({ ...base, contacts: [] }), 0);
  assert.throws(() => contactDeliveryProbability({ ...base, contacts: [c('x', 'A', 'D', 1, 2, 10, 1.2)] }), /probability/);
  assert.throws(() => contactDeliveryProbability({ ...base, contacts: [
    c('a', 'A', 'D', 1, 2, 10, 0.5, 'G'), c('b', 'A', 'D', 3, 4, 10, 0.6, 'G'),
  ] }), /mismas|distintas/);
  assert.throws(() => contactDeliveryProbability({ ...base, contacts: [], messageBytes: 0 }), /messageBytes/);
});
