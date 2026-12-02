import test from 'node:test';
import assert from 'node:assert/strict';
import { planMultiBearer, planMultiBearerVerified } from '../src/bearers.mjs';

const NOW = 1_700_000_000_000;
const live = (ageMs = 1000) => ({ kind: 'LIVE_PROBE', observedAt: NOW - ageMs, probeVerified: true, verification: { peerIdentityVerified: true, linkConnected: true } });
const sim = { kind: 'SIMULATION', observedAt: NOW };

test('el plan verificado descarta portadores simulados o sin evidencia', () => {
  const available = [
    { id: 'CELL_DATA', evidence: live() },
    { id: 'SMS', evidence: sim },
    { id: 'MESHTASTIC' },
  ];
  const out = planMultiBearerVerified(100, available, { now: NOW, target: 0.3 });
  assert.deepEqual(out.epistemic.accepted.map((x) => x.id), ['CELL_DATA']);
  assert.deepEqual(out.epistemic.rejected.map((x) => x.id), ['SMS', 'MESHTASTIC']);
  assert.equal(out.epistemic.rejected[0].routeClass, 'SIMULATED_MODEL');
  assert.equal(out.epistemic.rejected[1].reason, 'NO_EVIDENCE');
  assert.notEqual(out.feasible, undefined);
});

test('sin ningún portador verificado no se crea plan', () => {
  const out = planMultiBearerVerified(100, [{ id: 'SMS', evidence: sim }], { now: NOW });
  assert.equal(out.feasible, false);
  assert.equal(out.reason, 'NO_VERIFIED_BEARER');
  assert.equal(out.excluded.length, 1);
});

test('el modo baseline recupera el plan antiguo pero se etiqueta como no verificado', () => {
  const available = [{ id: 'CELL_DATA', evidence: sim }];
  const oldPlan = planMultiBearer(100, available, { target: 0.3 });
  const out = planMultiBearerVerified(100, available, { now: NOW, target: 0.3, requireVerified: false });
  assert.equal(out.pDelivery, oldPlan.pDelivery);
  assert.equal(out.epistemic.requireVerified, false);
  assert.match(out.epistemic.note, /NO debe presentarse como conectividad verificada/);
  assert.equal(out.epistemic.accepted[0].routeClass, null);
});

test('una evidencia caducada no se usa', () => {
  const stale = { kind: 'LIVE_PROBE', observedAt: NOW - 2 * 60 * 60 * 1000, probeVerified: true, verification: { peerIdentityVerified: true, linkConnected: true } };
  const out = planMultiBearerVerified(100, [{ id: 'CELL_DATA', evidence: stale }], { now: NOW });
  assert.equal(out.reason, 'NO_VERIFIED_BEARER');
  assert.equal(out.epistemic.rejected[0].routeClass, 'OBSERVED_STALE');
});
