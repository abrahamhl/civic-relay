// La precaché del service worker usa Cache.addAll: una entrada duplicada o un archivo inexistente hacen fallar la
// instalación entera y la app pierde el modo sin red (pasó con datex2.mjs duplicado, 2026-12-01).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pub = fileURLToPath(new URL('../public', import.meta.url));
const sw = readFileSync(`${pub}/senda-sw.js`, 'utf8');
const block = sw.slice(sw.indexOf('const ASSETS'), sw.indexOf('];', sw.indexOf('const ASSETS')));
const assets = [...block.matchAll(/'([^']+)'/g)].map((m) => m[1]);

test('la precaché no tiene entradas duplicadas', () => {
  const seen = new Set(), dups = assets.filter((a) => (seen.has(a) ? true : (seen.add(a), false)));
  assert.deepEqual(dups, []);
});
test('cada entrada de la precaché existe en public/', () => {
  const missing = assets.filter((p) => !(existsSync(pub + p) || existsSync(`${pub}${p}.html`) || existsSync(`${pub}${p}/index.html`)));
  assert.deepEqual(missing, []);
});
