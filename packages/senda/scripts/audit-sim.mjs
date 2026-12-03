#!/usr/bin/env node
// Genera docs/audit/SIMULATION_RESULTS.json con SEED = 20261203. SIMULACIÓN DECLARADA (CLAUDE.md §1).
import { writeFileSync, mkdirSync } from 'node:fs';
import { linkRs, epidemic } from '../tests/_dtn-sim.mjs';

const BURST = { pGB: 0.0625, pBG: 0.25 }; // escenario: pérdida media 20 %, ráfaga media 4 (sin fuente de campo)
const t0 = Date.now();
const link = await linkRs({ k: 8, m: 4, losses: [0.10, 0.20, 0.33], trials: 200000, realTrials: 300, burst: BURST });
const base = { nodes: 30, rounds: 40, q: 0.5, roundSec: 600 };
const RUNS = 20; // repeticiones por escenario, semillas SEED + i
const q = (xs, f) => { const v = xs.filter((x) => x != null).sort((a, b) => a - b); if (v.length < xs.length) return null; return v[Math.min(v.length - 1, Math.floor(f * v.length))]; };
async function many(name, params) {
  const runs = [];
  for (let i = 0; i < RUNS; i++) runs.push(await epidemic({ ...params, seed: 20261203 + i }));
  const pick = (k) => runs.map((x) => x[k]);
  return { name, params, runs: RUNS,
    roundAllReal: { p50: q(pick('roundAllReal'), 0.5), p90: q(pick('roundAllReal'), 0.9), max: q(pick('roundAllReal'), 1), neverCount: pick('roundAllReal').filter((x) => x == null).length },
    roundHalfReal: { p50: q(pick('roundHalfReal'), 0.5), max: q(pick('roundHalfReal'), 1) },
    roundAllCrl: params.partition ? { p50: q(pick('roundAllCrl'), 0.5), max: q(pick('roundAllCrl'), 1), neverCount: pick('roundAllCrl').filter((x) => x == null).length } : null,
    roundNoFakeActive: params.partition ? { p50: q(pick('roundNoFakeActive'), 0.5), max: q(pick('roundNoFakeActive'), 1) } : null,
    maxFakeActive: params.partition ? Math.max(...pick('maxFakeActive')) : null,
    lossObserved: pick('lostTransfers').reduce((a, b) => a + b, 0) / pick('transfers').reduce((a, b) => a + b, 0),
    example: (({ series, ...x }) => ({ ...x, seriesEvery5: series.filter((s) => s.round % 5 === 0) }))(runs[0]) };
}
const net = [];
for (const p of [0.10, 0.20, 0.33]) net.push(await many(`uniforme ${Math.round(p * 100)} %`, { ...base, p }));
net.push(await many('ráfagas GE (media 20 %)', { ...base, burst: BURST }));
net.push(await many('partición + clave robada + CRL (p = 20 %)', { ...base, rounds: 60, p: 0.20, partition: { from: 0, to: 30, injectFakeAt: 5, compromiseRound: 4, crlAt: 10 } }));
const report = {
  basis: 'SIMULATION', seed: 20261203, generatedBy: 'packages/senda/scripts/audit-sim.mjs', runtimeMs: Date.now() - t0,
  scenarioParams: { burst: BURST, network: base, note: 'q, roundSec, BURST y la topología (contactos aleatorios por pares) son parámetros de escenario, no medidas.' },
  linkRs: link, network: net,
};
mkdirSync(new URL('../../../docs/audit/', import.meta.url), { recursive: true });
writeFileSync(new URL('../../../docs/audit/SIMULATION_RESULTS.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
for (const row of link.rows) console.log(row.channel, row.p ?? row.meanLoss, 'MC', row.monteCarlo.toFixed(4), 'analítica', (row.analytic ?? row.uniformSameMeanAnalytic).toFixed(4), 'nodos reales', row.realNodes.toFixed(3));
for (const x of net) console.log(x.name, JSON.stringify({ all: x.roundAllReal, half: x.roundHalfReal, crl: x.roundAllCrl, noFake: x.roundNoFakeActive, maxFake: x.maxFakeActive, loss: +x.lossObserved.toFixed(3) }));
console.log('ms', report.runtimeMs);
