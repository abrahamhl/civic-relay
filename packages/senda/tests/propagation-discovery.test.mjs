import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import { createCapabilityDescriptor } from '../src/capability-model.mjs';
import { describeEvidence } from '../src/evidence-model.mjs';
import {
  advertisementEvidence,
  createCapabilityAdvertisement,
  createFederatedDiscoveryRegistry,
  discoverRemoteEndpoints,
} from '../src/propagation-discovery.mjs';

const NOW = 1_764_750_000_000;

function descriptor(nodeId = 'gw-1', over = {}) {
  return createCapabilityDescriptor({
    nodeId,
    nodeClass: 'EXTERNAL_GATEWAY',
    platform: { os: 'Linux', runtime: 'Node.js' },
    interfaces: [{
      id: 'http-out', protocol: 'HTTP', direction: 'OUT', maxPayloadBytes: 4096,
      latencyMs: over.interfaceLatencyMs ?? 40, energyJ: 0, costEUR: 0, availability: 'AVAILABLE', encryptionAllowed: true,
    }],
    availability: 'AVAILABLE',
    trustTier: 2,
    ...over,
  });
}

function ad(nodeId = 'gw-1', over = {}) {
  return createCapabilityAdvertisement(descriptor(nodeId, over), {
    domain: over.domain ?? 'relief-domain-A',
    ttlMs: over.ttlMs ?? 60_000,
    issuedAtMs: over.issuedAtMs ?? NOW,
    originId: over.originId ?? nodeId,
    endpoints: over.endpoints ?? [{ transport: 'HTTP_JSON', address: 'http://127.0.0.1:8080/senda' }],
  });
}

test('discovery: anuncio determinista, ingestión, deduplicación y caducidad', () => {
  let clock = NOW;
  const registry = createFederatedDiscoveryRegistry({ now: () => clock });
  const a = ad('gw-1');
  assert.equal(a.schema, 'senda.capability-advertisement/v1');
  assert.match(a.adId, /^[a-f0-9]{64}$/);
  assert.equal(registry.ingest(a).status, 'INGESTED');
  assert.equal(registry.ingest(a).status, 'DUPLICATE');
  assert.equal(registry.size(), 1);
  assert.equal(registry.list().length, 1);
  clock = NOW + 120_000;
  assert.equal(registry.list().length, 0);
  assert.equal(registry.pruneExpired(), 1);
  assert.equal(registry.size(), 0);
});

test('discovery: reconciliación de versiones y actualizaciones incrementales', () => {
  let clock = NOW;
  const registry = createFederatedDiscoveryRegistry({ now: () => clock });
  const oldAd = ad('gw-1', { issuedAtMs: NOW });
  const newAd = ad('gw-1', { issuedAtMs: NOW + 1000, interfaceLatencyMs: 999 });
  registry.ingest(oldAd);
  const before = registry.incrementalUpdates({}).fingerprints;
  registry.ingest(newAd);
  const recon = registry.reconcile('gw-1');
  assert.equal(recon.status, 'CONFLICT');
  assert.equal(recon.selected.adId, newAd.adId);
  assert.equal(recon.conflicts.length, 1);
  const delta = registry.incrementalUpdates(before);
  assert.equal(delta.updated.length, 1);
  assert.equal(delta.updated[0].nodeId, 'gw-1');
  clock = NOW + 120_000;
  const gone = registry.incrementalUpdates(before);
  assert.ok(gone.removed.includes('gw-1'));
});

test('discovery: gossip anti-entropía fusiona anuncios remotos sin duplicar', () => {
  const a = createFederatedDiscoveryRegistry({ now: () => NOW });
  const b = createFederatedDiscoveryRegistry({ now: () => NOW });
  a.ingest(ad('gw-1'));
  a.ingest(ad('gw-2', { domain: 'relief-domain-B' }));
  const envelope = a.gossipEnvelope({ originId: 'domain-A' });
  assert.equal(envelope.digest.length, 2);
  const merged = b.mergeGossip(envelope, { via: 'domain-A' });
  assert.equal(merged.ok, true);
  assert.equal(merged.accepted, 2);
  assert.equal(b.size(), 2);
  const again = b.mergeGossip(envelope, { via: 'domain-A' });
  assert.equal(again.accepted, 0);
  assert.equal(b.size(), 2);
  assert.ok(b.list({ domain: 'relief-domain-B' }).length === 1);
});

test('discovery: el anuncio es evidencia descubierta, no sonda real', () => {
  const a = ad('gw-1');
  const evidence = advertisementEvidence(a, { now: NOW });
  assert.equal(evidence.provenance, 'DISCOVERED_CAPABILITY');
  const described = describeEvidence(evidence, NOW);
  assert.equal(described.real, false);
  assert.equal(described.active, false);
  assert.equal(described.scope.domain, 'relief-domain-A');
});

test('discovery: descubre endpoints reales por HTTP y reporta fallos sin inventar', async () => {
  const a = ad('gw-remote', { domain: 'relief-domain-R' });
  const server = http.createServer((req, res) => {
    if (req.url === '/.well-known/senda-capabilities.json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ advertisements: [a] }));
      return;
    }
    res.writeHead(404);
    res.end('no');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const ok = await discoverRemoteEndpoints({ origins: [`http://127.0.0.1:${port}`], now: NOW });
    assert.equal(ok.discovered.length, 1);
    assert.equal(ok.discovered[0].adId, a.adId);
    assert.equal(ok.discovered[0].discoveredFrom, `http://127.0.0.1:${port}/.well-known/senda-capabilities.json`);

    const missing = await discoverRemoteEndpoints({ origins: [`http://127.0.0.1:${port}/nope`], now: NOW });
    assert.equal(missing.discovered.length, 0);
    assert.ok(missing.errors.length > 0);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});
