/**
 * SENDA · E2E de /senda/inteligencia en Chromium real (escritorio 1440 px y móvil 390 px): sin errores,
 * sin desbordamiento, los cinco capítulos calculan, cada uno emite su dictamen y la cadena de custodia
 * queda íntegra. Uso: NODE_PATH=… node investor-next/scripts/senda-inteligencia-e2e.mjs [capturas]
 */
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = dirname(fileURLToPath(import.meta.url)), pub = resolve(here, '../public');
const MIME = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  try {
    let p = resolve(pub, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(pub)) throw 0;
    if (!extname(p)) p = p.replace(/\/$/, '') + '.html';
    const body = await readFile(p);
    res.writeHead(200, { 'content-type': MIME[extname(p)] ?? 'application/octet-stream' }); res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}/senda`;
const shots = process.argv[2];
if (shots) await mkdir(shots, { recursive: true });
let fails = 0;
const check = (name, ok, d = {}) => { console.log(`${ok ? 'PASS' : 'FAIL'} · ${name}`); if (!ok) { fails++; console.log('  detalle:', JSON.stringify(d).slice(0, 300)); } };
const browser = await chromium.launch();
for (const vp of [{ width: 1440, height: 900, tag: 'escritorio' }, { width: 390, height: 844, tag: 'movil' }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${base}/inteligencia`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelector('#eg-committee')?.dataset.chainOk, null, { timeout: 60000 });
  const sw = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  check(`${vp.tag}: sin desbordamiento horizontal`, sw[0] <= sw[1], { sw });
  for (const id of ['#cr-committee', '#rc-committee', '#ag-committee', '#cd-committee', '#eg-committee']) {
    check(`${vp.tag}: ${id} emite dictamen con cadena íntegra`, (await page.getAttribute(id, 'data-chain-ok')) === 'true');
  }
  check(`${vp.tag}: los que faltan: la verdad simulada dentro del intervalo`, (await page.getAttribute('#cr-bars [data-cr-ok]', 'data-cr-ok')) === 'true');
  check(`${vp.tag}: antenas: la clonada se marca y la honesta no`, (await page.getAttribute('[data-rc="Celda 214-12"]', 'data-flag')) === 'true' && (await page.getAttribute('[data-rc="Celda 214-07"]', 'data-flag')) === 'false');
  await page.uncheck('#rc-clone'); await page.waitForFunction(() => document.querySelector('[data-rc="Celda 214-12"]')?.dataset.flag === 'false', null, { timeout: 30000 });
  check(`${vp.tag}: antenas: sin clon no hay alarma`, true);
  check(`${vp.tag}: IA: la extracción con cifra inventada NO es publicable`, (await page.getAttribute('[data-publishable]', 'data-publishable')) === 'false');
  check(`${vp.tag}: campañas: exactamente 1 grupo marcado`, (await page.getAttribute('[data-cd-groups]', 'data-cd-groups')) === '1');
  check(`${vp.tag}: evidencia: dos copias de una agencia = una raíz`, (await page.getAttribute('[data-eg]', 'data-eg')) === 'SINGLE_ROOT');
  await page.click('#eg-add'); await page.waitForFunction(() => document.querySelector('[data-eg]')?.dataset.eg === 'CONFIRMED_INDEPENDENT');
  await page.click('#eg-contra'); await page.waitForFunction(() => document.querySelector('[data-eg]')?.dataset.eg === 'CONTESTED');
  check(`${vp.tag}: evidencia: cámara → confirmado; tuit contrario → en disputa`, true);
  check(`${vp.tag}: la cadena sigue íntegra tras más dictámenes`, (await page.getAttribute('#eg-committee', 'data-chain-ok')) === 'true');
  if (shots) {
    for (const id of ['c1', 'c2', 'c3', 'c4', 'c5']) { const st = page.locator(`#${id} .stage`); await st.scrollIntoViewIfNeeded(); await page.waitForTimeout(900); await st.screenshot({ path: `${shots}/${vp.tag}-${id}.png` }); }
    await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(500); await page.screenshot({ path: `${shots}/${vp.tag}-portada.png` });
  }
  const clipped = await page.evaluate(() => [...document.querySelectorAll('.tbl')].filter((t) => { const w = t.closest('.tblw'); return !w || (t.scrollWidth > w.clientWidth && getComputedStyle(w).overflowX !== 'auto'); }).length);
  check(`${vp.tag}: ninguna tabla queda recortada sin desplazamiento`, clipped === 0, { clipped });
  check(`${vp.tag}: sin errores de JavaScript`, errors.length === 0, { errors });
  await ctx.close();
}
await browser.close(); server.close();
console.log(fails ? `${fails} fallo(s)` : 'todo en verde');
process.exitCode = fails ? 1 : 0;
