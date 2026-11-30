import test from 'node:test';
import assert from 'node:assert/strict';
import { generateIdentity } from '../src/envelope.mjs';
import { createSignedBeacon, verifySignedBeacon, createBeaconReplayCache, distanceM } from '../src/signed-beacon.mjs';

const T = 1_700_000_000_000;
const POS = { lat: 39.4699, lon: -0.3763 };

async function setup() {
  const [gateway, other] = await Promise.all([generateIdentity(), generateIdentity()]);
  const beacon = await createSignedBeacon({ gateway, lat: POS.lat, lon: POS.lon, radiusM: 200, at: T, expiresAt: T + 300_000, nonce: 'n-1', capabilities: ['INTERNET'] });
  return { gateway, other, beacon };
}

test('una baliza firmada con tarjeta esperada es válida y usable dentro del radio', async () => {
  const { gateway, beacon } = await setup();
  const r = await verifySignedBeacon({ beacon, now: T + 1000, expectedGateway: gateway.publicIdentity, position: { lat: POS.lat + 0.0005, lon: POS.lon } });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.binding, 'PINNED');
  assert.equal(r.usable, true);
  assert.equal(r.withinRadius, true);
  assert.ok(r.distanceM < 200);
});

test('fuera del radio la firma es válida pero la baliza no es usable como pasarela local', async () => {
  const { gateway, beacon } = await setup();
  const r = await verifySignedBeacon({ beacon, now: T + 1000, expectedGateway: gateway.publicIdentity, position: { lat: 40.4168, lon: -3.7038 } });
  assert.equal(r.ok, true);
  assert.equal(r.usable, false);
  assert.equal(r.reason, 'OUTSIDE_RADIUS');
});

test('el nonce no se reutiliza', async () => {
  const { gateway, beacon } = await setup();
  const cache = createBeaconReplayCache();
  const a = await verifySignedBeacon({ beacon, now: T + 1000, expectedGateway: gateway.publicIdentity, replayCache: cache });
  assert.equal(a.ok, true);
  const b = await verifySignedBeacon({ beacon, now: T + 1001, expectedGateway: gateway.publicIdentity, replayCache: cache });
  assert.equal(b.ok, false);
  assert.equal(b.reason, 'REPLAY');
});

test('firma manipulada, caducidad, futuro y pasarela equivocada fallan', async () => {
  const { gateway, other, beacon } = await setup();
  const tampered = structuredClone(beacon); tampered.payload.radiusM = 201;
  assert.equal((await verifySignedBeacon({ beacon: tampered, now: T + 1, expectedGateway: gateway.publicIdentity })).reason, 'BAD_SIGNATURE');
  assert.equal((await verifySignedBeacon({ beacon, now: T + 400_000, expectedGateway: gateway.publicIdentity })).reason, 'EXPIRED');
  assert.equal((await verifySignedBeacon({ beacon, now: T - 10 * 60_000, expectedGateway: gateway.publicIdentity })).reason, 'BEACON_IN_FUTURE');
  assert.equal((await verifySignedBeacon({ beacon, now: T + 1, expectedGateway: other.publicIdentity })).reason, 'GATEWAY_NOT_PINNED');
});

test('sin tarjeta esperada no se presenta como identidad verificada', async () => {
  const { beacon } = await setup();
  const no = await verifySignedBeacon({ beacon, now: T + 1, requirePinned: true });
  assert.equal(no.ok, false);
  assert.equal(no.reason, 'UNPINNED_GATEWAY');
  const yes = await verifySignedBeacon({ beacon, now: T + 1, requirePinned: false });
  assert.equal(yes.ok, true, yes.reason);
  assert.equal(yes.binding, 'UNPINNED');
});

test('distancia haversine y entradas inválidas', async () => {
  assert.ok(distanceM(POS, POS) === 0);
  assert.ok(distanceM(POS, { lat: 40.4168, lon: -3.7038 }) > 250_000);
  const { gateway } = await setup();
  await assert.rejects(() => createSignedBeacon({ gateway, lat: 999, lon: 0, radiusM: 10, at: T, expiresAt: T + 1 }), /BAD_LAT/);
  await assert.rejects(() => createSignedBeacon({ gateway, lat: 0, lon: 0, radiusM: 0, at: T, expiresAt: T + 1 }), /BAD_RADIUS/);
  await assert.rejects(() => createSignedBeacon({ gateway, lat: 0, lon: 0, radiusM: 10, at: T + 10, expiresAt: T }), /BAD_TIME/);
});
