/**
 * SENDA · E2E de /senda/sinred en Chromium real (escritorio 1440 px y móvil 390 px).
 * Comprueba: sin errores de página, sin desbordamiento horizontal, la secuencia de alerta sin red
 * (emitir → cruzarse → retirar → retirada falsa rechazada → caducidad en el móvil aislado), la carrera,
 * las citas (sin consumos medidos no inventa autonomía), la tomografía y el auditor de promesas.
 * Uso: NODE_PATH=… node investor-next/scripts/senda-sinred-e2e.mjs [carpeta-capturas]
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
  await page.goto(`${base}/sinred`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#caps li[data-cap]');
  const sw = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  check(`${vp.tag}: sin desbordamiento horizontal`, sw[0] <= sw[1], { sw });
  check(`${vp.tag}: cinco capacidades, cada una con su requisito`, (await page.$$('#caps li[data-cap]')).length === 5);
  check(`${vp.tag}: sin claves de organismo reales no promete recibir alertas`, (await page.getAttribute('#caps li[data-cap=RECEIVE_OFFICIAL_ALERTS]', 'data-ok')) === 'false');

  await page.click('#a-issue');
  await page.waitForFunction(() => document.querySelector('#p1')?.dataset.state === 'ACTIVE_AS_OF_LAST_CONTACT');
  check(`${vp.tag}: la alerta firmada cabe en ≤ 223 B`, +(await page.textContent('#r-bytes')) <= 223);
  await page.click('#a-pass');
  await page.waitForFunction(() => document.querySelector('#p2')?.dataset.state === 'ACTIVE_AS_OF_LAST_CONTACT');
  await page.click('#a-retract');
  await page.waitForFunction(() => document.querySelector('#p1')?.dataset.state === 'RETRACTED');
  check(`${vp.tag}: A retirada; B aislado aún la ve vigente, con advertencia`, (await page.getAttribute('#p2', 'data-state')) === 'ACTIVE_AS_OF_LAST_CONTACT' && /no podemos confirmar/i.test(await page.textContent('#p2')));
  await page.click('#a-forge');
  await page.waitForFunction(() => /BAD_SIGNATURE/.test(document.querySelector('#r-verify').textContent));
  check(`${vp.tag}: la retirada falsa se rechaza`, (await page.getAttribute('#p2', 'data-state')) === 'ACTIVE_AS_OF_LAST_CONTACT');
  await page.click('#a-time');
  await page.waitForFunction(() => document.querySelector('#p2')?.dataset.state === 'EXPIRED');
  check(`${vp.tag}: tras 3 h, B deja de mostrarla (caducidad)`, true);
  if (shots) await page.locator('#c2 .stage').screenshot({ path: `${shots}/${vp.tag}-alerta.png` });

  await page.locator('#c3').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector('#r-half').textContent !== '—');
  check(`${vp.tag}: la carrera da tiempos y predicción`, /min|h|no llega/.test(await page.textContent('#r-half')) && /min|h/.test(await page.textContent('#r-pred')));

  await page.locator('#c4').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelectorAll('#strip .row').length > 0);
  check(`${vp.tag}: sin deriva declarada no calcula consumo`, /falta/.test(await page.textContent('#o-guard')));
  await page.fill('#f-ppm', '50');
  await page.waitForFunction(() => /%/.test(document.querySelector('#o-duty').textContent));
  check(`${vp.tag}: sin consumos medidos no inventa autonomía`, /mide/.test(await page.textContent('#o-auto')));
  await page.fill('#b-wh', '15'); await page.fill('#b-base', '0.05'); await page.fill('#b-listen', '0.5');
  await page.waitForFunction(() => /\d/.test(document.querySelector('#o-auto').textContent) && /\d/.test(document.querySelector('#o-always').textContent));
  check(`${vp.tag}: con consumos declarados calcula las dos autonomías`, true);

  await page.locator('#c5').scrollIntoViewIfNeeded();
  await page.click('#t-run');
  await page.waitForFunction(() => document.querySelector('#t-up').textContent !== '—');
  check(`${vp.tag}: la tomografía clasifica los 8 tramos`, (+(await page.textContent('#t-up')) + +(await page.textContent('#t-down')) + +(await page.textContent('#t-amb'))) === 8);

  await page.locator('#c6').scrollIntoViewIfNeeded();
  await page.click('#p-run');
  await page.waitForSelector('#pbars .bar', { timeout: 60000 });
  const bars = await page.$$eval('#pbars .bar b', (e) => e.map((x) => parseFloat(x.textContent.replace(',', '.'))));
  check(`${vp.tag}: sin auditor cumple menos de lo prometido; con auditor, no`, bars[1] < bars[0] - 5 && bars[3] >= bars[2] - 3, { bars });
  if (shots) {
    for (const id of ['c1', 'c3', 'c4', 'c5', 'c6']) { const st = page.locator(`#${id} .stage`); await st.scrollIntoViewIfNeeded(); await page.waitForTimeout(1000); await st.screenshot({ path: `${shots}/${vp.tag}-${id}.png` }); }
    await page.goto(`${base}/sinred`); await page.screenshot({ path: `${shots}/${vp.tag}-portada.png` });
  }
  await page.locator('#c7').scrollIntoViewIfNeeded();
  await page.waitForSelector('#b-census [data-census-est]');
  const est = +(await page.getAttribute('#b-census [data-census-est]', 'data-census-est')), truth = +(await page.getAttribute('#b-census [data-census-est]', 'data-census-truth'));
  check(`${vp.tag}: censo sin contar doble (error ≤ 3σ ≈ 19,5 %)`, Math.abs(est - truth) / truth <= 0.195, { est, truth });
  check(`${vp.tag}: con antigüedad las familias conservan sus 120 mensajes ante 1000 claves falsas`, (await page.getAttribute('#b-sybil [data-sybil-fam]', 'data-sybil-fam')) === '120');
  check(`${vp.tag}: reloj de testigos: la hora real dentro del intervalo pese a 2 mentirosos`, (await page.getAttribute('#w-out', 'data-inside')) === 'true');
  check(`${vp.tag}: el relé con suelo pasa primero la retirada y luego la reciprocidad`, (await page.getAttribute('#b-relay [data-relay-sent]', 'data-relay-sent')).startsWith('m0,m1'));
  if (shots) { const st = page.locator('#c7 .stage'); await st.scrollIntoViewIfNeeded(); await page.waitForTimeout(1000); await st.screenshot({ path: `${shots}/${vp.tag}-c7.png` }); }
  check(`${vp.tag}: sin errores de JavaScript`, errors.length === 0, { errors });
  await ctx.close();
}
await browser.close(); server.close();
console.log(fails ? `${fails} fallo(s)` : 'todo en verde');
process.exitCode = fails ? 1 : 0;
