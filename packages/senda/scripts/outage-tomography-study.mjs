// Estudio declarado (basis SIMULATION): 8 tramos, prior real de caída 15 %, 30 mensajes por ventana con
// rutas de 1-3 tramos, ruido de pérdida 5 %. Topología y tasas INVENTADAS para probar; no son de campo.
import { writeFileSync } from 'node:fs';
import { inferOutage, STATUS } from '../src/outage-tomography.mjs';
let r0 = 17; const rand = () => { r0 = (r0 * 1103515245 + 12345) % 2 ** 31; return r0 / 2 ** 31; };
const SC = { trials: 1000, segments: 8, pDownTrue: 0.15, msgs: 30, maxPath: 3, lossNoiseTrue: 0.05, assumed: { priorDown: 0.1, lossNoise: 0.05, downThreshold: 0.9 }, label: 'ESCENARIO_DECLARADO_SIN_FUENTE_DE_CAMPO' };
function run(assumed, seed) {
r0 = seed;
const m = { trueDown: 0, bayesTP: 0, bayesFP: 0, naiveTP: 0, naiveFP: 0, falseUp: 0, ambiguous: 0, provenUp: 0, trueUp: 0 };
for (let t = 0; t < SC.trials; t++) {
  const segs = Array.from({ length: SC.segments }, (_, i) => `t${i}`);
  const down = new Set(segs.filter(() => rand() < SC.pDownTrue));
  m.trueDown += down.size; m.trueUp += SC.segments - down.size;
  const obs = [];
  for (let k = 0; k < SC.msgs; k++) {
    const path = [...new Set(Array.from({ length: 1 + Math.floor(rand() * SC.maxPath) }, () => segs[Math.floor(rand() * SC.segments)]))];
    const ok = !path.some((s) => down.has(s)) && rand() > SC.lossNoiseTrue;
    obs.push({ path, outcome: ok ? 'DELIVERED' : 'LOST', atMs: 1000 + k });
  }
  const r = inferOutage({ segments: segs, observations: obs, window: { fromMs: 0, toMs: 1e9 }, ...assumed });
  for (const s of r.segments) {
    if (s.status === STATUS.PROVEN_UP) { m.provenUp++; if (down.has(s.segment)) m.falseUp++; }
    if (s.status === STATUS.LIKELY_DOWN) down.has(s.segment) ? m.bayesTP++ : m.bayesFP++;
    if (s.status === STATUS.AMBIGUOUS_GROUP) m.ambiguous++;
  }
  for (const s of segs) {
    const mine = obs.filter((o) => o.path.includes(s));
    if (mine.length && mine.filter((o) => o.outcome === 'LOST').length / mine.length > 0.5) down.has(s) ? m.naiveTP++ : m.naiveFP++;
  }
}
return { assumed, metrics: m,
  bayes: { precision: +(m.bayesTP / (m.bayesTP + m.bayesFP)).toFixed(3), recall: +(m.bayesTP / m.trueDown).toFixed(3) },
  naiveMajority: { precision: +(m.naiveTP / (m.naiveTP + m.naiveFP)).toFixed(3), recall: +(m.naiveTP / m.trueDown).toFixed(3) },
  falseUpRate: m.falseUp / m.provenUp, provenUpCoverageOfTrulyUp: +(m.provenUp / m.trueUp).toFixed(3) };
}
const runs = {
  calibrated: run(SC.assumed, 17),
  lossNoiseUnderestimated: run({ ...SC.assumed, lossNoise: 0.01 }, 17),   // cree que la red pierde menos de lo que pierde
  lossNoiseOverestimated: run({ ...SC.assumed, lossNoise: 0.2 }, 17),
  priorTooHigh: run({ ...SC.assumed, priorDown: 0.4 }, 17),
};
const out = { basis: 'SIMULATION', scenario: SC, runs };
writeFileSync(new URL('../../../evidence/senda/outage-tomography-study.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
for (const [k, v] of Object.entries(runs)) console.log(k.padEnd(26), 'bayes P/R', v.bayes.precision, v.bayes.recall, '| ingenuo P/R', v.naiveMajority.precision, v.naiveMajority.recall, '| falso operativo', v.falseUpRate);
