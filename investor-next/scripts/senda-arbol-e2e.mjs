/**
 * SENDA · E2E de /senda/arbol en Chromium real (escritorio 1440 px y móvil 390 px):
 * verifica ausencia de errores de consola/página, cero desbordamiento horizontal,
 * ejecución real de las 10 correlaciones del Árbol Maestro (C01..C10),
 * inyección de trampas anti-falso-positivo, alternancia de Modo Ciencia y veredicto físico C10.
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

  await page.goto(`${base}/arbol`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelectorAll('#corr-list button[data-idx]').length === 10, null, { timeout: 15_000 });

  const sw = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  check(`${vp.tag}: sin desbordamiento horizontal`, sw[0] <= sw[1], { sw });

  const c10Code = await page.textContent('#global-verdict');
  check(
    `${vp.tag}: veredicto físico C10 bloquea falso operativo en navegador`,
    Boolean(
      (c10Code?.includes('BLOCKED_HARDWARE_OR_GATT_DISCONNECTED') || c10Code?.includes('SOFTWARE_VERIFIED_HARDWARE_PENDING')) &&
      !c10Code?.includes('PHYSICAL_PILOT_MEASURED'),
    ),
    { c10Code },
  );

  // Recorrer los 4 escenarios
  for (const preset of ['dana', 'highway', 'traps', 'nominal']) {
    await page.click(`button[data-preset="${preset}"]`);
    const fpTxt = await page.textContent('#k-fp');
    check(`${vp.tag}: escenario ${preset} evalúa árbol maestro`, /^\d+\/10$/.test(fpTxt || ''), { preset, fpTxt });
  }

  // En escenario de trampas deben activarse puertas anti-falso-positivo
  await page.click('button[data-preset="traps"]');
  const trapsCount = Number((await page.textContent('#k-fp'))?.split('/')[0]);
  check(`${vp.tag}: escenario auditoría bloquea ≥ 8 falsos positivos/alucinaciones`, trapsCount >= 8, { trapsCount });

  // Restaurar escenario DANA, inspeccionar C04 e inyectar su trampa de apagón (8 % de alcanzabilidad)
  await page.click('button[data-preset="dana"]');
  await page.click('button[data-idx="3"]');
  await page.click('#btn-trap');
  const gateText = await page.textContent('#in-gate');
  check(`${vp.tag}: trampa C04 activa puerta ABSTAIN_LOW_OBSERVABILITY`, Boolean(gateText?.includes('ABSTAIN_LOW_OBSERVABILITY')), { gateText });

  // Alternar Modo Ciencia
  await page.click('#mode-btn');
  const sciVisible = await page.evaluate(() => getComputedStyle(document.querySelector('#in-sci')).display !== 'none');
  check(`${vp.tag}: Modo Ciencia despliega fórmulas y literatura base`, sciVisible);

  const swSci = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  check(`${vp.tag}: sin desbordamiento horizontal en Modo Ciencia`, swSci[0] <= swSci[1], { swSci });

  if (shots) {
    await page.click('button[data-preset="dana"]');
    await page.click('button[data-idx="0"]');
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${shots}/${vp.tag}-arbol-ciencia.png`, fullPage: false });
    await page.click('#mode-btn');
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${shots}/${vp.tag}-arbol-operador.png`, fullPage: false });
  }

  check(`${vp.tag}: cero errores de JavaScript / consola`, errors.length === 0, { errors });
  await ctx.close();
}

await browser.close();
server.close();
console.log(fails ? `${fails} fallo(s)` : 'todo en verde');
process.exitCode = fails ? 1 : 0;
