import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const page = read('../public/senda/europa.html');
const mod = read('../public/senda/europa.mjs');
const data = JSON.parse(read('../public/senda/data/defense-cases.json'));
const vercel = read('../vercel.json');
const sw = read('../public/senda-sw.js');
const app = read('../public/senda/index.html');
const home = read('../app/senda-home.tsx');
const p112 = read('../public/senda/112.html');

const VALID = new Set(['RESUELTO_EN_CODIGO','REFERENCIA_EN_CODIGO','PROTOTIPO','SIMULADO','PARCIAL','REQUIERE_SOCIO','PENDIENTE_CAMPO','NO_RESUELTO_DISENO']);
const GRP = (s) => (s === 'RESUELTO_EN_CODIGO' || s === 'REFERENCIA_EN_CODIGO') ? 'READY' : (s === 'PROTOTIPO' || s === 'SIMULADO' || s === 'PARCIAL') ? 'PROTO' : 'GAP';

test('el portafolio tiene exactamente 10 casos complejos y únicos', () => {
  assert.equal(data.schema, 'senda-europa-cases/1');
  assert.equal(data.status, 'FUNDING_PORTFOLIO_NOT_A_GRANT');
  assert.equal(data.cases.length, 10);
  const ids = new Set(data.cases.map((c) => c.id));
  assert.equal(ids.size, 10);
  for (const c of data.cases) {
    assert.ok(c.title && c.short && c.problem && c.why && c.resolved && c.gap && c.nextStep);
    assert.ok(VALID.has(c.status), c.status);
    assert.ok(Array.isArray(c.evidence) && c.evidence.length > 0);
    assert.ok(Array.isArray(c.fundingFit) && c.fundingFit.length > 0);
    assert.ok(c.visual);
  }
});

test('los estados son honestos: 3 listos/referencia, 4 prototipo/simulación/parcial, 3 brecha', () => {
  const counts = { READY: 0, PROTO: 0, GAP: 0 };
  for (const c of data.cases) counts[GRP(c.status)]++;
  assert.equal(counts.READY, 3);
  assert.equal(counts.PROTO, 4);
  assert.equal(counts.GAP, 3);
  assert.ok(data.cases.some((c) => c.status === 'RESUELTO_EN_CODIGO' && /energía/i.test(c.title)));
  assert.ok(data.cases.some((c) => c.status === 'REFERENCIA_EN_CODIGO' && /CAP|112/i.test(c.title)));
  assert.ok(data.cases.some((c) => c.status === 'NO_RESUELTO_DISENO' && /post-cuántica/i.test(c.title)));
});

test('no se inventan importes de subvención ni se declara una concesión', () => {
  assert.doesNotMatch(JSON.stringify(data), /€|M€|millones|granted|awarded/i);
  assert.match(data.disclaimer, /No hay subvención, contrato, convenio ni certificación concedidos/);
  assert.match(page, /No hay subvención concedida/i);
  assert.match(page, /no es un mapa/i);
});

test('la página tiene el mapa, el detalle y la tabla de 10 casos', () => {
  for (const id of ['constellation', 'case-detail', 'case-select', 'case-rows', 'filters', 'counts', 'case-rows']) {
    assert.match(page, new RegExp(`id="${id}"`), `falta #${id}`);
  }
  assert.match(page, /10 capacidades críticas/);
  assert.match(page, /post-cuántica/i);
  assert.match(page, /GNSS/);
  assert.match(page, /EUCCS\/IRIS²/);
  assert.match(page, /No sustituye al 112/);
  assert.match(mod, /defense-cases\.json/);
  assert.match(mod, /constellation/);
  assert.match(mod, /statusColor/);
  assert.doesNotMatch(mod, /fetch\(['"]https?:/);
});

test('ruta Vercel, service worker y enlaces desde portada/app/112', () => {
  assert.match(vercel, /\|112\|europa/);
  assert.match(sw, /senda-campo-v\d+/);
  for (const a of ['/senda/europa', '/senda/europa.mjs', '/senda/data/defense-cases.json']) assert.ok(sw.includes(a), a);
  assert.match(app, /href="\/senda\/europa"/);
  assert.match(home, /href="\/senda\/europa"/);
  assert.match(p112, /href="\/senda\/europa"/);
});
