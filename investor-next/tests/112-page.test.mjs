import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const page = read('../public/senda/112.html');
const mod = read('../public/senda/112.mjs');
const data = JSON.parse(read('../public/senda/data/112-case.json'));
const vercel = read('../vercel.json');
const sw = read('../public/senda-sw.js');
const app = read('../public/senda/index.html');
const home = read('../app/senda-home.tsx');

test('la página 112 explica qué compra y qué no compra un 112', () => {
  for (const id of ['case-timeline', 'case-reports', 'case-assessment', 'case-cap', 'case-audit', 'download-cap', 'toggle-audit', 'states', 'audit-json']) {
    assert.match(page, new RegExp(`id="${id}"`), `falta #${id}`);
  }
  assert.match(page, /no sustituye al 112/i);
  assert.match(page, /Exercise\/Restricted/);
  assert.match(page, /No es un CAD/);
  assert.match(page, /Piloto 30\/60\/90/);
  assert.match(page, /0<\/b><span>alertas públicas automáticas/);
  assert.match(page, /hazard-reports\.mjs/);
  assert.match(page, /interop\.mjs/);
});

test('el caso es CAP Exercise/Restricted, con auditoría verificada y manipulación rechazada', () => {
  assert.equal(data.schema, 'senda-112-case/1');
  assert.equal(data.status, 'EXERCISE_SIMULATED_NOT_AN_OFFICIAL_ALERT');
  assert.equal(data.cap.status, 'Exercise');
  assert.equal(data.cap.scope, 'Restricted');
  assert.equal(data.cap.actualBlocked, true);
  assert.match(data.cap.xml, /<status>Exercise<\/status>/);
  assert.match(data.cap.xml, /<scope>Restricted<\/scope>/);
  assert.match(data.cap.xml, /<restriction>/);
  assert.doesNotMatch(data.cap.xml, /<status>Actual<\/status>/);
  assert.equal(data.audit.ok, true);
  assert.equal(data.audit.tamperedRejected, true);
  assert.equal(data.audit.entries.length, 7);
  assert.equal(data.assessment.canPublicWarn, false);
});

test('la UI de entrega importa el contrato y no inventa ticks azules', () => {
  assert.match(mod, /delivery-state\.mjs/);
  assert.match(mod, /ticksFor/);
  assert.match(mod, /DELIVERED/);
  assert.match(mod, /CUSTODY/);
  assert.match(mod, /download-cap/);
  assert.match(mod, /toggle-audit/);
  assert.doesNotMatch(mod, /https?:\/\//);
});

test('ruta Vercel, service worker y enlaces desde portada/app', () => {
  assert.match(vercel, /redundancia\|112/);
  assert.match(sw, /senda-campo-v\d+/);
  assert.match(sw, /\/senda\/112/);
  assert.match(sw, /\/senda\/112\.mjs/);
  assert.match(sw, /\/senda\/data\/112-case\.json/);
  assert.match(sw, /\/senda\/core\/delivery-state\.mjs/);
  assert.match(app, /href="\/senda\/112"/);
  assert.match(home, /href="\/senda\/112"/);
});

test('la página no promete CAP Actual ni certificación', () => {
  assert.doesNotMatch(page, /CAP Actual[^.]*disponible/i);
  assert.match(page, /No está certificado/);
  assert.match(page, /Requiere convenio/);
  assert.match(page, /No medido/);
});
