/**
 * Validación de la auditoría independiente (commit 7c7f8a9) — SENDA LIVE.
 *  P1-1: bundles DTN exigen sesión y tienen límite de cuerpo; peerSummary malformado → 400;
 *        SSE con tope de anónimos / total y backpressure.
 *  P1-4: la firma de alertas es verificable por terceros con una clave estable (kid + JWKS),
 *        también tras reiniciar el servidor.
 *  P2-6: retractar exige permiso `alert:issue` sobre la organización, no solo una credencial.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicKey, verify } from 'node:crypto';
import { createServer } from '../server/index.mjs';
import { createOrganization, issueCredential } from '@senda/core/src/roles.mjs';

const DB = join(dirname(fileURLToPath(import.meta.url)), '../data/test-audit-p1.db');
const clean = () => { for (const s of ['', '-wal', '-shm']) rmSync(DB + s, { force: true }); };

async function listen(ctx) {
  await new Promise((r) => ctx.server.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${ctx.server.address().port}`;
}
async function stop(ctx) { await new Promise((r) => ctx.server.close(r)); ctx.db.close(); }

async function setupIssuer(ctx) {
  const { services, db } = ctx;
  const op = services.auth.register({ email: 'op@senda.test', password: 'password123', handle: 'op_test', displayName: 'Operador' }).user.id;
  const adm = services.auth.register({ email: 'adm@senda.test', password: 'password123', handle: 'adm_test', displayName: 'Admin' }).user.id;
  db.run("INSERT INTO role_assignments(id, user_id, role, granted_by, created_at) VALUES ('r-adm', ?, 'PLATFORM_ADMIN', ?, ?)", adm, adm, Date.now());
  const org = await createOrganization({ id: 'org-test', name: 'Org Test', kind: 'FIRE' });
  services.admin.createOrganization(adm, { id: org.id, name: org.name, kind: 'FIRE', anchorPublicJwk: org.anchor.publicJwk });
  services.admin.assignRole(adm, { userId: op, role: 'INSTITUTIONAL_OPERATOR', orgId: org.id });
  const cred = await issueCredential(org, { subject: op, role: 'Guardia', unit: 'U1', validFrom: Date.now() - 1000, validUntil: Date.now() + 86_400_000 });
  services.admin.registerAuthorityCredential(adm, { userId: op, orgId: org.id, role: 'Guardia', unit: 'U1', credential: cred, sig: cred.sig, validFrom: cred.validFrom, validUntil: cred.validUntil });
  return { op, adm, org };
}

function verifyWithJwks(alert, jwks) {
  const s = alert.provenance.signature;
  const jwk = jwks.keys.find((k) => k.kid === s.kid);
  assert.ok(jwk, 'el kid de la alerta está publicado en el JWKS');
  const key = createPublicKey({ key: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, format: 'jwk' });
  return verify('sha256', Buffer.from(s.signedPayload), key, Buffer.from(alert.provenance.serverSignature, 'base64url'));
}

test('auditoría P1-1 / P1-4 / P2-6 — SENDA LIVE', async (t) => {
  clean();
  let ctx = createServer({ dbFile: DB, realtimeLimits: { maxAnonymous: 2, maxTotal: 3 } });
  let base = await listen(ctx);
  t.after(async () => { try { await stop(ctx); } catch {} clean(); });

  await t.test('P1-1 bundles DTN: anónimo → 401 (GET y POST)', async () => {
    assert.equal((await fetch(`${base}/api/dtn/bundle`)).status, 401);
    const r = await fetch(`${base}/api/dtn/bundle`, { method: 'POST', headers: { 'X-Senda-Request': '1' }, body: '{}' });
    assert.equal(r.status, 401);
  });

  const reg = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Senda-Request': '1' },
    body: JSON.stringify({ email: 'u@senda.test', password: 'password123', handle: 'u_test', displayName: 'U' }) });
  const { token } = await reg.json();
  const H = { Authorization: `Bearer ${token}`, 'X-Senda-Request': '1' };

  await t.test('P1-1 bundles DTN: peerSummary malformado → 400 (antes 500)', async () => {
    const r = await fetch(`${base}/api/dtn/bundle?peerSummary=%7Bnope`, { headers: H });
    assert.equal(r.status, 400);
  });

  await t.test('P1-1 bundles DTN: cuerpo > 2 MiB → 413 sin acumularlo', async () => {
    const r = await fetch(`${base}/api/dtn/bundle`, { method: 'POST', headers: H, body: 'x'.repeat(2 * 1024 * 1024 + 1) });
    assert.equal(r.status, 413);
  });

  await t.test('P1-1 bundles DTN: bundle basura autenticado → 400, el proceso sigue vivo', async () => {
    const r = await fetch(`${base}/api/dtn/bundle`, { method: 'POST', headers: H, body: '{"not":"a bundle"' });
    assert.equal(r.status, 400);
    assert.equal((await fetch(`${base}/api/dtn/stats`)).status, 200);
  });

  await t.test('P1-1 SSE: tope de anónimos y total → 429', async () => {
    const ac = new AbortController();
    const open = async (headers = {}) => fetch(`${base}/api/realtime/stream`, { headers, signal: ac.signal });
    const a1 = await open(); const a2 = await open();
    assert.equal(a1.status, 200); assert.equal(a2.status, 200);
    const a3 = await open();
    assert.equal(a3.status, 429);
    assert.equal((await a3.json()).error, 'TOO_MANY_ANONYMOUS_STREAMS');
    const u1 = await open({ Authorization: `Bearer ${token}` });
    assert.equal(u1.status, 200);
    const u2 = await open({ Authorization: `Bearer ${token}` });
    assert.equal(u2.status, 429, 'tope total alcanzado');
    assert.equal((await u2.json()).error, 'SERVER_STREAM_CAPACITY');
    ac.abort();
  });

  let alertId, kid;
  await t.test('P1-4 firma verificable por terceros con JWKS público', async () => {
    const { op } = await setupIssuer(ctx);
    const alert = await ctx.services.emergency.issueAlert(op, { orgId: 'org-test', title: 'Aviso de prueba', body: 'Cuerpo de prueba sintético.', severity: 'MINOR', urgency: 'FUTURE' });
    const jwks = await (await fetch(`${base}/api/alerts/keys`)).json();
    assert.equal(alert.provenance.signature.alg, 'ECDSA_P256_SHA256_DER');
    assert.ok(verifyWithJwks(alert, jwks), 'firma válida');
    const tampered = structuredClone(alert);
    tampered.provenance.signature.signedPayload = tampered.provenance.signature.signedPayload.replace('MINOR', 'EXTREME');
    assert.equal(verifyWithJwks(tampered, jwks), false, 'contenido alterado → firma inválida');
    alertId = alert.id; kid = alert.provenance.signature.kid;
  });

  await t.test('P1-4 la clave sobrevive al reinicio (mismo kid, alerta antigua verificable)', async () => {
    await stop(ctx);
    ctx = createServer({ dbFile: DB });
    base = await listen(ctx);
    const jwks = await (await fetch(`${base}/api/alerts/keys`)).json();
    assert.equal(jwks.keys.length, 1);
    assert.equal(jwks.keys[0].kid, kid);
    const old = ctx.services.emergency.getAlert(alertId);
    assert.ok(verifyWithJwks(old, jwks));
  });

  await t.test('P2-6 retractar con credencial válida pero SIN rol alert:issue → 403', async () => {
    const op = ctx.db.get("SELECT user_id FROM profiles WHERE handle = 'op_test'").user_id;
    ctx.db.run("DELETE FROM role_assignments WHERE user_id = ? AND role = 'INSTITUTIONAL_OPERATOR'", op);
    await assert.rejects(() => ctx.services.emergency.retractAlert(op, alertId, { reason: 'Prueba de retractación' }), (e) => e.status === 403);
    const adm = ctx.db.get("SELECT user_id FROM profiles WHERE handle = 'adm_test'").user_id;
    const r = await ctx.services.emergency.retractAlert(adm, alertId, { reason: 'Retractación por administrador' });
    assert.equal(r.status, 'RETRACTED');
  });
});
