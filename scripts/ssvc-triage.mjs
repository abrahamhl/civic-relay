#!/usr/bin/env node
/**
 * Triaje SSVC de las dependencias de SENDA (árbol oficial de CISA, core/ssvc.mjs).
 *  - Vulnerabilidades: `pnpm audit --prod --json` (medido).
 *  - Explotación activa: catálogo CISA KEV en vivo (medido).
 *  - EPSS (FIRST): probabilidad de explotación a 30 días, SOLO como contexto (no entra en el árbol de CISA).
 *  - Automatizable / impacto técnico / misión y bienestar: docs/security/ssvc-contexto.json (declarado por una persona).
 * Salida: evidence/security/ssvc-AAAA-MM-DD.json y una tabla en consola. Sin red → lo dice y no inventa.
 * Uso: node scripts/ssvc-triage.mjs [audit.json]
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { ssvcDecide, exploitationFrom } from '../packages/senda/src/ssvc.mjs';

const root = new URL('..', import.meta.url).pathname;
const audit = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], 'utf8'))
  : JSON.parse((() => { try { return execFileSync('pnpm', ['audit', '--prod', '--json'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { return e.stdout; } })());
const ctx = JSON.parse(readFileSync(`${root}docs/security/ssvc-contexto.json`, 'utf8')).paquetes ?? {};

let kev = null, kevMeta = null;
try { const r = await fetch('https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json'); const j = await r.json(); kev = new Set(j.vulnerabilities.map((v) => v.cveID)); kevMeta = { version: j.catalogVersion, count: j.count }; } catch (e) { kevMeta = { error: String(e.message || e) }; }

const advisories = Object.values(audit.advisories ?? {});
const cves = [...new Set(advisories.flatMap((a) => a.cves ?? []))];
let epss = {};
if (cves.length) { try { const r = await fetch(`https://api.first.org/data/v1/epss?cve=${cves.join(',')}`); const j = await r.json(); for (const d of j.data ?? []) epss[d.cve] = { epss: +d.epss, percentile: +d.percentile, date: d.date }; } catch (e) { epss = { error: String(e.message || e) }; } }

const rows = advisories.map((a) => {
  const cve = a.cves?.[0] ?? null, c = ctx[a.module_name] ?? {};
  const ex = exploitationFrom({ cve, kevCves: kev });
  const d = ssvcDecide({ exploitation: ex.value, automatable: c.automatable, technicalImpact: c.technicalImpact, missionWellbeing: c.missionWellbeing });
  return { package: a.module_name, ghsa: a.github_advisory_id, cve, severity: a.severity, vulnerable: a.vulnerable_versions, paths: (a.findings ?? []).flatMap((f) => f.paths).slice(0, 3),
    exploitation: ex, epss: cve ? epss[cve] ?? null : null, context: c.automatable ? { ...c } : null, decision: d.decision, missing: d.missing ?? [], table: d.table };
});
const out = { generatedUtc: new Date().toISOString(), method: 'SSVC CISA Coordinator v2.0.3 (árbol oficial); EPSS solo contexto', kev: kevMeta, total: rows.length, rows };
mkdirSync(`${root}evidence/security`, { recursive: true });
const file = `${root}evidence/security/ssvc-${out.generatedUtc.slice(0, 10)}.json`;
writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
console.log(`KEV: ${kevMeta.version ? `catálogo ${kevMeta.version} (${kevMeta.count})` : `no disponible (${kevMeta.error})`}`);
for (const r of rows) console.log(`${r.decision.toUpperCase().padEnd(11)} ${r.package} ${r.cve ?? r.ghsa} · ${r.severity} · explotación ${r.exploitation.value} (${r.exploitation.basis}) · EPSS ${r.epss?.epss ?? '–'}${r.missing.length ? ' · falta: ' + r.missing.join(', ') : ''}`);
if (!rows.length) console.log('Sin vulnerabilidades en dependencias de producción.');
console.log(`→ ${file.replace(root, '')}`);
