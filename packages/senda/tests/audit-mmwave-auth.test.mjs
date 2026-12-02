/** Auditoría 7c7f8a9 — P2-4: las huellas mmWave no autentican origen; la firma del dispositivo sí. Datos sintéticos. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFieldPackage, verifyFieldPackage } from '../src/mmwave-field.mjs';

const session = { basis: 'SIMULATION', startedAtUtc: '2026-11-30T10:00:00Z', timeZone: 'Europe/Madrid' };

test('P2-4: sin firma → ok de integridad pero authenticated=false', async () => {
  const pkg = await buildFieldPackage({ session });
  const r = await verifyFieldPackage(pkg);
  assert.equal(r.ok, true); assert.equal(r.authenticated, false);
  // un atacante puede alterar y RECALCULAR las huellas: sigue «ok», pero nunca autenticado
  const forged = await buildFieldPackage({ session: { ...session, notes: 'alterado' } });
  assert.equal((await verifyFieldPackage(forged)).authenticated, false);
});

test('P2-4: con firma Ed25519 → authenticated; alterado o firmante ajeno → no', async () => {
  const kp = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const publicKeyJwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const pkg = await buildFieldPackage({ session, signingKey: { privateKey: kp.privateKey, publicKeyJwk } });
  assert.equal((await verifyFieldPackage(pkg, { trustedSigners: [publicKeyJwk] })).authenticated, true);
  const tampered = structuredClone(pkg); tampered.session.notes = 'x';
  assert.equal((await verifyFieldPackage(tampered)).ok, false);
  const other = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const otherJwk = await crypto.subtle.exportKey('jwk', other.publicKey);
  const r = await verifyFieldPackage(pkg, { trustedSigners: [otherJwk] });
  assert.equal(r.authenticated, false);
});
