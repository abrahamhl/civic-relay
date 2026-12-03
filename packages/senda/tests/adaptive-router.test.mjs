import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ADAPTIVE_ROUTER_SCHEMA,
  FAILURE_DOMAINS,
  correlatedDomainDeliveryProbability,
  evaluateCandidateBearers,
  planAdaptiveMultiNetwork,
} from '../src/adaptive-router.mjs';

const NOW = 1_764_750_000_000;
const liveEvidence = {
  kind: 'LIVE_PROBE',
  observedAt: NOW - 30_000,
  probeVerified: true,
  verification: { peerIdentityVerified: true, linkConnected: true },
};
const simulatedEvidence = { kind: 'SIMULATION', basis: 'SIMULATION', observedAt: NOW - 10_000 };
const staleEvidence = { kind: 'OBSERVED', observedAt: NOW - 3_600_000 };

test('ADAPT-01 [exact oracle]: probabilidad correlacionada coincide con fórmula cerrada y expone brecha de optimismo', () => {
  // 2 portadores en el MISMO dominio (q_d = 0.6), cada uno con 1 fragmento y p = 0.9, k = 1.
  // Exacta: P(>=1) = q_d * (1 - (1-0.9)^2) = 0.6 * 0.99 = 0.594.
  // Ingenuo (independiente con p_marg = 0.6*0.9 = 0.54): 1 - (1 - 0.54)^2 = 1 - 0.2116 = 0.7884.
  const r = correlatedDomainDeliveryProbability(
    [
      { bearerId: 'CELL_DATA', domain: FAILURE_DOMAINS.TERRESTRIAL_CELL, shards: 1, pGivenDomainUp: 0.9 },
      { bearerId: 'SMS', domain: FAILURE_DOMAINS.TERRESTRIAL_CELL, shards: 1, pGivenDomainUp: 0.9 },
    ],
    { [FAILURE_DOMAINS.TERRESTRIAL_CELL]: 0.6 },
    1,
  );
  assert.ok(Math.abs(r.probability - 0.594) < 1e-12, `got ${r.probability}`);
  assert.ok(Math.abs(r.independentNaiveProbability - 0.7884) < 1e-12, `got ${r.independentNaiveProbability}`);
  assert.ok(Math.abs(r.correlationOptimismGap - (0.7884 - 0.594)) < 1e-6);

  // Control negativo: cuando q_d = 1.0, correlación e independencia coinciden exactamente
  const neg = correlatedDomainDeliveryProbability(
    [
      { bearerId: 'CELL_DATA', domain: FAILURE_DOMAINS.TERRESTRIAL_CELL, shards: 2, pGivenDomainUp: 0.8 },
      { bearerId: 'MESHTASTIC', domain: FAILURE_DOMAINS.SUBGHZ_LORA, shards: 1, pGivenDomainUp: 0.8 },
    ],
    { [FAILURE_DOMAINS.TERRESTRIAL_CELL]: 1.0, [FAILURE_DOMAINS.SUBGHZ_LORA]: 1.0 },
    2,
  );
  assert.ok(Math.abs(neg.probability - 0.896) < 1e-12);
  assert.equal(neg.correlationOptimismGap, 0);
});

test('ADAPT-01 [epistemic & policy gate]: rechaza simulados, caducados, sin hardware, radioaficionado cifrado y fuera de plazo', () => {
  const gate = evaluateCandidateBearers([
    { id: 'OK_LIVE', domain: FAILURE_DOMAINS.SUBGHZ_LORA, latencyMs: 10_000, energyJ: 1, costEUR: 0, maxShards: 4, encryptionAllowed: true, trustTier: 1, evidence: liveEvidence, declaredP: 0.8 },
    { id: 'SIM_FAKE', domain: FAILURE_DOMAINS.TERRESTRIAL_CELL, latencyMs: 1_000, energyJ: 1, costEUR: 0, maxShards: 4, encryptionAllowed: true, trustTier: 1, evidence: simulatedEvidence, declaredP: 0.99 },
    { id: 'STALE_LINK', domain: FAILURE_DOMAINS.PROXIMITY_SHORT_RANGE, latencyMs: 5_000, energyJ: 1, costEUR: 0, maxShards: 4, encryptionAllowed: true, trustTier: 1, evidence: staleEvidence, declaredP: 0.9 },
    { id: 'NO_HW', domain: FAILURE_DOMAINS.SATELLITE_SKYVIEW, availability: 'HARDWARE_ABSENT', latencyMs: 5_000, energyJ: 1, costEUR: 0, maxShards: 4, encryptionAllowed: true, evidence: liveEvidence, declaredP: 0.9 },
    { id: 'APRS_CLEAR', domain: FAILURE_DOMAINS.AMATEUR_RADIO, latencyMs: 5_000, energyJ: 1, costEUR: 0, maxShards: 4, encryptionAllowed: false, evidence: liveEvidence, declaredP: 0.8 },
    { id: 'TOO_SLOW', domain: FAILURE_DOMAINS.PHYSICAL_MULE, latencyMs: 900_000, energyJ: 1, costEUR: 0, maxShards: 4, encryptionAllowed: true, evidence: liveEvidence, declaredP: 0.95 },
    { id: 'NO_PROB', domain: FAILURE_DOMAINS.BACKBONE_IP, latencyMs: 1_000, energyJ: 1, costEUR: 0, maxShards: 4, encryptionAllowed: true, trustTier: 1, evidence: liveEvidence },
    { id: 'LOW_TRUST', domain: FAILURE_DOMAINS.BACKBONE_IP, latencyMs: 1_000, energyJ: 1, costEUR: 0, maxShards: 4, encryptionAllowed: true, trustTier: 3, evidence: liveEvidence, declaredP: 0.9 },
  ], { now: NOW, deadlineMs: 60_000, privatePayload: true, minTrustTier: 2, requireVerifiedEvidence: true });

  assert.equal(gate.accepted.length, 1);
  assert.equal(gate.accepted[0].id, 'OK_LIVE');
  const reasons = Object.fromEntries(gate.rejected.map((r) => [r.id, r.reason]));
  assert.equal(reasons.SIM_FAKE, 'EPISTEMIC_SIMULATED_MODEL');
  assert.equal(reasons.STALE_LINK, 'EPISTEMIC_OBSERVED_STALE');
  assert.equal(reasons.NO_HW, 'AVAILABILITY_HARDWARE_ABSENT');
  assert.equal(reasons.APRS_CLEAR, 'ENCRYPTION_PROHIBITED_BY_REGULATION');
  assert.equal(reasons.TOO_SLOW, 'EXCEEDS_DEADLINE');
  assert.equal(reasons.NO_PROB, 'NO_RELIABILITY_DATA');
  assert.equal(reasons.LOW_TRUST, 'INSUFFICIENT_TRUST_TIER');
});

test('ADAPT-01 [batería y reserva]: protege la reserva de supervivencia (BATTERY_RESERVE_PROTECTED)', () => {
  const plan = planAdaptiveMultiNetwork({
    candidates: [
      { id: 'LORA', domain: FAILURE_DOMAINS.SUBGHZ_LORA, latencyMs: 5_000, energyJ: 2.0, costEUR: 0, maxShards: 4, evidence: liveEvidence, declaredP: 0.85 },
    ],
    domainAvailability: { [FAILURE_DOMAINS.SUBGHZ_LORA]: 0.9 },
    k: 2,
    targetProbability: 0.8,
    deadlineMs: 60_000,
    maxTotalShards: 4,
    remainingBatteryJ: 10,
    reserveBatteryJ: 10,
    maxCostEUR: 1,
    now: NOW,
  });
  assert.equal(plan.feasible, false);
  assert.equal(plan.reason, 'BATTERY_RESERVE_PROTECTED');
  assert.equal(plan.allocations.length, 0);
});

test('ADAPT-01 [diversificación bajo apagón correlacionado]: supera al baseline ingenuo al repartir entre dominios ortogonales', () => {
  const domainAvailability = {
    [FAILURE_DOMAINS.TERRESTRIAL_CELL]: 0.55,
    [FAILURE_DOMAINS.SUBGHZ_LORA]: 0.90,
    [FAILURE_DOMAINS.SATELLITE_SKYVIEW]: 0.85,
  };
  const candidates = [
    { id: 'CELL_DATA', domain: FAILURE_DOMAINS.TERRESTRIAL_CELL, latencyMs: 2_000, energyJ: 1.0, costEUR: 0, maxShards: 6, declaredP: 0.92, evidence: liveEvidence },
    { id: 'SMS', domain: FAILURE_DOMAINS.TERRESTRIAL_CELL, latencyMs: 15_000, energyJ: 1.2, costEUR: 0, maxShards: 6, declaredP: 0.88, evidence: liveEvidence },
    { id: 'MESHTASTIC', domain: FAILURE_DOMAINS.SUBGHZ_LORA, latencyMs: 30_000, energyJ: 1.8, costEUR: 0, maxShards: 4, declaredP: 0.78, evidence: liveEvidence },
    { id: 'IRIDIUM_SBD', domain: FAILURE_DOMAINS.SATELLITE_SKYVIEW, latencyMs: 60_000, energyJ: 4.0, costEUR: 0.5, maxShards: 4, declaredP: 0.82, evidence: liveEvidence },
  ];

  const plan = planAdaptiveMultiNetwork({
    candidates,
    domainAvailability,
    k: 3,
    targetProbability: 0.90,
    deadlineMs: 120_000,
    maxTotalShards: 8,
    remainingBatteryJ: 50,
    reserveBatteryJ: 10,
    maxCostEUR: 2.0,
    requireVerifiedEvidence: true,
    stopAtTarget: false,
    now: NOW,
  });

  assert.equal(plan.schema, ADAPTIVE_ROUTER_SCHEMA);
  assert.equal(plan.basis, 'SIMULATION'); // declaredP + domainAvailabilityBasis='SIMULATION'
  assert.ok(plan.activeDomains.length >= 2, `debe diversificar dominios, usó ${plan.activeDomains.length}`);
  assert.ok(plan.totals.energyJ <= 40 + 1e-9);
  assert.ok(plan.totals.costEUR <= 2.0 + 1e-9);
  assert.ok(plan.pCorrelated >= 0.88, `pCorrelated=${plan.pCorrelated}`);
  assert.ok(plan.explanation.length >= 4);

  // Comparar contra asignar los 8 fragmentos solo al dominio terrestre (4 CELL_DATA + 4 SMS):
  // Su probabilidad real nunca puede superar q_TERRESTRIAL_CELL = 0.55!
  const allTerrestrial = correlatedDomainDeliveryProbability(
    [
      { bearerId: 'CELL_DATA', domain: FAILURE_DOMAINS.TERRESTRIAL_CELL, shards: 4, pGivenDomainUp: 0.92 },
      { bearerId: 'SMS', domain: FAILURE_DOMAINS.TERRESTRIAL_CELL, shards: 4, pGivenDomainUp: 0.88 },
    ],
    domainAvailability,
    3,
  );
  assert.ok(allTerrestrial.probability <= 0.55 + 1e-12);
  assert.ok(plan.pCorrelated > allTerrestrial.probability + 0.30);
});

test('ADAPT-01 [basis MEASURED]: solo se etiqueta MEASURED cuando hay evidencia viva, observaciones reales y disponibilidad de dominio medida', () => {
  const plan = planAdaptiveMultiNetwork({
    candidates: [
      {
        id: 'LORA_OBS',
        domain: FAILURE_DOMAINS.SUBGHZ_LORA,
        latencyMs: 10_000,
        energyJ: 1.0,
        costEUR: 0,
        maxShards: 4,
        evidence: liveEvidence,
        observations: { priorP0: 0.7, successes: 45, failures: 5, priorStrength: 4, credibility: 0.9 },
      },
    ],
    domainAvailability: { [FAILURE_DOMAINS.SUBGHZ_LORA]: 0.95 },
    domainAvailabilityBasis: 'MEASURED',
    k: 2,
    targetProbability: 0.85,
    deadlineMs: 60_000,
    maxTotalShards: 4,
    remainingBatteryJ: 20,
    reserveBatteryJ: 5,
    maxCostEUR: 1,
    now: NOW,
  });
  assert.equal(plan.basis, 'MEASURED');
  assert.equal(plan.allocations[0].pSource, 'BETA_BINOMIAL_LOWER_QUANTILE');
  assert.ok(plan.allocations[0].pUsed < 45 / 50, 'debe planificar con cuantil inferior, nunca con la media');
});

test('ADAPT-01 [sin valores inventados]: lanza RangeError si falta domainAvailability para un dominio activo', () => {
  assert.throws(() => planAdaptiveMultiNetwork({
    candidates: [
      { id: 'LORA', domain: FAILURE_DOMAINS.SUBGHZ_LORA, latencyMs: 5_000, energyJ: 1, costEUR: 0, maxShards: 4, evidence: liveEvidence, declaredP: 0.8 },
    ],
    domainAvailability: {},
    k: 1,
    targetProbability: 0.7,
    deadlineMs: 60_000,
    maxTotalShards: 2,
    remainingBatteryJ: 20,
    reserveBatteryJ: 5,
    maxCostEUR: 1,
    now: NOW,
  }), /domainAvailability/);
});
