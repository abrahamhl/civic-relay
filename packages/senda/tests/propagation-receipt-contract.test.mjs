import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createInformationObject } from '../src/information-object.mjs';
import {
  DELIVERY_RECEIPT_SCHEMA,
  createCanonicalDeliveryReceipt,
  isDeliveredReceipt,
  receiptFromRemote,
  validateDeliveryReceipt,
} from '../src/delivery-receipt.mjs';
import { resolveIdentity } from '../src/identity-claim.mjs';
import {
  confirmedDelivery,
  createHttpJsonAdapter,
  createMemoryAdapter,
} from '../src/propagation-runtime.mjs';

const NOW = 1_764_750_000_000;

function objectFor(over = {}) {
  return createInformationObject({
    semanticType: 'EMERGENCY_STATUS',
    source: { id: 'phone', kind: 'SENDA_NATIVE' },
    destination: { id: 'target' },
    createdAtMs: NOW,
    expiresAtMs: NOW + 3_600_000,
    priority: 'URGENT',
    classification: 'PUBLIC',
    payload: { type: 'json', value: { status: 'TRAPPED' } },
    routing: { targetProtocol: 'HTTP' },
    ...over,
  });
}

function canonicalReceipt(object, over = {}) {
  return {
    schema: DELIVERY_RECEIPT_SCHEMA,
    receiptId: 'rcpt-1',
    objectId: object.id,
    endpoint: { id: 'target', kind: 'HTTP_ENDPOINT' },
    status: 'DELIVERED',
    deliveredAtMs: NOW,
    transfer: { ok: true, verified: true },
    ...over,
  };
}

const adapterCtx = { adapterId: 'http-json', transportType: 'HTTP_JSON', executionScope: 'HTTP_JSON', networkScope: 'LOOPBACK_NETWORK', now: NOW };

test('recibo: un recibo canónico DELIVERED válido se acepta', () => {
  const object = objectFor();
  const remote = receiptFromRemote(canonicalReceipt(object), { ...adapterCtx, objectId: object.id });
  assert.equal(remote.ok, true);
  assert.equal(remote.receipt.schema, DELIVERY_RECEIPT_SCHEMA);
  assert.equal(remote.receipt.receiptId, 'rcpt-1');
  assert.equal(remote.receipt.delivered, true);
  assert.equal(validateDeliveryReceipt(remote.receipt, { objectId: object.id, now: NOW }).ok, true);
  assert.equal(isDeliveredReceipt(remote.receipt, { objectId: object.id, now: NOW }), true);
});

test('recibo: delivered:true sin recibo NO confirma entrega', () => {
  const object = objectFor();
  const result = { ok: true, status: 'DELIVERED', delivered: true, receiptId: 'invented' };
  assert.equal(confirmedDelivery(result, { id: 'http-json' }, { objectId: object.id, now: NOW }), false);
});

test('recibo: un recibo de otro objeto se rechaza', () => {
  const object = objectFor();
  const other = objectFor({ createdAtMs: NOW + 1 });
  const remote = receiptFromRemote(canonicalReceipt(other), { ...adapterCtx, objectId: object.id });
  assert.equal(remote.ok, false);
  assert.equal(remote.reason, 'RECEIPT_OBJECT_MISMATCH');
  assert.equal(confirmedDelivery({ ok: true, status: 'DELIVERED', delivered: true, receipt: remote.receipt }, { id: 'http-json' }, { objectId: object.id, now: NOW }), false);
});

test('recibo: estado inválido, objeto vacío o JSON arbitrario se rechazan', () => {
  const object = objectFor();
  assert.equal(receiptFromRemote(canonicalReceipt(object, { status: 'MAYBE' }), { ...adapterCtx, objectId: object.id }).reason, 'RECEIPT_STATUS_INVALID');
  assert.equal(receiptFromRemote({}, { ...adapterCtx, objectId: object.id }).reason, 'RECEIPT_REQUIRED');
  assert.equal(receiptFromRemote({ hello: 'world' }, { ...adapterCtx, objectId: object.id }).reason, 'RECEIPT_REQUIRED');
  assert.equal(receiptFromRemote(null, { ...adapterCtx, objectId: object.id }).reason, 'RECEIPT_REQUIRED');
});

test('recibo: DELIVERED exige transferencia verificada', () => {
  const object = objectFor();
  const remote = receiptFromRemote(canonicalReceipt(object, { transfer: { ok: true, verified: false } }), { ...adapterCtx, objectId: object.id });
  assert.equal(remote.ok, false);
  assert.equal(remote.reason, 'TRANSFER_NOT_VERIFIED');
});

test('recibo: PUBACK de broker no es entrega al extremo', () => {
  const object = objectFor();
  const puback = { ok: true, status: 'ACCEPTED', delivered: false, brokerAcknowledged: true };
  assert.equal(confirmedDelivery(puback, { id: 'mqtt' }, { objectId: object.id, now: NOW }), false);
  const fake = { ok: true, status: 'DELIVERED', delivered: true, brokerAcknowledged: true };
  assert.equal(confirmedDelivery(fake, { id: 'mqtt' }, { objectId: object.id, now: NOW }), false);
});

test('recibo: handoff en proceso produce recibo canónico con identidad UNKNOWN', async () => {
  const object = objectFor();
  const memory = createMemoryAdapter();
  const result = await memory.execute({
    link: { id: 'l', toNodeId: 'target', transportType: 'IN_PROCESS', latencyMs: 1 },
    object, representation: null, now: NOW, options: { isFinalSegment: true },
  });
  assert.equal(result.delivered, true);
  assert.equal(result.receipt.schema, DELIVERY_RECEIPT_SCHEMA);
  assert.equal(result.receipt.status, 'DELIVERED');
  assert.equal(result.identityStatus, 'IDENTITY_UNKNOWN');
  assert.equal(confirmedDelivery(result, memory, { objectId: object.id, now: NOW }), true);
});

test('identidad: claim ≠ verificado; solo un verificador de confianza eleva a VERIFIED', async () => {
  const claimBody = { identity: { verified: true, method: 'MTLS', subject: 'relay-1', credential: 'cert:1' } };
  const noVerifier = await resolveIdentity(claimBody);
  assert.equal(noVerifier.status, 'IDENTITY_CLAIMED');
  assert.equal(noVerifier.verified, false);

  const accepted = await resolveIdentity(claimBody, { verifier: async (claim) => claim.method === 'MTLS' && claim.credential === 'cert:1' });
  assert.equal(accepted.status, 'IDENTITY_VERIFIED');
  assert.equal(accepted.verified, true);

  const rejected = await resolveIdentity(claimBody, { verifier: async () => false });
  assert.equal(rejected.status, 'IDENTITY_CLAIMED');
  assert.equal(rejected.verified, false);

  const unknown = await resolveIdentity({ ok: true });
  assert.equal(unknown.status, 'IDENTITY_UNKNOWN');
});

test('identidad: adaptador HTTP mantiene claim sin verificador y verifica con verificador', async () => {
  const object = objectFor();
  const body = {
    ok: true,
    delivered: true,
    identity: { verified: true, method: 'MTLS', subject: 'relay-1', credential: 'cert:1' },
    receipt: canonicalReceipt(object),
  };
  const fetchImpl = async () => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });
  const link = { id: 'l', fromNodeId: 'a', toNodeId: 'target', protocol: 'HTTP', transportType: 'HTTP_JSON', direction: 'UNIDIRECTIONAL', latencyMs: 1, conditions: { url: 'http://127.0.0.1:9/in' } };

  const claimed = await createHttpJsonAdapter({ fetchImpl }).execute({ link, object, representation: null, now: NOW });
  assert.equal(claimed.delivered, true);
  assert.equal(claimed.identityStatus, 'IDENTITY_CLAIMED');
  assert.equal(claimed.peerIdentityVerified, false);
  assert.equal(confirmedDelivery(claimed, { id: 'http-json' }, { objectId: object.id, now: NOW }), true);

  const verified = await createHttpJsonAdapter({ fetchImpl, verifyIdentity: async (claim) => claim.credential === 'cert:1' }).execute({ link, object, representation: null, now: NOW });
  assert.equal(verified.identityStatus, 'IDENTITY_VERIFIED');
  assert.equal(verified.peerIdentityVerified, true);
});

test('recibo: delivered:true con cuerpo crudo sin recibo se rechaza en el adaptador HTTP', async () => {
  const object = objectFor();
  const fetchImpl = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ ok: true, delivered: true, receiptId: 'raw-1' }) });
  const link = { id: 'l', fromNodeId: 'a', toNodeId: 'target', protocol: 'HTTP', transportType: 'HTTP_JSON', direction: 'UNIDIRECTIONAL', latencyMs: 1, conditions: { url: 'http://127.0.0.1:9/in' } };
  const result = await createHttpJsonAdapter({ fetchImpl }).execute({ link, object, representation: null, now: NOW });
  assert.equal(result.ok, false);
  assert.equal(result.delivered, false);
  assert.match(result.error, /RECEIPT_INVALID/);
  assert.equal(confirmedDelivery(result, { id: 'http-json' }, { objectId: object.id, now: NOW }), false);
});
