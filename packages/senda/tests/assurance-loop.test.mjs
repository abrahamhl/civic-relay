// Bucle cerrado + auditor de promesas. El mundo simulado (probabilidades reales de cada vía) es un
// ESCENARIO declarado para probar el mecanismo; no son medidas de campo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAssuranceLoop, EVIDENCE, CREDIBILITY_LADDER } from '../src/assurance-loop.mjs';
import { probabilityFor } from '../src/deadline-redundancy.mjs';

const PATHS = [
  { id: 'sat', p0: 0.9, latencyMs: 600_000 },
  { id: 'lora', p0: 0.8, latencyMs: 120_000 },
  { id: 'sonido-salto', p0: 0.7, latencyMs: 60_000 },
];
const cfg = { paths: PATHS, priorStrength: 4, k: 2, deadlineMs: 3_600_000, target: 0.95, failureModel: 'INDEPENDENT_SHARDS', auditEvery: 40 };

test('exige parámetros; «sin acuse todavía» no cuenta como fallo', () => {
  assert.throws(() => createAssuranceLoop({ ...cfg, auditEvery: undefined }), /auditEvery/);
  const loop = createAssuranceLoop(cfg);
  assert.equal(loop.observe('sat', 'NO_ACK_YET').reason, 'EVIDENCE_NOT_ACCEPTED');
  assert.equal(loop.observe('nope', EVIDENCE.AUTHENTICATED_ACK).reason, 'UNKNOWN_PATH');
  assert.equal(loop.beliefs()[0].observations, 0);
});

test('planifica con el cuantil inferior: la promesa nunca usa la media optimista', () => {
  const loop = createAssuranceLoop(cfg);
  const pl = loop.plan();
  assert.equal(pl.plannedWith, 'LOWER_CREDIBLE_QUANTILE');
  for (const b of pl.beliefs) assert.ok(b.lower < b.mean);
  // la probabilidad del plan calculada con las MEDIAS es mayor que la prometida
  const withMeans = probabilityFor({ paths: pl.beliefs.map((b) => ({ id: b.id, successProbability: b.mean, latencyMs: b.latencyMs })), counts: pl.counts.map((c) => c.count), k: 2, deadlineMs: cfg.deadlineMs });
  assert.ok(withMeans > pl.probability);
});

test('los acuses corrigen una vía que es peor de lo declarado', () => {
  const loop = createAssuranceLoop(cfg);
  const before = loop.beliefs().find((b) => b.id === 'sat').mean;
  for (let i = 0; i < 30; i++) loop.observe('sat', i % 2 ? EVIDENCE.AUTHENTICATED_ACK : EVIDENCE.GAP_LOSS);
  const after = loop.beliefs().find((b) => b.id === 'sat').mean;
  assert.ok(after < before && Math.abs(after - (0.9 * 4 + 15) / 34) < 1e-12);
});

/** Mundo simulado: las vías reales son PEORES que lo declarado (p0 optimista). */
function runWorld({ learn, audit, seed, n = 400 }) {
  const TRUE = { sat: 0.4, lora: 0.35, 'sonido-salto': 0.3 };
  let r0 = seed; const rand = () => { r0 = (r0 * 1103515245 + 12345) % 2 ** 31; return r0 / 2 ** 31; };
  const loop = createAssuranceLoop({ ...cfg, auditEvery: audit ? 40 : 1e9 });
  let kept = 0, promisedSum = 0, resolved = 0;
  for (let m = 0; m < n; m++) {
    const pl = loop.plan();
    if (!pl.feasible) continue;
    loop.promise(`m${m}`, pl.probability);
    promisedSum += pl.probability;
    let got = 0;
    for (const c of pl.counts) for (let j = 0; j < c.count; j++) {
      const ok = rand() < TRUE[c.id];
      if (ok) got++;
      if (learn) loop.observe(c.id, ok ? EVIDENCE.AUTHENTICATED_ACK : EVIDENCE.GAP_LOSS);
    }
    const delivered = got >= cfg.k;
    loop.resolve(`m${m}`, delivered);
    kept += delivered ? 1 : 0; resolved++;
  }
  return { keptRate: kept / resolved, promisedMean: promisedSum / resolved, credibility: loop.credibility, log: loop.auditLog };
}

test('contraprueba: sin aprender ni auditar, promete ~95 % y cumple mucho menos (falsa seguridad)', () => {
  const r = runWorld({ learn: false, audit: false, seed: 3 });
  assert.ok(r.promisedMean >= 0.95);
  assert.ok(r.keptRate < r.promisedMean - 0.1, `cumple ${r.keptRate.toFixed(3)} prometiendo ${r.promisedMean.toFixed(3)}`);
});

test('con aprendizaje por acuses + auditor, lo cumplido alcanza lo prometido (40 semillas)', () => {
  let ok = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const r = runWorld({ learn: true, audit: true, seed });
    // tolerancia binomial: con ~400 mensajes, 2 errores típicos ≈ 0,022 alrededor de 0,95
    if (r.keptRate >= r.promisedMean - 0.03) ok++;
  }
  assert.ok(ok >= 36, `${ok}/40 semillas cumplen lo prometido`);
});

test('el auditor sube la credibilidad cuando detecta infracobertura y lo deja escrito', () => {
  // aprendizaje desactivado: solo el auditor puede reaccionar
  const r = runWorld({ learn: false, audit: true, seed: 5 });
  assert.ok(r.log.some((e) => e.report.verdict === 'INFRACOBERTURA'));
  assert.ok(r.log.some((e) => e.action.startsWith('MORE_CONSERVATIVE')));
  assert.ok(CREDIBILITY_LADDER.indexOf(r.credibility) > 1);
});
