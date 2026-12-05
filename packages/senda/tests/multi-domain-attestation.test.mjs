import { test } from 'node:test';
import assert from 'node:assert/strict';

import { evaluateMultiDomainAttestation } from '../src/multi-domain-attestation.mjs';

const NOW = 1_764_750_000_000;
const fact = { id: 'F1', digest: 'abc', subjectId: 'obj-1', statement: 'DELIVERED' };

function att(domainId, over = {}) {
  return {
    id: `a-${domainId}`, factId: 'F1', factDigest: 'abc', subjectId: 'obj-1',
    domainId, independentOriginId: domainId, attestedAtMs: NOW, statement: 'DELIVERED', ...over,
  };
}

test('atestación: 0 atestaciones no confirma', () => {
  const r = evaluateMultiDomainAttestation({ fact, attestations: [] });
  assert.equal(r.confirmed, false);
  assert.equal(r.status, 'NO_ATTESTATIONS');
  assert.equal(r.factualTruth, 'NOT_ESTABLISHED');
});

test('atestación: 1 atestación es insuficiente', () => {
  const r = evaluateMultiDomainAttestation({ fact, attestations: [att('D1')] });
  assert.equal(r.confirmed, false);
  assert.equal(r.status, 'INSUFFICIENT');
  assert.equal(r.counts.counted, 1);
});

test('atestación: 2 dominios independientes confirman según política', () => {
  const r = evaluateMultiDomainAttestation({ fact, attestations: [att('D1'), att('D2')] });
  assert.equal(r.confirmed, true);
  assert.equal(r.status, 'CONFIRMED');
  assert.equal(r.counts.distinctDomains, 2);
  assert.equal(r.corroborationLevel, 2);
  assert.equal(r.factualTruth, 'NOT_ESTABLISHED');
  assert.equal(r.trustBasis, 'UNVERIFIED_ATTESTATION');
});

test('atestación: el mismo dominio no cuenta como independiente', () => {
  const r = evaluateMultiDomainAttestation({ fact, attestations: [att('D1'), att('D1', { independentOriginId: 'D1b' })] });
  assert.equal(r.confirmed, false);
  assert.equal(r.counts.counted, 1);
  assert.ok(r.ignored.some((i) => i.reason === 'DUPLICATE_DOMAIN'));
});

test('atestación: el mismo origen con dominios distintos no cuenta doble', () => {
  const r = evaluateMultiDomainAttestation({
    fact,
    attestations: [att('D1', { independentOriginId: 'SAME' }), att('D2', { independentOriginId: 'SAME' })],
  });
  assert.equal(r.confirmed, false);
  assert.equal(r.counts.independentOrigins, 1);
  assert.ok(r.ignored.some((i) => i.reason === 'DUPLICATE_ORIGIN'));
});

test('atestación: sin verificador inyectado no se confirma firma', () => {
  const r = evaluateMultiDomainAttestation({
    fact,
    attestations: [att('D1', { verification: 'VERIFIED' }), att('D2', { verification: 'VERIFIED' })],
    policy: { requiredIndependentDomains: 2, requireVerifiedSignature: true },
  });
  assert.equal(r.confirmed, false);
  assert.equal(r.status, 'UNVERIFIED_ATTESTATION');
  assert.equal(r.trustBasis, 'UNVERIFIED_ATTESTATION');
});

test('atestación: verificador inyectado confirma atestaciones', () => {
  const verifier = (a) => a.signerKeyId === 'k1' || a.signerKeyId === 'k2';
  const r = evaluateMultiDomainAttestation({
    fact,
    attestations: [att('D1', { signerKeyId: 'k1' }), att('D2', { signerKeyId: 'k2' })],
    policy: { requiredIndependentDomains: 2, requireVerifiedSignature: true, verifier },
  });
  assert.equal(r.confirmed, true);
  assert.equal(r.trustBasis, 'VERIFIED_BY_INJECTED_VERIFIER');
  assert.equal(r.counts.verified, 2);
});

test('atestación: verificador que rechaza reduce la corroboración', () => {
  const verifier = (a) => a.signerKeyId === 'k1';
  const r = evaluateMultiDomainAttestation({
    fact,
    attestations: [att('D1', { signerKeyId: 'k1' }), att('D2', { signerKeyId: 'evil' })],
    policy: { requiredIndependentDomains: 2, verifier },
  });
  assert.equal(r.confirmed, false);
  assert.equal(r.counts.counted, 1);
  assert.ok(r.ignored.some((i) => i.reason === 'VERIFIER_REJECTED' || i.reason === 'UNVERIFIED_ATTESTATION'));
});

test('atestación: hechos distintos no se mezclan', () => {
  const other = att('D1', { factId: 'F2' });
  const r = evaluateMultiDomainAttestation({ fact, attestations: [other, att('D2')] });
  assert.equal(r.confirmed, false);
  assert.equal(r.counts.matching, 1);
  assert.equal(r.status, 'INSUFFICIENT');
  const none = evaluateMultiDomainAttestation({ fact, attestations: [other] });
  assert.equal(none.status, 'FACT_MISMATCH');
});

test('atestación: la política es explícita y configurable', () => {
  const r = evaluateMultiDomainAttestation({
    fact,
    attestations: [att('D1')],
    policy: { requiredIndependentDomains: 1, minDistinctOrigins: 1 },
  });
  assert.equal(r.confirmed, true);
  assert.equal(r.policy.requiredIndependentDomains, 1);
  assert.equal(r.sybilRisk, 'DECLARED_ORIGINS_NOT_PROVEN');
});
