// E2E de /senda/asistencia en Chromium (escritorio 1440 y móvil 390). Uso: node investor-next/tests/asistencia-e2e.mjs [dirCapturas]
// Sirve investor-next/public con un servidor estático mínimo y recorre el flujo completo con el núcleo real.
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright'); // preinstalado en el entorno; no es dependencia del repo
const pub = fileURLToPath(new URL('../public', import.meta.url));
const shots = process.argv[2] ?? null;
const TYPES = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = http.createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try { const body = await readFile(join(pub, p)); res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
try {
  for (const vp of [{ name: 'escritorio', width: 1440, height: 1000 }, { name: 'movil', width: 390, height: 844, isMobile: true }]) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.isMobile, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`${base}/senda/asistencia.html`);
    await page.waitForFunction(() => document.getElementById('who').textContent.includes('INSTITUTIONAL_OPERATOR'));
    const row = (i) => page.locator('#board tr').nth(i).locator('td').nth(2);
    // 1) Estado preautorizado: A concede, B pregunta, C sin política → denegada, D apagado → sin respuesta.
    await page.click('button[data-cap="SEND_STATUS"]');
    await page.waitForFunction(() => document.querySelectorAll('#board .st').length >= 4);
    assert.match(await row(0).innerText(), /CONCEDIDA/);
    assert.match(await row(1).innerText(), /OFERTA PENDIENTE/);
    assert.match(await row(2).innerText(), /DENEGADA[\s\S]*Sin política/);
    assert.match(await row(3).innerText(), /SIN RESPUESTA[\s\S]*No se puede encender/);
    assert.match(await page.locator('#board tr').nth(0).locator('td').nth(3).innerText(), /41 %[\s\S]*reportado por el móvil/);
    if (shots) await page.screenshot({ path: `${shots}/asistencia-${vp.name}-1.png`, fullPage: true });
    // 2) El dueño de B acepta la oferta con un toque.
    await page.locator('#board tr').nth(1).click();
    await page.click('#offers button[data-ev="OWNER_ACCEPT"]');
    await page.waitForFunction(() => document.querySelectorAll('#board tr')[1].innerText.includes('CONCEDIDA'));
    assert.match(await page.locator('#chain').innerText(), /cadena íntegra · 3 entradas/);
    // 3) Cámara: nunca concesión automática; A recibe oferta con indicador.
    await page.locator('#board tr').nth(0).click();
    await page.click('button[data-cap="OFFER_CAMERA"]');
    await page.waitForFunction(() => document.querySelectorAll('#board tr')[0].innerText.includes('OFERTA PENDIENTE'));
    assert.match(await page.locator('#offers').innerText(), /indicador de cámara/);
    assert.equal(await page.locator('#pl-OFFER_CAMERA option[value="PREAUTORIZADO"]').isDisabled(), true);
    // 4) El dueño de A revoca el estado: la concesión pasa a REVOCADA y la política sube de versión.
    await page.selectOption('#pl-SEND_STATUS', 'NO');
    await page.waitForFunction(() => document.getElementById('polver').textContent.includes('v2'));
    assert.match(await page.locator('#log').innerText(), /REVOCADA/);
    // 5) Fuera de zona, lo preautorizado se convierte en oferta.
    await page.click('#zone');
    await page.click('button[data-cap="GPS_PRECISION"]');
    await page.waitForFunction(() => document.querySelectorAll('#board tr')[0].innerText.includes('Fuera de zona'));
    // 6) Petición manipulada: todos los que la reciben la deniegan.
    await page.click('#tamper');
    await page.waitForFunction(() => [...document.querySelectorAll('#board tr')].slice(0, 3).every((r) => r.innerText.includes('manipulada')));
    if (shots) await page.screenshot({ path: `${shots}/asistencia-${vp.name}-2.png`, fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.equal(overflow, 0, `${vp.name}: desborde horizontal ${overflow}px`);
    assert.deepEqual(errors, [], `${vp.name}: errores de página`);
    console.log(`ok ${vp.name}`);
    await page.close();
  }
} finally { await browser.close(); server.close(); }
