#!/usr/bin/env node
// Barrido de calidad de todas las páginas /senda/*.html (móvil Pixel 7 y escritorio 1280×800).
//
// Mide, por página y ventana: estado HTTP, errores de consola y pageerror, peticiones con 4xx/5xx
// (mismo origen), enlaces internos /senda/... que no existen según las reglas de vercel.json,
// desbordamiento horizontal, elementos interactivos menores de 40×40 px, imágenes sin alt,
// botones sin nombre accesible y violaciones axe-core serious/critical.
//
// Uso:
//   node scripts/senda-site-qa.mjs [--date 2026-12-01] [--label antes] [--only sala,atlas] [--out audit/site-qa]
//   AXE_PATH=/ruta/a/axe.min.js node scripts/senda-site-qa.mjs   (si axe-core no está en node_modules)
//
// El servidor es `python3 http.server` con las reescrituras y cabeceras (CSP incluida) de
// investor-next/vercel.json, para que /senda/sala y la CSP se comporten como en producción.
// Se quita `upgrade-insecure-requests` (en http://127.0.0.1 subiría las peticiones a https).
// Todo lo que sale de este script es MEDIDO en Chromium (Playwright); nada se estima.

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'investor-next', 'public');
const SENDA = path.join(PUBLIC, 'senda');
const VERCEL = path.join(ROOT, 'investor-next', 'vercel.json');

// ---------------------------------------------------------------- reglas de rutas (sin navegador)

/** Lista de páginas que vercel.json reescribe de /senda/<p> a /senda/<p>.html. */
export function cleanUrlPages(vercel = JSON.parse(fs.readFileSync(VERCEL, 'utf8'))) {
  const r = (vercel.rewrites || []).find((x) => /^\/senda\/:page\(/.test(x.source));
  if (!r) return [];
  return r.source.match(/:page\(([^)]*)\)/)[1].split('|');
}

/**
 * ¿Existe en producción la ruta interna /senda/...? Aplica las reescrituras de vercel.json:
 * /senda y /senda/ → index.html; /senda/<p> → <p>.html si <p> está en la lista; el resto,
 * archivo estático tal cual (o index.html de carpeta).
 */
export function resolveSendaPath(urlPath, { pages = cleanUrlPages(), publicDir = PUBLIC } = {}) {
  let p = urlPath.split('#')[0].split('?')[0];
  try { p = decodeURIComponent(p); } catch { /* se deja tal cual */ }
  if (p === '/senda' || p === '/senda/') return path.join(publicDir, 'senda', 'index.html');
  const m = p.match(/^\/senda\/([^/.]+)$/);
  if (m && pages.includes(m[1])) return path.join(publicDir, 'senda', `${m[1]}.html`);
  const file = path.join(publicDir, p);
  if (!file.startsWith(publicDir)) return null;
  if (fs.existsSync(file) && fs.statSync(file).isFile()) return file;
  if (fs.existsSync(path.join(file, 'index.html'))) return path.join(file, 'index.html');
  return null;
}

/** Extrae href/src internos /senda/... de un HTML o un módulo (estático, sin ejecutar). */
export function internalRefs(text) {
  const out = new Set();
  const re = /(?:href|src|poster|action)\s*=\s*["'](\/senda(?:\/[^"'\s]*)?)["']/g;
  let m;
  while ((m = re.exec(text))) {
    const v = m[1];
    if (v.includes('${') || v.includes('{{')) continue; // plantilla: no es una ruta literal
    if (/^\s*\+/.test(text.slice(re.lastIndex))) continue; // prefijo que se concatena en JS ('/senda/x/' + nombre)
    out.add(v);
  }
  return [...out];
}

// ---------------------------------------------------------------- servidor

function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
    s.on('error', rej);
  });
}

function headerRules(vercel) {
  const toRe = (src) => {
    let r = src.replace(/\./g, '\\.')
      .replace(/:(\w+)\*/g, '(.*)')
      .replace(/:(\w+)\(/g, '(');
    return `^${r}$`;
  };
  return (vercel.headers || []).map((h) => ({
    re: toRe(h.source),
    headers: h.headers.filter((x) => x.key !== 'Strict-Transport-Security').map((x) => ({
      key: x.key,
      value: x.key === 'Content-Security-Policy' ? x.value.replace(/;\s*upgrade-insecure-requests/, '') : x.value,
    })),
  }));
}

const PY_SERVER = String.raw`
import http.server, json, os, re, sys
port = int(sys.argv[1]); root = sys.argv[2]; cfg = json.load(open(sys.argv[3]))
pages = set(cfg['pages']); rules = [(re.compile(r['re']), r['headers']) for r in cfg['rules']]
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=root, **k)
    def log_message(s, *a): pass
    def translate_path(s, p):
        q = p.split('?')[0].split('#')[0]
        if q in ('/senda', '/senda/'): p = '/senda/index.html'
        else:
            m = re.match(r'^/senda/([^/.]+)$', q)
            if m and m.group(1) in pages: p = '/senda/' + m.group(1) + '.html'
        return super().translate_path(p)
    def end_headers(s):
        q = s.path.split('?')[0]
        hs = {}
        for rx, h in rules:
            if rx.match(q):
                for x in h: hs[x['key']] = x['value']
        for k, v in hs.items(): s.send_header(k, v)
        super().end_headers()
H.extensions_map.update({'.mjs': 'text/javascript', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm'})
http.server.ThreadingHTTPServer(('127.0.0.1', port), H).serve_forever()
`;

export async function startServer() {
  const port = await freePort();
  if (port === 8765) return startServer();
  const vercel = JSON.parse(fs.readFileSync(VERCEL, 'utf8'));
  const cfgFile = path.join(fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'senda-qa-')), 'cfg.json');
  fs.writeFileSync(cfgFile, JSON.stringify({ pages: cleanUrlPages(vercel), rules: headerRules(vercel) }));
  const proc = spawn('python3', ['-c', PY_SERVER, String(port), PUBLIC, cfgFile], { stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/senda/`); if (r.ok) break; } catch { /* aún no */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  return { port, stop: () => proc.kill() };
}

// ---------------------------------------------------------------- medición en página

function inPageChecks() {
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0;
  };
  const label = (el) => {
    const tag = el.tagName.toLowerCase();
    const id = el.id ? `#${el.id}` : '';
    const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
    const txt = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${tag}${id}${cls}${txt ? ` «${txt}»` : ''}`;
  };
  const de = document.documentElement;
  const vw = window.innerWidth;
  const overflowPx = Math.max(de.scrollWidth, document.body ? document.body.scrollWidth : 0) - vw;
  const wide = [];
  if (overflowPx > 0) {
    for (const el of document.body.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1 && r.width > 0 && vis(el)) {
        // solo el elemento más externo que desborda (no sus hijos)
        let p = el.parentElement, parentAlso = false;
        while (p && p !== document.body) { if (p.getBoundingClientRect().right > vw + 1) { parentAlso = true; break; } p = p.parentElement; }
        if (!parentAlso) wide.push(`${label(el)} → ${Math.round(r.right)}px`);
      }
      if (wide.length >= 6) break;
    }
  }
  // WCAG 2.5.8 excluye los enlaces dentro de una frase: no se cuentan como objetivo pequeño.
  const isInlineTextLink = (el) => {
    if (el.tagName !== 'A') return false;
    const cs = getComputedStyle(el);
    if (!cs.display.startsWith('inline') || cs.display === 'inline-block' || cs.display === 'inline-flex') return false;
    const parentText = (el.parentElement?.textContent || '').trim().length;
    const own = (el.textContent || '').trim().length;
    return parentText > own + 2;
  };
  const small = [];
  let smallCount = 0;
  const sel = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=link],[role=switch],[role=checkbox]';
  for (const el of document.querySelectorAll(sel)) {
    if (!vis(el) || isInlineTextLink(el)) continue;
    if (el.closest('[aria-hidden=true]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 40 || r.height < 40) {
      smallCount++;
      if (small.length < 8) small.push(`${label(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
  }
  const imgsNoAlt = [...document.querySelectorAll('img')].filter((i) => !i.hasAttribute('alt')).map((i) => i.getAttribute('src') || '(sin src)');
  const accName = (el) => {
    if ((el.getAttribute('aria-label') || '').trim()) return true;
    const lb = el.getAttribute('aria-labelledby');
    if (lb && lb.split(/\s+/).some((id) => (document.getElementById(id)?.textContent || '').trim())) return true;
    if ((el.getAttribute('title') || '').trim()) return true;
    if ((el.textContent || '').trim()) return true;
    if ([...el.querySelectorAll('img[alt],svg title')].some((x) => (x.getAttribute('alt') || x.textContent || '').trim())) return true;
    if (el.tagName === 'INPUT' && (el.value || '').trim()) return true;
    return false;
  };
  const btnNoName = [...document.querySelectorAll('button,[role=button],input[type=button],input[type=submit]')]
    .filter((b) => !accName(b)).map(label);
  const refs = new Set();
  for (const el of document.querySelectorAll('[href],[src],[poster]')) {
    for (const a of ['href', 'src', 'poster']) {
      const v = el.getAttribute(a);
      if (v && /^\/senda(\/|$)/.test(v)) refs.add(v);
    }
  }
  // Texto visible roto: «undefined», «NaN» o «[object Object]» que se cuela en la interfaz.
  const brokenText = [];
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n && brokenText.length < 6; n = tw.nextNode()) {
    const t = n.textContent;
    if (/\bundefined\b|\bNaN\b|\[object Object\]/.test(t) && n.parentElement && !n.parentElement.closest('script,style,code,pre') && vis(n.parentElement)) brokenText.push(t.trim().replace(/\s+/g, ' ').slice(0, 80));
  }
  return { overflowPx, wide, smallCount, small, imgsNoAlt, btnNoName, brokenText, refs: [...refs] };
}

// ---------------------------------------------------------------- barrido

function args() {
  const a = process.argv.slice(2);
  const get = (k, d) => { const i = a.indexOf(`--${k}`); return i >= 0 ? a[i + 1] : d; };
  return {
    date: get('date', new Date().toISOString().slice(0, 10)),
    label: get('label', ''),
    only: get('only', '') ? get('only').split(',') : null,
    out: path.resolve(ROOT, get('out', 'audit/site-qa')),
    settle: Number(get('settle', '1500')),
  };
}

function findAxe() {
  const cands = [process.env.AXE_PATH, path.join(ROOT, 'node_modules/axe-core/axe.min.js')];
  try { cands.push(createRequire(import.meta.url).resolve('axe-core/axe.min.js')); } catch { /* no instalado */ }
  return cands.find((c) => c && fs.existsSync(c)) || null;
}

async function main() {
  const opt = args();
  const { chromium, devices } = createRequire(import.meta.url)('playwright');
  const axePath = findAxe();
  const axeSrc = axePath ? fs.readFileSync(axePath, 'utf8') : null;
  if (!axeSrc) console.warn('axe-core no encontrado: instala devDependencies o pasa AXE_PATH. Se omite axe.');
  const axeVersion = axePath ? JSON.parse(fs.readFileSync(path.join(path.dirname(axePath), 'package.json'), 'utf8')).version : null;

  let pages = fs.readdirSync(SENDA).filter((f) => f.endsWith('.html')).map((f) => f.slice(0, -5)).sort();
  if (opt.only) pages = pages.filter((p) => opt.only.includes(p));
  const srv = await startServer();
  const base = `http://127.0.0.1:${srv.port}`;
  const browser = await chromium.launch();
  const viewports = [
    { name: 'movil', ctx: { ...devices['Pixel 7'] } },
    { name: 'escritorio', ctx: { viewport: { width: 1280, height: 800 } } },
  ];
  const refCache = new Map();
  const results = [];
  try {
    for (const page of pages) {
      const url = page === 'index' ? '/senda/' : `/senda/${page}`;
      for (const vp of viewports) {
        const ctx = await browser.newContext({ ...vp.ctx, serviceWorkers: 'block', deviceScaleFactor: 1 });
        const pg = await ctx.newPage();
        const consoleErrors = [];
        const pageErrors = [];
        const bad = [];
        const external = new Set();
        pg.on('console', (m) => {
          if (m.type() !== 'error') return;
          const t = m.text();
          if (/^Failed to load resource/.test(t)) return; // ya contado por la respuesta
          consoleErrors.push(t.slice(0, 300));
        });
        pg.on('pageerror', (e) => pageErrors.push(String(e.message || e).slice(0, 300)));
        pg.on('response', (r) => {
          const u = r.url();
          if (u.startsWith(base) && r.status() >= 400) bad.push(`${r.status()} ${u.slice(base.length)}`);
        });
        pg.on('requestfailed', (r) => {
          const u = r.url();
          if (u.startsWith(base)) bad.push(`FALLO ${u.slice(base.length)} (${r.failure()?.errorText})`);
          else if (/^https?:/.test(u)) external.add(new URL(u).host);
        });
        let status = null;
        let navError = null;
        const t0 = Date.now();
        try {
          const resp = await pg.goto(base + url, { waitUntil: 'load', timeout: 30000 });
          status = resp ? resp.status() : null;
          await pg.waitForTimeout(opt.settle);
        } catch (e) { navError = String(e.message).split('\n')[0]; }
        const loadMs = Date.now() - t0;
        let m = null;
        let axe = null;
        if (!navError) {
          try { m = await pg.evaluate(inPageChecks); } catch (e) { navError = `medida: ${e.message.split('\n')[0]}`; }
          if (axeSrc && vp.name === 'movil') {
            try {
              await pg.evaluate(axeSrc);
              axe = await pg.evaluate(async () => {
                const r = await window.axe.run(document, { resultTypes: ['violations'] });
                return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help, targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) }));
              });
            } catch (e) { axe = { error: e.message.split('\n')[0] }; }
          }
        }
        const brokenRefs = [];
        for (const r of m?.refs || []) {
          if (!refCache.has(r)) refCache.set(r, resolveSendaPath(r) !== null);
          if (!refCache.get(r)) brokenRefs.push(r);
        }
        await ctx.close();
        const axeSerious = Array.isArray(axe) ? axe.filter((v) => v.impact === 'serious' || v.impact === 'critical') : [];
        results.push({
          page, viewport: vp.name, url, status, navError, loadMs,
          consoleErrors, pageErrors, badRequests: [...new Set(bad)], brokenRefs,
          externalHostsBlocked: [...external],
          overflowPx: m ? m.overflowPx : null, overflowWide: m ? m.wide : [],
          smallTargets: m ? m.smallCount : null, smallExamples: m ? m.small : [],
          imgsNoAlt: m ? m.imgsNoAlt : [], buttonsNoName: m ? m.btnNoName : [], brokenText: m ? m.brokenText : [],
          axe: vp.name === 'movil' ? axe : undefined,
          axeSerious: vp.name === 'movil' ? axeSerious.reduce((s, v) => s + v.nodes, 0) : undefined,
        });
        process.stdout.write(`${page.padEnd(22)} ${vp.name.padEnd(10)} ${status ?? 'ERR'} err=${consoleErrors.length + pageErrors.length} 4xx=${bad.length} rotos=${brokenRefs.length} desb=${m?.overflowPx ?? '?'} peq=${m?.smallCount ?? '?'}${vp.name === 'movil' ? ` axeS/C=${axeSerious.reduce((s, v) => s + v.nodes, 0)}` : ''}\n`);
      }
    }
  } finally {
    await browser.close();
    srv.stop();
  }
  writeReport(results, { ...opt, axeVersion, pages: pages.length });
}

function severity(r) {
  let s = 0;
  if (r.navError || (r.status && r.status >= 400)) s += 1000;
  s += 100 * r.pageErrors.length + 50 * r.consoleErrors.length;
  s += 60 * (r.badRequests.length + r.brokenRefs.length + (r.brokenText || []).length);
  if (r.overflowPx > 0) s += 40;
  s += 10 * (r.axeSerious || 0) + 5 * (r.imgsNoAlt.length + r.buttonsNoName.length) + (r.smallTargets || 0);
  return s;
}

function writeReport(results, opt) {
  fs.mkdirSync(opt.out, { recursive: true });
  const suffix = opt.label ? `-${opt.label}` : '';
  const base = path.join(opt.out, `site-qa-${opt.date}${suffix}`);
  const totals = {
    paginas: opt.pages,
    cargas: results.length,
    httpOErrorNavegacion: results.filter((r) => r.navError || (r.status && r.status >= 400)).length,
    pageerror: results.reduce((s, r) => s + r.pageErrors.length, 0),
    consoleError: results.reduce((s, r) => s + r.consoleErrors.length, 0),
    peticiones4xx5xx: results.reduce((s, r) => s + r.badRequests.length, 0),
    enlacesInternosRotos: results.reduce((s, r) => s + r.brokenRefs.length, 0),
    cargasConDesborde: results.filter((r) => r.overflowPx > 0).length,
    cargasConDesbordeMovil: results.filter((r) => r.overflowPx > 0 && r.viewport === 'movil').length,
    objetivosPequenosMovil: results.filter((r) => r.viewport === 'movil').reduce((s, r) => s + (r.smallTargets || 0), 0),
    imagenesSinAlt: results.filter((r) => r.viewport === 'movil').reduce((s, r) => s + r.imgsNoAlt.length, 0),
    botonesSinNombre: results.filter((r) => r.viewport === 'movil').reduce((s, r) => s + r.buttonsNoName.length, 0),
    textoRotoVisible: results.filter((r) => r.viewport === 'movil').reduce((s, r) => s + (r.brokenText || []).length, 0),
    axeSeriousCriticalNodos: results.reduce((s, r) => s + (r.axeSerious || 0), 0),
  };
  const meta = {
    basis: 'MEASURED',
    fecha: opt.date,
    etiqueta: opt.label || null,
    herramienta: 'scripts/senda-site-qa.mjs (Playwright Chromium; Pixel 7 y 1280×800; axe-core ' + (opt.axeVersion || 'no disponible') + ')',
    notas: [
      'Servidor local python3 http.server con reescrituras y cabeceras de investor-next/vercel.json (sin upgrade-insecure-requests ni HSTS).',
      'Service worker bloqueado para medir la página, no la caché.',
      'Peticiones a hosts externos no se cuentan como fallo (la red del entorno puede estar cortada); se listan en externalHostsBlocked.',
      'Objetivo pequeño: interactivo visible < 40×40 px, excluidos enlaces dentro de una frase (excepción WCAG 2.5.8).',
    ],
    totales: totals,
  };
  fs.writeFileSync(`${base}.json`, JSON.stringify({ ...meta, resultados: results }, null, 2));
  const sorted = [...results].sort((a, b) => severity(b) - severity(a));
  const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
  let md = `# Barrido de calidad /senda · ${opt.date}${opt.label ? ` · ${opt.label}` : ''}\n\n`;
  md += `Medido con ${meta.herramienta}. ${meta.notas.join(' ')}\n\n## Totales\n\n| Métrica | Valor |\n|---|---|\n`;
  for (const [k, v] of Object.entries(totals)) md += `| ${k} | ${v} |\n`;
  md += `\n## Por página (ordenado por gravedad)\n\n| Página | Ventana | HTTP | pageerror | console.error | 4xx/5xx | Enlaces rotos | Desborde px | <40px | img sin alt | botón sin nombre | texto roto | axe serious/critical |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|\n`;
  for (const r of sorted) {
    md += `| ${r.page} | ${r.viewport} | ${r.navError ? 'ERR' : r.status} | ${r.pageErrors.length} | ${r.consoleErrors.length} | ${r.badRequests.length} | ${r.brokenRefs.length} | ${r.overflowPx ?? '?'} | ${r.smallTargets ?? '?'} | ${r.imgsNoAlt.length} | ${r.buttonsNoName.length} | ${(r.brokenText || []).length} | ${r.axeSerious ?? '—'} |\n`;
  }
  md += `\n## Detalle de fallos\n\n`;
  for (const r of sorted) {
    const lines = [];
    if (r.navError) lines.push(`navegación: ${r.navError}`);
    for (const e of r.pageErrors) lines.push(`pageerror: ${e}`);
    for (const e of r.consoleErrors) lines.push(`console.error: ${e}`);
    for (const e of r.badRequests) lines.push(`petición: ${e}`);
    for (const e of r.brokenRefs) lines.push(`enlace interno inexistente: ${e}`);
    if (r.overflowPx > 0) lines.push(`desborde ${r.overflowPx}px: ${r.overflowWide.join('; ')}`);
    for (const e of r.imgsNoAlt) lines.push(`img sin alt: ${e}`);
    for (const e of r.buttonsNoName) lines.push(`botón sin nombre: ${e}`);
    for (const e of r.brokenText || []) lines.push(`texto roto visible: ${e}`);
    if (Array.isArray(r.axe)) for (const v of r.axe.filter((x) => x.impact === 'serious' || x.impact === 'critical')) lines.push(`axe ${v.impact} ${v.id} (${v.nodes} nodos): ${v.targets.join(' , ')}`);
    if (r.smallTargets) lines.push(`objetivos <40px: ${r.smallTargets} (p. ej. ${r.smallExamples.slice(0, 4).join('; ')})`);
    if (lines.length) md += `### ${r.page} · ${r.viewport}\n\n${lines.map((l) => `- ${esc(l)}`).join('\n')}\n\n`;
  }
  fs.writeFileSync(`${base}.md`, md);
  console.log(`\nInforme: ${path.relative(ROOT, base)}.json / .md`);
  console.log(JSON.stringify(totals, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
