#!/usr/bin/env node
/**
 * Verificación reproducible UF-11: atestación múltiple sin autoridad central.
 *
 * Prototipo con política explícita. Sin PKI: las firmas son opacas y solo un verificador
 * inyectado por el llamador puede marcarlas como verificadas. `confirmed` = política cumplida,
 * NO verdad factual. Escribe evidence/universal-runtime/uf11-multi-domain-attestation-2026-12-05.json.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { evaluateMultiDomainAttestation } from '../src/multi-domain-attestation.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const outDir = join(root, 'evidence/universal-runtime');
mkdirSync(outDir, { recursive: true });

const NOW = 1_764_750_000_000;
const fact = { id: 'F1', digest: 'abc', subjectId: 'obj-1', statement: 'DELIVERED' };
const att = (domainId, over = {}) => ({
  id: `a-${domainId}`, factId: 'F1', factDigest: 'abc', subjectId: 'obj-1',
  domainId, independentOriginId: domainId, attestedAtMs: NOW, statement: 'DELIVERED', ...over,
});

const scenarios = {
  zero: evaluateMultiDomainAttestation({ fact, attestations: [] }),
  one: evaluateMultiDomainAttestation({ fact, attestations: [att('D1')] }),
  twoIndependent: evaluateMultiDomainAttestation({ fact, attestations: [att('D1'), att('D2')] }),
  duplicateOrigin: evaluateMultiDomainAttestation({
    fact, attestations: [att('D1', { independentOriginId: 'SAME' }), att('D2', { independentOriginId: 'SAME' })],
  }),
  requireVerifiedNoVerifier: evaluateMultiDomainAttestation({
    fact, attestations: [att('D1', { verification: 'VERIFIED' }), att('D2', { verification: 'VERIFIED' })],
    policy: { requiredIndependentDomains: 2, requireVerifiedSignature: true },
  }),
  injectedVerifier: evaluateMultiDomainAttestation({
    fact,
    attestations: [att('D1', { signerKeyId: 'k1' }), att('D2', { signerKeyId: 'k2' })],
    policy: { requiredIndependentDomains: 2, requireVerifiedSignature: true, verifier: (a) => a.signerKeyId === 'k1' || a.signerKeyId === 'k2' },
  }),
};

const summarize = (r) => ({
  confirmed: r.confirmed,
  status: r.status,
  factualTruth: r.factualTruth,
  trustBasis: r.trustBasis,
  counts: r.counts,
  reasons: r.reasons,
  ignoredReasons: [...new Set(r.ignored.map((i) => i.reason))],
});

const evidence = {
  schema: 'senda.uf11-multi-domain-attestation-evidence/v1',
  generatedAt: new Date().toISOString(),
  basis: 'DECLARED_ATTESTATION_POLICY',
  environment: { node: process.version, platform: process.platform },
  policyNote: 'confirmado = política cumplida; no es verdad factual ni prueba criptográfica.',
  scenarios: Object.fromEntries(Object.entries(scenarios).map(([k, v]) => [k, summarize(v)])),
  threatModel: [
    'Sybil: un atacante puede declarar muchos domainId/originId; la independencia no está probada.',
    'Eclipse: si el nodo solo ve atestaciones de un mismo origen, la corroboración es insuficiente.',
    'Colusión: varios dominios pueden mentir coordinadamente; sin anclaje de identidad no se detecta.',
    'Sin PKI: las firmas no se verifican salvo que el llamador inyecte un verificador real.',
  ],
  limitations: [
    'No se inventa PKI ni criptografía; las firmas son opacas.',
    'La independencia es DECLARADA; requiere anclaje de identidad fuera de banda.',
    'confirmed no equivale a verdad factual.',
  ],
};

const outPath = join(outDir, 'uf11-multi-domain-attestation-2026-12-05.json');
writeFileSync(outPath, `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({ outPath, statuses: Object.fromEntries(Object.entries(scenarios).map(([k, v]) => [k, v.status])) }, null, 2));
