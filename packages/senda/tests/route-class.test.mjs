import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROUTE_CLASSES, ROUTE_POLICY, classifyRoute, classifyPath,
  canAdvertise, filterAdvertisableRoutes, aggregateRouteClass, explainRouteClass,
} from '../src/route-class.mjs';

const NOW = 1_700_000_000_000;
const live = (ageMs = 0, extra = {}) => ({
  kind: 'LIVE_PROBE', observedAt: NOW - ageMs,
  probeVerified: true,
  verification: { peerIdentityVerified: true, linkConnected: true },
  ...extra,
});

test('una sonda viva reciente y verificada es anunciable', () => {
  const c = classifyRoute(live(0), NOW);
  assert.equal(c.id, 'VERIFIED_LIVE');
  assert.equal(canAdvertise(c), true);
  assert.match(explainRouteClass(c), /se puede anunciar/);
});

test('la sonda viva caduca: a los 5 min pasa a observada reciente, a las 2 h deja de ser anunciable', () => {
  const aged = classifyRoute(live(5 * 60 * 1000), NOW);
  assert.equal(aged.id, 'OBSERVED_RECENT');
  assert.equal(canAdvertise(aged), true);
  const stale = classifyRoute(live(2 * 60 * 60 * 1000), NOW);
  assert.equal(stale.id, 'OBSERVED_STALE');
  assert.equal(canAdvertise(stale), false);
  const expired = classifyRoute(live(ROUTE_POLICY.staleMaxAgeMs + 1), NOW);
  assert.equal(expired.id, 'UNVERIFIED');
  assert.equal(canAdvertise(expired), false);
});

test('una sonda viva sin peer o sin enlace verificados NO se anuncia', () => {
  for (const extra of [
    { probeVerified: false },
    { verification: { peerIdentityVerified: false, linkConnected: true } },
    { verification: { peerIdentityVerified: true, linkConnected: false } },
  ]) {
    const c = classifyRoute(live(0, extra), NOW);
    assert.equal(c.id, 'UNVERIFIED', JSON.stringify(extra));
    assert.equal(canAdvertise(c), false);
    assert.equal(c.reason, 'LIVE_PROBE_UNVERIFIED');
  }
});

test('una simulación nunca cuenta como enlace, aunque sea reciente y tenga flags', () => {
  for (const evidence of [
    { kind: 'SIMULATION', observedAt: NOW, probeVerified: true, verification: { peerIdentityVerified: true, linkConnected: true } },
    { kind: 'LIVE_PROBE', simulated: true, observedAt: NOW, probeVerified: true, verification: { peerIdentityVerified: true, linkConnected: true } },
    { kind: 'OBSERVED', basis: 'SIMULATED_DIGITAL_TWIN', observedAt: NOW },
  ]) {
    const c = classifyRoute(evidence, NOW);
    assert.equal(c.id, 'SIMULATED_MODEL');
    assert.equal(canAdvertise(c), false);
    assert.match(explainRouteClass(c), /NO es una red real/);
  }
});

test('declarado sin medición, reloj futuro y sin hora no son anunciables', () => {
  assert.equal(classifyRoute({ kind: 'DECLARED', observedAt: NOW, declared: true }, NOW).id, 'UNVERIFIED');
  assert.equal(classifyRoute({ kind: 'OBSERVED', observedAt: NOW + 5 * 60 * 1000 }, NOW).reason, 'FUTURE_TIMESTAMP');
  assert.equal(classifyRoute({ kind: 'OBSERVED' }, NOW).reason, 'NO_TIMESTAMP');
  assert.equal(classifyRoute(null, NOW).id, 'UNKNOWN');
});

test('una ruta es tan fuerte como su eslabón más débil; sumar débiles no la promociona', () => {
  const strong = classifyRoute(live(0), NOW);
  const weak = classifyRoute(live(3 * 60 * 60 * 1000), NOW);
  const sim = classifyRoute({ kind: 'SIMULATION', observedAt: NOW }, NOW);
  const path = classifyPath([live(0), live(0), live(3 * 60 * 60 * 1000)], NOW);
  assert.equal(path.id, 'OBSERVED_STALE');
  assert.equal(path.weakestIndex, 2);
  assert.equal(canAdvertise(path), false);
  const aggregated = aggregateRouteClass([strong, sim, weak]);
  assert.equal(aggregated.id, 'SIMULATED_MODEL');
  const good = classifyPath([live(0), live(0)], NOW);
  assert.equal(good.id, 'VERIFIED_LIVE');
  assert.equal(canAdvertise(good), true);
});

test('una ruta vacía es desconocida y el filtro solo deja pasar lo anunciable', () => {
  assert.equal(classifyPath([], NOW).id, 'UNKNOWN');
  const kept = filterAdvertisableRoutes([
    live(0),
    { kind: 'SIMULATION', observedAt: NOW },
    live(3 * 60 * 60 * 1000),
    [live(0), live(0)],
  ], NOW);
  assert.equal(kept.length, 2);
  assert.deepEqual(kept.map((k) => k.id), ['VERIFIED_LIVE', 'VERIFIED_LIVE']);
  assert.equal(ROUTE_CLASSES.SIMULATED_MODEL.advertisable, false);
});
