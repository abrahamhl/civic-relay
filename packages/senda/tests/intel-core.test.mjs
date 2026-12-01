import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStatement, upsertStatements, verificationGate, achEvaluate, redTeamGate, createScopeGuard } from '../src/intel-core.mjs';
import { CISA_TABLE, ssvcDecide, exploitationFrom } from '../src/ssvc.mjs';

const at = '2026-12-01T06:00:00Z';
const st = (adapter, origin, rel, cred, extra = {}) => makeStatement({ entityId: 'inc_A7_km12', property: 'cause', value: 'accident', source: { adapter, uri: `https://${origin}/x`, canonicalOrigin: origin, retrievedAt: at, ...extra }, admiralty: { sourceReliability: rel, infoCredibility: cred } });

test('declaración: id determinista e idempotencia', async () => {
  const a = await st('dgt', 'nap.dgt.es', 'A', '2'), b = await st('dgt', 'nap.dgt.es', 'A', '2');
  assert.equal(a.statementId, b.statementId);
  const m = upsertStatements(new Map(), [a, b], 1); assert.equal(m.size, 1);
  await assert.rejects(() => makeStatement({ entityId: 'x', property: 'p', value: 1, source: { adapter: 'm', retrievedAt: at }, admiralty: { sourceReliability: 'Z', infoCredibility: '1' } }), /Almirantazgo/);
});

test('gate: dos orígenes independientes corroboran; el mismo origen repetido es cámara de eco', async () => {
  const dgt = await st('dgt', 'nap.dgt.es', 'A', '2'), tt = await st('tomtom', 'api.tomtom.com', 'B', '2');
  assert.equal(verificationGate([dgt, tt]).status, 'CORROBORATED');
  const copy1 = await st('blogA', 'nap.dgt.es', 'C', '3'), copy2 = await st('blogB', 'nap.dgt.es', 'C', '3');
  const g = verificationGate([copy1, copy2]); assert.notEqual(g.status, 'CORROBORATED'); assert.match(g.why, /cámara de eco/);
  const dep = verificationGate([dgt, tt], { dependsOn: (a, b) => (a === 'api.tomtom.com' && b === 'nap.dgt.es') || (b === 'api.tomtom.com' && a === 'nap.dgt.es') });
  assert.equal(dep.independentSources, 1, 'si TomTom copia a la DGT no es independiente');
});

test('gate: artefacto primario con hash de fuente A/B verifica', async () => {
  const p = await st('captura', 'camara-dgt-768', 'A', '1', { artifactSha256: 'e8703ff5' });
  assert.equal(verificationGate([p]).status, 'VERIFIED_PRIMARY');
});

test('ACH: gana la de menos inconsistencias; sensibilidad y filas no diagnósticas', () => {
  const r = achEvaluate({ hypotheses: [{ id: 'H1', label: 'obras' }, { id: 'H2', label: 'accidente' }, { id: 'H3', label: 'error del feed' }],
    rows: [{ statementId: 's1', diagnosticity: 'HIGH', ratings: { H1: 'I', H2: 'C', H3: 'I' } }, { statementId: 's2', diagnosticity: 'LOW', ratings: { H1: 'C', H2: 'C', H3: 'C' } }, { statementId: 's3', diagnosticity: 'MEDIUM', ratings: { H1: 'C', H2: 'I', H3: 'I' } }] });
  assert.equal(r.leader, 'H2'); assert.deepEqual(r.nonDiagnostic, ['s2']); assert.ok(r.sensitiveTo.includes('s1'));
  assert.throws(() => achEvaluate({ hypotheses: [{ id: 'H1' }], rows: [] }), /2 hipótesis/);
});

test('red team: prioriza lo más débil y dice qué falta', async () => {
  const one = await st('reporte', 'usuario-senda', 'C', '4'), dgt = await st('dgt', 'nap.dgt.es', 'A', '2'), tt = await st('tomtom', 'api.tomtom.com', 'B', '2');
  const out = redTeamGate([{ id: 'c1', text: 'hay hielo', gate: verificationGate([one]), stmts: [one] }, { id: 'c2', text: 'accidente', gate: verificationGate([dgt, tt]), stmts: [dgt, tt] }], { n: 1 });
  assert.equal(out[0].id, 'c1'); assert.ok(out[0].gaps.length >= 2);
});

test('scope guard: pasivo por defecto; activo solo en lista blanca', () => {
  const g = createScopeGuard({ domains: ['senda.lab'], cidrs: ['192.168.1.0/24'], passiveOnly: false });
  assert.equal(g.check('https://api.senda.lab/x', { active: true }).ok, true);
  assert.equal(g.check('evilsenda.lab', { active: true }).code, 'SCOPE_VIOLATION');
  assert.equal(g.check('192.168.1.40', { active: true }).ok, true);
  assert.equal(g.check('192.168.2.40', { active: true }).code, 'SCOPE_VIOLATION');
  assert.equal(createScopeGuard().check('senda.lab', { active: true }).code, 'ACTIVE_DISABLED');
});

test('SSVC: la tabla incrustada es la oficial (36 filas, fila a fila) y decide sin rellenar huecos', () => {
  const csv = readFileSync(new URL('../data/ssvc/cisa_coordinator_2_0_3.csv', import.meta.url), 'utf8').trim().split('\n').slice(1).map((l) => l.split(',').slice(1));
  assert.equal(csv.length, 36); assert.deepEqual(CISA_TABLE.map((r) => [...r]), csv);
  assert.equal(ssvcDecide({ exploitation: 'active', automatable: 'yes', technicalImpact: 'total', missionWellbeing: 'high' }).decision, 'act');
  assert.equal(ssvcDecide({ exploitation: 'none', automatable: 'no', technicalImpact: 'total', missionWellbeing: 'high' }).decision, 'track*');
  assert.equal(ssvcDecide({ exploitation: 'none' }).decision, 'SIN_DECIDIR');
  assert.deepEqual(exploitationFrom({ cve: 'CVE-1', kevCves: new Set(['CVE-1']) }), { value: 'active', basis: 'CISA_KEV' });
  assert.equal(exploitationFrom({ cve: 'CVE-2', kevCves: new Set() }).basis, 'NO_ESTA_EN_KEV');
});
