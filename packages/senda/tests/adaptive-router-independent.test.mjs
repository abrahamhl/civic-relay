import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FAILURE_DOMAINS,
  correlatedDomainDeliveryProbability,
  planAdaptiveMultiNetwork,
} from '../src/adaptive-router.mjs';

const NOW = 1_764_750_000_000;
const liveEvidence = {
  kind: 'LIVE_PROBE', observedAt: NOW - 30_000, probeVerified: true,
  verification: { peerIdentityVerified: true, linkConnected: true },
};

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Solucionador INDEPENDIENTE del módulo: enumera estados de dominio y resultados de fragmentos.
 * No usa convolución ni `correlatedDomainDeliveryProbability`.
 */
function bruteForceProbability(allocations, domainAvailability, k, model = 'INDEPENDENT_SHARDS') {
  const domains = [...new Set(allocations.filter((a) => a.shards > 0).map((a) => a.domain))];
  let total = 0;
  for (let mask = 0; mask < (1 << domains.length); mask++) {
    let pState = 1;
    const up = new Set();
    for (let d = 0; d < domains.length; d++) {
      const isUp = ((mask >> d) & 1) === 1;
      pState *= isUp ? domainAvailability[domains[d]] : (1 - domainAvailability[domains[d]]);
      if (isUp) up.add(domains[d]);
    }
    if (pState === 0) continue;
    const units = [];
    for (const a of allocations) {
      if (!up.has(a.domain) || a.shards <= 0) continue;
      if (model === 'INDEPENDENT_SHARDS') for (let s = 0; s < a.shards; s++) units.push({ p: a.pGivenDomainUp, shards: 1 });
      else units.push({ p: a.pGivenDomainUp, shards: a.shards });
    }
    if (units.length > 16) throw new Error('caso demasiado grande para fuerza bruta');
    for (let m = 0; m < (1 << units.length); m++) {
      let p = pState, successes = 0;
      for (let i = 0; i < units.length; i++) {
        const ok = ((m >> i) & 1) === 1;
        p *= ok ? units[i].p : (1 - units[i].p);
        if (ok) successes += units[i].shards;
      }
      if (successes >= k) total += p;
    }
  }
  return total;
}

test('ADAPT-01 [oráculo independiente]: convolución coincide con enumeración exhaustiva de dominios y fragmentos', () => {
  const r = rng(152152);
  const domains = [FAILURE_DOMAINS.TERRESTRIAL_CELL, FAILURE_DOMAINS.SUBGHZ_LORA, FAILURE_DOMAINS.SATELLITE_SKYVIEW];
  for (let t = 0; t < 40; t++) {
    const q = Object.fromEntries(domains.map((d) => [d, 0.25 + r() * 0.7]));
    const allocations = [];
    let totalShards = 0;
    for (const domain of domains) {
      if (r() < 0.25) continue;
      const shards = 1 + Math.floor(r() * 2);
      totalShards += shards;
      allocations.push({ bearerId: `${domain}-${t}`, domain, shards, pGivenDomainUp: 0.2 + r() * 0.7 });
    }
    if (totalShards === 0) continue;
    const k = 1 + Math.floor(r() * Math.min(4, totalShards));
    for (const model of ['INDEPENDENT_SHARDS', 'CORRELATED_PATH_OUTAGE']) {
      const fast = correlatedDomainDeliveryProbability(allocations, q, k, { withinDomainModel: model });
      const brute = bruteForceProbability(allocations, q, k, model);
      assert.ok(Math.abs(fast.probability - brute) < 1e-12, `${model} t=${t}: ${fast.probability} vs ${brute}`);
    }
  }
});

test('ADAPT-01 [control negativo]: con un solo dominio, P(≥k) nunca supera la disponibilidad del dominio', () => {
  const q = 0.37;
  const out = correlatedDomainDeliveryProbability([
    { bearerId: 'A', domain: FAILURE_DOMAINS.TERRESTRIAL_CELL, shards: 4, pGivenDomainUp: 0.99 },
    { bearerId: 'B', domain: FAILURE_DOMAINS.TERRESTRIAL_CELL, shards: 4, pGivenDomainUp: 0.99 },
  ], { [FAILURE_DOMAINS.TERRESTRIAL_CELL]: q }, 1);
  assert.ok(out.probability <= q + 1e-12);
  assert.ok(out.independentNaiveProbability > out.probability);
  assert.ok(out.correlationOptimismGap > 0);
});

test('ADAPT-01 [óptimo independiente]: el planificador no queda por debajo del mejor reparto por fuerza bruta en instancias pequeñas', () => {
  const r = rng(9090);
  const domains = [FAILURE_DOMAINS.TERRESTRIAL_CELL, FAILURE_DOMAINS.SUBGHZ_LORA];
  for (let t = 0; t < 12; t++) {
    const q = { [domains[0]]: 0.4 + r() * 0.4, [domains[1]]: 0.5 + r() * 0.4 };
    const candidates = [
      { id: 'CELL', domain: domains[0], latencyMs: 1000, energyJ: 1, costEUR: 0, maxShards: 3, evidence: liveEvidence, declaredP: 0.6 + r() * 0.35 },
      { id: 'SMS', domain: domains[0], latencyMs: 2000, energyJ: 1.2, costEUR: 0.1, maxShards: 3, evidence: liveEvidence, declaredP: 0.6 + r() * 0.35 },
      { id: 'LORA', domain: domains[1], latencyMs: 3000, energyJ: 1.5, costEUR: 0, maxShards: 4, evidence: liveEvidence, declaredP: 0.6 + r() * 0.35 },
    ];
    const k = 2, maxTotalShards = 6, energyBudget = 9, maxCostEUR = 1;
    let best = -1;
    for (let a = 0; a <= Math.min(3, maxTotalShards); a++) {
      for (let b = 0; b <= Math.min(3, maxTotalShards - a); b++) {
        for (let c = 0; c <= Math.min(4, maxTotalShards - a - b); c++) {
          const n = a + b + c;
          if (n < k) continue;
          const e = a * 1 + b * 1.2 + c * 1.5;
          const cost = b * 0.1;
          if (e > energyBudget + 1e-9 || cost > maxCostEUR + 1e-9) continue;
          const allocs = [];
          if (a) allocs.push({ bearerId: 'CELL', domain: domains[0], shards: a, pGivenDomainUp: candidates[0].declaredP });
          if (b) allocs.push({ bearerId: 'SMS', domain: domains[0], shards: b, pGivenDomainUp: candidates[1].declaredP });
          if (c) allocs.push({ bearerId: 'LORA', domain: domains[1], shards: c, pGivenDomainUp: candidates[2].declaredP });
          const p = bruteForceProbability(allocs, q, k, 'INDEPENDENT_SHARDS');
          if (p > best) best = p;
        }
      }
    }
    const plan = planAdaptiveMultiNetwork({
      candidates, domainAvailability: q, k, targetProbability: 0.01, deadlineMs: 60_000,
      maxTotalShards, remainingBatteryJ: energyBudget + 2, reserveBatteryJ: 2, maxCostEUR,
      requireVerifiedEvidence: true, stopAtTarget: false, now: NOW,
    });
    assert.ok(plan.feasible, `t=${t} plan no factible: ${plan.reason}`);
    assert.ok(plan.pCorrelated + 1e-5 >= best, `t=${t}: plan ${plan.pCorrelated} < óptimo bruto ${best}`);
    assert.ok(plan.totals.energyJ <= energyBudget + 1e-9);
    assert.ok(plan.totals.costEUR <= maxCostEUR + 1e-9);
  }
});
