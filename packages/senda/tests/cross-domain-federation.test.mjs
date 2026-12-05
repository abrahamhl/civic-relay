import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import { createInformationObject } from '../src/information-object.mjs';
import { createCanonicalDeliveryReceipt } from '../src/delivery-receipt.mjs';
import {
  createFederationDomain,
  createFederationEnvelope,
  createFederationHttpHandler,
  createRouteOpportunity,
  exchangeWithPeer,
  federationEnvelopeFresh,
  validateFederationEnvelope,
} from '../src/cross-domain-federation.mjs';

const NOW = 1_764_750_000_000;

function objectFor() {
  return createInformationObject({
    semanticType: 'EMERGENCY_STATUS',
    source: { id: 'phone', kind: 'SENDA_NATIVE' },
    destination: { id: 'target' },
    createdAtMs: NOW,
    expiresAtMs: NOW + 3_600_000,
    priority: 'URGENT',
    classification: 'PUBLIC',
    payload: { type: 'json', value: { status: 'TRAPPED' } },
    routing: {},
  });
}
const path = {
  nodes: ['phone', 'gw', 'target'], protocols: ['HTTP', 'MQTT', 'HTTP'],
  hops: 2, latencyMs: 1200, costEUR: 0.02, energyJ: 3,
  deliveryProbability: 0.91, evidenceClass: 'OBSERVED_RECENT', diversity: 2,
};

async function listen(handler) {
  const server = http.createServer((req, res) => { void handler(req, res); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, baseUrl: `http://127.0.0.1:${server.address().port}` };
}

test('federación: sobres deterministas, sin firma declarada y caducidad obligatoria', () => {
  const envelope = createFederationEnvelope({
    type: 'ROUTE_OPPORTUNITY', fromDomainId: 'A', generatedAtMs: NOW, expiresAtMs: NOW + 1000,
    payload: createRouteOpportunity({ path, sourceDomainId: 'A', targetDomainId: 'B', generatedAtMs: NOW, ttlMs: 1000 }),
  });
  assert.match(envelope.envelopeId, /^[a-f0-9]{64}$/);
  assert.equal(envelope.signed, false);
  assert.equal(validateFederationEnvelope(envelope).ok, true);
  assert.equal(federationEnvelopeFresh(envelope, NOW), true);
  assert.equal(federationEnvelopeFresh(envelope, NOW + 2000), false);
  assert.equal(validateFederationEnvelope({ ...envelope, signed: true }).ok, false);
  assert.throws(() => createFederationEnvelope({ type: 'ROUTE_OPPORTUNITY', fromDomainId: 'A', generatedAtMs: NOW, expiresAtMs: NOW, payload: {} }), /expiresAtMs/);
});

test('federación: un dominio ingiere rutas y acepta o rechaza peticiones sin registro central', () => {
  const a = createFederationDomain({ domainId: 'A', nodeId: 'a-1', now: () => NOW });
  const b = createFederationDomain({ domainId: 'B', nodeId: 'b-1', now: () => NOW });
  const opportunity = a.publishOpportunity({ path, targetDomainId: 'B', ttlMs: 60_000, at: NOW });
  assert.equal(b.ingestEnvelope(opportunity).status, 'INGESTED');
  assert.equal(b.routeOpportunities({ targetDomainId: 'B', at: NOW }).length, 1);

  const request = b.createPropagationRequest({ object: objectFor(), targetDomainId: 'B', ttlMs: 60_000, at: NOW });
  const accepted = b.acceptPropagationRequest(request, { at: NOW });
  assert.equal(accepted.accepted, true);
  assert.equal(accepted.reason, 'LOCAL_OPPORTUNITY_AVAILABLE');

  const unknown = b.createPropagationRequest({ object: objectFor(), targetDomainId: 'Z', ttlMs: 60_000, at: NOW });
  const rejected = b.acceptPropagationRequest(unknown, { at: NOW });
  assert.equal(rejected.accepted, false);
  assert.equal(rejected.reason, 'NO_ROUTE_TO_TARGET_DOMAIN');
});

test('federación: intercambio HTTP real entre dos dominios independientes', async () => {
  const a = createFederationDomain({ domainId: 'A', nodeId: 'a-1', now: () => NOW });
  const b = createFederationDomain({ domainId: 'B', nodeId: 'b-1', now: () => NOW });
  a.publishOpportunity({ path, targetDomainId: 'B', ttlMs: 60_000, at: NOW });
  b.publishAvailability({ subject: 'satellite-window', fromMs: NOW + 1000, toMs: NOW + 2000, ttlMs: 60_000, at: NOW });
  const serverB = await listen(createFederationHttpHandler(b));
  try {
    const result = await exchangeWithPeer({ domain: a, baseUrl: serverB.baseUrl, at: NOW });
    assert.equal(result.ok, true);
    assert.equal(result.remoteSummary.payload.domainId, 'B');
    // A recibió la disponibilidad de B; B recibió la oportunidad de A.
    assert.equal(a.availability({ subject: 'satellite-window', at: NOW }).length, 1);
    assert.equal(b.routeOpportunities({ targetDomainId: 'B', at: NOW }).length, 1);

    const request = b.createPropagationRequest({ object: objectFor(), targetDomainId: 'B', ttlMs: 60_000, at: NOW });
    const res = await fetch(`${serverB.baseUrl}/federation/request`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ request }) });
    const accepted = await res.json();
    assert.equal(accepted.accepted, true);
  } finally {
    await new Promise((resolve) => serverB.server.close(resolve));
  }
});

test('federación: recibos canónicos se validan al entrar y los caducados se rechazan', () => {
  let clock = NOW;
  const b = createFederationDomain({ domainId: 'B', nodeId: 'b-1', now: () => clock });
  const a = createFederationDomain({ domainId: 'A', nodeId: 'a-1', now: () => NOW });
  const object = objectFor();
  const receipt = createCanonicalDeliveryReceipt({
    receiptId: 'fed-rcpt-1', objectId: object.id,
    endpoint: { id: 'target', kind: 'HTTP_ENDPOINT' },
    status: 'DELIVERED', deliveredAtMs: NOW,
    adapter: { id: 'http-json', transportType: 'HTTP_JSON' },
    executionScope: 'HTTP_JSON', networkScope: 'LOOPBACK_NETWORK',
    evidenceProvenance: 'VERIFIED_TRANSFER',
    transfer: { ok: true, verified: true }, now: NOW,
  });
  const envelope = a.createReceiptEnvelope({ receipt, ttlMs: 60_000, at: NOW });
  assert.equal(b.ingestReceipt(envelope, { at: NOW }).status, 'INGESTED');
  assert.equal(b.list({ type: 'RECEIPT', at: NOW }).length, 1);

  const stale = a.publishOpportunity({ path, targetDomainId: 'B', ttlMs: 10, at: NOW });
  clock = NOW + 100;
  assert.equal(b.ingestEnvelope(stale).status, 'IGNORED_EXPIRED');
  const invalidReceipt = JSON.parse(JSON.stringify(a.createReceiptEnvelope({ receipt, ttlMs: 60_000, at: NOW })));
  invalidReceipt.payload.receipt.status = 'MAYBE';
  assert.equal(b.ingestReceipt(invalidReceipt, { at: clock }).status, 'REJECTED');
});
