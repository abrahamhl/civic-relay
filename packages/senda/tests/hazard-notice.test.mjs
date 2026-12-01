import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROVENANCE, HAZARD_KINDS, createHazardNotice, signHazardNotice, verifyHazardNotice,
  hazardDedupeKey, describeHazardNotice, createSignedStoppedVehicle, MAX_NOTICE_TTL_MS,
} from '../src/hazard-notice.mjs';

const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);
const official = () => createHazardNotice({
  kind: 'STOPPED_VEHICLE', lat: 40.4168, lon: -3.7038, accuracyM: 8, headingDeg: 90, roadRef: 'A-3 km 12',
  observedAt: NOW - 60_000, expiresAt: NOW + 60_000,
  provenance: 'OFFICIAL_DECLARED',
  source: { name: 'NAP DGT', url: 'https://nap.dgt.es/incidencias', license: 'CC BY 4.0', fetchedAt: NOW - 30_000 },
  priority: 7,
});
const keys = async () => crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);

test('crea el aviso canónico con posición, procedencia, fuente y caducidad', () => {
  const n = official();
  assert.equal(n.schema, 'senda-hazard-notice/1');
  assert.equal(n.provenance, 'OFFICIAL_DECLARED');
  assert.equal(n.source.name, 'NAP DGT');
  assert.equal(n.position.accuracyM, 8);
  assert.equal(n.priority, 7);
  assert.equal(n.signature, null);
  assert.ok(Object.isFrozen(n));
  assert.deepEqual(Object.keys(PROVENANCE).length, 7);
  assert.ok(Object.hasOwn(HAZARD_KINDS, 'STOPPED_VEHICLE'));
});

test('falla cerrado ante procedencia inventada, fuente oficial sin URL/licencia, posición o plazo inválidos', () => {
  const base = { kind: 'ACCIDENT', lat: 40, lon: -3, observedAt: NOW, expiresAt: NOW + 60_000, provenance: 'OFFICIAL_DECLARED', source: { name: 'X', url: 'https://x.example', license: 'CC BY' } };
  assert.throws(() => createHazardNotice({ ...base, provenance: 'OFICIAL_PORQUE_SI' }), /procedencia desconocida/);
  assert.throws(() => createHazardNotice({ ...base, source: { name: 'X', license: 'CC BY' } }), /source\.url/);
  assert.throws(() => createHazardNotice({ ...base, source: { name: 'X', url: 'https://x.example' } }), /source\.license/);
  assert.throws(() => createHazardNotice({ ...base, lat: 91 }), /lat/);
  assert.throws(() => createHazardNotice({ ...base, expiresAt: NOW + MAX_NOTICE_TTL_MS + 1 }), /2 h/);
  assert.throws(() => createHazardNotice({ ...base, expiresAt: NOW }), /posterior/);
  assert.throws(() => createHazardNotice({ ...base, kind: 'INVENTADO' }), /tipo de aviso/);
});

test('la firma ECDSA P-256 cubre el aviso; manipular posición o cambiar la clave la invalida', async () => {
  const { privateKey, publicKey } = await keys();
  const signed = await signHazardNotice(official(), privateKey);
  assert.equal((await verifyHazardNotice(signed, publicKey)).valid, true);
  const tampered = { ...signed, position: { ...signed.position, lat: signed.position.lat + 0.001 } };
  assert.equal((await verifyHazardNotice(tampered, publicKey)).reason, 'BAD_SIGNATURE');
  const other = await keys();
  assert.equal((await verifyHazardNotice(signed, other.publicKey)).reason, 'BAD_SIGNATURE');
  assert.equal((await verifyHazardNotice(official(), publicKey)).reason, 'SIGNATURE_MISSING');
});

test('deduplica por tipo, celda y ventana de 10 min; describe frescura y caducidad sin inventar', () => {
  const a = official();
  const b = createHazardNotice({ kind: a.kind, lat: a.position.lat, lon: a.position.lon, accuracyM: a.position.accuracyM, headingDeg: a.headingDeg, roadRef: a.roadRef, observedAt: NOW, expiresAt: NOW + 120_000, provenance: a.provenance, source: a.source, priority: a.priority });
  const a2 = createHazardNotice({ kind: a.kind, lat: a.position.lat, lon: a.position.lon, accuracyM: a.position.accuracyM, headingDeg: a.headingDeg, roadRef: a.roadRef, observedAt: NOW, expiresAt: NOW + 120_000, provenance: a.provenance, source: a.source, priority: a.priority });
  assert.equal(hazardDedupeKey(a2), hazardDedupeKey(b));
  const d = describeHazardNotice(a, NOW);
  assert.equal(d.expired, false);
  assert.equal(d.stale, false);
  assert.equal(d.badge, 'Fuente oficial declarada');
  assert.match(d.deliveryNote, /no está garantizada/);
  const old = describeHazardNotice(a, NOW + 2 * 60 * 60 * 1000);
  assert.equal(old.expired, true);
  assert.equal(old.stale, true);
});

test('el aviso de vehículo parado del conductor se firma y declara información ciudadana no verificada', async () => {
  const { privateKey, publicKey } = await keys();
  const n = await createSignedStoppedVehicle({ privateKey, signerFingerprint: 'fp-conductor-01', lat: 40.4168, lon: -3.7038, accuracyM: 12, headingDeg: 180, roadRef: 'A-3', now: NOW });
  assert.equal(n.kind, 'STOPPED_VEHICLE');
  assert.equal(n.provenance, 'CITIZEN_UNVERIFIED');
  assert.equal(n.source.signerFingerprint, 'fp-conductor-01');
  assert.equal((await verifyHazardNotice(n, publicKey)).valid, true);
  assert.equal(describeHazardNotice(n, NOW).badge, 'Información ciudadana no verificada');
  assert.equal(describeHazardNotice(n, NOW).signaturePresent, true);
});
