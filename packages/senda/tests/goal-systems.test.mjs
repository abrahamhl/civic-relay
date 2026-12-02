// Propagación por diferencia, traza del mensaje y planificador de objetivos: garantías contra oráculos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createIblt, reconcile, CELL_BYTES } from '../src/set-reconcile.mjs';
import { traceMessage } from '../src/message-trace.mjs';
import { planGoal, siTimeToFraction } from '../src/goal-planner.mjs';
import { randomContacts, simulateAlertRace, POLICIES } from '../src/offline-alert-sim.mjs';

let s0 = 31337; const rnd = () => ((s0 = (s0 * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const id = () => Array.from({ length: 16 }, () => Math.floor(rnd() * 16).toString(16)).join('');

/* ── Reconciliación por diferencia ── */
test('IBLT: la diferencia decodificada es EXACTA (oráculo de conjuntos, 200 ensayos)', () => {
  for (let t = 0; t < 200; t++) {
    const common = Array.from({ length: 300 + Math.floor(rnd() * 1700) }, id);
    const onlyA = Array.from({ length: Math.floor(rnd() * 30) }, id), onlyB = Array.from({ length: Math.floor(rnd() * 30) }, id);
    const r = reconcile([...common, ...onlyA], [...common, ...onlyB], { expectedDiff: 20, maxRounds: 5 });
    assert.equal(r.ok, true, `ensayo ${t}`);
    assert.deepEqual([...r.onlyMine].sort(), [...onlyA].sort());
    assert.deepEqual([...r.onlyTheirs].sort(), [...onlyB].sort());
  }
});

test('IBLT: con celdas insuficientes el fallo se DETECTA (nunca se da por sincronizado a ciegas)', () => {
  const a = createIblt(12), b = createIblt(12);
  for (let i = 0; i < 200; i++) a.insert(id());
  const r = a.subtract(b).decode();
  assert.equal(r.ok, false);
  const out = reconcile(Array.from({ length: 500 }, id), [], { expectedDiff: 2, maxRounds: 2 });
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'DIFFERENCE_TOO_LARGE_FOR_BUDGET');
});

test('IBLT: bytes enviados frente al resumen completo (2000 mensajes, 10 de diferencia)', () => {
  const common = Array.from({ length: 2000 }, id);
  const r = reconcile([...common, ...Array.from({ length: 5 }, id)], [...common, ...Array.from({ length: 5 }, id)], { expectedDiff: 10, maxRounds: 4 });
  assert.equal(r.ok, true);
  assert.ok(r.bytes < r.naiveSummaryBytes / 20, `${r.bytes} B frente a ${r.naiveSummaryBytes} B`);
  assert.equal(CELL_BYTES, 14);
  assert.throws(() => reconcile([], [], { maxRounds: 1 }), /expectedDiff/);
});

/* ── Traza del mensaje ── */
test('traza: entregado solo con acuse verificado; custodia no firmada ignorada; sin noticias se dice', () => {
  const t0 = Date.parse('2026-12-02T10:00:00Z');
  const fp = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
  const r1 = traceMessage({ createdAtMs: t0, custody: [{ carrierFingerprint: fp, atMs: t0 + 600e3, verified: true }, { carrierFingerprint: 'ff'.repeat(16), atMs: t0 + 700e3, verified: false }], nowMs: t0 + 3600e3 });
  assert.equal(r1.state, 'EN_CUSTODIA');
  assert.equal(r1.unverifiedCustodyIgnored, 1);
  assert.match(r1.summary, /sin noticias desde hace 50 min/);
  assert.ok(!JSON.stringify(r1).includes(fp), 'la huella completa del portador no se expone');
  const r2 = traceMessage({ createdAtMs: t0, custody: [], ack: { atMs: t0 + 900e3, verified: false }, nowMs: t0 + 1000e3 });
  assert.equal(r2.state, 'PREPARADO', 'un acuse NO verificado no entrega');
  const r3 = traceMessage({ createdAtMs: t0, custody: [], ack: { atMs: t0 + 900e3, verified: true }, nowMs: t0 + 1000e3 });
  assert.equal(r3.state, 'ENTREGADO');
  const r4 = traceMessage({ createdAtMs: t0, custody: [], lostEvidence: { atMs: t0 + 900e3, kind: 'SACK_GAP' }, nowMs: t0 + 1000e3, deadlineMs: t0 + 500e3 });
  assert.equal(r4.state, 'PERDIDO');
});

/* ── Planificador de objetivos ── */
test('objetivo ALERT_REACH: el plan comprobado por Monte Carlo cumple en trazas NUEVAS (no usadas al planificar)', () => {
  const goal = { type: 'ALERT_REACH', N: 200, fraction: 0.5, withinMin: 120, contactsPerNodePerHour: 2, maxSeeds: 40, confidence: 0.9, simRuns: 40, seedBase: 1000 };
  const plan = planGoal(goal);
  assert.equal(plan.status, 'FEASIBLE');
  assert.ok(plan.seeds >= plan.modelSeeds, 'el Monte Carlo nunca rebaja el k del modelo');
  let ok = 0;
  for (let seed = 1; seed <= 60; seed++) { // semillas 1..60 ≠ 1000..1039 de la planificación
    const contacts = randomContacts({ n: 200, horizonMin: 120, contactsPerNodePerHour: 2, seed });
    const sources = Array.from({ length: plan.seeds }, (_, i) => Math.floor((i * 200) / plan.seeds));
    const r = simulateAlertRace({ n: 200, contacts, horizonMin: 120, alert: { source: 0, atMin: 0, ttlMin: 360 }, retraction: { sources, atMin: 0 }, background: { count: 0, seed }, capacity: 1, policy: POLICIES.PRIORITY_TOMBSTONE });
    if (r.retractionArrival.filter((t) => t <= 120).length >= 100) ok++;
  }
  assert.ok(ok / 60 >= 0.8, `fuera de muestra: ${ok}/60`);
  // contraprueba: el k del modelo de campo medio, solo, cumple bastante menos
  let okModel = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const contacts = randomContacts({ n: 200, horizonMin: 120, contactsPerNodePerHour: 2, seed });
    const sources = Array.from({ length: plan.modelSeeds }, (_, i) => Math.floor((i * 200) / plan.modelSeeds));
    const r = simulateAlertRace({ n: 200, contacts, horizonMin: 120, alert: { source: 0, atMin: 0, ttlMin: 360 }, retraction: { sources, atMin: 0 }, background: { count: 0, seed }, capacity: 1, policy: POLICIES.PRIORITY_TOMBSTONE });
    if (r.retractionArrival.filter((t) => t <= 120).length >= 100) okModel++;
  }
  assert.ok(okModel < ok, `modelo solo: ${okModel}/60 frente a plan comprobado: ${ok}/60`);
});

test('objetivos: infactible con motivo, NEEDS_DATA sin consumos, DELIVER y COUNT_MISSING', () => {
  assert.equal(planGoal({ type: 'ALERT_REACH', N: 200, fraction: 0.9, withinMin: 10, contactsPerNodePerHour: 1, maxSeeds: 3, confidence: 0.9, simRuns: 10 }).status, 'INFEASIBLE');
  assert.equal(planGoal({ type: 'BATTERY', targetHours: 72 }).status, 'NEEDS_DATA');
  assert.equal(planGoal({ type: 'BATTERY', targetHours: 72, batteryWh: 15, baseW: 0.05, listenW: 0.5 }).status, 'FEASIBLE');
  const d = planGoal({ type: 'DELIVER', paths: [{ id: 'sat', successLower: 0.6, latencyMs: 600e3 }, { id: 'lora', successLower: 0.5, latencyMs: 120e3 }], k: 2, deadlineMs: 3600e3, probability: 0.95 });
  assert.equal(d.status, 'FEASIBLE');
  assert.ok(d.promised >= 0.95);
  assert.equal(planGoal({ type: 'COUNT_MISSING', relativeError: 0.02 }).registers, 4096);
  assert.equal(planGoal({ type: 'X' }).status, 'UNSUPPORTED_GOAL');
});
