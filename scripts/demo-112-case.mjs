#!/usr/bin/env node
// @ts-check
/**
 * Caso de éxito reproducible para el 112 (ejercicio, no alerta real).
 *
 * Reportes ciudadanos simulados → agrupación y contraste con el motor real de hazard-reports →
 * CAP 1.2 Exercise/Restricted → cadena de auditoría SHA-256 → verificación y detección de manipulación.
 *
 * Lo que demuestra: el flujo técnico y la trazabilidad. Lo que NO demuestra: que un 112 esté conectado,
 * que la autoridad haya validado el emisor ni que los reportes sean reales. CAP Actual está bloqueado.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clusterReports, assessIncident, incidentToCap } from '../packages/senda/src/hazard-reports.mjs';
import { createAuditLog, verifyAuditLog } from '../packages/senda/src/interop.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const hex = (u8) => [...new Uint8Array(u8)].map((b) => b.toString(16).padStart(2, '0')).join('');

function gitInfo() {
  try {
    const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
    const worktreeDirty = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).trim().length > 0;
    return { commit, worktreeDirty };
  } catch { return { commit: null, worktreeDirty: null }; }
}

export async function run112Case({ now = Date.now(), writeEvidence = false } = {}) {
  const reports = [
    { kind: 'RIVER_RISING', lat: 39.4650, lon: -0.3750, at: now - 30 * 60_000, deviceId: 'k1', measurement: { rise: { cmPerMin: 0.8, stdErr: 0.10 } } },
    { kind: 'STREET_FLOODED', lat: 39.4652, lon: -0.3752, at: now - 20 * 60_000, deviceId: 'k2', measurement: { rise: { cmPerMin: 1.2, stdErr: 0.15 } } },
    { kind: 'CAR_SWEPT', lat: 39.4651, lon: -0.3749, at: now - 10 * 60_000, deviceId: 'k3', people: { trapped: 1 } },
  ];
  const clusters = clusterReports(reports, { radiusM: 400, windowMin: 60 });
  if (clusters.length !== 1) throw new Error(`se esperaba 1 incidente, hay ${clusters.length}`);
  const cluster = clusters[0];
  const base = assessIncident(cluster);
  const assessed = { ...base, trapped: 1, injured: 0 };
  const cap = incidentToCap(assessed, cluster, { now, sender: 'senda@organismo.example', exercise: true });
  const capSha256 = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(cap)));

  const audit = createAuditLog();
  for (const r of reports) {
    await audit.append({ at: r.at, actor: `citizen:${r.deviceId}`, action: 'REPORT_SIGNED_SCENARIO', data: { kind: r.kind, lat: r.lat, lon: r.lon } });
  }
  await audit.append({ at: now - 5 * 60_000, actor: 'senda:engine', action: 'CLUSTERED', data: { incidentId: cluster.id, family: cluster.family, reports: cluster.reports.length } });
  await audit.append({ at: now - 4 * 60_000, actor: 'senda:engine', action: 'ASSESSED', data: { state: assessed.state, pReal: assessed.pReal, basis: assessed.basis, lifeRisk: assessed.lifeRisk } });
  await audit.append({ at: now - 3 * 60_000, actor: 'operator:exercise', action: 'CAP_EXPORTED', data: { identifier: `SENDA-REP-${assessed.id}-${cluster.firstAt}`, status: 'Exercise', scope: 'Restricted', sha256: capSha256 } });
  await audit.append({ at: now - 2 * 60_000, actor: 'senda:guard', action: 'PUBLIC_WARNING_BLOCKED', data: { canPublicWarn: assessed.canPublicWarn, capActualBlocked: true } });
  const entries = audit.entries();
  const verified = await verifyAuditLog(entries);
  const tampered = structuredClone(entries); tampered[2].data = { ...tampered[2].data, state: 'DELIVERED' };
  const tamperCheck = await verifyAuditLog(tampered);

  const result = {
    schema: 'senda-112-case/1',
    generatedAt: new Date(now).toISOString(),
    status: 'EXERCISE_SIMULATED_NOT_AN_OFFICIAL_ALERT',
    source: { script: 'scripts/demo-112-case.mjs', ...gitInfo() },
    assessment: {
      incidentId: assessed.id, state: assessed.state, pReal: assessed.pReal, basis: assessed.basis,
      reporters: assessed.reporters, reports: assessed.reports, lifeRisk: assessed.lifeRisk,
      trapped: assessed.trapped, injured: assessed.injured, why: assessed.why,
      canPublicWarn: assessed.canPublicWarn, publicAlertAuthorityVerified: assessed.publicAlertAuthorityVerified,
    },
    cluster: { id: cluster.id, family: cluster.family, center: cluster.center, firstAt: cluster.firstAt, lastAt: cluster.lastAt, kinds: cluster.reports.map((r) => r.kind) },
    cap: { xml: cap, sha256: capSha256, status: 'Exercise', scope: 'Restricted', actualBlocked: true },
    audit: { entries, ok: verified.ok === true, tamperedRejected: tamperCheck.ok === false, tamperedBrokenAt: tamperCheck.brokenAt ?? null },
    kpis: { reports: assessed.reports, reporters: assessed.reporters, state: assessed.state, pReal: assessed.pReal, capBytes: cap.length, auditEntries: entries.length },
    limitations: [
      'Es un ejercicio simulado; no hay reportes reales ni organismo conectado.',
      'CAP Actual está bloqueado; solo Exercise/Restricted. La difusión pública la decide y firma el organismo.',
      'La probabilidad del modelo usa razones de verosimilitud sin calibrar; no es una probabilidad de campo.',
      'No hay certificación ENS, ENS/ENI, Common Criteria ni revisión independiente.',
      'La integración operativa con el 112 requiere convenio, adaptador autenticado y pruebas conjuntas.',
    ],
  };
  if (writeEvidence) {
    const day = new Date(now).toISOString().slice(0, 10);
    const dir = join(ROOT, 'evidence', '112', day);
    mkdirSync(dir, { recursive: true });
    const stamp = new Date(now).toISOString().replace(/[:.]/g, '-');
    const file = join(dir, `case-${stamp}.json`);
    writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
    const pubDir = join(ROOT, 'investor-next', 'public', 'senda', 'data');
    mkdirSync(pubDir, { recursive: true });
    writeFileSync(join(pubDir, '112-case.json'), `${JSON.stringify(result, null, 2)}\n`);
    result.evidenceFile = relative(ROOT, file);
  }
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = await run112Case({ writeEvidence: true });
  console.log('SENDA · caso 112 (ejercicio)');
  console.log(`incidente ${r.assessment.incidentId} · estado ${r.assessment.state} · p=${r.assessment.pReal} · ${r.assessment.reports} reportes/${r.assessment.reporters} seudónimos`);
  console.log(`CAP ${r.cap.status}/${r.cap.scope} · ${r.cap.xml.length} B · SHA-256 ${r.cap.sha256.slice(0, 16)}… · Actual bloqueado`);
  console.log(`auditoría ${r.audit.ok ? 'verificada' : 'ROTA'} (${r.audit.entries.length} entradas) · manipulación ${r.audit.tamperedRejected ? 'rechazada' : 'ACEPTADA'}`);
  console.log(`evidencia: ${r.evidenceFile}`);
}
