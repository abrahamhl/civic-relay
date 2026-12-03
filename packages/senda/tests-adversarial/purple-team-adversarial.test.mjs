import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pt01_auditEpochLinkability,
  pt02_auditWormholeCausalCone,
  pt03_auditVampireShardSyndrome,
  pt04_auditTombstoneEclipse,
  pt05_solveAdversarialBearerGame,
} from '../src/purple-team-propagation.mjs';
import { rng } from '../src/offline-alert-sim.mjs';

test('adversarial PT03: autenticación completa de cualquier fragmento envenenado individual i ∈ [0, n-1]', async () => {
  const payload = new TextEncoder().encode('Evacuación urgente sector barranco del Poyo: pasarela bloqueada, subir a cota segura');
  const k = 4, n = 8;
  for (let poisonedIdx = 0; poisonedIdx < n; poisonedIdx++) {
    const out = await pt03_auditVampireShardSyndrome({
      payloadBytes: payload,
      k,
      n,
      poisonedIndices: [poisonedIdx],
      vampireJunkShards: 20,
      batteryConfig: { energyJ: 140, sosCostJ: 15, sosReserveCount: 3, idleW: 0.02, horizonH: 1 },
      perPeerEnergyCapJ: 0.02,
      authKey: new Uint8Array(32).fill(9),
    });
    assert.equal(out.blueRecovered, true, `falló al extirpar el índice ${poisonedIdx}`);
    assert.ok(out.authRejectedShardIndices.includes(poisonedIdx) || out.sketchExcisedShardIndices.includes(poisonedIdx));
    assert.equal(out.survivalReserveIntact, true);
  }
});

test('adversarial PT05: 30 juegos suma-cero aleatorios verifican certificado de dualidad de von Neumann y superan o igualan al determinista', () => {
  const rand = rng(20261203);
  for (let trial = 0; trial < 30; trial++) {
    const m = 3 + (trial % 4);
    const domains = ['DOM_CELL', 'DOM_MESH', 'DOM_SAT'];
    const bearers = Array.from({ length: m }, (_, i) => ({
      id: `B_${i}`,
      baseSuccessProb: 0.55 + 0.4 * rand(),
      failureDomain: domains[i % domains.length],
      energyJ: 0.5 + 3 * rand(),
      verifiedEvidence: true,
    }));
    const res = pt05_solveAdversarialBearerGame({
      bearers,
      jammerDomainDegradation: 0.6 + 0.35 * rand(),
      observedCorrelatedBurstLoss: true,
      rounds: 2000,
      seed: trial + 1,
    });
    assert.ok(res.dualityGap < 0.03, `brecha de dualidad excesiva en ensayo ${trial}: ${res.dualityGap}`);
    assert.ok(res.gapVsLP < 0.03, `brecha frente a LP excesiva en ensayo ${trial}: ${res.gapVsLP}`);
    assert.ok(
      res.minimaxWorstCaseProb + 1e-3 >= res.deterministicWorstCaseProb,
      `minimax peor que determinista en ensayo ${trial}`,
    );
  }
});

test('adversarial PT01 + PT02 + PT04: invariancia frente a ruido benigno (0 falsas alarmas en 25 semillas)', () => {
  const rand = rng(9911);
  for (let s = 0; s < 25; s++) {
    // Multitud simétrica de tamaño 3..6 => 0 chaff gastado
    const K = 3 + (s % 4);
    const rate = 1.5 + rand() * 3;
    const shards = 3 + (s % 5);
    const r1 = pt01_auditEpochLinkability({
      flows: Array.from({ length: K }, (_, i) => ({
        id: `id-${i}`,
        ratePerMin: rate,
        burstShards: shards,
        nextInterArrivalSec: 60 / rate,
        nextBurstShards: shards,
      })),
      maxLinkRisk: 0.4,
      chaffCostJPerShard: 0.3,
      availableChaffBudgetJ: 8,
    });
    assert.equal(r1.chaffInjectedShards, 0);
    assert.equal(r1.falsePositivePrevented, true);

    // Salto físico honesto dentro del cono causal => 0 cuarentenas
    const t0 = 1_700_000_000_000;
    const dtSec = 30 + rand() * 300;
    const distDeg = (Math.min(350 + 20 * dtSec, 4000) / 111_320) * 0.6;
    const r2 = pt02_auditWormholeCausalCone({
      alpha: 0.01,
      hops: [
        {
          hopId: `h-${s}`,
          relayId: `honest-${s}`,
          bearer: 'BLE',
          fromLat: 39.5, fromLon: -0.4,
          toLat: 39.5 + distDeg, toLon: -0.4,
          txWitnessIntervals: [{ lo: t0, hi: t0 + 1000 }],
          rxWitnessIntervals: [{ lo: t0 + dtSec * 1000, hi: t0 + dtSec * 1000 + 1500 }],
          maxFaultyWitnesses: 0,
        },
      ],
    });
    assert.equal(r2.quarantinedRelays.length, 0);
    assert.equal(r2.falsePositivePrevented, true);
  }

  // Grafo denso con encuentros periódicos sin atacantes bizantinos => convergencia nominal
  const denseContacts = [];
  for (let round = 0; round < 5; round++) {
    for (let i = 0; i < 6; i++) {
      for (let j = i + 1; j < 6; j++) denseContacts.push({ t: 2 + round * 4 + (i + j) * 0.2, a: i, b: j, ack: true });
    }
  }
  const r4 = pt04_auditTombstoneEclipse({
    n: 6,
    contacts: denseContacts,
    horizonMin: 30,
    alertSource: 0,
    alertAtMin: 1,
    retractionAtMin: 4,
    alertTtlMin: 25,
    leaseMin: 10,
    byzantineTombstoneDroppers: [],
    orthogonalBridgeAvailable: true,
  });
  assert.equal(r4.redEclipsedNodes, 0);
  assert.equal(r4.blueEclipsedNodes, 0);
});
