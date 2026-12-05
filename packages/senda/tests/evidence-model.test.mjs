import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  EVIDENCE_PROVENANCE,
  createEvidence,
  declaredEvidence,
  describeEvidence,
  effectiveProvenance,
  evidenceToRouteClass,
  isActiveObservation,
  isRealObservation,
  isTransferObservation,
  observedEvidence,
  probeEvidence,
  simulationEvidence,
  transferEvidence,
} from '../src/evidence-model.mjs';

const NOW = 1_764_750_000_000;

test('evidence: forma, congelado y productor TEST nunca produce evidencia real', () => {
  const e = createEvidence({
    provenance: EVIDENCE_PROVENANCE.ACTIVE_PROBE,
    producer: { id: 'unit-test', kind: 'TEST' },
    source: 'unit-test',
    observedAt: NOW,
    method: 'TEST_ONLY',
    scope: { linkId: 'l1' },
    confidence: 1,
    peerIdentityVerified: true,
    linkConnected: true,
    result: { ok: true },
  });
  assert.equal(Object.isFrozen(e), true);
  assert.equal(effectiveProvenance(e), EVIDENCE_PROVENANCE.SIMULATION);
  assert.equal(isRealObservation(e), false);
  assert.equal(isActiveObservation(e), false);
  assert.equal(evidenceToRouteClass(e, NOW).id, 'SIMULATED_MODEL');
});

test('evidence: helpers reales exigen productor ADAPTER', () => {
  assert.throws(() => observedEvidence({ producer: { id: 'test', kind: 'TEST' }, observedAt: NOW }), /TEST/);
  assert.throws(() => probeEvidence({ producer: { id: 'op', kind: 'OPERATOR' }, observedAt: NOW, peerIdentityVerified: true, linkConnected: true }), /ADAPTER/);
  assert.throws(() => transferEvidence({ producer: { id: 'test', kind: 'TEST' }, observedAt: NOW, result: { ok: true } }), /ADAPTER/);

  const probe = probeEvidence({
    producer: { id: 'ble-adapter', kind: 'ADAPTER' },
    source: 'ble-adapter', observedAt: NOW, method: 'BLE_PROBE',
    scope: { linkId: 'ble-1' }, confidence: 0.9,
    peerIdentityVerified: true, linkConnected: true, result: { ok: true },
  });
  assert.equal(isActiveObservation(probe), true);
  assert.equal(isRealObservation(probe), true);
  assert.equal(evidenceToRouteClass(probe, NOW).id, 'VERIFIED_LIVE');

  const badProbe = probeEvidence({
    producer: { id: 'ble-adapter', kind: 'ADAPTER' },
    source: 'ble-adapter', observedAt: NOW, method: 'BLE_PROBE',
    peerIdentityVerified: true, linkConnected: false, result: { ok: true },
  });
  assert.equal(evidenceToRouteClass(badProbe, NOW).id, 'UNVERIFIED');

  const transfer = transferEvidence({
    producer: { id: 'http-adapter', kind: 'ADAPTER' },
    source: 'http-adapter', observedAt: NOW, method: 'HTTP_POST',
    scope: { linkId: 'http-1' }, confidence: 0.95, result: { ok: true },
  });
  assert.equal(isTransferObservation(transfer), true);
  assert.equal(evidenceToRouteClass(transfer, NOW).id, 'VERIFIED_LIVE');
});

test('evidence: declarado, descubierto, observado y simulado se distinguen', () => {
  const declared = declaredEvidence({ observedAt: NOW, producer: { id: 'catalog', kind: 'OPERATOR' }, source: 'catalog' });
  assert.equal(evidenceToRouteClass(declared, NOW).id, 'UNVERIFIED');
  assert.equal(isRealObservation(declared), false);

  const observed = observedEvidence({
    producer: { id: 'passive-sensor', kind: 'ADAPTER' }, source: 'passive-sensor',
    observedAt: NOW - 1000, method: 'PASSIVE_SCAN', confidence: 0.7,
  });
  assert.equal(evidenceToRouteClass(observed, NOW).id, 'OBSERVED_RECENT');
  assert.equal(isRealObservation(observed), true);

  const sim = simulationEvidence({ observedAt: NOW - 1000 });
  assert.equal(evidenceToRouteClass(sim, NOW).id, 'SIMULATED_MODEL');
  assert.equal(isRealObservation(sim), false);

  const ext = createEvidence({
    provenance: EVIDENCE_PROVENANCE.EXTERNAL_ATTESTATION,
    producer: { id: 'authority', kind: 'EXTERNAL' },
    source: 'authority', observedAt: NOW - 1000, method: 'ATTESTATION',
    confidence: 0.8, attestation: { verifiesLink: true },
  });
  assert.equal(evidenceToRouteClass(ext, NOW).id, 'OBSERVED_RECENT');
});

test('evidence: describeEvidence explica procedencia sin decidir verdad', () => {
  const e = probeEvidence({
    producer: { id: 'a', kind: 'ADAPTER' }, source: 'a', observedAt: NOW,
    method: 'PROBE', peerIdentityVerified: true, linkConnected: true, result: { ok: true },
    scope: { linkId: 'l' }, confidence: 0.9,
  });
  const d = describeEvidence(e, NOW);
  assert.equal(d.provenance, EVIDENCE_PROVENANCE.ACTIVE_PROBE);
  assert.equal(d.real, true);
  assert.equal(d.active, true);
  assert.equal(d.transferred, false);
  assert.equal(d.routeClass, 'VERIFIED_LIVE');
  assert.match(d.label, /Sonda/);
});
