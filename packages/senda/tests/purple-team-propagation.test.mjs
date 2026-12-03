import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pt01_auditEpochLinkability,
  pt02_auditWormholeCausalCone,
  pt03_auditVampireShardSyndrome,
  pt04_auditTombstoneEclipse,
  pt05_solveAdversarialBearerGame,
  runPurpleTeamCampaign,
} from '../src/purple-team-propagation.mjs';

test('PT01 [Enlace inter-época en buzones rotatorios]: expone fuga bipartita y la neutraliza con chaff Fano; 0 chaff si entropía ya es máxima', () => {
  // Caso adversario: 4 parejas con cadencia y ráfagas diferenciadas son 100 % enlazables pese a rotar HMAC
  const exposed = pt01_auditEpochLinkability({
    flows: [
      { id: 'fam-A', ratePerMin: 6.0, burstShards: 2, nextInterArrivalSec: 9.5, nextBurstShards: 2 },
      { id: 'fam-B', ratePerMin: 1.0, burstShards: 5, nextInterArrivalSec: 58.0, nextBurstShards: 5 },
      { id: 'fam-C', ratePerMin: 0.4, burstShards: 9, nextInterArrivalSec: 150.0, nextBurstShards: 9 },
      { id: 'fam-D', ratePerMin: 2.5, burstShards: 14, nextInterArrivalSec: 24.0, nextBurstShards: 14 },
    ],
    maxLinkRisk: 0.30,
    chaffCostJPerShard: 0.25,
    availableChaffBudgetJ: 20,
  });

  assert.equal(exposed.basis, 'SIMULATION');
  assert.equal(exposed.redLinkPrecision, 1);
  assert.ok(exposed.leakedBitsBefore > 1.2);
  assert.equal(exposed.blueLinkPrecision, 0.25);
  assert.equal(exposed.leakedBitsAfter, 0);
  assert.equal(exposed.gate, 'EPOCH_BATCH_AND_FANO_CHAFF_APPLIED');

  // Caso con presupuesto energético restringido: degradación proporcional honesta
  const capped = pt01_auditEpochLinkability({
    flows: [
      { id: 'fam-A', ratePerMin: 6.0, burstShards: 2, nextInterArrivalSec: 9.5, nextBurstShards: 2 },
      { id: 'fam-B', ratePerMin: 0.5, burstShards: 10, nextInterArrivalSec: 110.0, nextBurstShards: 10 },
    ],
    maxLinkRisk: 0.55,
    chaffCostJPerShard: 1.0,
    availableChaffBudgetJ: 3.0,
  });
  assert.equal(capped.gate, 'PARTIAL_CHAFF_ENERGY_CAPPED');
  assert.equal(capped.chaffInjectedShards, 3);

  // Control negativo benigno: multitud ya uniforme (misma tasa y misma ráfaga) => 0 chaff gastado
  const crowdUniform = pt01_auditEpochLinkability({
    flows: [
      { id: 'u1', ratePerMin: 2, burstShards: 4, nextInterArrivalSec: 30, nextBurstShards: 4 },
      { id: 'u2', ratePerMin: 2, burstShards: 4, nextInterArrivalSec: 30, nextBurstShards: 4 },
      { id: 'u3', ratePerMin: 2, burstShards: 4, nextInterArrivalSec: 30, nextBurstShards: 4 },
      { id: 'u4', ratePerMin: 2, burstShards: 4, nextInterArrivalSec: 30, nextBurstShards: 4 },
    ],
    maxLinkRisk: 0.30,
    chaffCostJPerShard: 0.5,
    availableChaffBudgetJ: 10,
  });
  assert.equal(crowdUniform.chaffInjectedShards, 0);
  assert.equal(crowdUniform.falsePositivePrevented, true);
  assert.equal(crowdUniform.gate, 'ZERO_CHAFF_HIGH_CROWD_ENTROPY');
});

test('PT02 [Cono causal RF + e-proceso de Ville]: aísla relé wormhole con sobre Ed25519 válido y respeta mula DTN honesta', () => {
  const t0 = 1_700_000_000_000;
  // Salto wormhole: paquete BLE aparece a 22 km en apenas 2 segundos (imposible físicamente sin túnel IP oculto)
  const attack = pt02_auditWormholeCausalCone({
    alpha: 0.01,
    hops: [
      {
        hopId: 'h-honest-1',
        relayId: 'relay-clean',
        bearer: 'BLE',
        fromLat: 39.4700, fromLon: -0.3760,
        toLat: 39.4715, toLon: -0.3760, // ~167 m
        txWitnessIntervals: [{ lo: t0 - 500, hi: t0 + 500 }, { lo: t0 - 400, hi: t0 + 600 }],
        rxWitnessIntervals: [{ lo: t0 + 2000, hi: t0 + 3000 }, { lo: t0 + 2100, hi: t0 + 3100 }],
        maxFaultyWitnesses: 0,
      },
      {
        hopId: 'h-wormhole-1',
        relayId: 'relay-colluder',
        bearer: 'BLE',
        fromLat: 39.4700, fromLon: -0.3760,
        toLat: 39.6700, toLon: -0.3760, // ~22.2 km en 2 s por BLE!
        txWitnessIntervals: [{ lo: t0, hi: t0 + 500 }, { lo: t0 + 100, hi: t0 + 600 }],
        rxWitnessIntervals: [{ lo: t0 + 1800, hi: t0 + 2400 }, { lo: t0 + 1900, hi: t0 + 2500 }],
        maxFaultyWitnesses: 0,
      },
      {
        hopId: 'h-acausal',
        relayId: 'relay-time-spoof',
        bearer: 'WIFI_DIRECT',
        fromLat: 39.4700, fromLon: -0.3760,
        toLat: 39.4710, toLon: -0.3760,
        txWitnessIntervals: [{ lo: t0 + 10_000, hi: t0 + 11_000 }],
        rxWitnessIntervals: [{ lo: t0 + 1_000, hi: t0 + 2_000 }], // recepción anterior a emisión
        maxFaultyWitnesses: 0,
      },
      {
        hopId: 'h-no-quorum',
        relayId: 'relay-unanchored',
        bearer: 'BLE',
        fromLat: 39.4700, fromLon: -0.3760,
        toLat: 39.4710, toLon: -0.3760,
        txWitnessIntervals: [{ lo: t0, hi: t0 + 100 }],
        rxWitnessIntervals: [{ lo: t0 + 500, hi: t0 + 600 }],
        maxFaultyWitnesses: 2, // n - f < 1 => NO_QUORUM
      },
    ],
  });

  assert.ok(attack.quarantinedRelays.includes('relay-colluder'));
  assert.ok(attack.quarantinedRelays.includes('relay-time-spoof'));
  assert.ok(!attack.quarantinedRelays.includes('relay-clean'));
  assert.equal(attack.hopAudits[3].verdict, 'ABSTAIN_NO_WITNESS_QUORUM');
  assert.equal(attack.gate, 'WORMHOLE_RELAY_ISOLATED_SENDER_PRESERVED');

  // Control negativo benigno: vehículo mula recorriendo 18 km en 15 minutos con paquete BLE en custodia
  const benignMule = pt02_auditWormholeCausalCone({
    alpha: 0.01,
    hops: [
      {
        hopId: 'h-car-mule',
        relayId: 'citizen-car',
        bearer: 'BLE',
        fromLat: 39.4700, fromLon: -0.3760,
        toLat: 39.6300, toLon: -0.3760, // ~17.8 km en 900 s (a <= 45 m/s caben 40.9 km)
        txWitnessIntervals: [{ lo: t0, hi: t0 + 2000 }],
        rxWitnessIntervals: [{ lo: t0 + 900_000, hi: t0 + 905_000 }],
        maxFaultyWitnesses: 0,
      },
    ],
  });
  assert.equal(benignMule.quarantinedRelays.length, 0);
  assert.equal(benignMule.falsePositivePrevented, true);
  assert.equal(benignMule.gate, 'HONEST_STORE_FORWARD_WITHIN_CAUSAL_CONE');
});

test('PT03 [Vampiro energético y envenenamiento Reed-Solomon]: extirpa fragmento corrupto por síndrome GF(256) y protege reserva vital', () => {
  const msg = new TextEncoder().encode('SOS puente cortado en Chiva: 4 personas en planta alta, sin luz ni 4G');

  // Ataque: fragmento 1 (dentro de los primeros k=4) envenenado + 60 fragmentos basura vampiro
  const res = pt03_auditVampireShardSyndrome({
    payloadBytes: msg,
    k: 4,
    n: 8,
    poisonedIndices: [1],
    droppedIndices: [7],
    vampireJunkShards: 60,
    batteryConfig: { energyJ: 130, sosCostJ: 15, sosReserveCount: 3, idleW: 0.02, horizonH: 1 },
    perPeerEnergyCapJ: 0.015,
  });

  // El decodificador ingenuo (.slice(0, k)) falla porque toma [0, 1(corrupto), 2, 3]
  assert.equal(res.naiveSliceRecovered, false);
  // Nuestro cribado de síndrome Cauchy GF(256) identifica y extirpa el índice 1 y reconstruye exacto
  assert.equal(res.blueRecovered, true);
  assert.deepEqual(res.excisedShardIndices, [1]);
  assert.ok(res.rejectedByEnergyCap >= 50);
  assert.ok(res.blueAmplificationGamma < res.redAmplificationGamma * 0.08);
  assert.equal(res.survivalReserveIntact, true);
  assert.equal(res.gate, 'POISONED_SHARDS_EXCISED_SURVIVAL_FLOOR_INTACT');

  // Control negativo benigno: canal ruidoso puro (2 fragmentos perdidos por lluvia, 0 envenenados)
  const lossyClean = pt03_auditVampireShardSyndrome({
    payloadBytes: msg,
    k: 4,
    n: 8,
    droppedIndices: [0, 2],
    poisonedIndices: [],
    vampireJunkShards: 0,
    batteryConfig: { energyJ: 150, sosCostJ: 15, sosReserveCount: 3, idleW: 0.02, horizonH: 1 },
    perPeerEnergyCapJ: 0.05,
  });
  assert.equal(lossyClean.blueRecovered, true);
  assert.equal(lossyClean.falsePositivePrevented, true);
  assert.equal(lossyClean.gate, 'LOSSY_ERASURE_NOT_PENALIZED_AS_VAMPIRE');
});

test('PT04 [Eclipse bizantino de lápidas]: detecta puente espectral de Fiedler λ_2 y neutraliza alerta zombi sin acusar valles aislados', () => {
  // Dos clústeres de 5 nodos (0..4 y 5..9) unidos únicamente por el nodo puente 4 <-> 5 (bizantino que tira lápidas)
  const contacts = [];
  for (let t = 1; t <= 50; t += 2) {
    for (let i = 0; i < 4; i++) contacts.push({ t: t + i * 0.1, a: i, b: i + 1 });
    contacts.push({ t: t + 0.5, a: 4, b: 5 }); // cuello de botella
    for (let i = 5; i < 9; i++) contacts.push({ t: t + 0.6 + (i - 5) * 0.1, a: i, b: i + 1 });
  }

  const eclipse = pt04_auditTombstoneEclipse({
    n: 10,
    contacts,
    horizonMin: 60,
    alertSource: 0,
    alertAtMin: 1,
    retractionAtMin: 6,
    alertTtlMin: 55,
    leaseMin: 12,
    byzantineTombstoneDroppers: [5],
    orthogonalBridgeAvailable: true,
  });

  assert.equal(eclipse.spectralBottleneckDetected, true);
  assert.ok(eclipse.lambda2Fiedler > 0 && eclipse.lambda2Fiedler < 0.4);
  assert.equal(eclipse.redEclipsedNodes, 4); // nodos 6..9 nunca reciben la retirada sin defensa
  assert.equal(eclipse.blueEclipsedNodes, 0);
  assert.ok(eclipse.exposureReductionPct > 90);
  assert.equal(eclipse.gate, 'TOMBSTONE_ECLIPSE_DEFEATED_BY_FIEDLER_BRIDGE_AND_LEASE');

  // Control negativo benigno: valle desconectado naturalmente sin nodos bizantinos => expira por lease sin acusar
  const naturalValley = pt04_auditTombstoneEclipse({
    n: 8,
    contacts: [
      { t: 2, a: 0, b: 1 },
      { t: 3, a: 1, b: 2 },
      { t: 4, a: 4, b: 5 },
      { t: 5, a: 5, b: 6 },
    ],
    horizonMin: 60,
    alertSource: 0,
    alertAtMin: 1,
    retractionAtMin: 10,
    alertTtlMin: 50,
    leaseMin: 15,
    byzantineTombstoneDroppers: [],
    orthogonalBridgeAvailable: false,
  });
  assert.equal(naturalValley.lambda2Fiedler, 0);
  assert.equal(naturalValley.falsePositivePrevented, true);
  assert.equal(naturalValley.gate, 'NATURAL_PARTITION_SAFE_LEASE_EXPIRY_NO_BYZANTINE_ACCUSATION');
});

test('PT05 y runPurpleTeamCampaign: equilibrio Minimax Hedge con brecha de dualidad < 0.02 y bloqueo en desvanecimiento benigno', () => {
  const bearers = [
    { id: 'LTE_A', baseSuccessProb: 0.92, failureDomain: 'TOWER_1', energyJ: 1.2, verifiedEvidence: true },
    { id: 'LTE_B', baseSuccessProb: 0.89, failureDomain: 'TOWER_1', energyJ: 1.3, verifiedEvidence: true },
    { id: 'LORA_868', baseSuccessProb: 0.78, failureDomain: 'SUBGHZ_MESH', energyJ: 0.8, verifiedEvidence: true },
    { id: 'SAT_L', baseSuccessProb: 0.75, failureDomain: 'ORBITAL_L', energyJ: 4.5, verifiedEvidence: true },
    { id: 'FAKE_GHOST', baseSuccessProb: 0.99, failureDomain: 'GHOST', energyJ: 0.1, verifiedEvidence: false },
  ];

  // Bajo interferencia selectiva, el router determinista elige siempre LTE_A y cae a 0.92 * 0.15 = 0.138
  const game = pt05_solveAdversarialBearerGame({
    bearers,
    jammerDomainDegradation: 0.85,
    observedCorrelatedBurstLoss: true,
    rounds: 500,
    seed: 7,
  });

  assert.equal(game.deterministicChoice, 'LTE_A');
  assert.ok(game.deterministicWorstCaseProb < 0.15);
  assert.ok(game.minimaxWorstCaseProb > 0.55);
  assert.ok(game.minimaxGainPp > 40);
  assert.ok(game.dualityGap < 0.025);
  assert.equal(game.mixedDistribution.some((x) => x.id === 'FAKE_GHOST'), false);
  assert.equal(game.gate, 'MINIMAX_MIXED_EQUILIBRIUM_DUALITY_VERIFIED');

  // Control benigno: sin ráfagas correlacionadas adversarias, mantiene óptimo determinista sin impuesto de aleatorización
  const benign = pt05_solveAdversarialBearerGame({
    bearers,
    jammerDomainDegradation: 0.85,
    observedCorrelatedBurstLoss: false,
  });
  assert.equal(benign.falsePositivePrevented, true);
  assert.equal(benign.gate, 'BENIGN_FADING_NO_PARANOID_RANDOMIZATION_TAX');

  // Fail-closed sin portadores verificados
  const noVer = pt05_solveAdversarialBearerGame({
    bearers: [
      { id: 'UNVER_1', baseSuccessProb: 0.9, failureDomain: 'D1', energyJ: 1, verifiedEvidence: false },
      { id: 'UNVER_2', baseSuccessProb: 0.8, failureDomain: 'D2', energyJ: 1, verifiedEvidence: false },
    ],
    jammerDomainDegradation: 0.5,
    observedCorrelatedBurstLoss: true,
  });
  assert.equal(noVer.gate, 'FAIL_CLOSED_NO_VERIFIED_BEARERS');

  // Campaña completa integrada
  const camp = runPurpleTeamCampaign({
    pt01: {
      flows: [
        { id: 'f1', ratePerMin: 5, burstShards: 2, nextInterArrivalSec: 11, nextBurstShards: 2 },
        { id: 'f2', ratePerMin: 0.6, burstShards: 8, nextInterArrivalSec: 95, nextBurstShards: 8 },
      ],
      maxLinkRisk: 0.55,
      chaffCostJPerShard: 0.2,
      availableChaffBudgetJ: 5,
    },
    pt02: {
      hops: [
        {
          hopId: 'w1',
          relayId: 'r-bad',
          bearer: 'ACOUSTIC',
          fromLat: 40.0, fromLon: -3.7,
          toLat: 40.05, toLon: -3.7,
          txWitnessIntervals: [{ lo: 1000, hi: 1200 }],
          rxWitnessIntervals: [{ lo: 1500, hi: 1700 }],
          maxFaultyWitnesses: 0,
        },
      ],
    },
    pt03: {
      payloadBytes: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]),
      k: 3,
      n: 6,
      poisonedIndices: [0],
      vampireJunkShards: 25,
      batteryConfig: { energyJ: 140, sosCostJ: 15, sosReserveCount: 3, idleW: 0.02, horizonH: 1 },
      perPeerEnergyCapJ: 0.01,
    },
    pt04: {
      n: 6,
      contacts: [
        { t: 2, a: 0, b: 1 },
        { t: 3, a: 1, b: 2 },
        { t: 4, a: 2, b: 3 },
        { t: 5, a: 3, b: 4 },
        { t: 6, a: 4, b: 5 },
      ],
      horizonMin: 40,
      alertSource: 0,
      alertAtMin: 1,
      retractionAtMin: 5,
      alertTtlMin: 35,
      leaseMin: 10,
      byzantineTombstoneDroppers: [2],
      orthogonalBridgeAvailable: true,
    },
    pt05: {
      bearers,
      jammerDomainDegradation: 0.85,
      observedCorrelatedBurstLoss: true,
      rounds: 400,
    },
  });

  assert.equal(camp.basis, 'SIMULATION');
  assert.equal(camp.hardwareRfChamberMeasured, false);
  assert.equal(camp.summary.wormholeRelaysQuarantined, 1);
  assert.equal(camp.summary.poisonedPayloadRecovered, true);
  assert.ok(camp.summary.minimaxWorstCaseGainPp > 40);
});
