import { test } from 'node:test';
import assert from 'node:assert/strict';
import { add as hllAdd, emptySketch } from '../src/welfare-census.mjs';
import { EXAMPLE_LWR_HIGHWAY } from '../src/traffic-shockwave.mjs';
import {
  MASTER_TREE_SCHEMA,
  TREE_BRANCHES,
  correlateC01_HazardToTelecomPreemption,
  correlateC02_RogueCellToRoutingQuarantine,
  correlateC03_TomographyToFloodPocketPriority,
  correlateC04_ObservabilityCorrectedMissingBound,
  correlateC05_ShockwaveVsOppositeBleHorizon,
  correlateC06_WitnessClockToRevocationAndRendezvous,
  correlateC07_LineageAndBurstDeflatedTriage,
  correlateC08_BatteryPromiseModalityContraction,
  correlateC09_TopoRainToBearerInversion,
  correlateC10_HardwareToShaRealityVerdict,
  evaluateMasterTree,
} from '../src/master-tree.mjs';

test('C01 [Frente físico → Weibull baterías → Pre-emigración]: supera al enrutado reactivo y tiene control negativo a v=0', () => {
  // Frente corta suministro y la batería lleva 3.5 h descargándose (ventana de 3 h más): q_cell cae
  const hit = correlateC01_HazardToTelecomPreemption({
    frontDistanceM: 900,
    frontSpeedMPerS: 1.0,
    gridCutHoursElapsed: 3.5,
    backupType: 'BATTERY',
    messageWindowHours: 3.0,
    k: 3,
    cellShards: 2,
    orthShards: 4,
    cellConditionalP: 0.9,
    orthP: 0.82,
  });
  assert.equal(hit.gate, 'PREEMPTIVE_ORTHOGONAL_SHIFT_ACTIVE');
  assert.ok(hit.qCellHorizon < 0.5, `qCellHorizon=${hit.qCellHorizon}`);
  assert.ok(hit.coupledActualP > hit.uncoupledActualP + 0.40, `gain=${hit.deliveryGain}`);
  assert.equal(hit.basis, 'SIMULATION');

  // Control negativo: sin corte eléctrico y frente detenido → no pre-emigra innecesariamente
  const calm = correlateC01_HazardToTelecomPreemption({
    frontDistanceM: 20_000,
    frontSpeedMPerS: 0,
    gridCutHoursElapsed: 0,
    backupType: 'GENERATOR',
    messageWindowHours: 1.0,
    k: 3,
    cellShards: 4,
    orthShards: 0,
    cellConditionalP: 0.9,
    orthP: 0.8,
  });
  assert.equal(calm.gate, 'NO_PREEMPTION_NEEDED_STABLE_MAST');
  assert.equal(calm.falsePositivePrevented, true);
  assert.equal(calm.qCellHorizon, 1);
});

test('C02 [Antena clonada → Cuarentena celular]: bloquea con doble invariante y suprime falsos positivos de una sola métrica', () => {
  const params = { eta: 3.0, sigma: 4.0, maxRangeM: 1200, llrThreshold: 12, gridStepM: 250, extentM: 3000 };
  // Dos transmisores distantes con el mismo cellId (clon a 2800 m > 2*1200 m) + rebaja a 2G
  const cloneMeas = [
    { cellId: 'CELL-7', x: 100, y: 100, rsrp: -68 },
    { cellId: 'CELL-7', x: 150, y: 120, rsrp: -72 },
    { cellId: 'CELL-7', x: 2900, y: 2900, rsrp: -66 },
  ];
  const q = correlateC02_RogueCellToRoutingQuarantine({
    measurements: cloneMeas,
    detectorParams: params,
    cipherDowngradedTo2G: true,
    orthogonalAvailable: true,
  });
  assert.equal(q.quarantineActive, true);
  assert.equal(q.smsCleartextMetadataBlocked, true);
  assert.equal(q.gate, 'CELL_DOMAIN_QUARANTINED_METADATA_SEALED');

  // Trampa de falso positivo: una antena en (200,200) que cae con la distancia + un reflectante metálico en (1500,200)
  // dentro del alcance (< 2*1200 = 2400 m) que sube LLR pero SIN rebaja a 2G → no pone en cuarentena la red celular
  const shadowMeas = [
    { cellId: 'CELL-9', x: 200, y: 200, rsrp: -55 },
    { cellId: 'CELL-9', x: 500, y: 200, rsrp: -82 },
    { cellId: 'CELL-9', x: 750, y: 200, rsrp: -90 },
    { cellId: 'CELL-9', x: 900, y: 200, rsrp: -93 },
    { cellId: 'CELL-9', x: 1450, y: 200, rsrp: -56 },
    { cellId: 'CELL-9', x: 1500, y: 200, rsrp: -54 },
    { cellId: 'CELL-9', x: 1550, y: 200, rsrp: -56 },
    { cellId: 'CELL-9', x: 1800, y: 200, rsrp: -84 },
  ];
  const benign = correlateC02_RogueCellToRoutingQuarantine({
    measurements: shadowMeas,
    detectorParams: params,
    cipherDowngradedTo2G: false,
    orthogonalAvailable: true,
  });
  assert.equal(benign.quarantineActive, false);
  assert.equal(benign.falsePositivePrevented, true);
  assert.equal(benign.gate, 'SUPPRESSED_SINGLE_METRIC_NO_QUARANTINE');
});

test('C03 [Tomografía × Aislamiento viario]: prioriza doble incomunicación y se abstiene donde no hay telemetría', () => {
  const res = correlateC03_TomographyToFloodPocketPriority({
    tomographyInput: {
      segments: ['SEG_NORTE', 'SEG_SUR_INUNDADO', 'SEG_SIN_TRAFICO'],
      observations: [
        { path: ['SEG_NORTE'], outcome: 'DELIVERED', atMs: 1000 },
        { path: ['SEG_SUR_INUNDADO'], outcome: 'LOST', atMs: 1200 },
        { path: ['SEG_SUR_INUNDADO'], outcome: 'LOST', atMs: 1400 },
        { path: ['SEG_SUR_INUNDADO'], outcome: 'LOST', atMs: 1600 },
      ],
      window: { fromMs: 0, toMs: 2000 },
      priorDown: 0.35,
      lossNoise: 0.05,
      downThreshold: 0.8,
    },
    zones: [
      { zoneId: 'Z_NORTE', commSegment: 'SEG_NORTE', dryAccessPaths: 2, waterObserved: false, population: 1500 },
      { zoneId: 'Z_SUR', commSegment: 'SEG_SUR_INUNDADO', dryAccessPaths: 0, waterObserved: true, population: 2200 },
      { zoneId: 'Z_MUDA', commSegment: 'SEG_SIN_TRAFICO', dryAccessPaths: 0, waterObserved: true, population: 5000 },
    ],
  });
  assert.equal(res.topCriticalZone, 'Z_SUR');
  assert.equal(res.doubleIsolatedCount, 1);
  const muda = res.zones.find((z) => z.zoneId === 'Z_MUDA');
  assert.equal(muda.verdict, 'ABSTAIN_NO_COMM_TELEMETRY');
  assert.equal(muda.doubleIsolated, false);
});

test('C04 [Censo HLL + Chapman + Observabilidad]: bloquea falsa alarma de desaparecidos cuando la red cae', () => {
  let sA = emptySketch(), sB = emptySketch();
  for (let i = 0; i < 60; i++) sA = hllAdd(sA, `p-${i}`);
  for (let i = 30; i < 90; i++) sB = hllAdd(sB, `p-${i}`);

  // Si la red solo deja pasar el 8 % de los paquetes, NO hay 910 desaparecidos: hay apagón
  const lowObs = correlateC04_ObservabilityCorrectedMissingBound({
    sketchMesh: sA,
    sketchShelter: sB,
    censusPopulation: 1000,
    reachabilityRate: 0.08,
    minReachability: 0.2,
  });
  assert.equal(lowObs.gate, 'ABSTAIN_LOW_OBSERVABILITY_NOT_CASUALTIES');
  assert.equal(lowObs.correctedUnaccounted, null);
  assert.ok(lowObs.naiveFalseMissingAlarm > 850);

  // Con alcanzabilidad alta (0.85) y solapamiento suficiente, corrige el sesgo frente al conteo ingenuo
  let hA = emptySketch(), hB = emptySketch();
  for (let i = 0; i < 400; i++) hA = hllAdd(hA, `u-${i}`);
  for (let i = 150; i < 550; i++) hB = hllAdd(hB, `u-${i}`);
  const okObs = correlateC04_ObservabilityCorrectedMissingBound({
    sketchMesh: hA,
    sketchShelter: hB,
    censusPopulation: 700,
    reachabilityRate: 0.85,
  });
  assert.equal(okObs.gate, 'OBSERVABILITY_CALIBRATED_BOUND');
  assert.ok(okObs.correctedUnaccounted < okObs.naiveFalseMissingAlarm);
});

test('C05 [Onda LWR × Frenada × Calzada contraria]: frena ante cola móvil y suprime alarma en sentido opuesto', () => {
  // Mismo sentido: el accidente está a 460 m, pero tras 95 s la cola LWR ya creció hacia el conductor
  const sameDir = correlateC05_ShockwaveVsOppositeBleHorizon({
    distToIncidentM: 460,
    egoSpeedKmh: 110,
    incidentAgeS: 95,
    lwrParams: { ...EXAMPLE_LWR_HIGHWAY, blockedLanes: 2, demandVehPerHrLane: 1600 },
    frictionMu: 0.45,
    reactionTimeS: 1.5,
    relativeHeadingDeg: 4,
    oppositeRelaySpeedKmh: 100,
  });
  assert.equal(sameDir.driverAction, 'BRAKE_NOW');
  assert.ok(sameDir.staticIllusionErrorM > 300, 'la cola móvil acerca el impacto centenares de metros');
  assert.equal(sameDir.relayOutrunsShockwave, true);

  // Calzada contraria (~180°): actúa SOLO como portador silencioso, CERO falsas frenadas
  const oppDir = correlateC05_ShockwaveVsOppositeBleHorizon({
    distToIncidentM: 200,
    egoSpeedKmh: 110,
    incidentAgeS: 95,
    lwrParams: EXAMPLE_LWR_HIGHWAY,
    frictionMu: 0.45,
    reactionTimeS: 1.5,
    relativeHeadingDeg: 178,
    oppositeRelaySpeedKmh: 100,
  });
  assert.equal(oppDir.gate, 'CARRIER_ONLY_OPPOSITE_CARRIAGEWAY_NO_BRAKE_ALARM');
  assert.equal(oppDir.driverAction, 'CARRIER_SILENT');
  assert.equal(oppDir.falsePositivePrevented, true);
});

test('C06 [Marzullo × Revocación y Citas]: estrecha guarda con testigos honestos y rechaza bundle futuro o sin quórum', () => {
  const T = 1_764_760_000_000;
  const claims = [
    { claimedMs: T - 1000, heardAtLocalMs: 10_000, nowLocalMs: 11_000, skewMs: 400, driftPpm: 20 },
    { claimedMs: T - 950, heardAtLocalMs: 10_000, nowLocalMs: 11_000, skewMs: 400, driftPpm: 20 },
    { claimedMs: T - 1020, heardAtLocalMs: 10_000, nowLocalMs: 11_000, skewMs: 400, driftPpm: 20 },
    { claimedMs: T + 900_000, heardAtLocalMs: 10_000, nowLocalMs: 11_000, skewMs: 400, driftPpm: 20 }, // 1 mentiroso
  ];
  const res = correlateC06_WitnessClockToRevocationAndRendezvous({
    witnessClaims: claims,
    maxLiarsF: 1,
    fallbackMaxDriftMs: 30_000,
    bundleIssuedAtMs: T + 60_000, // adelantado maliciosamente 60 s
    crlRevokedFromMs: T + 999_999,
  });
  assert.equal(res.clockQuorum, true);
  assert.ok(res.guardReductionPct > 95, `reducción de guarda=${res.guardReductionPct}%`);
  assert.equal(res.gate, 'REJECTED_FUTURE_SKEW_BY_WITNESS_BOUND');
  assert.equal(res.bundleAccepted, false);
});

test('C07 [Linaje ATMS × Ráfagas coordinadas × Puerta 112]: desinfla cámara de eco y bloquea alerta pública sin ancla', () => {
  const obs = [
    { id: 'o1', source: 'USGS', subject: 'PUENTE_A3', predicate: 'estado', object: 'CORTADO' },
    { id: 'o2', source: 'GDACS', subject: 'PUENTE_A3', predicate: 'estado', object: 'CORTADO' },
    ...Array.from({ length: 12 }, (_, i) => ({
      id: `b${i}`, source: `bot_${i}`, subject: 'PUENTE_A3', predicate: 'estado', object: 'CORTADO',
    })),
  ];
  const r = correlateC07_LineageAndBurstDeflatedTriage({
    derivations: [['GDACS', 'USGS']],
    observations: obs,
    subject: 'PUENTE_A3',
    predicate: 'estado',
    confirmRoots: 3,
    burstClusterIds: Array.from({ length: 12 }, (_, i) => `bot_${i}`),
    institutionalAnchorAttested: false,
  });
  // 14 reportes brutos colapsan exactamente a 2 raíces independientes (USGS + ráfaga única)
  assert.equal(r.rawObservationCount, 14);
  assert.equal(r.effectiveIndependentRoots, 2);
  assert.equal(r.canPublicWarn, false);
  assert.equal(r.gate, 'BLOCKED_PUBLIC_WARN_NO_INSTITUTIONAL_ANCHOR');
});

test('C08 [Batería de supervivencia × Auditor × Contracción de modalidad]: contrae carga sin tocar la reserva vital', () => {
  const r = correlateC08_BatteryPromiseModalityContraction({
    energyJ: 130,
    sosCostJ: 15,
    sosReserveCount: 3, // 45 J
    idleW: 0.02,
    horizonH: 1,       // 72 J → reserva total = 117 J → presupuesto discrecional = 13 J
    paths: [
      { id: 'LORA', p0: 0.8, successes: 18, failures: 4, priorStrength: 4, latencyMs: 5000 },
      { id: 'BLE', p0: 0.75, successes: 15, failures: 5, priorStrength: 4, latencyMs: 8000 },
    ],
    credibility: 0.95,
    targetProbability: 0.90,
    deadlineMs: 30_000,
    shardEnergyJ: 2.0,
  });
  assert.equal(r.uncoupledWouldFailOrDrain, true, 'k=8 necesita >13 J y fallaría sin contracción');
  assert.ok(r.selectedPlan);
  assert.notEqual(r.selectedPlan.modality, 'PHOTO_TELEMETRY_12KB');
  assert.ok(r.selectedPlan.energyUsedJ <= r.discretionaryBudgetJ);
  assert.equal(r.ownSosGuaranteed, true);
});

test('C09 [Terreno P.526 × Lluvia P.838]: invierte el portador óptimo entre aguacero en cañón y cresta despejada', () => {
  const canyonStorm = correlateC09_TopoRainToBearerInversion({
    rainRateMmHr: 90,
    ridgeObstructionFresnelV: -0.5,
    skyViewFactor: 0.15,
    liveRssiMeasured: false,
  });
  const openRidge = correlateC09_TopoRainToBearerInversion({
    rainRateMmHr: 0,
    ridgeObstructionFresnelV: 3.2, // cresta severa para radio terrestre a larga distancia
    skyViewFactor: 0.98,
    liveRssiMeasured: false,
  });
  assert.equal(canyonStorm.topBearer, 'LORA_SUBGHZ_868');
  assert.notEqual(openRidge.topBearer, 'LORA_SUBGHZ_868');
  assert.equal(canyonStorm.basis, 'SIMULATION');
});

test('C10 y evaluateMasterTree: veredicto físico fail-closed ante transporte desconectado o sin auditoría', () => {
  const disconnected = correlateC10_HardwareToShaRealityVerdict({
    bearerFlags: { supported: true, available: false },
    routeEvidence: { kind: 'SIMULATION', basis: 'SIMULATION' },
    nowMs: 1_764_760_000_000,
    artifactShaMatched: false,
    ledgerHeadPinned: true,
    physicalDevicesCount: 0,
    independentAuditSigned: false,
  });
  assert.equal(disconnected.verdict, 'BLOCKED_HARDWARE_OR_GATT_DISCONNECTED');
  assert.equal(disconnected.operationalReady, false);
  assert.ok(disconnected.blockers.includes('PHYSICAL_DEVICES_LT_2'));

  // Árbol completo ejecuta las 10 correlaciones de golpe sin errores
  let sA = emptySketch(), sB = emptySketch();
  for (let i = 0; i < 50; i++) { sA = hllAdd(sA, `x-${i}`); sB = hllAdd(sB, `x-${i}`); }
  const tree = evaluateMasterTree({
    c01: { frontDistanceM: 800, frontSpeedMPerS: 1, gridCutHoursElapsed: 3, backupType: 'BATTERY', messageWindowHours: 3, k: 3, cellShards: 2, orthShards: 4, cellConditionalP: 0.9, orthP: 0.8 },
    c02: { measurements: [{ cellId: 'C1', x: 0, y: 0, rsrp: -70 }, { cellId: 'C1', x: 3000, y: 0, rsrp: -70 }], detectorParams: { eta: 3, sigma: 4, maxRangeM: 1000, llrThreshold: 10, gridStepM: 500, extentM: 3000 }, cipherDowngradedTo2G: true },
    c03: { tomographyInput: { segments: ['S1'], observations: [{ path: ['S1'], outcome: 'LOST', atMs: 500 }], window: { fromMs: 0, toMs: 1000 }, priorDown: 0.5, lossNoise: 0.05, downThreshold: 0.7 }, zones: [{ zoneId: 'Z1', commSegment: 'S1', dryAccessPaths: 0, waterObserved: true, population: 1000 }] },
    c04: { sketchMesh: sA, sketchShelter: sB, censusPopulation: 500, reachabilityRate: 0.1 },
    c05: { distToIncidentM: 300, egoSpeedKmh: 100, incidentAgeS: 60, lwrParams: EXAMPLE_LWR_HIGHWAY, frictionMu: 0.5, reactionTimeS: 1.5, relativeHeadingDeg: 180, oppositeRelaySpeedKmh: 100 },
    c06: { witnessClaims: [{ claimedMs: 10_000, heardAtLocalMs: 100, nowLocalMs: 200, skewMs: 50, driftPpm: 10 }], maxLiarsF: 0, fallbackMaxDriftMs: 10_000, bundleIssuedAtMs: 20_000, crlRevokedFromMs: 50_000 },
    c07: { derivations: [], observations: [{ id: '1', source: 'S', subject: 'A', predicate: 'p', object: 'v' }], subject: 'A', predicate: 'p', confirmRoots: 2 },
    c08: { energyJ: 130, sosCostJ: 15, sosReserveCount: 3, idleW: 0.02, horizonH: 1, paths: [{ id: 'P1', p0: 0.85, successes: 20, failures: 2, priorStrength: 4, latencyMs: 1000 }], credibility: 0.9, targetProbability: 0.9, deadlineMs: 10_000, shardEnergyJ: 2 },
    c09: { rainRateMmHr: 80, ridgeObstructionFresnelV: -0.5, skyViewFactor: 0.2 },
    c10: { bearerFlags: { supported: true, available: false }, routeEvidence: null, nowMs: 1000 },
  });
  assert.equal(tree.schema, MASTER_TREE_SCHEMA);
  assert.equal(tree.branches.length, 6);
  assert.equal(tree.correlations.length, 10);
  assert.equal(tree.operationalReady, false);
  assert.equal(tree.basis, 'SIMULATION');
});
