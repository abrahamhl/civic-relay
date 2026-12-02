// Primera experiencia guiada: un solo botón de ayuda por pantalla, nada tapado por la barra inferior
// y un recorrido «Primera vez» con un ejercicio declarado como simulación que no envía nada.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = resolve(HERE, '../../../investor-next/public');
const read = (p) => readFileSync(join(PUBLIC_DIR, p), 'utf8');

let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { playwright = null; }

test('estructura: una sola ayuda en la cabecera de Campo y portada sin sobrecarga', () => {
  const idx = read('senda/index.html');
  assert.equal((idx.match(/data-senda-guide/g) || []).length, 1, 'index.html debe tener un único botón de ayuda');
  const chrome = read('senda/app-chrome.mjs');
  assert.match(chrome, /closest\('\[data-legacy-nav\]'\)/, 'la barra común debe evitar duplicar la ayuda de la página');
  const app = read('senda/app.html');
  assert.ok(app.includes('id="first-run"') && app.includes('href="/senda/primera-vez"'));
  assert.ok(app.includes('id="more-tools"'), 'la portada deja el resto en «Más herramientas»');
  assert.equal((app.match(/class="qa[ "]/g) || []).length, 4, 'la portada destaca 4 acciones principales');
  assert.doesNotMatch(read('senda/app-shell.mjs'), /herramientas abiertas/, 'no se muestra el recuento que abruma');
});

test('estructura: Primera vez declara el ejercicio como simulación y no llama al 112', () => {
  const html = read('senda/primera-vez.html');
  const mjs = read('senda/primera-vez.mjs');
  assert.match(html, /\/senda\/app-chrome\.mjs/);
  assert.match(html, /Simulación\. No se envía nada/);
  assert.match(mjs, /basis: 'SIMULATION'/);
  assert.match(mjs, /try \{ localStorage\.setItem/);
  assert.doesNotMatch(html + mjs, /tel:112|fetch\(/, 'el ejercicio no marca ni envía nada');
});

function startServer() {
  return new Promise((ok) => {
    const srv = http.createServer((req, res) => {
      const urlPath = new URL(req.url, 'http://127.0.0.1').pathname;
      let f = join(PUBLIC_DIR, urlPath);
      if (urlPath === '/senda' || urlPath === '/senda/') f = join(PUBLIC_DIR, 'senda/index.html');
      else if (!extname(urlPath) && existsSync(`${f}.html`)) f = `${f}.html`;
      if (!f.startsWith(PUBLIC_DIR) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
      const type = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }[extname(f)] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type }); res.end(readFileSync(f));
    });
    srv.listen(0, '127.0.0.1', () => ok({ srv, base: `http://127.0.0.1:${srv.address().port}` }));
  });
}

// Cuenta botones de ayuda visibles y comprueba que, al final del scroll, ningún contenido queda bajo una barra fija inferior.
const probe = () => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const guides = [...document.querySelectorAll('[data-senda-guide]')].filter(vis).length;
  window.scrollTo(0, document.documentElement.scrollHeight);
  const bars = [...document.querySelectorAll('body *')].filter((el) => {
    const cs = getComputedStyle(el); if (cs.position !== 'fixed' || !vis(el)) return false;
    const r = el.getBoundingClientRect(); return r.bottom >= innerHeight - 1 && r.width >= innerWidth * 0.9 && r.height < innerHeight / 3;
  });
  let hidden = [];
  for (const bar of bars) {
    const top = bar.getBoundingClientRect().top;
    hidden = hidden.concat([...document.querySelectorAll('main h1, main h2, main h3, main p, main a, main button, main li, main label')]
      .filter((el) => vis(el) && !bar.contains(el) && getComputedStyle(el).position !== 'fixed' && !el.closest('dialog,[role=alertdialog]'))
      .filter((el) => { const r = el.getBoundingClientRect(); return r.bottom > top + 1 && r.top < innerHeight; })
      .map((el) => `${el.tagName}:${(el.textContent || '').trim().slice(0, 40)}`));
  }
  return { guides, bars: bars.length, hidden, overflow: document.documentElement.scrollWidth - innerWidth };
};

test('Pixel 7: ayuda única, nada tapado por la barra inferior y ejercicio sin envíos', { skip: !playwright && 'playwright no disponible', timeout: 120_000 }, async () => {
  const { srv, base } = await startServer();
  const browser = await playwright.chromium.launch();
  try {
    const ctx = await browser.newContext({ ...playwright.devices['Pixel 7'], deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    for (const path of ['/senda/index.html', '/senda/index.html?app=1', '/senda/app.html', '/senda/app.html#ajustes', '/senda/primera-vez.html', '/senda/primera-vez.html#paso-4', '/senda/demo.html?app=1', '/senda/descargas.html']) {
      await page.goto(base + path, { waitUntil: 'load' });
      await page.waitForTimeout(400);
      const r = await page.evaluate(probe);
      assert.ok(r.guides <= 1, `${path}: ${r.guides} botones de ayuda visibles`);
      assert.deepEqual(r.hidden, [], `${path}: contenido tapado por la barra inferior`);
      assert.ok(r.overflow <= 0, `${path}: desborda en horizontal ${r.overflow}px`);
    }

    // Ejercicio: cifra y abre dentro de la página; ninguna petición que no sea GET al mismo origen.
    const sent = [];
    page.on('request', (rq) => { if (rq.method() !== 'GET' || !rq.url().startsWith(base)) sent.push(rq.method() + ' ' + rq.url()); });
    await page.goto(base + '/senda/primera-vez.html#paso-3', { waitUntil: 'load' });
    await page.getByRole('button', { name: 'Necesito ayuda' }).click();
    await page.getByText('Lucía lo abre').waitFor({ timeout: 15_000 });
    await page.getByText('se rechaza').waitFor({ timeout: 10_000 });
    assert.match(await page.textContent('#m-ella'), /Necesito ayuda/);
    assert.deepEqual(sent, [], 'el ejercicio no debe enviar nada');

    // Saltar se recuerda y la portada deja de ofrecer la tarjeta de primera vez.
    await page.goto(base + '/senda/primera-vez.html', { waitUntil: 'load' });
    await page.click('#saltar');
    await page.waitForURL(/\/senda\/app/);
    assert.equal(await page.evaluate(() => localStorage.getItem('senda.primeraVez')), 'saltado');
    assert.equal(await page.isVisible('#first-run'), false);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    srv.close();
  }
});
