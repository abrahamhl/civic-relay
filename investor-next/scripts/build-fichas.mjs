#!/usr/bin/env node
/**
 * Genera `public/senda/data/fichas.json`: la ficha técnica de cada pantalla de /senda, DERIVADA DEL CÓDIGO.
 *
 * Por pantalla: módulos del núcleo que importa (directa o vía sus .mjs locales). Por módulo:
 *  - `what`: primera línea de su cabecera JSDoc (escrita por quien hizo el módulo);
 *  - `science`: el bloque «Modelo/Supuestos/Límites» de esa cabecera, si existe;
 *  - `bases`: literales `basis: '…'` que el código declara (REAL, SIMULATION…);
 *  - `tests`: nº de `test(` en los archivos de packages/senda/tests que importan ese módulo.
 * Nada se escribe a mano: si el código cambia, `--check` falla hasta regenerar.
 *
 * Uso: node investor-next/scripts/build-fichas.mjs [--check]
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WEB = join(ROOT, 'investor-next/public/senda');
const SRC = join(ROOT, 'packages/senda/src');
const OUT = join(WEB, 'data/fichas.json');

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '');
const CORE_RE = /(?:\.\/core\/|\/senda\/core\/)([a-z0-9-]+)\.mjs/g;
const LOCAL_RE = /(?:src=|from\s*|import\()\s*["'](?:\.\/|\/senda\/)([a-z0-9-]+)\.mjs["']/g;

/** Módulos del núcleo alcanzables desde un archivo de la web (sigue .mjs locales, no el núcleo). */
function coreModulesOf(file, seen = new Set()) {
  if (seen.has(file)) return new Set(); seen.add(file);
  const txt = read(join(WEB, file)), out = new Set();
  for (const m of txt.matchAll(CORE_RE)) out.add(m[1]);
  for (const m of txt.matchAll(LOCAL_RE)) {
    const f = `${m[1]}.mjs`;
    if (f === 'app-chrome.mjs' || !existsSync(join(WEB, f))) continue;
    for (const x of coreModulesOf(f, seen)) out.add(x);
  }
  return out;
}

function header(src) {
  const m = /^\s*(?:\/\/[^\n]*\n)*\s*\/\*\*([\s\S]*?)\*\//.exec(src);
  if (!m) return { what: null, science: null };
  const lines = m[1].split('\n').map((l) => l.replace(/^\s*\* ?/, '').trimEnd());
  const body = lines.join('\n').trim();
  const what = (body.split(/\n\s*\n/)[0] || '').replace(/\s+/g, ' ').replace(/^SENDA\s*·\s*/, '').trim() || null;
  // Ciencia: el resto de la cabecera del autor (modelo, supuestos, límites), sin la línea de resumen.
  const rest = body.split(/\n\s*\n/).slice(1).join('\n\n').replace(/^@[\s\S]*$/m, '').trim();
  const clip = (t) => (t.length > 1400 ? t.slice(0, 1400).replace(/\s+\S*$/, '') + ' …' : t);
  // Reajuste: une líneas partidas por el ancho del código; conserva párrafos y elementos de lista.
  const reflow = (t) => t.replace(/\n(?!\s*\n)(?!\s*(?:[-•*]|\d+[.)]|[A-Z]\d*\.)\s)\s*/g, ' ');
  return { what: what ? clip(what) : null, science: rest ? clip(reflow(rest)) : null };
}

const testIndex = (() => {
  const idx = new Map();
  // Todas las suites del monorepo que importan un módulo del núcleo (rutas relativas o @senda/core).
  const files = [];
  for (const pkg of readdirSync(join(ROOT, 'packages'))) {
    const dir = join(ROOT, 'packages', pkg, 'tests');
    if (existsSync(dir)) for (const f of readdirSync(dir)) if (/\.test\.mjs$/.test(f)) files.push([join(dir, f), `${pkg}/${f}`]);
  }
  for (const [full, f] of files) {
    const t = read(full), n = (t.match(/(?:^|[^.\w])test\(/g) || []).length;
    for (const m of t.matchAll(/(?:senda\/src|\.\.\/src|@senda\/core\/src)\/([a-z0-9-]+)\.mjs/g)) {
      if (!full.includes('/packages/senda/') && !/senda\/src|@senda\/core/.test(m[0])) continue;
      const e = idx.get(m[1]) ?? { files: new Set(), tests: 0 };
      if (!e.files.has(f)) { e.files.add(f); e.tests += n; }
      idx.set(m[1], e);
    }
  }
  return idx;
})();

function moduleSheet(name) {
  const src = read(join(SRC, `${name}.mjs`));
  if (!src) return { module: name, inCore: false };
  const { what, science } = header(src);
  const bases = [...new Set([...src.matchAll(/basis:\s*['"]([A-Z_]+)['"]/g)].map((m) => m[1]))].sort();
  const t = testIndex.get(name);
  return { module: name, inCore: true, what, science, bases, testFiles: t ? [...t.files].sort() : [], tests: t?.tests ?? 0 };
}

const pages = {};
for (const html of readdirSync(WEB).filter((f) => f.endsWith('.html')).sort()) {
  const page = basename(html, '.html');
  const txt = read(join(WEB, html));
  const description = /<meta\s+name=["']description["']\s+content=["']([^"']*)["']/i.exec(txt)?.[1] ?? null;
  const modules = [...coreModulesOf(html)].sort().map(moduleSheet).filter((m) => m.inCore);
  pages[page] = { description, modules };
}

const out = JSON.stringify({ schema: 'senda-fichas/1', derivedFrom: 'código fuente (packages/senda/src + investor-next/public/senda)', pages }, null, 1) + '\n';
if (process.argv.includes('--check')) {
  if (read(OUT) !== out) { console.error('fichas.json desactualizado: ejecuta node investor-next/scripts/build-fichas.mjs'); process.exit(1); }
  console.log('fichas.json al día');
} else {
  writeFileSync(OUT, out);
  const n = Object.values(pages);
  console.log(`fichas: ${n.length} pantallas · ${n.filter((p) => p.modules.length).length} ejecutan núcleo · ${new Set(n.flatMap((p) => p.modules.map((m) => m.module))).size} módulos distintos`);
}
