// Estudio declarado (basis SIMULATION): vías reales PEORES que lo declarado (p0 optimista).
// ¿Cumple el sistema lo que promete? Sin aprender ni auditar, con solo auditor, con acuses + auditor.
import { writeFileSync } from 'node:fs';
import { createAssuranceLoop, EVIDENCE } from '../src/assurance-loop.mjs';
const SC = { declared: { sat: 0.9, lora: 0.8, 'sonido-salto': 0.7 }, trueP: { sat: 0.4, lora: 0.35, 'sonido-salto': 0.3 }, k: 2, target: 0.95, messages: 400, seeds: 40, label: 'ESCENARIO_DECLARADO_SIN_FUENTE_DE_CAMPO' };
const paths = [{ id: 'sat', p0: 0.9, latencyMs: 600000 }, { id: 'lora', p0: 0.8, latencyMs: 120000 }, { id: 'sonido-salto', p0: 0.7, latencyMs: 60000 }];
function run(learn, audit, seed) {
  let r0 = seed; const rand = () => { r0 = (r0 * 1103515245 + 12345) % 2 ** 31; return r0 / 2 ** 31; };
  const loop = createAssuranceLoop({ paths, priorStrength: 4, k: SC.k, deadlineMs: 3600000, target: SC.target, failureModel: 'INDEPENDENT_SHARDS', auditEvery: audit ? 40 : 1e9 });
  let kept = 0, prom = 0, shards = 0, n = 0;
  for (let m = 0; m < SC.messages; m++) {
    const pl = loop.plan(); if (!pl.feasible) continue;
    loop.promise(`m${m}`, pl.probability); prom += pl.probability;
    let got = 0;
    for (const c of pl.counts) for (let j = 0; j < c.count; j++) { const ok = rand() < SC.trueP[c.id]; got += ok; shards++; if (learn) loop.observe(c.id, ok ? EVIDENCE.AUTHENTICATED_ACK : EVIDENCE.GAP_LOSS); }
    loop.resolve(`m${m}`, got >= SC.k); kept += got >= SC.k; n++;
  }
  return { kept: kept / n, promised: prom / n, shardsPerMsg: shards / n };
}
const variants = { static: [false, false], auditorOnly: [false, true], acksPlusAuditor: [true, true] };
const res = {};
for (const [name, [l, a]] of Object.entries(variants)) {
  const rs = Array.from({ length: SC.seeds }, (_, i) => run(l, a, i + 1));
  const mean = (f) => +(rs.reduce((x, r) => x + f(r), 0) / rs.length).toFixed(3);
  res[name] = { promisedMean: mean((r) => r.promised), keptMean: mean((r) => r.kept), gap: mean((r) => r.promised - r.kept), shardsPerMessage: mean((r) => r.shardsPerMsg) };
}
writeFileSync(new URL('../../../evidence/senda/assurance-loop-study.json', import.meta.url), JSON.stringify({ basis: 'SIMULATION', scenario: SC, results: res }, null, 2) + '\n');
console.log(res);
