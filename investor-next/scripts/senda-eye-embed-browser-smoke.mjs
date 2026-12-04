#!/usr/bin/env node
/**
 * SENDA Eye · regresión real en Chromium del enmarcado same-origin.
 *
 * Sirve el export estático de `investor-next/out` aplicando las cabeceras globales reales de
 * `investor-next/vercel.json` (X-Frame-Options y CSP), quitando solo `upgrade-insecure-requests`
 * porque el servidor de prueba escucha en http://127.0.0.1.
 *
 * Comprueba tres cosas que un test de texto no puede demostrar:
 *  1. El iframe same-origin carga el Ojo y su canvas dibuja píxeles.
 *  2. El iframe cross-origin (otro puerto/origen) queda bloqueado por la política.
 *  3. No hay errores de consola ni de página dentro del iframe.
 *
 * Base honesta: navegador real sobre loopback; no es una prueba de despliegue en Vercel ni de móvil físico.
 *
 * Requiere Playwright y Chromium instalados (los instala el workflow browser-release-qa).
 */

import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { dirname, fileURLToPath } from 'node:path';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(app, 'out');
const evidenceDir = resolve(app, '../evidence/browser-release');
mkdirSync(evidenceDir, { recursive: true });

const config = JSON.parse(readFileSync(resolve(app, 'vercel.json'), 'utf8'));
const globalRule = config.headers.find((rule) => rule.source === '/(.*)');
assert.ok(globalRule, 'vercel.json debe tener una regla global de cabeceras');
const baseHeaders = Object.fromEntries(globalRule.headers.map((h) => [h.key, h.value]));
baseHeaders['Content-Security-Policy'] = baseHeaders['Content-Security-Policy']
  .split(';')
  .map((part) => part.trim())
  .filter((part) => part && part !== 'upgrade-insecure-requests')
  .join('; ');

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.vtt': 'text/vtt; charset=utf-8',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const eyeWrapper = `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>SENDA Eye embed regression</title></head>
<body style="margin:0;background:#04070b">
<iframe title="SENDA Eye" src="/senda/ojo?embed=1" style="display:block;width:100%;height:900px;border:0"></iframe>
</body></html>`;

function resolveStatic(urlPath) {
  const pathname = decodeURIComponent(urlPath.split('?')[0]);
  if (pathname === '/senda/ojo' || pathname === '/senda/ojo/') return { file: resolve(out, 'senda/ojo.html') };
  const clean = pathname.replace(/^\/+|\/+$/g, '');
  const candidates = pathname === '/'
    ? ['index.html']
    : [clean, `${clean}.html`, `${clean}/index.html`];
  const file = candidates
    .map((p) => resolve(out, p))
    .find((p) => (p === out || p.startsWith(out + sep)) && existsSync(p) && statSync(p).isFile());
  return file ? { file } : null;
}

function startStaticServer({ withPolicyHeaders, routes = {} }) {
  const server = createServer((req, res) => {
    try {
      const pathname = decodeURIComponent((req.url ?? '/').split('?')[0]);
      const headers = {};
      if (withPolicyHeaders) {
        for (const [key, value] of Object.entries(baseHeaders)) headers[key.toLowerCase()] = value;
      }
      if (routes[pathname]) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...headers });
        res.end(routes[pathname]);
        return;
      }
      const target = resolveStatic(req.url ?? '/');
      if (!target) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', ...headers });
        res.end('Not found');
        return;
      }
      res.writeHead(200, {
        'content-type': mime[extname(target.file)] ?? 'application/octet-stream',
        ...headers,
      });
      res.end(readFileSync(target.file));
    } catch (error) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(`Static preview error: ${String(error?.message ?? error)}`);
    }
  });
  return new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', rejectListen);
      resolveListen({ server, port: server.address().port });
    });
  });
}

function closeServer(server) {
  return new Promise((resolveClose) => server.close(() => resolveClose()));
}

async function canvasPixels(frame) {
  return frame.locator('canvas#g').evaluate((canvas) => {
    const ctx = canvas.getContext('2d');
    const { width, height } = canvas;
    if (!width || !height) return { width, height, nonBackground: 0 };
    const data = ctx.getImageData(0, 0, width, height).data;
    let nonBackground = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 10 || data[i + 1] > 10 || data[i + 2] > 10) nonBackground++;
    }
    return { width, height, nonBackground };
  });
}

async function main() {
  assert.ok(existsSync(join(out, 'senda', 'ojo.html')), 'falta out/senda/ojo.html; ejecuta npm run build');
  assert.equal(baseHeaders['X-Frame-Options'], 'SAMEORIGIN', 'X-Frame-Options debe permitir el mismo origen');
  assert.match(baseHeaders['Content-Security-Policy'], /frame-ancestors 'self'/);

  const sameOrigin = await startStaticServer({
    withPolicyHeaders: true,
    routes: { '/__eye_embed_test__': eyeWrapper },
  });
  const sameBase = `http://127.0.0.1:${sameOrigin.port}`;
  const crossWrapper = `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>SENDA Eye cross-origin regression</title></head>
<body style="margin:0;background:#04070b">
<iframe title="SENDA Eye" src="${sameBase}/senda/ojo?embed=1" style="display:block;width:800px;height:800px;border:0"></iframe>
</body></html>`;
  const otherOrigin = await startStaticServer({
    withPolicyHeaders: false,
    routes: { '/__cross_origin_test__': crossWrapper },
  });
  const otherBase = `http://127.0.0.1:${otherOrigin.port}`;
  const browser = await chromium.launch();
  const result = {
    schema: 'senda.eye-embed-browser/v1',
    basis: 'REAL_CHROMIUM_LOOPBACK_WITH_VERCEL_HEADERS',
    notDeploymentTest: true,
    notPhysicalDevice: true,
    headers: {
      xFrameOptions: baseHeaders['X-Frame-Options'],
      cspFrameAncestors: /frame-ancestors\s+'self'/.test(baseHeaders['Content-Security-Policy']) ? "'self'" : null,
    },
    viewports: [],
    crossOriginBlocked: null,
    consoleErrors: [],
    pageErrors: [],
  };

  try {
    for (const viewport of [
      { name: 'movil', width: 390, height: 844 },
      { name: 'escritorio', width: 1440, height: 900 },
    ]) {
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, serviceWorkers: 'block' });
      const page = await context.newPage();
      const consoleErrors = [];
      const pageErrors = [];
      page.on('console', (m) => {
        if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 240));
      });
      page.on('pageerror', (e) => pageErrors.push(String(e?.message ?? e).slice(0, 240)));
      await page.goto(`${sameBase}/__eye_embed_test__`, { waitUntil: 'load', timeout: 30000 });
      const frame = page.frameLocator('iframe[title="SENDA Eye"]');
      await frame.locator('canvas#g').waitFor({ state: 'visible', timeout: 20000 });
      await page.waitForTimeout(1200);
      const pixels = await canvasPixels(frame);
      const shot = join(evidenceDir, `senda-eye-embed-${viewport.name}.png`);
      await page.screenshot({ path: shot, fullPage: true });
      assert.ok(pixels.width > 100 && pixels.height > 100, `canvas sin tamaño en ${viewport.name}`);
      assert.ok(pixels.nonBackground > 500, `canvas sin dibujo en ${viewport.name}: ${pixels.nonBackground} px`);
      assert.equal(pageErrors.length, 0, `pageerror en ${viewport.name}: ${pageErrors.join(' | ')}`);
      const relevantConsoleErrors = consoleErrors.filter((text) => !/Failed to load resource/i.test(text));
      result.viewports.push({
        name: viewport.name,
        width: viewport.width,
        height: viewport.height,
        canvas: pixels,
        consoleErrors: relevantConsoleErrors,
        pageErrors,
        screenshot: shot.slice(app.length + 1).replace(/^investor-next\//, ''),
      });
      if (relevantConsoleErrors.length) result.consoleErrors.push({ viewport: viewport.name, errors: relevantConsoleErrors });
      if (pageErrors.length) result.pageErrors.push({ viewport: viewport.name, errors: pageErrors });
      await context.close();
    }

    const crossContext = await browser.newContext({ viewport: { width: 900, height: 900 }, serviceWorkers: 'block' });
    const crossPage = await crossContext.newPage();
    await crossPage.goto(`${otherBase}/__cross_origin_test__`, { waitUntil: 'load', timeout: 30000 });
    await crossPage.waitForTimeout(1500);
    let crossOriginCanvas = false;
    for (const frame of crossPage.frames()) {
      if (frame === crossPage.mainFrame()) continue;
      try {
        if (await frame.locator('canvas#g').count()) crossOriginCanvas = true;
      } catch {
        // El frame bloqueado no expone un documento accesible.
      }
    }
    const crossShot = join(evidenceDir, 'senda-eye-embed-cross-origin-blocked.png');
    await crossPage.screenshot({ path: crossShot, fullPage: true });
    assert.equal(crossOriginCanvas, false, 'un origen distinto no debe poder renderizar el Ojo enmarcado');
    result.crossOriginBlocked = true;
    result.crossOriginScreenshot = crossShot.slice(app.length + 1).replace(/^investor-next\//, '');
    await crossContext.close();

    assert.equal(result.consoleErrors.length, 0, 'sin console.error emitidos por el iframe');
    result.finishedAt = new Date().toISOString();
    result.allPassed = true;
    writeFileSync(join(evidenceDir, 'senda-eye-embed-browser.json'), `${JSON.stringify(result, null, 2)}\n`);
    for (const vp of result.viewports) {
      process.stdout.write(`PASS ${vp.name} ${vp.width}x${vp.height} canvas=${vp.canvas.width}x${vp.canvas.height} nonBg=${vp.canvas.nonBackground}\n`);
    }
    process.stdout.write(`PASS cross-origin blocked; evidence: evidence/browser-release/senda-eye-embed-browser.json\n`);
  } finally {
    await browser.close();
    await closeServer(sameOrigin.server);
    await closeServer(otherOrigin.server);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
