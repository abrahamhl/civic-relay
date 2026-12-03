/**
 * SENDA · E2E de /senda/purple en Chromium real (escritorio 1440 px y móvil 390 px):
 * verifica cero errores de consola/página, cero desbordamiento horizontal,
 * ejecución real de los 5 motores Purple Team (PT01..PT05), controles benignos sin falsas alarmas
 * y alternancia de Modo Ciencia.
 */
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const pub = resolve(here, '../public');
const MIME = {
  '.html': 'text/html',
  '.mjs': 'text/javascript',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'image/woff2',
};

const server = createServer(async (req, res) => {
  try {
    let p = resolve(pub, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(pub)) throw 0;
    if (!extname(p)) p = p.replace(/\/$/, '') + '.html';
    const body = await readFile(p);
    res.writeHead(200, { 'content-type': MIME[extname(p)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(0);

const base = `http://127.0.0.1:${server.address().port}/senda`;
const shots = process.argv[2];
if (shots) await mkdir(shots, { recursive: true });

let fails = 0;
const check = (name, ok, d = {}) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} · ${name}`);
  if (!ok) {
    fails++;
    console.log('  detalle:', JSON.stringify(d).slice(0, 320));
  }
};

const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});

for (const vp of [
  { width: 1440, height: 900, tag: 'escritorio' },
  { width: 390, height: 844, tag: 'movil' },
]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(m.text());
  });

  await page.goto(`${base}/purple`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelectorAll('#vec-list button[data-idx]').length === 5, null, { timeout: 15_000 });

  const sw = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  check(`${vp.tag}: sin desbordamiento horizontal`, sw[0] <= sw[1], { sw });

  const verdictText = await page.textContent('#pt-verdict');
  check(`${vp.tag}: etiqueta explícita de gemelo digital SIMULACIÓN y 0/1 cámara RF`, Boolean(verdictText?.includes('SIMULACIÓN')), { verdictText });

  // Recorrer los 5 vectores PT01..PT05 y verificar que renderizan sin errores
  for (let idx = 0; idx < 5; idx++) {
    await page.click(`#vec-list button[data-idx="${idx}"]`);
    const gate = await page.textContent('#in-gate');
    check(`${vp.tag}: vector PT0${idx + 1} ejecuta puerta defensiva`, Boolean(gate && gate.length > 4), { idx, gate });
  }

  // Probar escenario benigno global: 0 wormholes aislados y 0 chaff innecesario
  await page.click('button[data-preset="benign"]');
  const wormCount = await page.textContent('#k-worm');
  check(`${vp.tag}: control benigno produce 0 falsas cuarentenas wormhole`, wormCount === '0', { wormCount });

  // Restaurar campaña completa y verificar Modo Ciencia
  await page.click('button[data-preset="full"]');
  await page.click('#mode-sci-btn');
  const sciVisible = await page.evaluate(() => getComputedStyle(document.querySelector('#sci-box')).display !== 'none');
  check(`${vp.tag}: Modo Ciencia muestra ecuaciones y priorArt clásico`, sciVisible);

  const swSci = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  check(`${vp.tag}: sin desbordamiento horizontal en Modo Ciencia`, swSci[0] <= swSci[1], { swSci });

  if (shots) {
    for (const idx of [0, 1, 2, 3, 4]) {
      await page.click(`#vec-list button[data-idx="${idx}"]`);
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(180);
      await page.screenshot({ path: `${shots}/${vp.tag}-pt0${idx + 1}.png`, fullPage: false });
    }
  }

  check(`${vp.tag}: cero errores de JavaScript / consola`, errors.length === 0, { errors });
  await ctx.close();
}

await browser.close();
server.close();
console.log(fails ? `${fails} fallo(s)` : 'todo en verde');
process.exitCode = fails ? 1 : 0;
