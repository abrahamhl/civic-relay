#!/usr/bin/env node
// @ts-check
/**
 * Validador de evidencia física SENDA (Suecia ⇄ Países Bajos y similares).
 *
 * Regla: un JSON solo NO certifica una prueba física. `FIELD_MEASURED` exige dispositivos reales,
 * países distintos, consentimiento explícito, entrega con recibo, fotos y logs. Sin eso, el estado
 * máximo es PENDING y el validador lo dice en voz alta.
 *
 * Uso: node scripts/validate-field-evidence.mjs evidence/field/2026-11-29/SE-NL-01.json
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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

const nonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;
const utc = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(v);
const bool = (v) => v === true || v === false;
const num = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * @param {unknown} input
 * @returns {{ok:boolean, errors:string[], warnings:string[], summary:Record<string, unknown>}}
 */
export function validateFieldEvidence(input) {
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
  }
  if (e.physicalValidation === 'MEASURED' && !measured) add('physicalValidation=MEASURED exige status=FIELD_MEASURED');
  if (!measured) warnings.push('sin evidencia física certificada: el estado no es FIELD_MEASURED');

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
    fieldMeasured: measured && errors.length === 0,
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
  const r = validateFieldEvidence(input);
  if (!r.ok) {
    console.error(`INVALID · ${file}`);
    for (const x of r.errors) console.error(`  - ${x}`);
    process.exit(1);
  }
  console.log(`${r.summary.fieldMeasured ? 'FIELD_MEASURED' : r.summary.status} · ${r.summary.testId} · ${r.summary.mode} · ${r.summary.endpoints.join(' ⇄ ')} · fotos=${r.summary.photos} logs=${r.summary.logs}`);
  for (const w of r.warnings) console.log(`  aviso: ${w}`);
}
