import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateFieldEvidence } from '../../scripts/validate-field-evidence.mjs';

// Fixture de PRUEBA (no evidencia real): ficheros sintéticos en un directorio temporal.
const ROOT = mkdtempSync(join(tmpdir(), 'field-ev-'));
mkdirSync(join(ROOT, 'SE-NL-01'));
writeFileSync(join(ROOT, 'SE-NL-01/jorge.jpg'), 'bytes de foto de prueba');
writeFileSync(join(ROOT, 'SE-NL-01/relay.log'), 'log de prueba');
const sha = (t) => createHash('sha256').update(t).digest('hex');
const PHOTO_SHA = sha('bytes de foto de prueba');
const LOG_SHA = sha('log de prueba');
const V = { rootDir: ROOT, verifyFiles: true };

function measured(overrides = {}) {
  const base = {
    schema: 'senda-field-evidence/1',
    testId: 'SE-NL-2026-11-29-01',
    status: 'FIELD_MEASURED',
    geographyBasis: 'REAL_FIELD',
    physicalValidation: 'MEASURED',
    startedAt: '2026-11-29T10:00:00Z',
    endedAt: '2026-11-29T10:12:00Z',
    source: { commit: '1f215f12a62a1901b673020fdea35c8b3bd51370', worktreeDirty: false },
    endpoints: [
      { name: 'Jorge', country: 'SE', device: 'Pixel 7a', android: '14', deviceKind: 'PHYSICAL', network: 'GATEWAY' },
      { name: 'Abraham', country: 'NL', device: 'Galaxy A54', android: '14', deviceKind: 'PHYSICAL', network: 'GATEWAY' },
    ],
    transport: { mode: 'B_GATEWAY', bearer: 'BLE_GATT + HTTPS', encrypted: true },
    message: { id: 'msg-001', kind: 'PHOTO', bytes: 8192, encrypted: true },
    delivery: { delivered: true, receiptVerified: true, rttMs: 12500 },
    gateway: { type: 'LIBRARY_WIFI', uplink: 'INTERNET', consent: true },
    consent: { both: true, notes: 'consentimiento explícito de Jorge y Abraham' },
    evidence: { photos: [{ path: 'SE-NL-01/jorge.jpg', sha256: PHOTO_SHA }], logs: [{ path: 'SE-NL-01/relay.log', sha256: LOG_SHA }] },
    build: { artifact: 'senda-field-test.apk', artifactSha256: 'a'.repeat(64) },
    tester: { name: 'Jorge', contact: 'jorge@example', signature: 'JORGE-SE-2026-11-29' },
    limitations: ['BLE no validado en radios reales'],
  };
  return { ...structuredClone(base), ...overrides };
}

test('una prueba física completa con recibo, fotos y logs VERIFICADOS se certifica como FIELD_MEASURED', () => {
  const r = validateFieldEvidence(measured(), V);
  assert.equal(r.ok, true, r.errors.join('; '));
  assert.equal(r.summary.fieldMeasured, true);
  assert.equal(r.summary.delivered, true);
  assert.equal(r.summary.receiptVerified, true);
  assert.equal(r.summary.photos, 1);
  assert.equal(r.summary.logs, 1);
});

test('modo B sin pasarela con Internet no se certifica', () => {
  const r = validateFieldEvidence(measured({ gateway: null }));
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((x) => x.includes('gateway.type')));
});

test('FIELD_MEASURED con geografía simulada no se certifica', () => {
  const r = validateFieldEvidence(measured({ geographyBasis: 'SIMULATED_GEOGRAPHY_ON_LOCALHOST' }));
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((x) => x.includes('REAL_FIELD')));
});

test('FIELD_MEASURED sin fotos ni logs no se certifica', () => {
  const r = validateFieldEvidence(measured({ evidence: { photos: [], logs: [] } }));
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((x) => x.includes('al menos una foto')));
  assert.ok(r.errors.some((x) => x.includes('al menos un log')));
});

test('sin SHA de commit o con dispositivos emulados no se certifica FIELD_MEASURED', () => {
  const noSha = validateFieldEvidence(measured({ source: { commit: 'LOCAL', worktreeDirty: false } }));
  assert.equal(noSha.ok, false);
  assert.ok(noSha.errors.some((x) => x.includes('SHA-1')));
  const emulated = validateFieldEvidence(measured({
    endpoints: [
      { name: 'Jorge', country: 'SE', device: 'Emulador', android: '14', deviceKind: 'EMULATED', network: 'GATEWAY' },
      { name: 'Abraham', country: 'NL', device: 'Galaxy A54', android: '14', deviceKind: 'PHYSICAL', network: 'GATEWAY' },
    ],
  }));
  assert.equal(emulated.ok, false);
  assert.ok(emulated.errors.some((x) => x.includes('deviceKind=PHYSICAL')));
});

test('marcadores sintéticos en testId no se certifican', () => {
  const r = validateFieldEvidence(measured({ testId: 'SYNTHETIC-SE-NL-TODO' }));
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((x) => x.includes('marcador sintético')));
});

test('un pendiente bien formado es válido pero nunca FIELD_MEASURED', () => {
  const pending = measured({
    status: 'PENDING', geographyBasis: 'PENDING_REAL_FIELD', physicalValidation: 'PENDING',
    delivery: { delivered: false, receiptVerified: false, rttMs: 0 },
    evidence: { photos: [], logs: [] },
  });
  const r = validateFieldEvidence(pending);
  assert.equal(r.ok, true, r.errors.join('; '));
  assert.equal(r.summary.fieldMeasured, false);
  assert.ok(r.warnings.some((x) => x.includes('sin evidencia física')));
});

test('physicalValidation=MEASURED con status PENDING es contradictorio', () => {
  const r = validateFieldEvidence(measured({ status: 'PENDING' }));
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((x) => x.includes('physicalValidation=MEASURED exige status=FIELD_MEASURED')));
});

test('la plantilla pendiente del kit SE/NL sigue siendo válida y no se certifica', () => {
  const md = readFileSync(fileURLToPath(new URL('../../docs/field/SE_NL_REAL_TEST_KIT.md', import.meta.url)), 'utf8');
  const block = md.match(/```json\n([\s\S]*?)\n```/);
  assert.ok(block, 'el kit debe incluir un bloque JSON de plantilla');
  const r = validateFieldEvidence(JSON.parse(block[1]));
  assert.equal(r.ok, true, r.errors.join('; '));
  assert.equal(r.summary.status, 'PENDING');
  assert.equal(r.summary.fieldMeasured, false);
  assert.ok(r.warnings.some((x) => x.includes('sin evidencia física')));
});

/* ---- Auditoría 7c7f8a9 · P1-5: evidencia declarativa ya no certifica ---- */
test('P1-5: sin verificar ficheros (modo por defecto) nunca es fieldMeasured', () => {
  const r = validateFieldEvidence(measured());
  assert.equal(r.summary.fieldMeasured, false);
  assert.ok(r.warnings.some((w) => w.includes('NO verificados')));
});

test('P1-5: rutas sueltas sin sha256 (formato antiguo) no certifican', () => {
  const r = validateFieldEvidence(measured({ evidence: { photos: ['SE-NL-01/jorge.jpg'], logs: ['SE-NL-01/relay.log'] } }), V);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((x) => x.includes('{ path, sha256 }')));
});

test('P1-5: fichero inexistente o con hash alterado no certifica', () => {
  const missing = validateFieldEvidence(measured({ evidence: { photos: [{ path: 'SE-NL-01/nope.jpg', sha256: PHOTO_SHA }], logs: [{ path: 'SE-NL-01/relay.log', sha256: LOG_SHA }] } }), V);
  assert.ok(missing.errors.some((x) => x.includes('inexistente')));
  const tampered = validateFieldEvidence(measured({ evidence: { photos: [{ path: 'SE-NL-01/jorge.jpg', sha256: LOG_SHA }], logs: [{ path: 'SE-NL-01/relay.log', sha256: LOG_SHA }] } }), V);
  assert.ok(tampered.errors.some((x) => x.includes('no coincide')));
  assert.equal(tampered.summary.fieldMeasured, false);
});

test('P1-5: rutas que escapan de rootDir se rechazan', () => {
  const r = validateFieldEvidence(measured({ evidence: { photos: [{ path: '../../etc/passwd', sha256: PHOTO_SHA }], logs: [{ path: 'SE-NL-01/relay.log', sha256: LOG_SHA }] } }), V);
  assert.ok(r.errors.some((x) => x.includes('fuera de rootDir')));
});

test('P1-5: sin huella del binario (commit → binario) no certifica', () => {
  const r = validateFieldEvidence(measured({ build: undefined }), V);
  assert.ok(r.errors.some((x) => x.includes('build.artifactSha256')));
});

test('P1-5: con verifyGit, un commit inexistente en el repo no certifica', () => {
  const repo = fileURLToPath(new URL('../../', import.meta.url));
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo }).toString().trim();
  const ghost = validateFieldEvidence(measured({ source: { commit: 'f'.repeat(40), worktreeDirty: false } }), { ...V, verifyGit: true, rootDir: ROOT });
  assert.equal(ghost.summary.commitVerified, false);
  assert.match(head, /^[0-9a-f]{40}$/);
});
