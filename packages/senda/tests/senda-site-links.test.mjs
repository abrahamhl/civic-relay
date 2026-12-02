// Enlaces internos del sitio /senda: todo href/src/poster/fetch literal que empiece por /senda
// debe apuntar a un archivo que exista, con las reescrituras de investor-next/vercel.json.
// Rápida y sin navegador (el barrido completo con Chromium es scripts/senda-site-qa.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SENDA = path.join(ROOT, 'investor-next', 'public', 'senda');
const { resolveSendaPath, internalRefs, cleanUrlPages } = await import(pathToFileURL(path.join(ROOT, 'scripts', 'senda-site-qa.mjs')).href);

// Faltas conocidas y declaradas en la propia página (no se inventa el dato para tapar el hueco).
// Si alguien añade el archivo, esta prueba avisa para quitar la excepción.
const KNOWN_MISSING = new Map([
  ['/senda/data/defense-cases.json', 'europa.mjs: el archivo no está en el repositorio; la página muestra «Datos no disponibles» y no inventa casos'],
  ['/senda/live/dgt-incidencias.xml', 'conducir.mjs: fuente en vivo opcional (si no responde, usa la copia fechada); no existe en el sitio estático'],
]);

const files = fs.readdirSync(SENDA).filter((f) => /\.(html|mjs|js|css)$/.test(f)).sort();

function refsOf(text) {
  const out = new Set(internalRefs(text));
  const re = /fetch\(\s*["'](\/senda\/[^"'\s]+)["']/g;
  let m;
  while ((m = re.exec(text))) if (!m[1].endsWith('/')) out.add(m[1]); // un prefijo que se concatena no es una ruta
  return [...out];
}

test('el sitio /senda tiene páginas y reescrituras', () => {
  assert.ok(files.filter((f) => f.endsWith('.html')).length >= 60);
  assert.ok(cleanUrlPages().includes('sala'));
});

test('cada página .html está en las reescrituras de vercel.json (o es la portada)', () => {
  const pages = cleanUrlPages();
  const missing = files.filter((f) => f.endsWith('.html')).map((f) => f.slice(0, -5)).filter((p) => p !== 'index' && !pages.includes(p));
  assert.deepEqual(missing, [], `/senda/<página> daría 404 en producción: ${missing.join(', ')}`);
});

test('todo enlace interno /senda/... de las páginas apunta a un archivo que existe', () => {
  const broken = [];
  for (const f of files) {
    const text = fs.readFileSync(path.join(SENDA, f), 'utf8');
    for (const ref of refsOf(text)) {
      if (KNOWN_MISSING.has(ref)) continue;
      if (resolveSendaPath(ref) === null) broken.push(`${f} → ${ref}`);
    }
  }
  assert.deepEqual(broken, [], `enlaces internos rotos:\n${broken.join('\n')}`);
});

test('nadie enlaza a /senda/guia (la «guía» que dio 404)', () => {
  const hits = files.filter((f) => /["'(]\/senda\/guia(\.html)?["'#?)]/.test(fs.readFileSync(path.join(SENDA, f), 'utf8')));
  assert.deepEqual(hits, []);
});

test('cada módulo del catálogo de la app tiene su vista previa (la portada la carga)', async () => {
  const { MODULES } = await import(pathToFileURL(path.join(SENDA, 'core', 'app-catalog.mjs')).href);
  const missing = MODULES.filter((m) => !m.native && !fs.existsSync(path.join(SENDA, 'previews', `${m.page}.webp`))).map((m) => m.page);
  assert.deepEqual(missing, [], `faltan previews/<página>.webp: ${missing.join(', ')}`);
});

test('las faltas conocidas siguen faltando (si no, quitar la excepción)', () => {
  for (const [ref, why] of KNOWN_MISSING) assert.equal(resolveSendaPath(ref), null, `${ref} ya existe: quita la excepción (${why})`);
});

test('el resolvedor aplica las reescrituras de vercel.json', () => {
  assert.ok(resolveSendaPath('/senda'));
  assert.ok(resolveSendaPath('/senda/sala'));
  assert.ok(resolveSendaPath('/senda/sala.html#mapa'));
  assert.equal(resolveSendaPath('/senda/guia'), null);
  assert.equal(resolveSendaPath('/senda/no-existe.html'), null);
});
