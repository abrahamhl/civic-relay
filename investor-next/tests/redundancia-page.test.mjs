import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const page = read('../public/senda/redundancia.html');
const mod = read('../public/senda/redundancia.mjs');
const vercel = read('../vercel.json');
const sw = read('../public/senda-sw.js');

test('la página interactiva tiene los controles y la escena viva', () => {
  for (const id of ['hero-cv', 'lab-cv', 'k', 'budget', 'deadline', 'model', 'bearer-controls', 'run', 'reseed', 'demo', 'reset', 'run-log', 'alloc-body', 'bars', 'evidence-rows', 'mode']) {
    assert.match(page, new RegExp(`id="${id}"`), `falta #${id}`);
  }
  assert.match(page, /\/senda\/redundancia\.mjs/);
  assert.match(page, /deadline-redundancy\.mjs/);
  assert.match(page, /erasure\.mjs/);
  assert.match(page, /Reed-Solomon/);
});

test('la página etiqueta simulación, cálculo y límites; no se vende como campo', () => {
  assert.match(page, /t-sim/);
  assert.match(page, /t-calc/);
  assert.match(page, /simulación declarada/i);
  assert.match(page, /No hay validación de campo/);
  assert.match(page, /Sin acuerdo, piloto ni certificación/);
  assert.doesNotMatch(page, /100\s*%\s*de\s*entrega/i);
});

test('el módulo importa el escenario del núcleo y no usa red externa', () => {
  assert.match(mod, /from '\/senda\/core\/redundancy-scenario\.mjs'/);
  assert.match(mod, /buildScenario/);
  assert.match(mod, /simulateRun/);
  assert.doesNotMatch(mod, /https?:\/\//);
  assert.doesNotMatch(mod, /fetch\(['"]https?:/);
});

test('Vercel enruta /senda/redundancia a la página y el service worker la precarga', () => {
  assert.match(vercel, /redundancia/);
  const v = +(sw.match(/senda-campo-v(\d+)/)?.[1] ?? 0);
  assert.ok(v >= 66, `versión del service worker ${v} (debe ser ≥ 66, la que añadió esta página)`);
  assert.match(sw, /\/senda\/redundancia/);
  assert.match(sw, /\/senda\/redundancia\.mjs/);
  assert.match(sw, /\/senda\/core\/redundancy-scenario\.mjs/);
  assert.match(sw, /\/senda\/core\/deadline-redundancy\.mjs/);
  assert.match(sw, /\/senda\/data\/research\/deadline-redundancy\.json/);
});

test('el resumen de evidencia existe y declara que es simulación', () => {
  const path = fileURLToPath(new URL('../public/senda/data/research/deadline-redundancy.json', import.meta.url));
  assert.equal(existsSync(path), true);
  const e = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(e.schema, 'senda-research-summary/1');
  assert.equal(e.status, 'THEOREM_AND_SIMULATION');
  assert.ok(e.limitations.length > 0);
  assert.ok(e.results.deadlineIndependent.exact.probability > 0);
});
