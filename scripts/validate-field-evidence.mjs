#!/usr/bin/env node
// @ts-check
/**
 * Validador de evidencia física SENDA (Suecia ⇄ Países Bajos y similares).
 *
 * Regla: un JSON solo NO certifica una prueba física. `FIELD_MEASURED` exige dispositivos reales,
 * países distintos, consentimiento explícito, entrega con recibo, fotos y logs. Sin eso, el estado
 * máximo es PENDING y el validador lo dice en voz alta.
 *
 * Auditoría 7c7f8a9 · P1-5: ya no basta con DECLARAR rutas. Para `FIELD_MEASURED`:
 *  - cada foto/log es `{ path, sha256 }`; el fichero debe existir bajo `rootDir` y su SHA-256 coincidir;
 *  - `build.artifactSha256` liga el binario probado (APK, etc.) con `source.commit`;
 *  - `source.commit` debe existir en el repositorio git (si se pide `verifyGit`).
 * Sin `verifyFiles` el resultado nunca es `fieldMeasured` (fail-closed): la CLI siempre verifica.
 *
 * Uso: node scripts/validate-field-evidence.mjs evidence/field/2026-11-29/SE-NL-01.json [--root .]
 */
import { readFileSync, existsSync, statSync, realpathSync } from 'node:fs';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const SYNTHETIC = /fictitious|synthetic|mock|todo|placeholder|simulado|inventado/i;
const COUNTRIES = new Set(['SE', 'NL', 'ES', 'DE']); // MVP diciembre 2026: España, Suecia, Alemania y Países Bajos
const STATUSES = new Set(['FIELD_MEASURED', 'FIELD_FAILED', 'PENDING']);
const PHYSICAL = new Set(['MEASURED', 'PENDING', 'FAILED']);
const GEOGRAPHY = new Set(['REAL_FIELD', 'PENDING_REAL_FIELD', 'SIMULATED_GEOGRAPHY_ON_LOCALHOST']);
const MODES = new Set(['A_LOCAL', 'B_GATEWAY', 'C_MULE']);
const NETWORKS = new Set(['NONE', 'GATEWAY', 'INTERNET']);
const KINDS = new Set(['TEXT', 'PHOTO', 'VOICE_NOTE', 'CALL_SIGNALING']);
const DEVICE_KINDS = new Set(['EMULATED', 'PHYSICAL']);
const SHA40 = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;

const nonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;
const utc = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(v);
const bool = (v) => v === true || v === false;
const num = (v) => typeof v === 'number' && Number.isFinite(v);

/** Resuelve `p` dentro de `rootDir` sin permitir salir de él (ni por `..` ni por enlaces). */
function safeResolve(rootDir, p) {
  if (!nonEmpty(p) || isAbsolute(p)) return null;
  const abs = resolve(rootDir, p);
  const rel = relative(rootDir, abs);
  if (rel.startsWith('..') || isAbsolute(rel)) return null;
  if (!existsSync(abs)) return abs;
  const real = realpathSync(abs), realRoot = realpathSync(rootDir);
  return real === realRoot || real.startsWith(realRoot + sep) ? real : null;
}

const sha256File = (abs) => createHash('sha256').update(readFileSync(abs)).digest('hex');

/**
 * @param {unknown} input
 * @param {{ rootDir?: string, verifyFiles?: boolean, verifyGit?: boolean }} [opts]
 * @returns {{ok:boolean, errors:string[], warnings:string[], summary:Record<string, unknown>}}
 */
export function validateFieldEvidence(input, { rootDir = process.cwd(), verifyFiles = false, verifyGit = false } = {}) {
  /** @type {string[]} */ const errors = [];
  /** @type {string[]} */ const warnings = [];
  const e = input && typeof input === 'object' && !Array.isArray(input) ? /** @type {Record<string, any>} */ (input) : {};
  const add = (m) => errors.push(m);

  if (e.schema !== 'senda-field-evidence/1') add('schema debe ser senda-field-evidence/1');
  if (!nonEmpty(e.testId)) add('testId requerido');
  else if (SYNTHETIC.test(e.testId)) add('testId contiene marcador sintético/placeholder');
  if (!STATUSES.has(e.status)) add(`status inválido: ${e.status}`);
  if (!GEOGRAPHY.has(e.geographyBasis)) add(`geographyBasis inválido: ${e.geographyBasis}`);
  if (!PHYSICAL.has(e.physicalValidation)) add(`physicalValidation inválido: ${e.physicalValidation}`);
  if (!utc(e.startedAt)) add('startedAt debe ser UTC ISO-8601');
  if (!utc(e.endedAt)) add('endedAt debe ser UTC ISO-8601');
  if (utc(e.startedAt) && utc(e.endedAt) && Date.parse(e.endedAt) < Date.parse(e.startedAt)) add('endedAt anterior a startedAt');

  // Procedencia: sin commit exacto no se puede auditar qué binario se probó. `LOCAL` no es un SHA.
  const src = e.source ?? {};
  if (!SHA40.test(String(src.commit ?? ''))) add('source.commit debe ser un SHA-1 de 40 hex');
  if (typeof src.worktreeDirty !== 'boolean') add('source.worktreeDirty debe ser booleano');
  if (src.worktreeDirty === true) warnings.push('worktreeDirty=true: la evidencia no se puede reproducir desde un commit limpio');

  const eps = Array.isArray(e.endpoints) ? e.endpoints : [];
  if (eps.length !== 2) add('endpoints debe tener exactamente 2');
  const countries = new Set();
  for (const [i, ep] of eps.entries()) {
    const p = `endpoints[${i}]`;
    if (!nonEmpty(ep?.name)) add(`${p}.name requerido`);
    if (!COUNTRIES.has(ep?.country)) add(`${p}.country inválido`);
    else countries.add(ep.country);
    if (!nonEmpty(ep?.device)) add(`${p}.device requerido`);
    if (!nonEmpty(ep?.android)) add(`${p}.android requerido`);
    if (!DEVICE_KINDS.has(ep?.deviceKind)) add(`${p}.deviceKind debe ser EMULATED o PHYSICAL`);
    if (!NETWORKS.has(ep?.network)) add(`${p}.network inválido`);
  }
  if (countries.size < 2) add('los dos extremos deben estar en países distintos');
  if (!countries.has('SE') && !countries.has('ES')) warnings.push('el MVP prioriza la pareja SE⇄ES; esta prueba no la cubre');

  const t = e.transport ?? {};
  if (!MODES.has(t.mode)) add(`transport.mode inválido: ${t.mode}`);
  if (!nonEmpty(t.bearer)) add('transport.bearer requerido');
  if (t.encrypted !== true) add('transport.encrypted debe ser true');

  const m = e.message ?? {};
  if (!nonEmpty(m.id)) add('message.id requerido');
  if (!KINDS.has(m.kind)) add(`message.kind inválido: ${m.kind}`);
  if (!num(m.bytes) || m.bytes <= 0) add('message.bytes debe ser > 0');
  if (m.encrypted !== true) add('message.encrypted debe ser true');

  const d = e.delivery ?? {};
  if (!bool(d.delivered)) add('delivery.delivered debe ser booleano');
  if (!bool(d.receiptVerified)) add('delivery.receiptVerified debe ser booleano');
  if (!num(d.rttMs) || d.rttMs < 0) add('delivery.rttMs debe ser >= 0');
  if (d.delivered === true && d.receiptVerified !== true) warnings.push('entregado sin recibo verificado: no se puede afirmar entrega confirmada');

  if (t.mode === 'B_GATEWAY') {
    const g = e.gateway ?? {};
    if (!nonEmpty(g.type)) add('gateway.type requerido en modo B');
    if (g.uplink !== 'INTERNET') add('gateway.uplink debe ser INTERNET en modo B');
    if (g.consent !== true) add('gateway.consent debe ser true en modo B');
  }
  if (t.mode === 'C_MULE' && e.gateway) warnings.push('modo mula con gateway: documenta si hubo red en algún extremo');

  if (e.consent?.both !== true) add('consent.both debe ser true');

  const ev = e.evidence ?? {};
  const photos = Array.isArray(ev.photos) ? ev.photos : [];
  const logs = Array.isArray(ev.logs) ? ev.logs : [];
  if (!nonEmpty(e.tester?.name)) add('tester.name requerido');
  if (!nonEmpty(e.tester?.contact)) add('tester.contact requerido');
  if (!nonEmpty(e.tester?.signature)) add('tester.signature requerido');
  else if (SYNTHETIC.test(e.tester.signature)) add('tester.signature contiene marcador sintético');

  const measured = e.status === 'FIELD_MEASURED';
  if (measured) {
    if (e.geographyBasis !== 'REAL_FIELD') add('FIELD_MEASURED exige geographyBasis=REAL_FIELD');
    if (e.physicalValidation !== 'MEASURED') add('FIELD_MEASURED exige physicalValidation=MEASURED');
    if (d.delivered !== true) add('FIELD_MEASURED exige delivery.delivered=true');
    if (d.receiptVerified !== true) add('FIELD_MEASURED exige delivery.receiptVerified=true');
    if (photos.length < 1) add('FIELD_MEASURED exige al menos una foto');
    if (logs.length < 1) add('FIELD_MEASURED exige al menos un log');
    if (eps.some((ep) => !nonEmpty(ep?.device))) add('FIELD_MEASURED exige modelo de dispositivo en ambos extremos');
    if (eps.some((ep) => ep?.deviceKind !== 'PHYSICAL')) add('FIELD_MEASURED exige deviceKind=PHYSICAL en ambos extremos');
    if (src.worktreeDirty === true) add('FIELD_MEASURED exige source.worktreeDirty=false');
    // P1-5: artefactos con huella y vínculo commit → binario.
    for (const [kind, list] of [['photos', photos], ['logs', logs]]) {
      for (const [i, it] of list.entries()) {
        if (!it || typeof it !== 'object' || !nonEmpty(it.path) || !SHA256.test(String(it.sha256 ?? ''))) {
          add(`FIELD_MEASURED exige evidence.${kind}[${i}] = { path, sha256 } (una ruta suelta no prueba nada)`);
        }
      }
    }
    const b = e.build ?? {};
    if (!SHA256.test(String(b.artifactSha256 ?? ''))) add('FIELD_MEASURED exige build.artifactSha256 (huella del binario probado)');
    if (!nonEmpty(b.artifact)) add('FIELD_MEASURED exige build.artifact (nombre/ruta del binario probado)');
    if (b.commit !== undefined && b.commit !== src.commit) add('build.commit no coincide con source.commit');
  }
  if (e.physicalValidation === 'MEASURED' && !measured) add('physicalValidation=MEASURED exige status=FIELD_MEASURED');
  if (!measured) warnings.push('sin evidencia física certificada: el estado no es FIELD_MEASURED');

  // Verificación material (no declarativa) de los ficheros de evidencia.
  let filesVerified = false;
  if (verifyFiles) {
    const items = [...photos, ...logs].filter((it) => it && typeof it === 'object');
    let okCount = 0;
    for (const it of items) {
      const abs = safeResolve(rootDir, it.path);
      if (!abs) { add(`ruta de evidencia fuera de rootDir o inválida: ${it.path}`); continue; }
      if (!existsSync(abs) || !statSync(abs).isFile()) { add(`fichero de evidencia inexistente: ${it.path}`); continue; }
      if (statSync(abs).size === 0) { add(`fichero de evidencia vacío: ${it.path}`); continue; }
      if (sha256File(abs) !== it.sha256) { add(`SHA-256 no coincide: ${it.path}`); continue; }
      okCount++;
    }
    filesVerified = items.length > 0 && okCount === items.length;
  } else if (measured) {
    warnings.push('ficheros de evidencia NO verificados (verifyFiles=false): no se certifica FIELD_MEASURED');
  }
  let commitVerified = null;
  if (verifyGit && SHA40.test(String(src.commit ?? ''))) {
    try { execFileSync('git', ['cat-file', '-e', `${src.commit}^{commit}`], { cwd: rootDir, stdio: 'ignore' }); commitVerified = true; }
    catch { commitVerified = false; add(`source.commit no existe en el repositorio: ${src.commit}`); }
  }

  const summary = {
    testId: e.testId ?? null,
    status: e.status ?? null,
    geographyBasis: e.geographyBasis ?? null,
    physicalValidation: e.physicalValidation ?? null,
    mode: t.mode ?? null,
    endpoints: eps.map((ep) => `${ep?.country ?? '?'}:${ep?.device ?? '?'}`),
    deviceKinds: eps.map((ep) => ep?.deviceKind ?? null),
    commit: src.commit ?? null,
    worktreeDirty: src.worktreeDirty ?? null,
    delivered: d.delivered === true,
    receiptVerified: d.receiptVerified === true,
    photos: photos.length,
    logs: logs.length,
    filesVerified,
    commitVerified,
    artifactSha256: e.build?.artifactSha256 ?? null,
    fieldMeasured: measured && errors.length === 0 && filesVerified === true && (verifyGit ? commitVerified === true : true),
  };
  return { ok: errors.length === 0, errors, warnings, summary };
}

const isCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const file = process.argv[2];
  if (!file) {
    console.error('Uso: node scripts/validate-field-evidence.mjs <evidencia.json>');
    process.exit(2);
  }
  let input;
  try {
    input = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    console.error(`No se pudo leer/parsear ${file}: ${err?.message ?? err}`);
    process.exit(2);
  }
  const rootIdx = process.argv.indexOf('--root');
  const rootDir = rootIdx > 0 ? resolve(process.argv[rootIdx + 1]) : process.cwd();
  const r = validateFieldEvidence(input, { rootDir, verifyFiles: true, verifyGit: true });
  if (!r.ok) {
    console.error(`INVALID · ${file}`);
    for (const x of r.errors) console.error(`  - ${x}`);
    process.exit(1);
  }
  console.log(`${r.summary.fieldMeasured ? 'FIELD_MEASURED' : r.summary.status} · ${r.summary.testId} · ${r.summary.mode} · ${r.summary.endpoints.join(' ⇄ ')} · fotos=${r.summary.photos} logs=${r.summary.logs}`);
  for (const w of r.warnings) console.log(`  aviso: ${w}`);
}
