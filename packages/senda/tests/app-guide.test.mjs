import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MODULES } from '../src/app-catalog.mjs';
import { ROLES } from '../src/app-roles.mjs';
import {
  PILLARS,
  PROFILES,
  JOURNEYS,
  BASIS_META,
  GUIDES,
  getGuide,
  modulesByPillar,
  recommendForProfile,
} from '../src/app-guide.mjs';

const readPub = (rel) => readFileSync(new URL(`../../../investor-next/public/${rel}`, import.meta.url), 'utf8');

test('toda página del catálogo más app y descargas tiene ficha de guía completa', () => {
  const pillarIds = new Set(PILLARS.map((p) => p.id));
  const basisIds = new Set(Object.keys(BASIS_META));
  for (const m of MODULES) {
    const g = GUIDES[m.page];
    assert.ok(g, `falta ficha en GUIDES para ${m.page}`);
    assert.ok(pillarIds.has(g.pillar), `pilar inválido en ${m.page}: ${g.pillar}`);
    assert.ok(basisIds.has(g.basis), `base epistémica inválida en ${m.page}: ${g.basis}`);
    assert.ok(g.plainTitle.length > 2, m.page);
    assert.ok(g.summary.length > 15, m.page);
    assert.equal(g.steps.length, 3, `exactamente 3 pasos en ${m.page}`);
    assert.ok(g.limit.length > 10, `falta límite honesto en ${m.page}`);
    assert.ok(GUIDES[g.next], `destino next inválido en ${m.page}: ${g.next}`);
  }
  assert.ok(GUIDES.app, 'falta ficha app');
  assert.ok(GUIDES.descargas, 'falta ficha descargas');
});

test('perfiles y recorridos guiados apuntan a páginas reales y respetan roles', () => {
  assert.equal(PROFILES.length, 4);
  assert.equal(JOURNEYS.length, 4);
  for (const j of JOURNEYS) {
    assert.ok(j.steps.length >= 3, j.id);
    for (const s of j.steps) assert.ok(GUIDES[s.page], `paso inválido ${s.page} en ${j.id}`);
  }
  const cit = recommendForProfile('ciudadano', ROLES.CIUDADANO);
  assert.ok(cit.items.length >= 4 && cit.items.every((x) => x.unlocked));
  const adm = recommendForProfile('mando', ROLES.ADMIN);
  assert.ok(adm.items.every((x) => x.unlocked));
  const comm = modulesByPillar('comunicar', ROLES.CIUDADANO);
  assert.ok(comm.some((m) => m.page === 'index') && comm.some((m) => m.page === 'mensaje'));
  assert.equal(getGuide('/senda/reportar.html').plainTitle, GUIDES.reportar.plainTitle);
  assert.equal(getGuide('/senda/').plainTitle, GUIDES.index.plainTitle);
});

test('app.html, index.html, app-chrome.mjs y senda-sw.js mantienen selectores E2E y sin ruido legado', () => {
  const appHtml = readPub('senda/app.html');
  for (const sel of ['v-inicio', 'v-modulos', 'v-ajustes', 'profile-pills', 'journey-box', 'pillar-bar', 'scope-toggle', 'catalog', 'featured', 'recent', 'hero', 'become-admin', 'g-issue', 'scan', 'in-apply', 'in-code']) {
    assert.ok(appHtml.includes(`id="${sel}"`), `falta #${sel} en app.html`);
  }

  const idxHtml = readPub('senda/index.html');
  for (const id of ['ob-name', 'ob-relay', 'ob-go', 'me-name', 'me-fp', 'net', 'sw', 'tabs', 'easy', 'easy-only', 'sos', 'trip-train', 'trip-coach', 'trip-toggle', 'chats', 'chat-thread', 'prio', 'body', 'send', 'crash', 'alert', 'incidents', 'zones', 'relay-consent', 'coord', 'dlg']) {
    assert.ok(idxHtml.includes(`id="${id}"`), `falta #${id} en index.html`);
  }
  assert.ok(idxHtml.includes('data-tab="messages"'));
  assert.ok(idxHtml.includes('data-tab="zone"'));
  assert.ok(idxHtml.includes('data-senda-guide'));
  assert.doesNotMatch(idxHtml, /class="pill" href="\/senda\/explica"/, 'no debe volver el header saturado de 20 píldoras');

  const sw = readPub('senda-sw.js');
  for (const asset of ['/senda/app', '/senda/app-shell.mjs', '/senda/app-chrome.mjs', '/senda/core/app-guide.mjs']) {
    assert.ok(sw.includes(`'${asset}'`), `senda-sw.js debe precargar ${asset}`);
  }
});
