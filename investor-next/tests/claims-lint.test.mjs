/** Auditoría P2-8: el gate de afirmaciones cubre toda superficie pública y detecta lo que debe detectar. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const lint = join(ROOT, 'scripts/claims-lint.mjs');
const run = (env = {}) => spawnSync(process.execPath, [lint], { env: { ...process.env, ...env }, encoding: 'utf8' });

test('el repositorio pasa el gate de afirmaciones', () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
});

test('contraprueba: afirmaciones sin matizar se detectan; las matizadas no', (t) => {
  const dir = mkdtempSync(join(ROOT, 'investor-next/.claims-lint-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'malo.md'), 'SENDA está en TRL 7 y es production-ready.\nEntrega garantizada en cualquier apagón.\n');
  writeFileSync(join(dir, 'bueno.md'), 'Objetivo: TRL 6 cuando haya ensayo de campo.\nNo existe entrega garantizada: es probabilística.\n');
  const r = run({ CLAIMS_LINT_DIRS: relative(ROOT, dir) });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /malo\.md:1/);
  assert.match(r.stderr, /malo\.md:2/);
  assert.doesNotMatch(r.stderr, /bueno\.md/);
});
