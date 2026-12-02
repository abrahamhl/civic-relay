// Auditoría 2026-11-30 (§17): frases prohibidas hasta tener pruebas físicas o institucionales.
// Si una de estas frases vuelve a la web o al núcleo, el CI falla. Para reintroducir una, primero
// hay que tener la evidencia y retirar la frase de esta lista en la misma PR que la aporta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIRS = ['investor-next/app', 'investor-next/content', 'investor-next/lib', 'investor-next/public/senda', 'packages/senda/src'];
const EXT = /\.(tsx?|mjs|js|html|json|md)$/;
const SKIP = /[\\/](vendor|core|data|fonts|node_modules)[\\/]/;

const FORBIDDEN = [
  /funciona sin cobertura/i, /works without coverage/i, /werkt zonder dekking/i,
  /habría avisado horas antes/i, /would have warned hours earlier/i, /uren eerder gewaarschuwd/i,
  /más rápido que WhatsApp/i, /faster than WhatsApp/i,
  /1-bit tamper/i, /Hardware real detectado/i,
  /AUTHENTIC_DATED_TLES\s*=/, /Codec ETSI EN 302 637-3 operativo/i,
];

function* walk(dir) {
  let entries = [];
  try { entries = readdirSync(dir); } catch { return; }
  for (const e of entries) {
    const p = join(dir, e);
    if (SKIP.test(p + '/')) continue;
    const st = statSync(p);
    if (st.isDirectory()) yield* walk(p);
    else if (EXT.test(e) && st.size < 3_000_000) yield p;
  }
}

test('ninguna superficie pública ni el núcleo contienen afirmaciones prohibidas sin evidencia', () => {
  const hits = [];
  for (const d of DIRS) for (const f of walk(join(ROOT, d))) {
    const text = readFileSync(f, 'utf8');
    for (const re of FORBIDDEN) if (re.test(text)) hits.push(`${f.slice(ROOT.length + 1)} ↔ ${re}`);
  }
  assert.deepEqual(hits, []);
});
