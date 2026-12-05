#!/usr/bin/env node
/**
 * Verificación reproducible UF-04: intercambio federado por HTTP loopback + plan temporal
 * store-carry-forward. Escribe evidencia JSON con base LOOPBACK_NETWORK_SOFTWARE_EXECUTION.
 * No mide radio, satélites, vehículos ni Internet.
 */
import http from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createFederationDomain,
  createFederationHttpHandler,
  exchangeWithPeer,
} from '../src/cross-domain-federation.mjs';
import { createContact, createContactGraph, earliestContactArrival } from '../src/opportunistic-contact-graph.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const outDir = join(root, 'evidence/universal-runtime');
mkdirSync(outDir, { recursive: true });
const NOW = 1_764_750_000_000;

const live = () => ({ kind: 'LIVE_PROBE', observedAt: NOW - 1000, probeVerified: true, verification: { peerIdentityVerified: true, linkConnected: true } });
const path = {
  nodes: ['phone', 'gw', 'target'], protocols: ['HTTP', 'MQTT', 'HTTP'],
  hops: 2, latencyMs: 1200, costEUR: 0.02, energyJ: 3,
  deliveryProbability: 0.91, evidenceClass: 'OBSERVED_RECENT', diversity: 2,
};

const a = createFederationDomain({ domainId: 'domain-A', nodeId: 'node-a', now: () => NOW });
const b = createFederationDomain({ domainId: 'domain-B', nodeId: 'node-b', now: () => NOW });
a.publishOpportunity({ path, targetDomainId: 'domain-B', ttlMs: 60_000, at: NOW });
b.publishAvailability({ subject: 'satellite-window', fromMs: NOW + 1000, toMs: NOW + 2000, ttlMs: 60_000, at: NOW });

const server = http.createServer((req, res) => { void createFederationHttpHandler(b)(req, res); });
await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const exchange = await exchangeWithPeer({ domain: a, baseUrl, at: NOW });
await new Promise((resolveClose) => server.close(resolveClose));

const graph = createContactGraph([
  createContact({ id: 'a-mule', fromNodeId: 'A', toNodeId: 'MULE', startMs: NOW + 1000, endMs: NOW + 2000, latencyMs: 100, capacityBytes: 10_000, energyJ: 1, costEUR: 0.01, failureDomain: 'VEHICLE_MULE', transport: 'VEHICLE', evidence: live() }),
  createContact({ id: 'mule-b', fromNodeId: 'MULE', toNodeId: 'B', startMs: NOW + 5000, endMs: NOW + 6000, latencyMs: 100, capacityBytes: 10_000, energyJ: 1, costEUR: 0.01, failureDomain: 'VEHICLE_MULE', transport: 'VEHICLE', evidence: live() }),
], { now: () => NOW });
const contactPlan = earliestContactArrival({ graph, originId: 'A', targetId: 'B', departAtMs: NOW, now: NOW });

const evidence = {
  schema: 'senda.uf04-prototype-evidence/v1',
  generatedAt: new Date().toISOString(),
  basis: 'LOOPBACK_NETWORK_SOFTWARE_EXECUTION',
  environment: { node: process.version, platform: process.platform },
  federation: {
    ok: exchange.ok,
    remoteSummaryDomain: exchange.remoteSummary?.payload?.domainId ?? null,
    domainAReceivedAvailability: a.availability({ subject: 'satellite-window', at: NOW }).length,
    domainBReceivedOpportunities: b.routeOpportunities({ targetDomainId: 'domain-B', at: NOW }).length,
    errors: exchange.errors,
    signed: false,
    note: 'Dos dominios independientes por HTTP loopback; sin registro central ni firma.',
  },
  opportunistic: {
    feasible: contactPlan.feasible,
    contacts: contactPlan.contacts.map((c) => c.id),
    arrivalMs: contactPlan.arrivalMs,
    waitingMs: contactPlan.waitingMs,
    basis: contactPlan.basis,
    note: 'Plan temporal determinista con espera store-carry-forward; no es una entrega.',
  },
  limitations: [
    'HTTP loopback, no Internet ni dominios reales.',
    'Sobres sin firma; el id es hash, no autoría.',
    'Contactos declarados; no horarios reales de vehículos/satélites.',
    'No hay replicación ni consenso distribuido.',
  ],
};
const outPath = join(outDir, 'uf04-federation-prototype-2026-12-05.json');
writeFileSync(outPath, `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({ outPath, federation: evidence.federation, opportunistic: evidence.opportunistic }, null, 2));
