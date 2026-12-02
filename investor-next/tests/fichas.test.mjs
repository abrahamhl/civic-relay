/** La ficha técnica de cada pantalla se DERIVA del código: si el código cambia y no se regenera, falla. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/build-fichas.mjs', import.meta.url));

test('fichas.json está al día con el código fuente', () => {
  assert.doesNotThrow(() => execFileSync(process.execPath, [script, '--check'], { stdio: 'pipe' }));
});

test('ninguna ficha contiene cifras escritas a mano: solo módulos existentes y recuentos derivados', () => {
  const f = JSON.parse(readFileSync(new URL('../public/senda/data/fichas.json', import.meta.url), 'utf8'));
  for (const [page, sheet] of Object.entries(f.pages)) {
    for (const m of sheet.modules) {
      assert.ok(m.inCore, `${page}: ${m.module} no existe en el núcleo`);
      assert.ok(Number.isInteger(m.tests) && m.tests >= 0);
      assert.equal(m.tests === 0, m.testFiles.length === 0, `${page}: recuento de pruebas incoherente en ${m.module}`);
    }
  }
});
