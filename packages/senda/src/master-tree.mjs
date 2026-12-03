// @ts-check
/**
 * SENDA · Árbol Maestro de Convergencia Causal y Epistémica (TREE-01).
 *
 * Cierra la brecha estructural señalada en la auditoría externa: conecta los motores verificados
 * del repositorio (física de amenazas, supervivencia eléctrica de torres, detección de antenas
 * clonadas, tomografía booleana de acuses, censo HLL + captura-recaptura, ondas de choque LWR,
 * reloj de testigos de Marzullo, grafo de linaje ATMS, suelo energético de supervivencia, física
 * ITU-R P.526/P.838 y contrato CLA/PCI) en DIEZ CORRELACIONES TRANSVERSALES (C01..C10).
 *
 * Reglas innegociables (CLAUDE.md §1):
 *  - Prohibido renombrar algoritmos clásicos como invenciones: cada correlación declara sus ladrillos
 *    clásicos (`priorArt`) y qué acoplamiento entre dominios ejecuta (`coupling`).
 *  - Toda correlación incluye una PUERTA ANTI-FALSOS POSITIVOS / ANTI-ALUCINACIÓN (`gate`): si falta
 *    observabilidad, quórum, múltiples invariantes o hardware real, se abstiene o bloquea la alarma.
 *  - Ningún parámetro físico sin fuente lleva valor oculto; el veredicto físico global (`C10`) jamás
 *    devuelve `OPERATIONAL_FIELD_VERIFIED` sin hardware conectado, ACK remoto, SHA de binario y ledger fijado.
 */
import { survival, BACKUP } from './blackout.mjs';
import { detectRogueCells } from './rogue-cell-detector.mjs';
import { inferOutage, STATUS as OUTAGE_STATUS } from './outage-tomography.mjs';
import { estimate as hllEstimate, merge as hllMerge } from './welfare-census.mjs';
import { chapman } from './capture-recapture.mjs';
import { movingQueueIntercept } from './traffic-shockwave.mjs';
import { witnessInterval, marzullo } from './witness-clock.mjs';
import { createEvidenceGraph } from './evidence-graph.mjs';
import { deriveConfidence } from './analytic-dictamen.mjs';
import { createSurvivalRelay } from './survival-relay.mjs';
import { posteriorReliability } from './delivery-assurance.mjs';
import { convolve, minBudgetForTarget } from './deadline-redundancy.mjs';
import { computeRainAttenuation, computeFadingOutageAndCapacity, computeKnifeEdgeLossDb } from './telecom-mathematical-physics.mjs';
import { deriveBearerState } from './cla.mjs';
import { classifyRoute } from './route-class.mjs';

export const MASTER_TREE_SCHEMA = 'senda-master-convergence-tree/v1';

export const TREE_BRANCHES = Object.freeze([
  { id: 'B1_HAZARD_PHYSICS', label: 'Física de amenazas y terreno', modules: ['blackout.mjs', 'traffic-shockwave.mjs', 'telecom-mathematical-physics.mjs'] },
  { id: 'B2_ADAPTIVE_NET', label: 'Red adaptativa multi-portador', modules: ['adaptive-router.mjs', 'deadline-redundancy.mjs', 'cla.mjs', 'survival-relay.mjs'] },
  { id: 'B3_CRYPTO_RF_TRUST', label: 'Confianza cripto, tiempo y RF', modules: ['rogue-cell-detector.mjs', 'witness-clock.mjs', 'route-class.mjs'] },
  { id: 'B4_SITUATIONAL_INTEL', label: 'Inteligencia, tomografía y linaje', modules: ['outage-tomography.mjs', 'evidence-graph.mjs', 'analytic-dictamen.mjs'] },
  { id: 'B5_POPULATION_OPS', label: 'Censo sin red y coordinación 112', modules: ['welfare-census.mjs', 'capture-recapture.mjs', 'delivery-state.mjs'] },
  { id: 'B6_PHYSICAL_VERDICT', label: 'Veredicto físico y custodia SHA', modules: ['cla.mjs', 'validate-field-evidence', 'senda-pci/ledger'] },
]);

/** C01 · Cinemática del frente físico × Supervivencia Weibull de baterías → Pre-emigración de portadores. */
export function correlateC01_HazardToTelecomPreemption({
  frontDistanceM, frontSpeedMPerS, gridCutHoursElapsed, backupType, messageWindowHours,
  k, cellShards, orthShards, cellConditionalP, orthP, measured = false,
}) {
  if (!(frontDistanceM >= 0) || !(frontSpeedMPerS >= 0) || !(gridCutHoursElapsed >= 0) || !(messageWindowHours > 0)) {
    throw new RangeError('C01: cinemática o tiempos fuera de dominio');
  }
  const profile = BACKUP[backupType];
  if (!profile) throw new RangeError(`C01: backupType desconocido (${backupType})`);

  const arrivalHours = frontSpeedMPerS > 0 ? (frontDistanceM / frontSpeedMPerS) / 3600 : Infinity;
  const frontHitsInWindow = arrivalHours <= messageWindowHours;
  const sNow = gridCutHoursElapsed > 0 ? survival(gridCutHoursElapsed, profile) : 1;
  const sEnd = gridCutHoursElapsed > 0
    ? survival(gridCutHoursElapsed + messageWindowHours, profile)
    : (frontHitsInWindow ? survival(messageWindowHours - arrivalHours, profile) : 1);
  const qCellHorizon = frontHitsInWindow && backupType === 'NONE' ? 0 : Math.min(1, sNow > 0 ? sEnd / sNow : 0);

  // Baseline reactivo: cree que la antena sigue con q=1 porque AHORA da ping, y mete todo en celular.
  const totalBudget = cellShards + orthShards;
  const reactiveDist = convolve(new Float64Array([1, ...new Array(k).fill(0)]), totalBudget, cellConditionalP, k);
  const reactiveActualP = qCellHorizon * reactiveDist[k];

  // Plan acoplado: desplaza fragmentos a vía ortogonal antes de que llegue el frente / caiga la batería.
  const cellDist = convolve(new Float64Array([1, ...new Array(k).fill(0)]), cellShards, cellConditionalP, k);
  const cellMarg = new Float64Array(k + 1);
  cellMarg[0] = (1 - qCellHorizon) + qCellHorizon * cellDist[0];
  for (let j = 1; j <= k; j++) cellMarg[j] = qCellHorizon * cellDist[j];
  const coupledDist = convolve(cellMarg, orthShards, orthP, k);
  const coupledP = coupledDist[k];

  const preempted = qCellHorizon < 0.85 && orthShards > 0;
  return {
    id: 'C01',
    fromBranch: 'B1_HAZARD_PHYSICS',
    toBranch: 'B2_ADAPTIVE_NET',
    priorArt: 'Weibull battery survival + Cauchy RS Poisson-binomial convolution',
    gate: !preempted ? 'NO_PREEMPTION_NEEDED_STABLE_MAST' : 'PREEMPTIVE_ORTHOGONAL_SHIFT_ACTIVE',
    falsePositivePrevented: !preempted,
    arrivalHours: Number.isFinite(arrivalHours) ? +arrivalHours.toFixed(2) : null,
    qCellHorizon: +qCellHorizon.toFixed(4),
    uncoupledActualP: +reactiveActualP.toFixed(4),
    coupledActualP: +coupledP.toFixed(4),
    deliveryGain: +(coupledP - reactiveActualP).toFixed(4),
    basis: measured ? 'MEASURED' : 'SIMULATION',
  };
}

/** C02 · Detector físico de antena clonada × Cuarentena de dominio celular y sellado de metadatos. */
export function correlateC02_RogueCellToRoutingQuarantine({
  measurements, detectorParams, cipherDowngradedTo2G = false, orthogonalAvailable = true,
}) {
  const screen = detectRogueCells(measurements, detectorParams);
  const flaggedCells = screen.cells.filter((c) => c.flagged);
  // Puerta anti-falso positivo: un pico aislado de RSRP sin imposibilidad espacial ni LLR multi-transmisor
  // (p. ej. doblar una esquina con línea de vista) JAMÁS pone en cuarentena la red celular.
  const multiInvariantAnomaly = flaggedCells.some(
    (c) => c.reasons.includes('SPATIALLY_IMPOSSIBLE') || (c.reasons.includes('TWO_TRANSMITTERS_EXPLAIN_BETTER') && cipherDowngradedTo2G),
  );
  const quarantine = multiInvariantAnomaly && orthogonalAvailable;
  return {
    id: 'C02',
    fromBranch: 'B3_CRYPTO_RF_TRUST',
    toBranch: 'B2_ADAPTIVE_NET',
    priorArt: 'SeaGlass log-distance LLR screening (Ney et al. 2017) + 2G cipher-downgrade invariant',
    gate: quarantine
      ? 'CELL_DOMAIN_QUARANTINED_METADATA_SEALED'
      : (flaggedCells.length > 0 && !multiInvariantAnomaly ? 'SUPPRESSED_SINGLE_METRIC_NO_QUARANTINE' : 'CLEAN_CELL_CONSISTENT'),
    falsePositivePrevented: flaggedCells.length > 0 && !multiInvariantAnomaly,
    quarantineActive: quarantine,
    smsCleartextMetadataBlocked: quarantine,
    maxLlr: screen.cells.reduce((m, c) => Math.max(m, c.llr), 0),
    flaggedCount: flaggedCells.length,
    basis: 'SIMULATION',
  };
}

/** C03 · Tomografía booleana de apagón × Aislamiento viario por agua → Prioridad de doble incomunicación. */
export function correlateC03_TomographyToFloodPocketPriority({ tomographyInput, zones }) {
  const tom = inferOutage(tomographyInput);
  const bySeg = new Map(tom.segments.map((s) => [s.segment, s]));
  const ranked = zones.map((z) => {
    const seg = bySeg.get(z.commSegment);
    if (!seg || seg.status === OUTAGE_STATUS.NO_DATA) {
      return {
        zoneId: z.zoneId,
        verdict: 'ABSTAIN_NO_COMM_TELEMETRY',
        doubleIsolated: false,
        priorityScore: 0,
        falsePositivePrevented: true,
      };
    }
    const pDown = seg.status === OUTAGE_STATUS.PROVEN_UP
      ? 0
      : (seg.pDown ?? seg.pDownGroupMember ?? tomographyInput.priorDown);
    const roadCut = z.dryAccessPaths === 0 && z.waterObserved === true;
    const doubleIsolated = roadCut && pDown >= tomographyInput.downThreshold;
    return {
      zoneId: z.zoneId,
      commStatus: seg.status,
      pCommDown: +pDown.toFixed(4),
      roadCut,
      doubleIsolated,
      verdict: doubleIsolated ? 'CONFIRMED_DOUBLE_ISOLATION_DISPATCH_MULE' : (roadCut ? 'PHYSICAL_CUT_COMM_ALIVE' : 'ACCESSIBLE'),
      priorityScore: +(pDown * (roadCut ? 1 : 0.15) * Math.log10(Math.max(10, z.population))).toFixed(4),
      falsePositivePrevented: seg.status === OUTAGE_STATUS.PROVEN_UP || seg.status === OUTAGE_STATUS.AMBIGUOUS_GROUP,
    };
  }).sort((a, b) => b.priorityScore - a.priorityScore);

  return {
    id: 'C03',
    fromBranch: 'B4_SITUATIONAL_INTEL',
    toBranch: 'B5_POPULATION_OPS',
    priorArt: 'Authenticated boolean network tomography + multi-source Dijkstra road-cut',
    gate: ranked.some((r) => r.verdict === 'ABSTAIN_NO_COMM_TELEMETRY') ? 'NO_TELEMETRY_POCKETS_HELD_FROM_FALSE_BLACKOUT' : 'ALL_ZONES_IDENTIFIED',
    falsePositivePrevented: ranked.some((r) => r.falsePositivePrevented),
    topCriticalZone: ranked[0]?.zoneId ?? null,
    doubleIsolatedCount: ranked.filter((r) => r.doubleIsolated).length,
    zones: ranked,
    basis: 'SIMULATION',
  };
}

/** C04 · Censo HLL «Estoy bien» + Captura-Recaptura + Observabilidad de red → Cota sin falsos desaparecidos. */
export function correlateC04_ObservabilityCorrectedMissingBound({
  sketchMesh, sketchShelter, censusPopulation, reachabilityRate, minReachability = 0.2, minOverlap = 8,
}) {
  if (!(censusPopulation > 0) || !(reachabilityRate >= 0 && reachabilityRate <= 1)) {
    throw new RangeError('C04: población o alcanzabilidad fuera de dominio');
  }
  const nA = hllEstimate(sketchMesh).estimate;
  const nB = hllEstimate(sketchShelter).estimate;
  const nUnion = hllEstimate(hllMerge(sketchMesh, sketchShelter)).estimate;
  const overlap = Math.max(0, nA + nB - nUnion);

  // Fallo clásico sin acoplar: resta directamente P_censo - |A ∪ B| y declara cientos de "desaparecidos"
  // cuando en realidad la red de esa zona solo dejó pasar el 10 % de los paquetes.
  const naiveUnaccounted = Math.max(0, Math.round(censusPopulation - nUnion));

  if (reachabilityRate < minReachability) {
    return {
      id: 'C04',
      fromBranch: 'B4_SITUATIONAL_INTEL',
      toBranch: 'B5_POPULATION_OPS',
      priorArt: 'HyperLogLog CRDT (Flajolet 2007) + Chapman (1951) + censoring deconvolution',
      gate: 'ABSTAIN_LOW_OBSERVABILITY_NOT_CASUALTIES',
      falsePositivePrevented: true,
      observedSafeUnion: Math.round(nUnion),
      naiveFalseMissingAlarm: naiveUnaccounted,
      correctedUnaccounted: null,
      basis: 'SIMULATION',
    };
  }
  if (overlap < minOverlap) {
    return {
      id: 'C04',
      fromBranch: 'B4_SITUATIONAL_INTEL',
      toBranch: 'B5_POPULATION_OPS',
      priorArt: 'HyperLogLog CRDT (Flajolet 2007) + Chapman (1951)',
      gate: 'ABSTAIN_LOW_SKETCH_OVERLAP',
      falsePositivePrevented: true,
      observedSafeUnion: Math.round(nUnion),
      naiveFalseMissingAlarm: naiveUnaccounted,
      correctedUnaccounted: null,
      basis: 'SIMULATION',
    };
  }
  const ch = chapman(nA, nB, overlap);
  const deconvolvedSafe = Math.min(censusPopulation, nUnion / reachabilityRate);
  const correctedUnaccounted = Math.max(0, Math.round(Math.min(ch.N - nUnion, censusPopulation - deconvolvedSafe)));
  return {
    id: 'C04',
    fromBranch: 'B4_SITUATIONAL_INTEL',
    toBranch: 'B5_POPULATION_OPS',
    priorArt: 'HyperLogLog CRDT + Chapman estimator + packet-reachability censoring correction',
    gate: 'OBSERVABILITY_CALIBRATED_BOUND',
    falsePositivePrevented: naiveUnaccounted > correctedUnaccounted,
    observedSafeUnion: Math.round(nUnion),
    naiveFalseMissingAlarm: naiveUnaccounted,
    correctedUnaccounted,
    falseAlarmReduction: naiveUnaccounted - correctedUnaccounted,
    basis: 'SIMULATION',
  };
}

/** C05 · Onda de choque LWR × Distancia de frenado física × Gossip BLE en calzada contraria. */
export function correlateC05_ShockwaveVsOppositeBleHorizon({
  distToIncidentM, egoSpeedKmh, incidentAgeS, lwrParams, frictionMu, reactionTimeS,
  relativeHeadingDeg, oppositeRelaySpeedKmh,
}) {
  if (!(frictionMu > 0 && frictionMu <= 1.2) || !(reactionTimeS > 0)) {
    throw new RangeError('C05: adherencia μ y tiempo de reacción deben declararse');
  }
  const headingDiff = Math.abs((((relativeHeadingDeg % 360) + 540) % 360) - 180);
  // relativeHeadingDeg = 0 mismo sentido; ~180 sentido contrario → puerta dura anti-falsa frenada
  const isOppositeCarriageway = Math.abs(((relativeHeadingDeg % 360) + 360) % 360) > 90
    && Math.abs(((relativeHeadingDeg % 360) + 360) % 360) < 270;

  const intercept = movingQueueIntercept({ distToIncidentM, egoSpeedKmh, incidentAgeS, lwrParams });
  const vMs = egoSpeedKmh / 3.6;
  const stoppingDistM = vMs * reactionTimeS + (vMs * vMs) / (2 * frictionMu * 9.80665);
  const oppWaveSpeedMs = (oppositeRelaySpeedKmh / 3.6);
  const relayOutrunsShockwave = oppWaveSpeedMs > intercept.queueGrowthMPerS;

  if (isOppositeCarriageway) {
    return {
      id: 'C05',
      fromBranch: 'B1_HAZARD_PHYSICS',
      toBranch: 'B5_POPULATION_OPS',
      priorArt: 'Lighthill-Whitham-Richards Rankine-Hugoniot shockwave + Newtonian stopping kinematics',
      gate: 'CARRIER_ONLY_OPPOSITE_CARRIAGEWAY_NO_BRAKE_ALARM',
      falsePositivePrevented: true,
      driverAction: 'CARRIER_SILENT',
      stoppingDistM: +stoppingDistM.toFixed(1),
      distToMovingTailM: intercept.distToTailNowM,
      relayOutrunsShockwave,
      headingCheckDeg: headingDiff,
      basis: 'SIMULATION',
    };
  }

  // Un sistema sin LWR compara contra `distToIncidentM` fijo en vez de `distToTailNowM` móvil
  const marginToTailM = intercept.distToTailNowM - stoppingDistM;
  const staticMarginM = distToIncidentM - stoppingDistM;
  return {
    id: 'C05',
    fromBranch: 'B1_HAZARD_PHYSICS',
    toBranch: 'B5_POPULATION_OPS',
    priorArt: 'Lighthill-Whitham-Richards Rankine-Hugoniot shockwave + Newtonian stopping kinematics',
    gate: marginToTailM <= 0 ? 'IMMINENT_MOVING_TAIL_BRAKE' : 'DYNAMIC_TAIL_HORIZON_ACTIVE',
    falsePositivePrevented: false,
    driverAction: marginToTailM <= 0 ? 'BRAKE_NOW' : (marginToTailM < 120 ? 'PREPARE_DECEL' : 'ADVISORY'),
    stoppingDistM: +stoppingDistM.toFixed(1),
    distToMovingTailM: intercept.distToTailNowM,
    staticIllusionErrorM: Math.round(staticMarginM - marginToTailM),
    relayOutrunsShockwave,
    basis: 'SIMULATION',
  };
}

/** C06 · Reloj de testigos (Marzullo) × Revocación DTN y guarda de citas secretas (ahorro energético). */
export function correlateC06_WitnessClockToRevocationAndRendezvous({
  witnessClaims, maxLiarsF, fallbackMaxDriftMs, bundleIssuedAtMs, crlRevokedFromMs,
}) {
  const intervals = witnessClaims.map((c) => witnessInterval(c));
  const m = marzullo(intervals, maxLiarsF);
  if (m.status !== 'OK') {
    return {
      id: 'C06',
      fromBranch: 'B3_CRYPTO_RF_TRUST',
      toBranch: 'B2_ADAPTIVE_NET',
      priorArt: 'Marzullo (1984) fault-tolerant interval intersection + Disco/HMAC rendezvous guard',
      gate: 'QUORUM_LOST_MONOTONIC_FLOOR_ONLY',
      falsePositivePrevented: true,
      clockQuorum: false,
      rendezvousGuardMs: fallbackMaxDriftMs,
      guardReductionPct: 0,
      bundleAccepted: false,
      basis: 'SIMULATION',
    };
  }
  const halfWidthMs = Math.max(1, (m.hi - m.lo) / 2);
  const guardMs = Math.min(fallbackMaxDriftMs, Math.ceil(halfWidthMs));
  const futureRejected = bundleIssuedAtMs > m.hi;
  const revokedUnderInterval = m.hi >= crlRevokedFromMs;
  return {
    id: 'C06',
    fromBranch: 'B3_CRYPTO_RF_TRUST',
    toBranch: 'B2_ADAPTIVE_NET',
    priorArt: 'Marzullo (1984) interval clock + CRL partition bound + HMAC rendezvous',
    gate: futureRejected ? 'REJECTED_FUTURE_SKEW_BY_WITNESS_BOUND' : (revokedUnderInterval ? 'REVOKED_BY_WITNESS_UPPER_BOUND' : 'WITNESS_BOUND_VERIFIED'),
    falsePositivePrevented: futureRejected || revokedUnderInterval,
    clockQuorum: true,
    uncertaintyHalfWidthMs: Math.round(halfWidthMs),
    rendezvousGuardMs: guardMs,
    guardReductionPct: +(((fallbackMaxDriftMs - guardMs) / fallbackMaxDriftMs) * 100).toFixed(1),
    bundleAccepted: !futureRejected && !revokedUnderInterval,
    basis: 'SIMULATION',
  };
}

/** C07 · Grafo de linaje ATMS × Deflación de ráfagas coordinadas × Puerta de aviso público 112. */
export function correlateC07_LineageAndBurstDeflatedTriage({
  derivations, observations, subject, predicate, confirmRoots, burstClusterIds = [], institutionalAnchorAttested = false,
}) {
  const g = createEvidenceGraph({ functionalPredicates: [predicate], confirmRoots });
  for (const [src, up] of derivations) g.derives(src, up);
  // Si varias cuentas efímeras disparan en ráfaga sincronizada, se atan a una sola raíz sintética de ráfaga
  const burstSet = new Set(burstClusterIds);
  for (const bSrc of burstSet) {
    if (bSrc !== '__COORDINATED_BURST_ROOT__') g.derives(bSrc, '__COORDINATED_BURST_ROOT__');
  }
  for (const o of observations) g.observe(o);
  const assessment = g.assess(subject, predicate);
  const topVersion = assessment.versions[0] ?? null;
  const topRoots = topVersion?.independentRoots ?? 0;
  const disputed = assessment.status === 'CONTESTED';
  const gradedSources = (topVersion?.roots ?? []).map((root) => ({
    id: root,
    root,
    admiralty: root === '__COORDINATED_BURST_ROOT__' ? 'E5' : (institutionalAnchorAttested ? 'B2' : 'C3'),
  }));
  const rawConf = deriveConfidence(gradedSources);
  const confidence = disputed && rawConf === 'ALTA' ? 'MODERADA' : rawConf;
  const canPublicWarn = institutionalAnchorAttested && !disputed && topRoots >= confirmRoots;

  return {
    id: 'C07',
    fromBranch: 'B4_SITUATIONAL_INTEL',
    toBranch: 'B5_POPULATION_OPS',
    priorArt: 'ATMS lineage DAG (de Kleer 1986) + ICD 203 confidence capping',
    gate: disputed
      ? 'CONTESTED_CAPPED_AT_MODERADA_NO_PUBLIC_WARN'
      : (!institutionalAnchorAttested ? 'BLOCKED_PUBLIC_WARN_NO_INSTITUTIONAL_ANCHOR' : (canPublicWarn ? 'AUTHORIZED_FOR_HUMAN_SIGNATURE' : 'INSUFFICIENT_INDEPENDENT_ROOTS')),
    falsePositivePrevented: observations.length > topRoots || disputed || !institutionalAnchorAttested,
    rawObservationCount: observations.length,
    effectiveIndependentRoots: topRoots,
    echoInflationFactor: topRoots > 0 ? +(observations.length / topRoots).toFixed(2) : observations.length,
    analyticConfidence: confidence,
    canPublicWarn,
    basis: 'SIMULATION',
  };
}

/** C08 · Suelo de batería de supervivencia × Auditor de promesas × Contracción automática de modalidad. */
export function correlateC08_BatteryPromiseModalityContraction({
  energyJ, sosCostJ, sosReserveCount, idleW, horizonH,
  paths, credibility, targetProbability, deadlineMs, shardEnergyJ,
  modalities = [
    { id: 'PHOTO_TELEMETRY_12KB', k: 8 },
    { id: 'FULL_BUNDLE_324B', k: 3 },
    { id: 'MICRO_SOS_140B', k: 1 },
  ],
}) {
  const relay = createSurvivalRelay({ energyJ, sosCostJ, sosReserveCount, idleW, horizonH });
  const relayBudgetJ = relay.budget();
  const calibratedPaths = paths.map((p) => {
    const post = posteriorReliability({
      p0: p.p0, successes: p.successes, failures: p.failures, priorStrength: p.priorStrength, credibility,
    });
    return { id: p.id, successProbability: post.lower, latencyMs: p.latencyMs };
  });

  // Sin acoplar: intenta enviar la modalidad rica (k=8); al exigir el auditor más fragmentos supera el presupuesto y falla.
  const firstMod = modalities[0];
  const uncoupledPlan = /** @type {any} */ (minBudgetForTarget({ paths: calibratedPaths, k: firstMod.k, target: targetProbability, deadlineMs }));
  const uncoupledEnergyJ = uncoupledPlan.feasible ? uncoupledPlan.minBudget * shardEnergyJ : Infinity;
  const uncoupledFits = uncoupledPlan.feasible && uncoupledEnergyJ <= relayBudgetJ;

  let chosen = null;
  for (const mod of modalities) {
    const plan = /** @type {any} */ (minBudgetForTarget({ paths: calibratedPaths, k: mod.k, target: targetProbability, deadlineMs }));
    if (plan.feasible && plan.minBudget * shardEnergyJ <= relayBudgetJ) {
      chosen = { modality: mod.id, k: mod.k, shards: plan.minBudget, promisedP: +plan.probability.toFixed(4), energyUsedJ: +(plan.minBudget * shardEnergyJ).toFixed(2) };
      break;
    }
  }

  return {
    id: 'C08',
    fromBranch: 'B2_ADAPTIVE_NET',
    toBranch: 'B5_POPULATION_OPS',
    priorArt: 'Beta-Binomial lower-quantile DP + strict survival battery reserve',
    gate: chosen
      ? (chosen.modality !== firstMod.id ? 'MODALITY_CONTRACTED_RESERVE_INTACT' : 'FULL_MODALITY_WITHIN_BUDGET')
      : 'RESERVE_LOCKED_OWN_SOS_ONLY',
    falsePositivePrevented: !uncoupledFits,
    survivalReserveJ: +relay.reserveJ.toFixed(1),
    discretionaryBudgetJ: +relayBudgetJ.toFixed(1),
    uncoupledWouldFailOrDrain: !uncoupledFits,
    selectedPlan: chosen,
    ownSosGuaranteed: relay.energyJ >= sosCostJ,
    basis: 'SIMULATION',
  };
}

/** C09 · Difracción ITU-R P.526 + Atenuación por lluvia P.838-3 → Inversión física de jerarquía de portadores. */
export function correlateC09_TopoRainToBearerInversion({
  rainRateMmHr, ridgeObstructionFresnelV, skyViewFactor, liveRssiMeasured = false,
}) {
  if (!(rainRateMmHr >= 0) || !(skyViewFactor >= 0 && skyViewFactor <= 1)) {
    throw new RangeError('C09: lluvia o skyViewFactor fuera de dominio');
  }
  const diffLossLoraDb = computeKnifeEdgeLossDb(ridgeObstructionFresnelV);
  const rainKuDb = computeRainAttenuation(12, rainRateMmHr, 'V').pathAttenuationDb(4);
  const rainLDb = computeRainAttenuation(1.62, rainRateMmHr, 'V').pathAttenuationDb(4);
  const rainLoraDb = computeRainAttenuation(0.868, rainRateMmHr, 'V').pathAttenuationDb(5);

  const kuMarginDb = 9 * skyViewFactor - rainKuDb - (1 - skyViewFactor) * 18;
  const lBandMarginDb = 10 * Math.max(0.25, skyViewFactor) - rainLDb - (1 - skyViewFactor) * 10;
  const loraMarginDb = 16 - rainLoraDb - diffLossLoraDb * 0.65;

  const pSuccess = (marginDb, bwHz, m) => {
    const snrLinear = 10 ** (marginDb / 10);
    return +(1 - computeFadingOutageAndCapacity(snrLinear, 1.0, bwHz, m).outageProbability).toFixed(4);
  };
  const candidates = [
    { bearer: 'SAT_KU_BROADBAND', p: pSuccess(kuMarginDb, 10e6, 4), rainLossDb: +rainKuDb.toFixed(2) },
    { bearer: 'IRIDIUM_L_BAND', p: pSuccess(lBandMarginDb, 40e3, 2), rainLossDb: +rainLDb.toFixed(2) },
    { bearer: 'LORA_SUBGHZ_868', p: pSuccess(loraMarginDb, 125e3, 1.5), rainLossDb: +rainLoraDb.toFixed(4) },
  ].sort((a, b) => b.p - a.p);

  return {
    id: 'C09',
    fromBranch: 'B1_HAZARD_PHYSICS',
    toBranch: 'B2_ADAPTIVE_NET',
    priorArt: 'ITU-R P.838-3 rain attenuation + ITU-R P.526 knife-edge diffraction + Nakagami-m outage',
    gate: liveRssiMeasured ? 'CALIBRATED_WITH_LOCAL_PROBE' : 'PHYSICS_PRIOR_UNMEASURED_LABELED_SIMULATION',
    falsePositivePrevented: !liveRssiMeasured,
    topBearer: candidates[0].bearer,
    ranking: candidates,
    basis: liveRssiMeasured ? 'MEASURED' : 'SIMULATION',
  };
}

/** C10 · Puerta Maestra de Veredicto Físico (Hardware GATT/RF × Evidencia fresca × SHA binario × Ledger PCI). */
export function correlateC10_HardwareToShaRealityVerdict({
  bearerFlags, routeEvidence, nowMs, artifactShaMatched = false, ledgerHeadPinned = false,
  physicalDevicesCount = 0, independentAuditSigned = false,
}) {
  const cla = deriveBearerState(bearerFlags);
  const routeCls = classifyRoute(routeEvidence, nowMs);
  const operationalReady = cla.consistent
    && cla.remoteConfirmed
    && routeCls.id === 'VERIFIED_LIVE'
    && artifactShaMatched === true
    && ledgerHeadPinned === true
    && physicalDevicesCount >= 2
    && independentAuditSigned === true;

  let verdict = 'SIMULATION_DECLARED';
  if (operationalReady) verdict = 'OPERATIONAL_FIELD_VERIFIED';
  else if (cla.consistent && physicalDevicesCount >= 2 && artifactShaMatched && ledgerHeadPinned) verdict = 'PHYSICAL_PILOT_MEASURED_PRE_AUDIT';
  else if (cla.consistent && bearerFlags?.supported && !bearerFlags?.available) verdict = 'BLOCKED_HARDWARE_OR_GATT_DISCONNECTED';
  else if (!cla.consistent) verdict = 'REJECTED_INCONSISTENT_TRANSPORT_CLAIM';
  else verdict = 'SOFTWARE_VERIFIED_PHYSICAL_PENDING';

  const blockers = [];
  if (!cla.consistent) blockers.push('CLA_INCONSISTENT_FLAGS');
  if (!cla.remoteConfirmed) blockers.push('NO_VERIFIED_REMOTE_ACK');
  if (physicalDevicesCount < 2) blockers.push('PHYSICAL_DEVICES_LT_2');
  if (!artifactShaMatched) blockers.push('BINARY_ARTIFACT_SHA_UNPINNED');
  if (!ledgerHeadPinned) blockers.push('PCI_LEDGER_HEAD_UNPINNED');
  if (!independentAuditSigned) blockers.push('NO_INDEPENDENT_HUMAN_AUDIT');

  return {
    id: 'C10',
    fromBranch: 'B2_ADAPTIVE_NET',
    toBranch: 'B6_PHYSICAL_VERDICT',
    priorArt: 'CLA state lattice + SHA-256 binary provenance + anti-truncation custody ledger',
    gate: operationalReady ? 'ALL_PHYSICAL_AND_CRYPTO_GATES_PASSED' : 'FAIL_CLOSED_NO_OPERATIONAL_CLAIM',
    falsePositivePrevented: !operationalReady,
    verdict,
    claState: cla.state,
    routeClass: routeCls.id,
    operationalReady,
    blockers,
    basis: operationalReady ? 'MEASURED' : 'SIMULATION',
  };
}

/** Ejecuta las 10 correlaciones simultáneamente sobre un escenario y sintetiza el Árbol Maestro SENDA. */
export function evaluateMasterTree(s) {
  const correlations = [
    correlateC01_HazardToTelecomPreemption(s.c01),
    correlateC02_RogueCellToRoutingQuarantine(s.c02),
    correlateC03_TomographyToFloodPocketPriority(s.c03),
    correlateC04_ObservabilityCorrectedMissingBound(s.c04),
    correlateC05_ShockwaveVsOppositeBleHorizon(s.c05),
    correlateC06_WitnessClockToRevocationAndRendezvous(s.c06),
    correlateC07_LineageAndBurstDeflatedTriage(s.c07),
    correlateC08_BatteryPromiseModalityContraction(s.c08),
    correlateC09_TopoRainToBearerInversion(s.c09),
    correlateC10_HardwareToShaRealityVerdict(s.c10),
  ];
  const c10 = /** @type {ReturnType<typeof correlateC10_HardwareToShaRealityVerdict>} */ (correlations[9]);
  return {
    schema: MASTER_TREE_SCHEMA,
    branches: TREE_BRANCHES,
    correlations,
    falsePositivesBlockedCount: correlations.filter((c) => c.falsePositivePrevented).length,
    globalVerdict: c10.verdict,
    operationalReady: c10.operationalReady,
    basis: correlations.every((c) => c.basis === 'MEASURED') ? 'MEASURED' : 'SIMULATION',
  };
}
