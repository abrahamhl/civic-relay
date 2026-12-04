import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pt01_auditEpochLinkability,
  pt02_auditWormholeCausalCone,
  pt03_auditVampireShardSyndrome,
  pt04_auditTombstoneEclipse,
  pt05_solveAdversarialBearerGame,
  runPurpleTeamCampaign,
  solveZeroSumLP,
} from '../src/purple-team-propagation.mjs';

const T0 = 1_700_000_000_000;

test('PT01: estimación heurística honesta (no garantía 1/K) y fuga residual si no se igualan los tiempos', () => {
  const flows = [
    { id: 'fam-A', ratePerMin: 6.0, burstShards: 2, nextInterArrivalSec: 9.5, nextBurstShards: 2 },
    { id: 'fam-B', ratePerMin: 1.0, burstShards: 5, nextInterArrivalSec: 58.0, nextBurstShards: 5 },
    { id: 'fam-C', ratePerMin: 0.4, burstShards: 9, nextInterArrivalSec: 150.0, nextBurstShards: 9 },
    { id: 'fam-D', ratePerMin: 2.5, burstShards: 14, nextInterArrivalSec: 24.0, nextBurstShards: 14 },
  ];
  const exposed = pt01_auditEpochLinkability({ flows, maxLinkRisk: 0.30, chaffCostJPerShard: 0.25, availableChaffBudgetJ: 20 });
  assert.equal(exposed.basis, 'SIMULATION');
  assert.equal(exposed.redLinkPrecision, 1);
  assert.equal(exposed.blueLinkPrecisionIsGuarantee, false);
  assert.equal(exposed.precisionClaim, 'HEURISTIC_ESTIMATE_FROM_DECLARED_FEATURES_NOT_A_GUARANTEE');
  assert.equal(exposed.guarantee, 'NONE');
  assert.equal(exposed.fano.note.includes('no demuestra precisión 1/K'), true);
  assert.ok(exposed.blueLinkPrecisionEstimate <= exposed.redLinkPrecision);
  assert.ok(['EPOCH_BATCH_AND_CHAFF_APPLIED', 'PARTIAL_METADATA_RATE_OR_TIMING_LEAK'].includes(exposed.gate));
  if (exposed.gate === 'PARTIAL_METADATA_RATE_OR_TIMING_LEAK') assert.ok(exposed.blueLinkPrecisionEstimate > exposed.uniformRandomGuess);
  assert.deepEqual(exposed.metadataCoverage.modeled, ['interArrivalSec', 'burstShards']);

  const timingLeak = pt01_auditEpochLinkability({ flows, maxLinkRisk: 0.30, chaffCostJPerShard: 0.25, availableChaffBudgetJ: 20, synchronousEpochRelease: false });
  assert.equal(timingLeak.gate, 'CHAFF_SIZE_EQUALIZED_BUT_TIMING_LEAK');
  assert.equal(timingLeak.blueLinkPrecisionIsGuarantee, false);

  assert.throws(() => pt01_auditEpochLinkability({
    flows: [
      { id: 'fractional-a', ratePerMin: 1, burstShards: 1.5, nextInterArrivalSec: 1, nextBurstShards: 1 },
      { id: 'fractional-b', ratePerMin: 1, burstShards: 2, nextInterArrivalSec: 2, nextBurstShards: 2 },
    ],
    maxLinkRisk: 0.5, chaffCostJPerShard: 1, availableChaffBudgetJ: 1,
  }), /flows/);
  assert.throws(() => pt01_auditEpochLinkability({
    flows: [
      { id: 'duplicate', ratePerMin: 1, burstShards: 1, nextInterArrivalSec: 1, nextBurstShards: 1 },
      { id: 'duplicate', ratePerMin: 1, burstShards: 2, nextInterArrivalSec: 2, nextBurstShards: 2 },
    ],
    maxLinkRisk: 0.5, chaffCostJPerShard: 1, availableChaffBudgetJ: 1,
  }), /flows/);

  const capped = pt01_auditEpochLinkability({
    flows: [
      { id: 'fam-A', ratePerMin: 6.0, burstShards: 2, nextInterArrivalSec: 9.5, nextBurstShards: 2 },
      { id: 'fam-B', ratePerMin: 0.5, burstShards: 10, nextInterArrivalSec: 110.0, nextBurstShards: 10 },
    ],
    maxLinkRisk: 0.55, chaffCostJPerShard: 1.0, availableChaffBudgetJ: 3.0,
  });
  assert.equal(capped.gate, 'PARTIAL_CHAFF_ENERGY_CAPPED');
  assert.equal(capped.chaffInjectedShards, 3);
  assert.deepEqual(capped.chaffAllocation.map((x) => x.addedShards), [3, 0]);
  assert.equal(capped.chaffAllocation.reduce((sum, x) => sum + x.addedShards, 0), capped.chaffInjectedShards);
  assert.ok(capped.chaffAllocation.every((x) => x.resultingBurstShards <= 10 && x.remainingDeficitShards >= 0));

  // Presupuesto parcial: los shards añadidos se distribuyen, no se replican en cada flujo.
  for (const budget of [0, 1, 2.4, 5, 10, 15]) {
    const out = pt01_auditEpochLinkability({
      flows: [
        { id: 'a', ratePerMin: 6, burstShards: 2, nextInterArrivalSec: 9, nextBurstShards: 2 },
        { id: 'b', ratePerMin: 1, burstShards: 10, nextInterArrivalSec: 58, nextBurstShards: 10 },
        { id: 'c', ratePerMin: 2, burstShards: 5, nextInterArrivalSec: 30, nextBurstShards: 5 },
        { id: 'd', ratePerMin: 3, burstShards: 8, nextInterArrivalSec: 20, nextBurstShards: 8 },
      ],
      maxLinkRisk: 0.9, chaffCostJPerShard: 1, availableChaffBudgetJ: budget,
    });
    const deficits = [8, 0, 5, 2];
    assert.equal(out.chaffAllocation.reduce((sum, x) => sum + x.addedShards, 0), out.chaffInjectedShards);
    assert.ok(out.chaffAllocation.every((x, i) => x.addedShards >= 0 && x.addedShards <= deficits[i]));
    assert.ok(out.chaffEnergyUsedJ <= budget + 1e-9);
  }

  const crowdUniform = pt01_auditEpochLinkability({
    flows: [
      { id: 'u1', ratePerMin: 2, burstShards: 4, nextInterArrivalSec: 30, nextBurstShards: 4 },
      { id: 'u2', ratePerMin: 2, burstShards: 4, nextInterArrivalSec: 30, nextBurstShards: 4 },
      { id: 'u3', ratePerMin: 2, burstShards: 4, nextInterArrivalSec: 30, nextBurstShards: 4 },
      { id: 'u4', ratePerMin: 2, burstShards: 4, nextInterArrivalSec: 30, nextBurstShards: 4 },
    ],
    maxLinkRisk: 0.30, chaffCostJPerShard: 0.5, availableChaffBudgetJ: 10,
  });
  assert.equal(crowdUniform.chaffInjectedShards, 0);
  assert.equal(crowdUniform.falsePositivePrevented, true);
});

test('PT02: cono causal heurístico, sin afirmar e-proceso de Ville ni garantía de falsas alarmas', () => {
  const attack = pt02_auditWormholeCausalCone({
    hops: [
      {
        hopId: 'h-honest-1', relayId: 'relay-clean', bearer: 'BLE',
        fromLat: 39.4700, fromLon: -0.3760, toLat: 39.4715, toLon: -0.3760,
        txWitnessIntervals: [{ lo: T0 - 500, hi: T0 + 500 }, { lo: T0 - 400, hi: T0 + 600 }],
        rxWitnessIntervals: [{ lo: T0 + 2000, hi: T0 + 3000 }, { lo: T0 + 2100, hi: T0 + 3100 }],
        maxFaultyWitnesses: 0,
      },
      {
        hopId: 'h-wormhole-1', relayId: 'relay-colluder', bearer: 'BLE',
        fromLat: 39.4700, fromLon: -0.3760, toLat: 39.6700, toLon: -0.3760,
        txWitnessIntervals: [{ lo: T0, hi: T0 + 500 }, { lo: T0 + 100, hi: T0 + 600 }],
        rxWitnessIntervals: [{ lo: T0 + 1800, hi: T0 + 2400 }, { lo: T0 + 1900, hi: T0 + 2500 }],
        maxFaultyWitnesses: 0,
      },
      {
        hopId: 'h-acausal', relayId: 'relay-time-spoof', bearer: 'WIFI_DIRECT',
        fromLat: 39.4700, fromLon: -0.3760, toLat: 39.4710, toLon: -0.3760,
        txWitnessIntervals: [{ lo: T0 + 10_000, hi: T0 + 11_000 }],
        rxWitnessIntervals: [{ lo: T0 + 1_000, hi: T0 + 2_000 }],
        maxFaultyWitnesses: 0,
      },
      {
        hopId: 'h-no-quorum', relayId: 'relay-unanchored', bearer: 'BLE',
        fromLat: 39.4700, fromLon: -0.3760, toLat: 39.4710, toLon: -0.3760,
        txWitnessIntervals: [{ lo: T0, hi: T0 + 100 }],
        rxWitnessIntervals: [{ lo: T0 + 500, hi: T0 + 600 }],
        maxFaultyWitnesses: 2,
      },
    ],
  });
  assert.equal(attack.detectorType, 'HEURISTIC_PHYSICAL_CONE');
  assert.equal(attack.villeEProcessValid, false);
  assert.equal(attack.falseAlarmGuarantee, 'NONE');
  assert.ok(attack.quarantinedRelays.includes('relay-colluder'));
  assert.ok(attack.quarantinedRelays.includes('relay-time-spoof'));
  assert.ok(!attack.quarantinedRelays.includes('relay-clean'));
  assert.equal(attack.hopAudits[3].verdict, 'ABSTAIN_NO_WITNESS_QUORUM');

  const benignMule = pt02_auditWormholeCausalCone({
    hops: [{
      hopId: 'h-car-mule', relayId: 'citizen-car', bearer: 'BLE',
      fromLat: 39.4700, fromLon: -0.3760, toLat: 39.6300, toLon: -0.3760,
      txWitnessIntervals: [{ lo: T0, hi: T0 + 2000 }],
      rxWitnessIntervals: [{ lo: T0 + 900_000, hi: T0 + 905_000 }],
      maxFaultyWitnesses: 0,
    }],
  });
  assert.equal(benignMule.quarantinedRelays.length, 0);
  assert.equal(benignMule.falsePositivePrevented, true);

  // Incertidumbre de distancia: 600 m nominales con ±200 m no deben cuarentenar un salto BLE de 1 s.
  const withUncertainty = pt02_auditWormholeCausalCone({
    distanceUncertaintyM: 200,
    hops: [{
      hopId: 'h-border', relayId: 'relay-border', bearer: 'BLE',
      fromLat: 39.4700, fromLon: -0.3760, toLat: 39.4754, toLon: -0.3760,
      txWitnessIntervals: [{ lo: T0, hi: T0 + 500 }],
      rxWitnessIntervals: [{ lo: T0 + 1000, hi: T0 + 1500 }],
      maxFaultyWitnesses: 0,
    }],
  });
  assert.equal(withUncertainty.quarantinedRelays.length, 0);
});

test('PT03: autenticación HMAC de fragmento completo; ataque de cola posterior al byte 16', async () => {
  const payload = new TextEncoder().encode('SOS puente cortado en Chiva: 4 personas en planta alta, sin luz ni 4G');
  const authKey = new Uint8Array(32).fill(7);
  const battery = { energyJ: 130, sosCostJ: 15, sosReserveCount: 3, idleW: 0.02, horizonH: 1 };

  const head = await pt03_auditVampireShardSyndrome({
    payloadBytes: payload, k: 4, n: 8, poisonedIndices: [1], droppedIndices: [7],
    vampireJunkShards: 60, batteryConfig: battery, perPeerEnergyCapJ: 0.015, authKey,
  });
  assert.equal(head.naiveSliceRecovered, false);
  assert.equal(head.blueRecovered, true);
  assert.ok(head.authRejectedShardIndices.includes(1));
  assert.equal(head.sketchIsAuthentication, false);
  assert.equal(head.fullAuthentication, true);
  assert.equal(head.authScheme, 'HMAC-SHA-256 over the complete shard');
  assert.equal(head.survivalReserveIntact, true);

  // Ataque de cola: modifica SOLO bytes > 16; el síndrome de 16 B no lo ve, el HMAC sí.
  const tail = await pt03_auditVampireShardSyndrome({
    payloadBytes: payload, k: 4, n: 8, tailPoisonedIndices: [1],
    batteryConfig: battery, perPeerEnergyCapJ: 0.05, authKey,
  });
  assert.equal(tail.tailAttackDetected, true);
  assert.ok(tail.authRejectedShardIndices.includes(1));
  assert.equal(tail.blueRecovered, true);
  assert.equal(tail.gate, 'AUTHENTICATED_SHARDS_ONLY_SURVIVAL_FLOOR_INTACT');

  const lossyClean = await pt03_auditVampireShardSyndrome({
    payloadBytes: payload, k: 4, n: 8, droppedIndices: [0, 2],
    batteryConfig: { ...battery, energyJ: 150 }, perPeerEnergyCapJ: 0.05, authKey,
  });
  assert.equal(lossyClean.blueRecovered, true);
  assert.equal(lossyClean.falsePositivePrevented, true);
  assert.equal(lossyClean.gate, 'LOSSY_ERASURE_NOT_PENALIZED_AS_VAMPIRE');
});

test('PT04: contactos temporales con ACK; sin inyección directa de lápida', () => {
  const contacts = [];
  for (let t = 1; t <= 50; t += 2) {
    for (let i = 0; i < 4; i++) contacts.push({ t: t + i * 0.1, a: i, b: i + 1, ack: true });
    contacts.push({ t: t + 0.5, a: 4, b: 5, ack: true });
    for (let i = 5; i < 9; i++) contacts.push({ t: t + 0.6 + (i - 5) * 0.1, a: i, b: i + 1, ack: true });
  }
  const eclipse = pt04_auditTombstoneEclipse({
    n: 10, contacts, horizonMin: 60, alertSource: 0, alertAtMin: 1,
    retractionAtMin: 6, alertTtlMin: 55, leaseMin: 12,
    byzantineTombstoneDroppers: [5], orthogonalBridgeAvailable: true,
    bridgeContact: { t: 6.5, a: 0, b: 9, start: 6.5, end: 6.5, ack: true },
  });
  assert.equal(eclipse.ackRequiredForPropagation, true);
  assert.equal(eclipse.retractionDirectInjections, 0);
  assert.equal(eclipse.bridgeSeedScheduled, true);
  assert.equal(eclipse.spectralBottleneckDetected, true);
  assert.ok(eclipse.lambda2Fiedler > 0 && eclipse.lambda2Fiedler < 0.4);
  assert.ok(eclipse.redEclipsedNodes > eclipse.blueEclipsedNodes);
  assert.ok(eclipse.redRetractionEventsAccepted > 0);
  assert.equal(eclipse.gate, 'TOMBSTONE_ECLIPSE_DEFEATED_BY_FIEDLER_BRIDGE_AND_LEASE');

  // Sin ACK no se propaga la retirada: no se cuenta un contacto como entrega.
  const unacked = pt04_auditTombstoneEclipse({
    n: 10, contacts: contacts.map((c) => ({ ...c, ack: false })), horizonMin: 60,
    alertSource: 0, alertAtMin: 1, retractionAtMin: 6, alertTtlMin: 55, leaseMin: 12,
    byzantineTombstoneDroppers: [5], orthogonalBridgeAvailable: false,
  });
  assert.ok(unacked.unackedContacts > 0);
  assert.equal(unacked.redRetractionEventsAccepted, 0);
  assert.equal(unacked.bridgeSeedScheduled, false);

  const naturalValley = pt04_auditTombstoneEclipse({
    n: 8,
    contacts: [
      { t: 2, a: 0, b: 1, ack: true }, { t: 3, a: 1, b: 2, ack: true },
      { t: 4, a: 4, b: 5, ack: true }, { t: 5, a: 5, b: 6, ack: true },
    ],
    horizonMin: 60, alertSource: 0, alertAtMin: 1, retractionAtMin: 10,
    alertTtlMin: 50, leaseMin: 15, byzantineTombstoneDroppers: [],
    orthogonalBridgeAvailable: false,
  });
  assert.equal(naturalValley.lambda2Fiedler, 0);
  assert.equal(naturalValley.falsePositivePrevented, true);
});

test('PT05: Hedge/Multiplicative Weights identificado y comparado con LP independiente', () => {
  const bearers = [
    { id: 'LTE_A', baseSuccessProb: 0.92, failureDomain: 'TOWER_1', energyJ: 1.2, verifiedEvidence: true },
    { id: 'LTE_B', baseSuccessProb: 0.89, failureDomain: 'TOWER_1', energyJ: 1.3, verifiedEvidence: true },
    { id: 'LORA_868', baseSuccessProb: 0.78, failureDomain: 'SUBGHZ_MESH', energyJ: 0.8, verifiedEvidence: true },
    { id: 'SAT_L', baseSuccessProb: 0.75, failureDomain: 'ORBITAL_L', energyJ: 4.5, verifiedEvidence: true },
    { id: 'FAKE_GHOST', baseSuccessProb: 0.99, failureDomain: 'GHOST', energyJ: 0.1, verifiedEvidence: false },
  ];
  const game = pt05_solveAdversarialBearerGame({ bearers, jammerDomainDegradation: 0.85, observedCorrelatedBurstLoss: true, rounds: 1000, seed: 7 });
  assert.equal(game.algorithm, 'HEDGE_MULTIPLICATIVE_WEIGHTS');
  assert.equal(game.notOMWU, true);
  assert.equal(game.lpReference.method, 'SUPPORT_ENUMERATION_LP');
  assert.equal(game.deterministicChoice, 'LTE_A');
  assert.ok(game.deterministicWorstCaseProb < 0.15);
  assert.ok(game.minimaxWorstCaseProb > 0.55);
  assert.ok(game.minimaxGainPp > 40);
  assert.ok(game.dualityGap < 0.03);
  assert.ok(game.gapVsLP < 0.03);
  assert.equal(game.mixedDistribution.some((x) => x.id === 'FAKE_GHOST'), false);

  const benign = pt05_solveAdversarialBearerGame({ bearers, jammerDomainDegradation: 0.85, observedCorrelatedBurstLoss: false });
  assert.equal(benign.falsePositivePrevented, true);
  assert.equal(benign.gate, 'BENIGN_FADING_NO_PARANOID_RANDOMIZATION_TAX');

  const noVer = pt05_solveAdversarialBearerGame({
    bearers: [
      { id: 'UNVER_1', baseSuccessProb: 0.9, failureDomain: 'D1', energyJ: 1, verifiedEvidence: false },
      { id: 'UNVER_2', baseSuccessProb: 0.8, failureDomain: 'D2', energyJ: 1, verifiedEvidence: false },
    ],
    jammerDomainDegradation: 0.5, observedCorrelatedBurstLoss: true,
  });
  assert.equal(noVer.gate, 'FAIL_CLOSED_NO_VERIFIED_BEARERS');
});

test('PT05: el enumerador LP rechaza dimensiones fuera de su contrato y entradas de portador inválidas', () => {
  assert.throws(() => solveZeroSumLP(Array.from({ length: 9 }, () => Array(2).fill(0.5))), /LP_SUPPORT_ENUMERATION_LIMIT/);
  assert.throws(() => solveZeroSumLP(Array.from({ length: 2 }, () => Array(9).fill(0.5))), /LP_SUPPORT_ENUMERATION_LIMIT/);
  assert.throws(() => solveZeroSumLP([[0.5, Number.NaN], [0.2, 0.3]]), /pagos finitos requeridos/);
  assert.throws(() => pt05_solveAdversarialBearerGame({
    bearers: [
      { id: 'A', baseSuccessProb: 1.2, failureDomain: 'D1', energyJ: 1, verifiedEvidence: true },
      { id: 'B', baseSuccessProb: 0.8, failureDomain: 'D2', energyJ: 1, verifiedEvidence: true },
    ],
    jammerDomainDegradation: 0.5,
  }), /bearers/);
  assert.throws(() => pt05_solveAdversarialBearerGame({
    bearers: [
      { id: 'DUP', baseSuccessProb: 0.8, failureDomain: 'D1', energyJ: 1, verifiedEvidence: true },
      { id: 'DUP', baseSuccessProb: 0.7, failureDomain: 'D2', energyJ: 1, verifiedEvidence: true },
    ],
    jammerDomainDegradation: 0.5,
  }), /bearers/);
  assert.throws(() => pt01_auditEpochLinkability({
    flows: [
      { id: 'f-a', ratePerMin: 1, burstShards: 2, nextInterArrivalSec: 10, nextBurstShards: 2 },
      { id: 'f-b', ratePerMin: 2, burstShards: 4, nextInterArrivalSec: 20, nextBurstShards: 4 },
    ],
    maxLinkRisk: 0.5, chaffCostJPerShard: 1, availableChaffBudgetJ: 5, batchIntervalSec: 0,
  }), /batchIntervalSec/);

  const fullBudget = pt01_auditEpochLinkability({
    flows: [
      { id: 'f-a', ratePerMin: 1, burstShards: 2, nextInterArrivalSec: 10, nextBurstShards: 2 },
      { id: 'f-b', ratePerMin: 2, burstShards: 6, nextInterArrivalSec: 20, nextBurstShards: 6 },
      { id: 'f-c', ratePerMin: 3, burstShards: 4, nextInterArrivalSec: 15, nextBurstShards: 4 },
    ],
    maxLinkRisk: 0.4, chaffCostJPerShard: 0.5, availableChaffBudgetJ: 20,
  });
  assert.equal(fullBudget.chaffInjectedShards, 6);
  assert.ok(fullBudget.chaffAllocation.every((x) => x.resultingBurstShards === 6 && x.remainingDeficitShards === 0));

  for (const M of [[[0.5]], [[0, 0], [0, 0]], [[0.9, 0.9], [0.1, 0.1]], [[0.7, 0.3], [0.7, 0.3]]]) {
    const lp = solveZeroSumLP(M);
    assert.equal(lp.dualityGap, 0);
    assert.equal(lp.rowValue, lp.colValue);
  }
  const nine = Array.from({ length: 9 }, (_, i) => ({
    id: `N${i}`, baseSuccessProb: 0.8, failureDomain: `D${i}`, energyJ: 1, verifiedEvidence: true,
  }));
  assert.throws(() => pt05_solveAdversarialBearerGame({
    bearers: nine, jammerDomainDegradation: 0.5, observedCorrelatedBurstLoss: true,
  }), /PT05_LP_SUPPORT_ENUMERATION_LIMIT/);
});

test('PT05 caso degenerado: todos los portadores iguales; LP y Hedge coinciden', () => {
  const bearers = Array.from({ length: 4 }, (_, i) => ({
    id: `EQ_${i}`, baseSuccessProb: 0.8, failureDomain: `D${i}`, energyJ: 1, verifiedEvidence: true,
  }));
  const game = pt05_solveAdversarialBearerGame({ bearers, jammerDomainDegradation: 0.5, observedCorrelatedBurstLoss: true, rounds: 2000, seed: 1 });
  assert.ok(game.lpReference.dualityGap < 1e-5);
  assert.ok(Math.abs(game.lpValue - 0.7) < 1e-4, `LP=${game.lpValue}`);
  assert.ok(game.gapVsLP < 0.03);
});

test('campaña completa: remediaciones declaradas y techo físico', async () => {
  const campaignBearers = [
    { id: 'LTE_A', baseSuccessProb: 0.92, failureDomain: 'TOWER_1', energyJ: 1.2, verifiedEvidence: true },
    { id: 'LTE_B', baseSuccessProb: 0.89, failureDomain: 'TOWER_1', energyJ: 1.3, verifiedEvidence: true },
    { id: 'LORA_868', baseSuccessProb: 0.78, failureDomain: 'SUBGHZ_MESH', energyJ: 0.8, verifiedEvidence: true },
    { id: 'SAT_L', baseSuccessProb: 0.75, failureDomain: 'ORBITAL_L', energyJ: 4.5, verifiedEvidence: true },
  ];
  const camp = await runPurpleTeamCampaign({
    pt01: {
      flows: [
        { id: 'f1', ratePerMin: 5, burstShards: 2, nextInterArrivalSec: 11, nextBurstShards: 2 },
        { id: 'f2', ratePerMin: 0.6, burstShards: 8, nextInterArrivalSec: 95, nextBurstShards: 8 },
      ],
      maxLinkRisk: 0.55, chaffCostJPerShard: 0.2, availableChaffBudgetJ: 5,
    },
    pt02: {
      hops: [{
        hopId: 'w1', relayId: 'r-bad', bearer: 'ACOUSTIC',
        fromLat: 40.0, fromLon: -3.7, toLat: 40.05, toLon: -3.7,
        txWitnessIntervals: [{ lo: 1000, hi: 1200 }], rxWitnessIntervals: [{ lo: 1500, hi: 1700 }],
        maxFaultyWitnesses: 0,
      }],
    },
    pt03: {
      payloadBytes: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), k: 3, n: 6,
      poisonedIndices: [0], vampireJunkShards: 25,
      batteryConfig: { energyJ: 140, sosCostJ: 15, sosReserveCount: 3, idleW: 0.02, horizonH: 1 },
      perPeerEnergyCapJ: 0.01, authKey: new Uint8Array(32).fill(3),
    },
    pt04: {
      n: 6,
      contacts: [
        { t: 2, a: 0, b: 1, ack: true }, { t: 3, a: 1, b: 2, ack: true },
        { t: 4, a: 2, b: 3, ack: true }, { t: 5, a: 3, b: 4, ack: true }, { t: 6, a: 4, b: 5, ack: true },
      ],
      horizonMin: 40, alertSource: 0, alertAtMin: 1, retractionAtMin: 5,
      alertTtlMin: 35, leaseMin: 10, byzantineTombstoneDroppers: [2], orthogonalBridgeAvailable: true,
    },
    pt05: { bearers: campaignBearers, jammerDomainDegradation: 0.85, observedCorrelatedBurstLoss: true, rounds: 400 },
  });
  assert.equal(camp.basis, 'SIMULATION');
  assert.equal(camp.hardwareRfChamberMeasured, false);
  assert.equal(camp.scientificRemediation.pt01, 'HEURISTIC_PRECISION_NO_FANO_1_K_CLAIM');
  assert.equal(camp.scientificRemediation.pt02, 'HEURISTIC_CAUSAL_CONE_NOT_VILLE_EPROCESS');
  assert.equal(camp.scientificRemediation.pt03, 'HMAC_FULL_SHARD_AUTH_PLUS_PRELIMINARY_SYNDROME');
  assert.equal(camp.scientificRemediation.pt04, 'ACKED_TEMPORAL_CONTACTS_NO_DIRECT_INJECTION');
  assert.equal(camp.scientificRemediation.pt05, 'HEDGE_MW_WITH_INDEPENDENT_LP');
  assert.equal(camp.summary.wormholeRelaysQuarantined >= 1, true);
  assert.equal(camp.summary.poisonedPayloadRecovered, true);
});
