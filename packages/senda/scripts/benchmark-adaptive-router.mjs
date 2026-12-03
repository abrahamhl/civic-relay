#!/usr/bin/env node
/**
 * Experimento comparativo reproducible (SIMULACIÓN declarada, semilla fija 20261203):
 * Contrasta el enrutador adaptativo con dominios de fallo correlacionados (`adaptive-router.mjs`)
 * frente a un baseline ingenuo que asume independencia entre portadores (como `bearers.mjs` / DP sin dominios)
 * y valida contra Monte Carlo (20 000 ensayos por escenario).
 *
 * Incluye un resultado negativo explícito (Escenario 4: dominios independientes q_d = 1.0), donde la
 * ganancia sobre el baseline es 0.0000, confirmando la frontera de validez del modelo.
 */
import {
  FAILURE_DOMAINS,
  correlatedDomainDeliveryProbability,
  planAdaptiveMultiNetwork,
} from '../src/adaptive-router.mjs';

const SEED = 20261203;
const TRIALS = 20_000;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Monte Carlo independiente bajo el modelo generativo jerárquico (dominio → portador). */
function monteCarloCorrelated(allocations, domainAvailability, k, trials, seed) {
  const rng = mulberry32(seed);
  const domains = [...new Set(allocations.map((a) => a.domain))];
  let ok = 0;
  for (let t = 0; t < trials; t++) {
    const up = new Map();
    for (const d of domains) up.set(d, rng() < domainAvailability[d]);
    let got = 0;
    for (const a of allocations) {
      if (!up.get(a.domain)) continue;
      for (let s = 0; s < a.shards; s++) {
        if (rng() < a.pUsed) got++;
      }
    }
    if (got >= k) ok++;
  }
  return ok / trials;
}

const SCENARIOS = [
  {
    id: 'S1_TERRESTRIAL_BLACKOUT',
    name: 'Apagón terrestre (torres 4G/SMS comparten fallo q=0.55; LoRa y Satélite independientes)',
    k: 3,
    maxTotalShards: 8,
    targetProbability: 0.92,
    deadlineMs: 120_000,
    remainingBatteryJ: 50,
    reserveBatteryJ: 10,
    maxCostEUR: 2.0,
    domainAvailability: {
      [FAILURE_DOMAINS.TERRESTRIAL_CELL]: 0.55,
      [FAILURE_DOMAINS.SUBGHZ_LORA]: 0.90,
      [FAILURE_DOMAINS.SATELLITE_SKYVIEW]: 0.85,
      [FAILURE_DOMAINS.PROXIMITY_SHORT_RANGE]: 0.80,
    },
    candidates: [
      { id: 'CELL_DATA', domain: FAILURE_DOMAINS.TERRESTRIAL_CELL, declaredP: 0.92, latencyMs: 2_000, energyJ: 1.0, costEUR: 0, maxShards: 6, encryptionAllowed: true },
      { id: 'SMS', domain: FAILURE_DOMAINS.TERRESTRIAL_CELL, declaredP: 0.88, latencyMs: 15_000, energyJ: 1.2, costEUR: 0, maxShards: 6, encryptionAllowed: true },
      { id: 'MESHTASTIC', domain: FAILURE_DOMAINS.SUBGHZ_LORA, declaredP: 0.78, latencyMs: 30_000, energyJ: 1.8, costEUR: 0, maxShards: 4, encryptionAllowed: true },
      { id: 'IRIDIUM_SBD', domain: FAILURE_DOMAINS.SATELLITE_SKYVIEW, declaredP: 0.82, latencyMs: 60_000, energyJ: 4.5, costEUR: 0.5, maxShards: 4, encryptionAllowed: true },
      { id: 'BLE_MESH', domain: FAILURE_DOMAINS.PROXIMITY_SHORT_RANGE, declaredP: 0.70, latencyMs: 45_000, energyJ: 0.8, costEUR: 0, maxShards: 4, encryptionAllowed: true },
    ],
  },
  {
    id: 'S2_INDOOR_RUBBLE_SKYVIEW_LOSS',
    name: 'Escombros / interior (cielo obstruido q_sat=0.30; proximidad y LoRa disponibles)',
    k: 3,
    maxTotalShards: 8,
    targetProbability: 0.90,
    deadlineMs: 120_000,
    remainingBatteryJ: 40,
    reserveBatteryJ: 10,
    maxCostEUR: 2.0,
    domainAvailability: {
      [FAILURE_DOMAINS.SATELLITE_SKYVIEW]: 0.30,
      [FAILURE_DOMAINS.TERRESTRIAL_CELL]: 0.50,
      [FAILURE_DOMAINS.PROXIMITY_SHORT_RANGE]: 0.88,
      [FAILURE_DOMAINS.SUBGHZ_LORA]: 0.82,
    },
    candidates: [
      { id: 'SAT_D2C_SMS', domain: FAILURE_DOMAINS.SATELLITE_SKYVIEW, declaredP: 0.90, latencyMs: 90_000, energyJ: 2.0, costEUR: 0, maxShards: 4, encryptionAllowed: true },
      { id: 'IRIDIUM_SBD', domain: FAILURE_DOMAINS.SATELLITE_SKYVIEW, declaredP: 0.92, latencyMs: 60_000, energyJ: 4.0, costEUR: 0.5, maxShards: 4, encryptionAllowed: true },
      { id: 'SMS', domain: FAILURE_DOMAINS.TERRESTRIAL_CELL, declaredP: 0.75, latencyMs: 15_000, energyJ: 1.5, costEUR: 0, maxShards: 4, encryptionAllowed: true },
      { id: 'BLE_MESH', domain: FAILURE_DOMAINS.PROXIMITY_SHORT_RANGE, declaredP: 0.78, latencyMs: 25_000, energyJ: 0.7, costEUR: 0, maxShards: 4, encryptionAllowed: true },
      { id: 'MESHTASTIC', domain: FAILURE_DOMAINS.SUBGHZ_LORA, declaredP: 0.74, latencyMs: 30_000, energyJ: 1.6, costEUR: 0, maxShards: 4, encryptionAllowed: true },
    ],
  },
  {
    id: 'S3_NEGATIVE_CONTROL_INDEPENDENT',
    name: 'Control negativo (todos los dominios q_d = 1.0 → sin correlación, ganancia esperada ≈ 0)',
    k: 3,
    maxTotalShards: 6,
    targetProbability: 0.95,
    deadlineMs: 120_000,
    remainingBatteryJ: 40,
    reserveBatteryJ: 10,
    maxCostEUR: 2.0,
    domainAvailability: {
      [FAILURE_DOMAINS.TERRESTRIAL_CELL]: 1.0,
      [FAILURE_DOMAINS.SUBGHZ_LORA]: 1.0,
      [FAILURE_DOMAINS.PROXIMITY_SHORT_RANGE]: 1.0,
    },
    candidates: [
      { id: 'CELL_DATA', domain: FAILURE_DOMAINS.TERRESTRIAL_CELL, declaredP: 0.85, latencyMs: 2_000, energyJ: 1.0, costEUR: 0, maxShards: 6, encryptionAllowed: true },
      { id: 'MESHTASTIC', domain: FAILURE_DOMAINS.SUBGHZ_LORA, declaredP: 0.75, latencyMs: 30_000, energyJ: 1.5, costEUR: 0, maxShards: 4, encryptionAllowed: true },
      { id: 'BLE_MESH', domain: FAILURE_DOMAINS.PROXIMITY_SHORT_RANGE, declaredP: 0.70, latencyMs: 45_000, energyJ: 0.8, costEUR: 0, maxShards: 4, encryptionAllowed: true },
    ],
  },
  {
    id: 'S4_SHARED_TOWER_TRAP',
    name: 'Trampa de torre compartida (4G y SMS tienen mayor p marginal que LoRa/BLE pero comparten q=0.72)',
    k: 3,
    maxTotalShards: 6,
    targetProbability: 0.90,
    deadlineMs: 120_000,
    remainingBatteryJ: 40,
    reserveBatteryJ: 10,
    maxCostEUR: 2.0,
    domainAvailability: {
      [FAILURE_DOMAINS.TERRESTRIAL_CELL]: 0.72,
      [FAILURE_DOMAINS.SUBGHZ_LORA]: 0.88,
      [FAILURE_DOMAINS.PROXIMITY_SHORT_RANGE]: 0.85,
    },
    candidates: [
      { id: 'CELL_DATA', domain: FAILURE_DOMAINS.TERRESTRIAL_CELL, declaredP: 0.96, latencyMs: 2_000, energyJ: 1.0, costEUR: 0, maxShards: 4, encryptionAllowed: true },
      { id: 'SMS', domain: FAILURE_DOMAINS.TERRESTRIAL_CELL, declaredP: 0.95, latencyMs: 15_000, energyJ: 1.2, costEUR: 0, maxShards: 4, encryptionAllowed: true },
      { id: 'MESHTASTIC', domain: FAILURE_DOMAINS.SUBGHZ_LORA, declaredP: 0.75, latencyMs: 30_000, energyJ: 1.5, costEUR: 0, maxShards: 4, encryptionAllowed: true },
      { id: 'BLE_MESH', domain: FAILURE_DOMAINS.PROXIMITY_SHORT_RANGE, declaredP: 0.72, latencyMs: 45_000, energyJ: 0.8, costEUR: 0, maxShards: 4, encryptionAllowed: true },
    ],
  },
];

const results = [];
for (let i = 0; i < SCENARIOS.length; i++) {
  const sc = SCENARIOS[i];
  // 1. Planificador consciente de correlación (propuesto)
  const corrPlan = planAdaptiveMultiNetwork({
    ...sc,
    requireVerifiedEvidence: false,
    stopAtTarget: false,
  });

  // 2. Baseline ingenuo: planifica suponiendo q_d = 1.0 con p_marginal = q_d * p_b (como un planificador sin dominios)
  const naiveDomainAvail = Object.fromEntries(Object.keys(sc.domainAvailability).map((d) => [d, 1.0]));
  const naiveCandidates = sc.candidates.map((c) => ({
    ...c,
    declaredP: sc.domainAvailability[c.domain] * c.declaredP,
  }));
  const naivePlan = planAdaptiveMultiNetwork({
    ...sc,
    domainAvailability: naiveDomainAvail,
    candidates: naiveCandidates,
    requireVerifiedEvidence: false,
    stopAtTarget: false,
  });

  // Evaluar el plan ingenuo bajo la realidad correlacionada (verdadera)
  const naiveUnderReality = correlatedDomainDeliveryProbability(
    naivePlan.allocations.map((a) => {
      const orig = sc.candidates.find((c) => c.id === a.bearerId);
      return { bearerId: a.bearerId, domain: a.domain, shards: a.shards, pGivenDomainUp: orig.declaredP };
    }),
    sc.domainAvailability,
    sc.k,
  );

  const mcCorr = monteCarloCorrelated(corrPlan.allocations, sc.domainAvailability, sc.k, TRIALS, SEED + i * 100);
  const mcNaive = monteCarloCorrelated(
    naivePlan.allocations.map((a) => ({
      ...a,
      pUsed: sc.candidates.find((c) => c.id === a.bearerId).declaredP,
    })),
    sc.domainAvailability,
    sc.k,
    TRIALS,
    SEED + i * 100 + 1,
  );

  results.push({
    scenario: sc.id,
    name: sc.name,
    basis: 'SIMULATION',
    seed: SEED + i * 100,
    trials: TRIALS,
    correlatedPlanner: {
      exactP: +corrPlan.pCorrelated.toFixed(4),
      mcP: +mcCorr.toFixed(4),
      mcError: +Math.abs(corrPlan.pCorrelated - mcCorr).toFixed(4),
      domainsUsed: corrPlan.activeDomains.length,
      allocations: corrPlan.allocations.map((a) => `${a.bearerId}:${a.shards}`).join(', '),
      energyJ: corrPlan.totals.energyJ,
    },
    naiveIndependentBaseline: {
      claimedP: +naivePlan.pCorrelated.toFixed(4),
      actualExactP: +naiveUnderReality.probability.toFixed(4),
      actualMcP: +mcNaive.toFixed(4),
      overestimationGap: +(naivePlan.pCorrelated - naiveUnderReality.probability).toFixed(4),
      domainsUsed: naivePlan.activeDomains.length,
      allocations: naivePlan.allocations.map((a) => `${a.bearerId}:${a.shards}`).join(', '),
      energyJ: naivePlan.totals.energyJ,
    },
    actualDeliveryGain: +(corrPlan.pCorrelated - naiveUnderReality.probability).toFixed(4),
  });
}

console.log(JSON.stringify({ schema: 'senda-adaptive-router-benchmark/v1', basis: 'SIMULATION', seed: SEED, trials: TRIALS, results }, null, 2));
