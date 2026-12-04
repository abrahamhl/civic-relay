// Event Fabric v1: contrato versionado, identidad determinista, integridad separada de confianza.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  createEvent,
  validateEvent,
  verifyEventId,
  verifyEventDigest,
  computeEventDigest,
  eventToOperatorView,
  canonicalJson,
  EVENT_SCHEMA,
} from '../src/event-fabric.mjs';

const T0 = 1_765_200_000_000;
const base = {
  type: 'INCIDENT_STATUS',
  eventClass: 'HUMAN_REPORT',
  originSubsystem: 'SITUATIONAL_AWARENESS',
  source: { id: 'src-A', kind: 'REPORTING_SOURCE', reliability: 'B', credibility: 2 },
  observedAtMs: T0,
  receivedAtMs: T0 + 50,
  geography: { lat: 39.4699, lon: -0.3763, accuracyM: 25 },
  confidence: 0.7,
  confidenceBasis: 'declaración de la fuente; no es un hecho verificado',
  provenance: ['src-A', 'radio-community'],
  expiresAtMs: T0 + 3_600_000,
  classification: 'RESTRICTED',
  authorization: null,
  payload: { summary: 'Agua en calzada', incidentId: 'INC-1', status: 'FLOODED' },
  status: 'RAW',
};

test('Event Fabric: JSON canónico determinista y rechazo de valores ambiguos', () => {
  assert.equal(canonicalJson({ b: 2, a: 1 }), '{"a":1,"b":2}');
  assert.equal(canonicalJson({ a: undefined, b: [1, null] }), '{"b":[1,null]}');
  assert.throws(() => canonicalJson({ a: Number.NaN }), /no finito/);
  assert.throws(() => canonicalJson({ a: new Uint8Array([1]) }), /base64/);
});

test('Event Fabric: mismo contenido → mismo eventId; contenido distinto → id distinto', async () => {
  const a = await createEvent(base);
  const b = await createEvent(structuredClone(base));
  const c = await createEvent({ ...structuredClone(base), payload: { ...base.payload, status: 'CLEAR' } });
  assert.equal(a.schema, EVENT_SCHEMA);
  assert.equal(a.eventId, b.eventId);
  assert.notEqual(a.eventId, c.eventId);
  assert.equal(a.status, 'RAW');
  assert.equal(a.integrity.algorithm, 'SHA-256');
  assert.equal(a.integrity.verified, true);
});

test('Event Fabric: verifyEventId y verifyEventDigest detectan manipulación', async () => {
  const e = await createEvent(base);
  assert.equal((await verifyEventId(e)).ok, true);
  assert.equal((await verifyEventDigest(e)).ok, true);
  const tampered = structuredClone(e);
  tampered.payload.status = 'CLEAR';
  assert.equal((await verifyEventId(tampered)).ok, false);
  assert.equal((await verifyEventDigest(tampered)).ok, false);
  assert.equal(await computeEventDigest(e), e.integrity.digestHex);
});

test('Event Fabric: un evento nuevo no puede autodeclararse corroborado/verificado', async () => {
  await assert.rejects(() => createEvent({ ...base, status: 'CORROBORATED' }), /no puede autodeclararse/);
  await assert.rejects(() => createEvent({ ...base, status: 'AUTHENTIC_UNVERIFIED' }), /no puede autodeclararse/);
});

test('Event Fabric: validación estructural de geografía, confianza, expiración y fuente', async () => {
  await assert.rejects(() => createEvent({ ...base, geography: { lat: 100, lon: 0 } }), /lat fuera de rango/);
  await assert.rejects(() => createEvent({ ...base, confidence: 1.2 }), /confidence/);
  await assert.rejects(() => createEvent({ ...base, expiresAtMs: T0 }), /expiresAtMs/);
  await assert.rejects(() => createEvent({ ...base, source: { id: '' } }), /source\.id/);
  await assert.rejects(() => createEvent({ ...base, eventClass: 'FACT' }), /eventClass/);
  await assert.rejects(() => createEvent({ ...base, classification: 'TOP_SECRET' }), /classification/);
});

test('Event Fabric: la vista de operador expone qué/dónde/cuándo/integridad/confianza sin decidir verdad', async () => {
  const e = await createEvent(base);
  const v = eventToOperatorView(e);
  assert.equal(v.valid, true);
  assert.equal(v.what, 'Agua en calzada');
  assert.deepEqual(v.where, { lat: 39.4699, lon: -0.3763, accuracyM: 25 });
  assert.equal(v.integrity.algorithm, 'SHA-256');
  assert.equal(v.confidence, 0.7);
  assert.equal(v.status, 'RAW');
  assert.equal(v.authorizationRequired, null);
  assert.equal(v.source.reliability, 'B');
});

test('Event Fabric: validateEvent rechaza un sobre sin integridad coherente', async () => {
  const e = await createEvent(base);
  const bad = { ...e, integrity: { algorithm: 'SHA-256', verified: true, digestHex: null } };
  const r = validateEvent(bad);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((x) => x.includes('digestHex')));
});
