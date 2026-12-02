/**
 * Verificación de alertas en el lado del receptor (auditoría P1-4, continuación).
 * La prueba existente solo alteraba `signedPayload`; aquí se altera lo que el usuario VE
 * (título, gravedad, cuerpo, zona) dejando `signedPayload` intacto: antes pasaba la firma.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createPublicKey, verify } from 'node:crypto';
import { createServer } from '../server/index.mjs';
import { createOrganization, issueCredential } from '@senda/core/src/roles.mjs';
import { verifyAlert, derToP1363, canonicalFromDisplayed } from '../shared/alert-verify.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DB = join(HERE, '../data/test-alert-verify.db');
const clean = () => { for (const s of ['', '-wal', '-shm']) rmSync(DB + s, { force: true }); };

async function issue(ctx, overrides = {}) {
  const { services, db } = ctx;
  const op = services.auth.register({ email: 'op@v.test', password: 'password123', handle: 'op_v', displayName: 'Operador' }).user.id;
  const adm = services.auth.register({ email: 'adm@v.test', password: 'password123', handle: 'adm_v', displayName: 'Admin' }).user.id;
  db.run("INSERT INTO role_assignments(id, user_id, role, granted_by, created_at) VALUES ('r-adm-v', ?, 'PLATFORM_ADMIN', ?, ?)", adm, adm, Date.now());
  const org = await createOrganization({ id: 'org-v', name: 'Bomberos Prueba', kind: 'FIRE' });
  services.admin.createOrganization(adm, { id: org.id, name: org.name, kind: 'FIRE', anchorPublicJwk: org.anchor.publicJwk });
  services.admin.assignRole(adm, { userId: op, role: 'INSTITUTIONAL_OPERATOR', orgId: org.id });
  const cred = await issueCredential(org, { subject: op, role: 'Guardia', unit: 'U1', validFrom: Date.now() - 1000, validUntil: Date.now() + 86_400_000 });
  services.admin.registerAuthorityCredential(adm, { userId: op, orgId: org.id, role: 'Guardia', unit: 'U1', credential: cred, sig: cred.sig, validFrom: cred.validFrom, validUntil: cred.validUntil });
  return services.emergency.issueAlert(op, {
    orgId: 'org-v', title: 'Aviso de prueba', body: 'Cuerpo de prueba sintético.', severity: 'MINOR', urgency: 'FUTURE',
    bbox: [-3.8, 40.3, -3.6, 40.5], ...overrides,
  });
}

test('verificador del receptor (WebCrypto) — alertas de SENDA LIVE', async (t) => {
  clean();
  const ctx = createServer({ dbFile: DB });
  t.after(() => { ctx.db.close(); clean(); });
  const alert = await issue(ctx);
  const jwks = ctx.services.emergency.alertSigningKeys();

  await t.test('alerta íntegra → VERIFIED con el JWKS fijado', async () => {
    const r = await verifyAlert(alert, { jwks });
    assert.equal(r.status, 'VERIFIED', r.reasons.join(','));
    assert.equal(r.kid, alert.provenance.signature.kid);
  });

  await t.test('el verificador coincide con la verificación de node:crypto (DER)', async () => {
    const jwk = jwks.keys[0];
    const key = createPublicKey({ key: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, format: 'jwk' });
    assert.equal(verify('sha256', Buffer.from(canonicalFromDisplayed(alert)), key, Buffer.from(alert.provenance.serverSignature, 'base64url')), true);
  });

  await t.test('cambiar lo VISIBLE con signedPayload intacto → INVALID (DISPLAY_MISMATCH)', async () => {
    for (const mutate of [
      (a) => { a.severity = 'EXTREME'; },
      (a) => { a.title = 'Evacuad ya hacia el norte'; },
      (a) => { a.body = 'Texto cambiado por un relé.'; },
      (a) => { a.bbox = [0, 0, 1, 1]; },
      (a) => { a.provenance.organization.id = 'org-otra'; },
      (a) => { a.expiresAt += 86_400_000; },
    ]) {
      const forged = structuredClone(alert);
      mutate(forged);
      const r = await verifyAlert(forged, { jwks });
      assert.equal(r.status, 'INVALID');
      assert.ok(r.reasons.includes('DISPLAY_MISMATCH'), r.reasons.join(','));
      assert.ok(r.reasons.includes('SIGNATURE_INVALID'), 'se verifica sobre lo mostrado, no sobre signedPayload');
    }
  });

  await t.test('borrar signedPayload no ayuda a falsificar: se firma lo mostrado', async () => {
    const forged = structuredClone(alert);
    delete forged.provenance.signature.signedPayload;
    forged.severity = 'EXTREME';
    assert.equal((await verifyAlert(forged, { jwks })).status, 'INVALID');
  });

  await t.test('kid ausente del JWKS fijado → UNKNOWN_KEY; JWKS con kid falso → INVALID', async () => {
    assert.equal((await verifyAlert(alert, { jwks: { keys: [] } })).status, 'UNKNOWN_KEY');
    const lying = { keys: [{ ...jwks.keys[0], x: jwks.keys[0].y }] };
    const r = await verifyAlert(alert, { jwks: lying });
    assert.equal(r.status, 'INVALID');
    assert.ok(r.reasons.includes('KID_NOT_THUMBPRINT'));
  });

  await t.test('sin firma → NO_SIGNATURE; firma basura → INVALID sin lanzar', async () => {
    const none = structuredClone(alert); delete none.provenance.serverSignature;
    assert.equal((await verifyAlert(none, { jwks })).status, 'NO_SIGNATURE');
    const junk = structuredClone(alert); junk.provenance.serverSignature = 'AAAA';
    assert.equal((await verifyAlert(junk, { jwks })).status, 'INVALID');
    assert.equal((await verifyAlert(null, { jwks })).status, 'NO_SIGNATURE');
  });

  await t.test('estado no firmado se informa aparte (caducidad calculada en el receptor)', async () => {
    const r = await verifyAlert(alert, { jwks, now: alert.expiresAt + 1 });
    assert.equal(r.status, 'VERIFIED');
    assert.equal(r.expired, true);
  });

  await t.test('CLI sin red: verify-alert.mjs con JWKS fijado en disco', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'senda-alert-'));
    writeFileSync(join(dir, 'a.json'), JSON.stringify(alert));
    writeFileSync(join(dir, 'k.json'), JSON.stringify(jwks));
    const cli = join(HERE, '../scripts/verify-alert.mjs');
    const out = JSON.parse(execFileSync(process.execPath, [cli, join(dir, 'a.json'), join(dir, 'k.json')], { encoding: 'utf8' }));
    assert.equal(out.status, 'VERIFIED');
    const forged = structuredClone(alert); forged.severity = 'EXTREME';
    writeFileSync(join(dir, 'b.json'), JSON.stringify(forged));
    assert.throws(() => execFileSync(process.execPath, [cli, join(dir, 'b.json'), join(dir, 'k.json')], { stdio: 'pipe' }), (e) => e.status === 1);
    rmSync(dir, { recursive: true, force: true });
  });
});

test('derToP1363 rechaza DER malformado', () => {
  for (const bad of [[], [0x31, 0], [0x30, 5, 2, 1, 1], [0x30, 6, 2, 1, 1, 2, 1, 1, 9]]) {
    assert.throws(() => derToP1363(Uint8Array.from(bad)), /DER_INVALID/);
  }
});
