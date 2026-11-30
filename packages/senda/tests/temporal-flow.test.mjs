import test from 'node:test';
import assert from 'node:assert/strict';
import { temporalMaxFlow, temporalFeasibility, temporalEnergyFlow } from '../src/temporal-flow.mjs';

const plan = (contacts, extra = {}) => ({
  nodes: ['A', 'B', 'C', 'D'],
  contacts,
  source: 'A',
  sink: 'D',
  startTime: 0,
  deadline: 100,
  ...extra,
});

test('un contacto directo entrega hasta su capacidad y no más', () => {
  const c = [{ id: 'c1', from: 'A', to: 'D', tStart: 10, tEnd: 20, capacity: 100 }];
  const ok = temporalMaxFlow({ ...plan(c), messageBytes: 100 });
  assert.equal(ok.flow, 100);
  assert.equal(ok.feasible, true);
  assert.equal(ok.minCutCapacity, 100);
  const no = temporalMaxFlow({ ...plan(c), messageBytes: 101 });
  assert.equal(no.feasible, false);
  assert.equal(no.minCut.length, 1);
  assert.equal(no.minCut[0].id, 'c1');
});

test('dos contactos con espera almacenan y reenvían', () => {
  const r = temporalMaxFlow(plan([
    { id: 'a-b', from: 'A', to: 'B', tStart: 5, tEnd: 10, capacity: 80 },
    { id: 'b-d', from: 'B', to: 'D', tStart: 40, tEnd: 50, capacity: 80 },
  ], { messageBytes: 80 }));
  assert.equal(r.flow, 80);
  assert.equal(r.feasible, true);
  assert.equal(r.minCutCapacity, 80);
});

test('no se puede viajar al pasado: el segundo contacto antes del primero no sirve', () => {
  const r = temporalMaxFlow(plan([
    { id: 'a-b', from: 'A', to: 'B', tStart: 40, tEnd: 50, capacity: 100 },
    { id: 'b-d', from: 'B', to: 'D', tStart: 5, tEnd: 10, capacity: 100 },
  ], { messageBytes: 1 }));
  assert.equal(r.flow, 0);
  assert.equal(r.feasible, false);
  assert.equal(r.minCutCapacity, 0);
});

test('un contacto que termina después del plazo no cuenta', () => {
  const r = temporalMaxFlow(plan([
    { id: 'a-d', from: 'A', to: 'D', tStart: 90, tEnd: 101, capacity: 100 },
  ], { messageBytes: 1 }));
  assert.equal(r.flow, 0);
  assert.equal(r.contactsEvaluated, 0);
});

test('capacidades en paralelo se suman y el corte mínimo coincide con el flujo', () => {
  const r = temporalMaxFlow(plan([
    { id: 'p1', from: 'A', to: 'D', tStart: 1, tEnd: 10, capacity: 60 },
    { id: 'p2', from: 'A', to: 'D', tStart: 2, tEnd: 20, capacity: 50 },
  ], { messageBytes: 110 }));
  assert.equal(r.flow, 110);
  assert.equal(r.minCutCapacity, 110);
  assert.equal(r.feasible, true);
});

test('sin camino no hay entrega y el corte es 0', () => {
  const r = temporalMaxFlow(plan([
    { id: 'a-b', from: 'A', to: 'B', tStart: 1, tEnd: 2, capacity: 100 },
  ], { messageBytes: 1 }));
  assert.equal(r.flow, 0);
  assert.equal(r.minCut.length, 0);
  assert.equal(r.feasible, false);
});

test('el corte mínimo coincide con el flujo en 200 planes aleatorios', () => {
  let seed = 123456789;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  for (let t = 0; t < 200; t++) {
    const contacts = [];
    const n = 1 + Math.floor(rnd() * 7);
    for (let i = 0; i < n; i++) {
      const a = ['A', 'B', 'C', 'D'][Math.floor(rnd() * 4)];
      const b = ['A', 'B', 'C', 'D'][Math.floor(rnd() * 4)];
      const t0 = Math.floor(rnd() * 90);
      const t1 = t0 + 1 + Math.floor(rnd() * 20);
      contacts.push({ id: `r${i}`, from: a, to: b, tStart: t0, tEnd: t1, capacity: 1 + Math.floor(rnd() * 100) });
    }
    const r = temporalMaxFlow(plan(contacts, { messageBytes: 1 }));
    assert.ok(Math.abs(r.flow - r.minCutCapacity) < 1e-6, `t=${t} flow=${r.flow} cut=${r.minCutCapacity}`);
    assert.ok(r.flow <= contacts.reduce((a, c) => a + c.capacity, 0) + 1e-6);
  }
});

test('origen = destino no necesita contacto y no se inventa un corte', () => {
  const r = temporalMaxFlow({ nodes: ['A'], contacts: [], source: 'A', sink: 'A', startTime: 0, deadline: 10, messageBytes: 5 });
  assert.equal(r.feasible, true);
  assert.equal(r.sourceEqualsSink, true);
  assert.equal(r.minCut.length, 0);
});

test('móvil limpio: vecino BLE + mula + destino, y su cuello de botella', () => {
  const contacts = [
    { id: 'ble-neighbor', from: 'PHONE', to: 'NEIGHBOR', tStart: 0, tEnd: 600, capacity: 32 * 1024 },
    { id: 'mule-1', from: 'NEIGHBOR', to: 'MULE', tStart: 3600, tEnd: 3700, capacity: 1024 * 1024 },
    { id: 'mule-2', from: 'MULE', to: 'DEST', tStart: 21600, tEnd: 21700, capacity: 1024 * 1024 },
  ];
  const base = { nodes: ['PHONE', 'NEIGHBOR', 'MULE', 'DEST'], contacts, source: 'PHONE', sink: 'DEST', startTime: 0, deadline: 86400 };
  const ok = temporalFeasibility({ ...base, messageBytes: 8 * 1024 });
  assert.equal(ok.feasible, true);
  const big = temporalFeasibility({ ...base, messageBytes: 64 * 1024 });
  assert.equal(big.feasible, false);
  assert.ok(big.minCut.some((c) => c.id === 'ble-neighbor'));
});

test('entradas inválidas fallan en voz alta', () => {
  assert.throws(() => temporalMaxFlow({ nodes: ['A', 'B'], contacts: [], source: 'A', sink: 'C', startTime: 0, deadline: 1 }), /sink/);
  assert.throws(() => temporalMaxFlow({ nodes: ['A', 'B'], contacts: [{ from: 'A', to: 'B', tStart: 5, tEnd: 4, capacity: 1 }], source: 'A', sink: 'B', startTime: 0, deadline: 10 }), /tEnd/);
  assert.throws(() => temporalMaxFlow({ nodes: ['A', 'B'], contacts: [{ from: 'A', to: 'B', tStart: 1, tEnd: 2, capacity: 0 }], source: 'A', sink: 'B', startTime: 0, deadline: 10 }), /capacity/);
  assert.throws(() => temporalMaxFlow({ nodes: ['A', 'B'], contacts: [], source: 'A', sink: 'B', startTime: 10, deadline: 10 }), /deadline/);
});

test('el schedule extrae los contactos reales y la suma coincide con el flujo', () => {
  const r = temporalMaxFlow(plan([
    { id: 'a-b', from: 'A', to: 'B', tStart: 5, tEnd: 10, capacity: 80 },
    { id: 'b-d', from: 'B', to: 'D', tStart: 40, tEnd: 50, capacity: 60 },
  ], { messageBytes: 60, withSchedule: true }));
  assert.equal(r.flow, 60);
  assert.equal(r.paths.length, 1);
  assert.equal(r.paths[0].amount, 60);
  assert.deepEqual(r.paths[0].contacts.map((c) => c.id), ['a-b', 'b-d']);
  assert.equal(r.paths.reduce((a, p) => a + p.amount, 0), r.flow);
});

test('el schedule separa capacidades en paralelo y no inventa caminos sin flujo', () => {
  const r = temporalMaxFlow(plan([
    { id: 'p1', from: 'A', to: 'D', tStart: 1, tEnd: 10, capacity: 60 },
    { id: 'p2', from: 'A', to: 'D', tStart: 2, tEnd: 20, capacity: 50 },
  ], { messageBytes: 110, withSchedule: true }));
  assert.equal(r.flow, 110);
  assert.equal(r.paths.reduce((a, p) => a + p.amount, 0), 110);
  assert.deepEqual(r.paths.map((p) => p.amount).sort((a, b) => a - b), [50, 60]);
  const none = temporalMaxFlow(plan([
    { id: 'a-b', from: 'A', to: 'B', tStart: 1, tEnd: 2, capacity: 10 },
  ], { withSchedule: true }));
  assert.equal(none.flow, 0);
  assert.deepEqual(none.paths, []);
});

test('energía: un presupuesto lineal recorta el flujo y no inventa energía', () => {
  const contacts = [{ id: 'a-d', from: 'A', to: 'D', tStart: 1, tEnd: 10, capacity: 100, energyPerByte: 2 }];
  const planE = { nodes: ['A', 'D'], contacts, source: 'A', sink: 'D', startTime: 0, deadline: 100, energyBudget: 100 };
  const r = temporalEnergyFlow({ ...planE, messageBytes: 50 });
  assert.equal(r.flow, 50);
  assert.equal(r.capacityFlow, 100);
  assert.equal(r.energySpent, 100);
  assert.equal(r.limiting, 'ENERGY_BUDGET');
  assert.equal(r.feasible, true);
  assert.equal(temporalEnergyFlow({ ...planE, messageBytes: 51 }).feasible, false);
});

test('energía: sin presupuesto limitation el flujo es el máximo de capacidad', () => {
  const r = temporalEnergyFlow({
    nodes: ['A', 'D'], contacts: [{ id: 'a-d', from: 'A', to: 'D', tStart: 1, tEnd: 10, capacity: 100, energyPerByte: 2 }],
    source: 'A', sink: 'D', startTime: 0, deadline: 100, energyBudget: Infinity, messageBytes: 100,
  });
  assert.equal(r.flow, 100);
  assert.equal(r.energySpent, 200);
  assert.equal(r.limiting, 'CAPACITY');
  assert.equal(r.feasible, true);
});

test('energía: el camino barato se llena antes que el caro', () => {
  const r = temporalEnergyFlow({
    nodes: ['A', 'D'],
    contacts: [
      { id: 'cheap', from: 'A', to: 'D', tStart: 1, tEnd: 10, capacity: 100, energyPerByte: 1 },
      { id: 'expensive', from: 'A', to: 'D', tStart: 2, tEnd: 20, capacity: 100, energyPerByte: 10 },
    ],
    source: 'A', sink: 'D', startTime: 0, deadline: 100, energyBudget: 150,
  });
  assert.equal(r.flow, 105);
  assert.equal(r.energySpent, 150);
  assert.equal(r.limiting, 'ENERGY_BUDGET');
});

test('energía: coste cero permite flujo completo con presupuesto cero', () => {
  const r = temporalEnergyFlow({
    nodes: ['A', 'D'], contacts: [{ id: 'free', from: 'A', to: 'D', tStart: 1, tEnd: 10, capacity: 40, energyPerByte: 0 }],
    source: 'A', sink: 'D', startTime: 0, deadline: 100, energyBudget: 0, messageBytes: 40,
  });
  assert.equal(r.flow, 40);
  assert.equal(r.energySpent, 0);
  assert.equal(r.limiting, 'CAPACITY');
});

test('energía: sin camino el presupuesto no crea contactos', () => {
  const r = temporalEnergyFlow({ nodes: ['A', 'B', 'D'], contacts: [], source: 'A', sink: 'D', startTime: 0, deadline: 100, energyBudget: 1000 });
  assert.equal(r.flow, 0);
  assert.equal(r.limiting, 'NO_PATH');
  assert.throws(() => temporalEnergyFlow({ nodes: ['A', 'D'], contacts: [{ from: 'A', to: 'D', tStart: 1, tEnd: 2, capacity: 1, energyPerByte: -1 }], source: 'A', sink: 'D', startTime: 0, deadline: 10, energyBudget: 1 }), /energyPerByte/);
});
