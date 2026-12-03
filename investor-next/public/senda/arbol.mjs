// @ts-check
import { add as hllAdd, emptySketch } from '/senda/core/welfare-census.mjs';
import { EXAMPLE_LWR_HIGHWAY } from '/senda/core/traffic-shockwave.mjs';
import { TREE_BRANCHES, evaluateMasterTree } from '/senda/core/master-tree.mjs';

const makeSketches = (nA, nB, overlapStart) => {
  let a = emptySketch(), b = emptySketch();
  for (let i = 0; i < nA; i++) a = hllAdd(a, `cit-${i}`);
  for (let i = overlapStart; i < overlapStart + nB; i++) b = hllAdd(b, `cit-${i}`);
  return { a, b };
};
const SK_LOW = makeSketches(60, 60, 30);
const SK_HIGH = makeSketches(380, 380, 140);

const DET_PARAMS = { eta: 3.0, sigma: 4.0, maxRangeM: 1200, llrThreshold: 12, gridStepM: 250, extentM: 3000 };
const MEAS_CLONE = [
  { cellId: 'C-VAL-07', x: 100, y: 100, rsrp: -68 },
  { cellId: 'C-VAL-07', x: 150, y: 120, rsrp: -71 },
  { cellId: 'C-VAL-07', x: 2850, y: 2850, rsrp: -66 },
];
const MEAS_SHADOW_TRAP = [
  { cellId: 'C-SHADOW', x: 200, y: 200, rsrp: -55 },
  { cellId: 'C-SHADOW', x: 500, y: 200, rsrp: -82 },
  { cellId: 'C-SHADOW', x: 750, y: 200, rsrp: -90 },
  { cellId: 'C-SHADOW', x: 900, y: 200, rsrp: -93 },
  { cellId: 'C-SHADOW', x: 1450, y: 200, rsrp: -56 },
  { cellId: 'C-SHADOW', x: 1500, y: 200, rsrp: -54 },
  { cellId: 'C-SHADOW', x: 1550, y: 200, rsrp: -56 },
  { cellId: 'C-SHADOW', x: 1800, y: 200, rsrp: -84 },
];
const MEAS_CLEAN = [
  { cellId: 'C-CLEAN', x: 500, y: 500, rsrp: -62 },
  { cellId: 'C-CLEAN', x: 700, y: 500, rsrp: -74 },
  { cellId: 'C-CLEAN', x: 950, y: 500, rsrp: -83 },
];

const T0 = 1_764_760_000_000;

function baseState(preset) {
  if (preset === 'nominal') {
    return {
      frontSpeed: 0, gridHours: 0, cloneMode: 'clean', cipher2G: false,
      waterCut: false, segSilent: false, reachability: 0.90,
      egoDistM: 750, headingDeg: 0, skewSec: 2, liarsF: 0,
      burstBots: 0, instAnchor: true, batteryJ: 190,
      rainMmHr: 0, skyView: 0.95, ridgeV: -1.0,
      btAvailable: false, remoteAck: false, shaPinned: false, pciPinned: true,
    };
  }
  if (preset === 'highway') {
    return {
      frontSpeed: 0.4, gridHours: 1.5, cloneMode: 'clone', cipher2G: true,
      waterCut: false, segSilent: false, reachability: 0.78,
      egoDistM: 440, headingDeg: 3, skewSec: 45, liarsF: 1,
      burstBots: 10, instAnchor: false, batteryJ: 132,
      rainMmHr: 35, skyView: 0.55, ridgeV: 1.2,
      btAvailable: false, remoteAck: false, shaPinned: false, pciPinned: true,
    };
  }
  if (preset === 'traps') {
    return {
      frontSpeed: 0, gridHours: 0, cloneMode: 'shadow_trap', cipher2G: false,
      waterCut: true, segSilent: true, reachability: 0.08,
      egoDistM: 220, headingDeg: 178, skewSec: 75, liarsF: 1,
      burstBots: 20, instAnchor: false, batteryJ: 128,
      rainMmHr: 95, skyView: 0.15, ridgeV: -0.4,
      btAvailable: false, remoteAck: false, shaPinned: false, pciPinned: false,
    };
  }
  // 'dana' default
  return {
    frontSpeed: 1.1, gridHours: 3.6, cloneMode: 'shadow_trap', cipher2G: false,
    waterCut: true, segSilent: false, reachability: 0.11,
    egoDistM: 450, headingDeg: 5, skewSec: 5, liarsF: 1,
    burstBots: 14, instAnchor: false, batteryJ: 130,
    rainMmHr: 85, skyView: 0.18, ridgeV: -0.3,
    btAvailable: false, remoteAck: false, shaPinned: false, pciPinned: true,
  };
}

let state = baseState('dana');
let activePreset = 'dana';
let selectedIdx = 0;

function buildScenarioFromState(st) {
  const meas = st.cloneMode === 'clone' ? MEAS_CLONE : (st.cloneMode === 'shadow_trap' ? MEAS_SHADOW_TRAP : MEAS_CLEAN);
  const segObs = st.segSilent
    ? [{ path: ['SEG_NORTE'], outcome: 'DELIVERED', atMs: 1000 }]
    : [
        { path: ['SEG_NORTE'], outcome: 'DELIVERED', atMs: 1000 },
        { path: ['SEG_SUR'], outcome: 'LOST', atMs: 1200 },
        { path: ['SEG_SUR'], outcome: 'LOST', atMs: 1400 },
        { path: ['SEG_SUR'], outcome: 'LOST', atMs: 1600 },
      ];
  const sk = st.reachability < 0.25 ? SK_LOW : SK_HIGH;
  const pop = st.reachability < 0.25 ? 1000 : 700;

  const claims = [
    { claimedMs: T0 - 900, heardAtLocalMs: 10_000, nowLocalMs: 11_000, skewMs: 400, driftPpm: 20 },
    { claimedMs: T0 - 950, heardAtLocalMs: 10_000, nowLocalMs: 11_000, skewMs: 400, driftPpm: 20 },
    { claimedMs: T0 - 980, heardAtLocalMs: 10_000, nowLocalMs: 11_000, skewMs: 400, driftPpm: 20 },
  ];
  if (st.liarsF >= 1) claims.push({ claimedMs: T0 + 800_000, heardAtLocalMs: 10_000, nowLocalMs: 11_000, skewMs: 400, driftPpm: 20 });

  const bots = Array.from({ length: st.burstBots }, (_, i) => `viral_${i}`);
  const obs = [
    { id: 'o-usgs', source: 'COPERNICUS_EMS', subject: 'PUENTE_SUR', predicate: 'estado', object: 'CORTADO' },
    { id: 'o-mirror', source: 'AGREGADOR_TV', subject: 'PUENTE_SUR', predicate: 'estado', object: 'CORTADO' },
    ...bots.map((b, i) => ({ id: `b-${i}`, source: b, subject: 'PUENTE_SUR', predicate: 'estado', object: 'CORTADO' })),
  ];
  if (st.instAnchor) obs.push({ id: 'o-dgt', source: 'DGT_ATESTADA', subject: 'PUENTE_SUR', predicate: 'estado', object: 'CORTADO' });

  return {
    c01: {
      frontDistanceM: 900, frontSpeedMPerS: st.frontSpeed, gridCutHoursElapsed: st.gridHours,
      backupType: st.gridHours === 0 && st.frontSpeed === 0 ? 'GENERATOR' : 'BATTERY',
      messageWindowHours: 3.0, k: 3, cellShards: 2, orthShards: st.frontSpeed === 0 && st.gridHours === 0 ? 0 : 4,
      cellConditionalP: 0.9, orthP: 0.82,
    },
    c02: { measurements: meas, detectorParams: DET_PARAMS, cipherDowngradedTo2G: st.cipher2G, orthogonalAvailable: true },
    c03: {
      tomographyInput: { segments: ['SEG_NORTE', 'SEG_SUR'], observations: segObs, window: { fromMs: 0, toMs: 2000 }, priorDown: 0.35, lossNoise: 0.05, downThreshold: 0.78 },
      zones: [
        { zoneId: 'Horta-Norte', commSegment: 'SEG_NORTE', dryAccessPaths: 2, waterObserved: false, population: 1800 },
        { zoneId: 'Paiporta-Sur', commSegment: 'SEG_SUR', dryAccessPaths: st.waterCut ? 0 : 1, waterObserved: st.waterCut, population: 3400 },
      ],
    },
    c04: { sketchMesh: sk.a, sketchShelter: sk.b, censusPopulation: pop, reachabilityRate: st.reachability, minReachability: 0.2 },
    c05: {
      distToIncidentM: st.egoDistM, egoSpeedKmh: 110, incidentAgeS: 95,
      lwrParams: { ...EXAMPLE_LWR_HIGHWAY, blockedLanes: 2, demandVehPerHrLane: 1600 },
      frictionMu: 0.45, reactionTimeS: 1.5, relativeHeadingDeg: st.headingDeg, oppositeRelaySpeedKmh: 100,
    },
    c06: { witnessClaims: claims, maxLiarsF: 1, fallbackMaxDriftMs: 30_000, bundleIssuedAtMs: T0 + st.skewSec * 1000, crlRevokedFromMs: T0 + 900_000 },
    c07: {
      derivations: [['AGREGADOR_TV', 'COPERNICUS_EMS']], observations: obs,
      subject: 'PUENTE_SUR', predicate: 'estado', confirmRoots: 2,
      burstClusterIds: bots, institutionalAnchorAttested: st.instAnchor,
    },
    c08: {
      energyJ: st.batteryJ, sosCostJ: 15, sosReserveCount: 3, idleW: 0.02, horizonH: 1,
      paths: [
        { id: 'LORA', p0: 0.8, successes: 18, failures: 4, priorStrength: 4, latencyMs: 5000 },
        { id: 'BLE', p0: 0.75, successes: 15, failures: 5, priorStrength: 4, latencyMs: 8000 },
      ],
      credibility: 0.95, targetProbability: 0.90, deadlineMs: 30_000, shardEnergyJ: 2.0,
    },
    c09: { rainRateMmHr: st.rainMmHr, ridgeObstructionFresnelV: st.ridgeV, skyViewFactor: st.skyView, liveRssiMeasured: false },
    c10: {
      bearerFlags: {
        supported: true, available: st.btAvailable, peerDiscovered: st.btAvailable, peerVerified: st.remoteAck,
        linkConnected: st.btAvailable, driverAccepted: st.btAvailable, fragmentValidated: st.remoteAck,
        custodyPersisted: st.remoteAck, custodyConfirmed: st.remoteAck, reassembled: st.remoteAck,
        appDelivered: st.remoteAck, remoteAckVerified: st.remoteAck,
      },
      routeEvidence: st.remoteAck
        ? { kind: 'LIVE_PROBE', observedAt: T0 - 15_000, probeVerified: true, verification: { peerIdentityVerified: true, linkConnected: true } }
        : { kind: 'SIMULATION', basis: 'SIMULATION' },
      nowMs: T0,
      artifactShaMatched: st.shaPinned,
      ledgerHeadPinned: st.pciPinned,
      physicalDevicesCount: 0,
      independentAuditSigned: false,
    },
  };
}

const META = [
  {
    id: 'C01', title: 'Frente físico → Supervivencia de antenas → Pre-emigración',
    plain: 'Un enrutador convencional ve buena señal 4G ahora mismo y envía todo por esa antena, aunque el frente corte su luz o su batería caiga a mitad de ventana. SENDA acopla la llegada física del frente con la curva Weibull de baterías y desvía fragmentos a LoRa/satélite antes del apagón.',
    eq: 'q_cell(t0, t0+ΔT) = 1[t_impact > t0+ΔT] · S_Weibull(t0+ΔT) / S_Weibull(t0)',
    modules: 'blackout.mjs · deadline-redundancy.mjs · master-tree.mjs',
    trap: () => { state.frontSpeed = 0; state.gridHours = 0; },
    controls: [
      { key: 'frontSpeed', label: 'Velocidad del frente (m/s)', min: 0, max: 2.5, step: 0.1 },
      { key: 'gridHours', label: 'Horas sin red eléctrica en antena', min: 0, max: 6, step: 0.2 },
    ],
  },
  {
    id: 'C02', title: 'Antena clonada (IMSI) ↔ Cuarentena celular y sellado',
    plain: 'Una estación base falsa emite señal potentísima para atraer tu móvil. Si solo miras cobertura, le entregas tus metadatos. SENDA exige doble invariante física (imposibilidad espacial o modelo de 2 transmisores + rebaja a 2G) para aislar celular; si es solo rebote en un edificio, frena el falso positivo.',
    eq: 'Quarantine = (LLR_2tx − LLR_1tx > τ ∧ Downgrade_2G) ∨ (d_max > 2·R_max)',
    modules: 'rogue-cell-detector.mjs · adaptive-router.mjs · master-tree.mjs',
    trap: () => { state.cloneMode = 'shadow_trap'; state.cipher2G = false; },
    controls: [
      { key: 'cipher2G', label: 'Rebaja forzada a 2G sin cifrar detectada', type: 'checkbox' },
    ],
  },
  {
    id: 'C03', title: 'Tomografía de acuses × Aislamiento viario por agua',
    plain: 'Cruza los huecos de acuses autenticados con las calles cortadas por agua. Prioriza las bolsas con doble incomunicación (sin carretera seca Y sin red), pero si una zona simplemente no envió tráfico, se abstiene en vez de inventar un apagón.',
    eq: 'Priority(z) = P(down_z | ACKs) · 1[dryPaths_z = 0] · log10(Pop_z)',
    modules: 'outage-tomography.mjs · flood-isolation.mjs · master-tree.mjs',
    trap: () => { state.segSilent = true; state.waterCut = true; },
    controls: [
      { key: 'waterCut', label: 'Accesos terrestres cortados por agua', type: 'checkbox' },
      { key: 'segSilent', label: 'Zona sin tráfico previo (probar abstención)', type: 'checkbox' },
    ],
  },
  {
    id: 'C04', title: 'Censo HLL + Captura-Recaptura + Deconvolución de apagón',
    plain: 'Si en un barrio de 1.000 personas solo llegan 90 «Estoy bien» porque cayó el 90 % de la red, un cuadro ingenuo alarma de «910 desaparecidos». SENDA acopla la alcanzabilidad de la red al estimador de Chapman y bloquea esa alucinación cuando la observabilidad es baja.',
    eq: 'r_z < r_min ⇒ ABSTAIN_LOW_OBSERVABILITY; si no, W̃_z = min(N_z, |A∪B| / r_z)',
    modules: 'welfare-census.mjs · capture-recapture.mjs · master-tree.mjs',
    trap: () => { state.reachability = 0.08; },
    controls: [
      { key: 'reachability', label: 'Fracción de paquetes que logran salir de la zona', min: 0.05, max: 0.95, step: 0.05 },
    ],
  },
  {
    id: 'C05', title: 'Onda de choque LWR × Frenada física × Calzada contraria',
    plain: 'La cola de un accidente crece hacia atrás a 15–20 km/h (Rankine-Hugoniot): frenar respecto al punto fijo del choque llega cientos de metros tarde. Los coches del sentido contrario llevan el aviso más rápido que la onda de choque, con 0 falsas alarmas de frenada en su calzada.',
    eq: 'x_tail(t) = x_0 − |(q_2−q_1)/(k_2−k_1)|·t ; |Δψ| ∈ (90°,270°) ⇒ CARRIER_SILENT',
    modules: 'traffic-shockwave.mjs · roadsafe-drive-physics.mjs · master-tree.mjs',
    trap: () => { state.headingDeg = 178; state.egoDistM = 220; },
    controls: [
      { key: 'egoDistM', label: 'Distancia al punto original del accidente (m)', min: 200, max: 900, step: 20 },
      { key: 'headingDeg', label: 'Rumbo relativo (0° mismo sentido · 180° contrario)', min: 0, max: 180, step: 2 },
    ],
  },
  {
    id: 'C06', title: 'Reloj de testigos (Marzullo) × Revocación y guarda de citas',
    plain: 'Sin NTP ni red, el reloj deriva. El intervalo de acuerdo de Marzullo entre móviles honestos (tolerando f mentirosos) rechaza alertas fechadas en el futuro y reduce más de un 90 % el margen de escucha a ciegas, ahorrando días de batería.',
    eq: '[t_lo, t_hi] = Marzullo_f({I_i}); Guard_ms = min(G_max, (t_hi − t_lo)/2)',
    modules: 'witness-clock.mjs · rendezvous.mjs · dtn-state.mjs · master-tree.mjs',
    trap: () => { state.skewSec = 75; },
    controls: [
      { key: 'skewSec', label: 'Desfase futuro del paquete entrante (s)', min: 0, max: 120, step: 5 },
    ],
  },
  {
    id: 'C07', title: 'Grafo de linaje ATMS × Ráfagas coordinadas × Puerta 112',
    plain: '50 mensajes virales coordinados más un medio que copia a otro parecen 52 fuentes, pero comparten solo 2 raíces reales. SENDA colapsa el grafo de derivación antes del triaje y bloquea cualquier aviso público sin ancla institucional atestada.',
    eq: 'k_eff = |Roots(DAG_deriv ∪ BurstCluster)| ; PublicWarn ⇒ AnchorAttested ∧ ¬Contested',
    modules: 'evidence-graph.mjs · analytic-dictamen.mjs · master-tree.mjs',
    trap: () => { state.burstBots = 25; state.instAnchor = false; },
    controls: [
      { key: 'burstBots', label: 'Cuentas en ráfaga viral sincronizada', min: 0, max: 30, step: 1 },
      { key: 'instAnchor', label: 'Ancla institucional verificada fuera de banda', type: 'checkbox' },
    ],
  },
  {
    id: 'C08', title: 'Suelo de batería vital × Auditor de promesas × Modalidad',
    plain: 'Cuando la red empeora, el auditor de promesas pide más fragmentos para cumplir el 90 %, chocando con la batería restante. En vez de mentir o gastar tu reserva de 3 SOS propios, SENDA contrae automáticamente de foto (12 KB) a sobre compacto o micro-SOS.',
    eq: 'min_{M ∈ Modalities} n(k_M, α_cred) · E_shard  s.t.  E_used ≤ E_rem − E_survival',
    modules: 'survival-relay.mjs · assurance-loop.mjs · deadline-redundancy.mjs',
    trap: () => { state.batteryJ = 126; },
    controls: [
      { key: 'batteryJ', label: 'Energía total restante en batería (Julios; reserva=117 J)', min: 118, max: 200, step: 2 },
    ],
  },
  {
    id: 'C09', title: 'Terreno ITU-R P.526 × Lluvia P.838-3 → Inversión de portador',
    plain: 'Bajo un aguacero de DANA (85 mm/h) encajonado entre edificios o laderas, la banda Ku satelital cae en picado mientras LoRa 868 MHz apenas sufre atenuación por lluvia (0,0006 dB/km). En una cresta despejada y seca ocurre lo inverso.',
    eq: 'Margin_b = M_0(ψ_sky) − A_P838(f_b, R_rain) − J_P526(v_Fresnel)',
    modules: 'telecom-mathematical-physics.mjs · radio-planner.mjs · master-tree.mjs',
    trap: () => { state.rainMmHr = 95; state.skyView = 0.15; },
    controls: [
      { key: 'rainMmHr', label: 'Intensidad de lluvia convectiva (mm/h)', min: 0, max: 120, step: 5 },
      { key: 'skyView', label: 'Fracción de cielo abierto ψ_sky', min: 0.1, max: 1.0, step: 0.05 },
    ],
  },
  {
    id: 'C10', title: 'Puerta Maestra de Veredicto Físico (GATT × SHA × Ledger PCI)',
    plain: 'Respuesta directa a la auditoría externa: ningún módulo desconectado, autoprueba en navegador ni ledger sin cabeza fijada puede activar el estado operativo. Calcula en vivo el techo exacto de evidencia y qué pruebas físicas faltan.',
    eq: 'Operational ⇔ CLA_RemoteConfirmed ∧ LiveProbe ∧ SHA_APK ∧ PCI_HeadPinned ∧ Devices≥2',
    modules: 'cla.mjs · route-class.mjs · senda-pci/ledger · master-tree.mjs',
    trap: () => { state.btAvailable = false; state.pciPinned = false; },
    controls: [
      { key: 'btAvailable', label: 'Simular enlace GATT conectado (sin móviles reales sigue bloqueado)', type: 'checkbox' },
      { key: 'pciPinned', label: 'Cabeza del ledger PCI anclada contra truncamiento', type: 'checkbox' },
    ],
  },
];

let lastTree = null;
let arcHitRegions = [];
let animPhase = 0;

function badgeTone(c) {
  if (c.id === 'C02' && c.quarantineActive) return 'rose';
  if (c.id === 'C03' && c.doubleIsolatedCount > 0) return 'rose';
  if (c.falsePositivePrevented) return 'sun';
  return 'mint';
}

function shortMetric(c) {
  switch (c.id) {
    case 'C01': return `${c.deliveryGain >= 0 ? '+' : ''}${Math.round(c.deliveryGain * 100)} pp`;
    case 'C02': return c.quarantineActive ? 'CUARENTENA' : 'FILTRADO';
    case 'C03': return `${c.doubleIsolatedCount} doble`;
    case 'C04': return c.correctedUnaccounted === null ? 'ABSTENCIÓN' : `${c.correctedUnaccounted} est.`;
    case 'C05': return c.driverAction === 'CARRIER_SILENT' ? 'PORTADOR' : c.driverAction;
    case 'C06': return `−${c.guardReductionPct}%`;
    case 'C07': return `${c.rawObservationCount}→${c.effectiveIndependentRoots} raíz`;
    case 'C08': return c.selectedPlan ? `${c.selectedPlan.shards} frag` : 'RESERVA';
    case 'C09': return c.topBearer.replace('_SUBGHZ_868', '').replace('SAT_', '');
    case 'C10': return c.operationalReady ? 'MEDIDO' : 'BLOQ. FÍSICO';
    default: return '';
  }
}

function comparisonBars(c) {
  switch (c.id) {
    case 'C01':
      return {
        desc: `Horizonte celular calculado q_cell = ${(c.qCellHorizon * 100).toFixed(1)} %. Sin acoplar la física del frente y la batería, el router confía en el ping actual y pierde el mensaje al caer la torre.`,
        rows: [
          ['Router reactivo (ping actual)', c.uncoupledActualP * 100, `${(c.uncoupledActualP * 100).toFixed(1)} %`, '#ff5b6e'],
          ['Árbol SENDA C01 (pre-emigrado)', c.coupledActualP * 100, `${(c.coupledActualP * 100).toFixed(1)} %`, '#34d399'],
        ],
      };
    case 'C02':
      return {
        desc: c.quarantineActive
          ? `Clon RF detectado (LLR=${c.maxLlr}) con rebaja a 2G: dominio celular en cuarentena y SMS bloqueado.`
          : `Pico RSRP evaluado (LLR=${c.maxLlr}): sin doble invariante, la puerta suprime la falsa alarma y mantiene 4G operativo.`,
        rows: [
          ['Exposición sin acoplar RF', 100, '100 % exp.', '#ff5b6e'],
          ['Exposición con puerta C02', c.quarantineActive ? 0 : 12, c.quarantineActive ? '0 % (sellado)' : '4G íntegro', c.quarantineActive ? '#34d399' : '#fbbf24'],
        ],
      };
    case 'C03': {
      const top = c.zones[0];
      return {
        desc: `Bolsa prioritaria: ${top.zoneId} (${top.verdict}). Zonas mudas sin tráfico previo quedan retenidas contra falsos apagones.`,
        rows: [
          ['Riesgo conjunto doble corte', Math.min(100, top.priorityScore * 28), `${top.priorityScore}`, '#ff7756'],
          ['Prob. caída por acuses', (top.pCommDown ?? 0) * 100, `${Math.round((top.pCommDown ?? 0) * 100)} %`, '#91d7e8'],
        ],
      };
    }
    case 'C04':
      return {
        desc: c.correctedUnaccounted === null
          ? `Con alcanzabilidad del ${Math.round(state.reachability * 100)} %, restar el censo da ${c.naiveFalseMissingAlarm} falsos desaparecidos. C04 se ABSTIENE.`
          : `Deconvolución activa: reduce la falsa alarma de ${c.naiveFalseMissingAlarm} a ${c.correctedUnaccounted} no localizados estimados.`,
        rows: [
          ['Conteo ingenuo (falsa alarma)', Math.min(100, (c.naiveFalseMissingAlarm / 10)), `${c.naiveFalseMissingAlarm} pers.`, '#ff5b6e'],
          ['Cota acoplada SENDA C04', c.correctedUnaccounted === null ? 0 : Math.min(100, c.correctedUnaccounted / 10), c.correctedUnaccounted === null ? 'ABSTENCIÓN' : `${c.correctedUnaccounted} pers.`, '#fbbf24'],
        ],
      };
    case 'C05':
      return {
        desc: c.driverAction === 'CARRIER_SILENT'
          ? 'Rumbo opuesto detectado: el vehículo transporta el aviso a 100 km/h superando la onda de choque, con 0 falsa alarma de frenada.'
          : `La cola móvil LWR recortó ${c.staticIllusionErrorM} m respecto al punto fijo del siniestro; distancia de parada física = ${c.stoppingDistM} m.`,
        rows: [
          ['Distancia real a cola móvil', Math.min(100, c.distToMovingTailM / 8), `${c.distToMovingTailM} m`, '#ff7756'],
          ['Distancia física de parada', Math.min(100, c.stoppingDistM / 8), `${c.stoppingDistM} m`, '#91d7e8'],
        ],
      };
    case 'C06':
      return {
        desc: `Testigos Marzullo estrechan la incertidumbre a ±${c.uncertaintyHalfWidthMs ?? 30000} ms y reducen la ventana de escucha un ${c.guardReductionPct} %.`,
        rows: [
          ['Guarda ciega sin testigos', 100, '30 000 ms', '#ff5b6e'],
          ['Guarda acoplada Marzullo', Math.max(2, (c.rendezvousGuardMs / 30000) * 100), `${c.rendezvousGuardMs} ms`, '#34d399'],
        ],
      };
    case 'C07':
      return {
        desc: `De ${c.rawObservationCount} reportes entrantes (incluidos espejos y ráfagas), el DAG de linaje extrae exactamente ${c.effectiveIndependentRoots} raíces independientes.`,
        rows: [
          ['Volumen bruto (cámara de eco)', Math.min(100, c.rawObservationCount * 3.2), `${c.rawObservationCount} rep.`, '#ff5b6e'],
          ['Raíces independientes reales', Math.min(100, c.effectiveIndependentRoots * 15), `${c.effectiveIndependentRoots} raíces`, '#34d399'],
        ],
      };
    case 'C08':
      return {
        desc: `Reserva intocable de supervivencia: ${c.survivalReserveJ} J (3 SOS propios). Presupuesto libre: ${c.discretionaryBudgetJ} J.`,
        rows: [
          ['Reserva vital blindada', Math.min(100, (c.survivalReserveJ / 200) * 100), `${c.survivalReserveJ} J`, '#34d399'],
          ['Gasto del plan contraído', c.selectedPlan ? Math.min(100, (c.selectedPlan.energyUsedJ / 200) * 100) : 0, c.selectedPlan ? `${c.selectedPlan.energyUsedJ} J` : '0 J', '#91d7e8'],
        ],
      };
    case 'C09':
      return {
        desc: `Con lluvia ${state.rainMmHr} mm/h y cielo abierto ${(state.skyView * 100).toFixed(0)} %, el portador físico dominante pasa a ${c.topBearer}.`,
        rows: c.ranking.map((r) => [r.bearer, r.p * 100, `${(r.p * 100).toFixed(1)} %`, r.bearer === c.topBearer ? '#34d399' : '#6e838e']),
      };
    default:
      return {
        desc: `Estado CLA derivado: ${c.claState} · Clase de ruta: ${c.routeClass}. Operativo verificado = ${c.operationalReady}.`,
        rows: [
          ['Verificación software/cripto', 100, '100 % PASS', '#91d7e8'],
          ['Validación física en campo', c.operationalReady ? 100 : 0, c.operationalReady ? 'MEDIDO' : '0 % (PENDIENTE)', '#fbbf24'],
        ],
      };
  }
}

function drawTree() {
  const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('tree-canvas'));
  if (!canvas || !lastTree) return;
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.max(320, Math.round(rect.width));
  const H = Math.max(260, Math.round(rect.height));
  if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
    canvas.width = W * dpr;
    canvas.height = H * dpr;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, W, H);

  // Subtle radial grid
  const cx = W * 0.5, cy = H * 0.51;
  const rx = Math.min(W * 0.37, 290), ry = Math.min(H * 0.36, 205);
  ctx.strokeStyle = 'rgba(145, 215, 232, 0.06)';
  ctx.lineWidth = 1;
  for (const f of [0.45, 0.75, 1.04]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * f, ry * f, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Position 6 trunk branches
  const angles = [-Math.PI / 2, -Math.PI / 6, Math.PI / 6, Math.PI / 2, (5 * Math.PI) / 6, (-5 * Math.PI) / 6];
  const nodePos = new Map();
  TREE_BRANCHES.forEach((b, i) => {
    nodePos.set(b.id, {
      x: cx + Math.cos(angles[i]) * rx,
      y: cy + Math.sin(angles[i]) * ry,
      short: `B${i + 1}`,
      label: b.label,
    });
  });

  // Trunk spokes from central SENDA Core
  for (const p of nodePos.values()) {
    ctx.strokeStyle = 'rgba(147, 167, 177, 0.16)';
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Draw 10 directed correlation arcs
  arcHitRegions = [];
  const pairSeen = new Map();
  const colors = { mint: '#34d399', sun: '#fbbf24', rose: '#ff5b6e', sky: '#91d7e8' };

  lastTree.correlations.forEach((c, idx) => {
    const a = nodePos.get(c.fromBranch);
    const b = nodePos.get(c.toBranch);
    if (!a || !b) return;
    const sorted = [c.fromBranch, c.toBranch].sort();
    const key = sorted.join('|');
    const offsetIdx = pairSeen.get(key) ?? 0;
    pairSeen.set(key, offsetIdx + 1);

    const p0 = nodePos.get(sorted[0]);
    const p1 = nodePos.get(sorted[1]);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const dx = p1.x - p0.x, dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const pull = (offsetIdx === 0 ? 0.24 : (offsetIdx === 1 ? -0.30 : 0.48)) * Math.min(rx, ry);
    const qx = mx * 0.80 + cx * 0.20 + nx * pull;
    const qy = my * 0.80 + cy * 0.20 + ny * pull;

    const tone = badgeTone(c);
    const col = colors[tone];
    const isSel = idx === selectedIdx;

    ctx.strokeStyle = isSel ? col : `${col}88`;
    ctx.lineWidth = isSel ? 3.0 : 1.65;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(qx, qy, b.x, b.y);
    ctx.stroke();

    // Animated signal pulse along selected or active arcs
    const t = ((animPhase + idx * 0.13) % 1);
    const px = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * qx + t * t * b.x;
    const py = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * qy + t * t * b.y;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(px, py, isSel ? 4.2 : 2.6, 0, Math.PI * 2);
    ctx.fill();

    // Parametric badge anchor shifted along curve to avoid crossings, plus repulsion against prior badges and hub
    const tb = offsetIdx === 0 ? 0.44 : (offsetIdx === 1 ? 0.58 : 0.34);
    let lx = (1 - tb) * (1 - tb) * a.x + 2 * (1 - tb) * tb * qx + tb * tb * b.x;
    let ly = (1 - tb) * (1 - tb) * a.y + 2 * (1 - tb) * tb * qy + tb * tb * b.y;
    const dh = Math.hypot(lx - cx, ly - cy);
    if (dh < 54 && dh > 0.1) {
      lx = cx + ((lx - cx) / dh) * 54;
      ly = cy + ((ly - cy) / dh) * 54;
    }
    for (const prev of arcHitRegions) {
      const dd = Math.hypot(lx - prev.x, ly - prev.y);
      if (dd < 38) {
        const ux = dd > 0.1 ? (lx - prev.x) / dd : 0;
        const uy = dd > 0.1 ? (ly - prev.y) / dd : 1;
        lx = prev.x + ux * 38;
        ly = prev.y + uy * 38;
      }
    }
    arcHitRegions.push({ idx, x: lx, y: ly, r: 20, col, isSel, id: c.id });
  });

  // Render C01..C10 badges on top of all curves so labels are crisp and unobstructed
  for (const h of arcHitRegions) {
    const bw = 34, bh = 18;
    ctx.fillStyle = h.isSel ? h.col : '#0b161e';
    ctx.strokeStyle = h.col;
    ctx.lineWidth = h.isSel ? 1.8 : 1.1;
    ctx.beginPath();
    ctx.roundRect(h.x - bw / 2, h.y - bh / 2, bw, bh, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = h.isSel ? '#04080b' : '#eef3f4';
    ctx.font = '600 10.5px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(h.id, h.x, h.y + 0.5);
  }

  // Central SENDA Core hub
  ctx.fillStyle = '#0c1821';
  ctx.strokeStyle = '#91d7e8';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#eef3f4';
  ctx.font = '650 11.5px "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NÚCLEO', cx, cy - 6);
  ctx.fillStyle = '#91d7e8';
  ctx.font = '500 10px "IBM Plex Mono", monospace';
  ctx.fillText('SENDA', cx, cy + 9);

  // Branch nodes B1..B6
  for (const [id, p] of nodePos.entries()) {
    const cur = lastTree.correlations[selectedIdx];
    const involved = cur && (cur.fromBranch === id || cur.toBranch === id);
    const nw = Math.min(138, W * 0.28), nh = 40;
    ctx.fillStyle = involved ? '#112432' : '#091219';
    ctx.strokeStyle = involved ? '#91d7e8' : '#263a47';
    ctx.lineWidth = involved ? 1.8 : 1.1;
    ctx.beginPath();
    ctx.roundRect(p.x - nw / 2, p.y - nh / 2, nw, nh, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = involved ? '#91d7e8' : '#ff7756';
    ctx.font = '600 10px "IBM Plex Mono", monospace';
    ctx.fillText(p.short, p.x, p.y - 8);

    ctx.fillStyle = '#eef3f4';
    ctx.font = '550 10.5px "Inter", sans-serif';
    const shortLab = p.label.length > 21 ? p.label.slice(0, 20) + '…' : p.label;
    ctx.fillText(shortLab, p.x, p.y + 8);
  }

  ctx.restore();
}

function renderInspector() {
  if (!lastTree) return;
  const c = lastTree.correlations[selectedIdx];
  const m = META[selectedIdx];

  document.getElementById('in-kicker').textContent = `${c.id} · ${c.fromBranch.slice(0, 2)} → ${c.toBranch.slice(0, 2)}`;
  document.getElementById('in-title').textContent = m.title;
  document.getElementById('in-plain').textContent = m.plain;

  const gBox = document.getElementById('in-gate-box');
  const tone = badgeTone(c);
  gBox.className = `gate-box ${tone === 'mint' ? 'ok' : (tone === 'rose' ? 'al' : '')}`;
  document.getElementById('in-gate').textContent = c.gate;

  document.getElementById('sci-prior').textContent = c.priorArt;
  document.getElementById('sci-eq').textContent = m.eq;
  document.getElementById('sci-modules').textContent = `Módulos: ${m.modules}`;

  // Comparison bars
  const comp = comparisonBars(c);
  document.getElementById('comp-title').textContent = `${c.id} · Sin acoplar frente al Árbol Maestro SENDA`;
  document.getElementById('comp-desc').textContent = comp.desc;
  const barsEl = document.getElementById('comp-bars');
  barsEl.innerHTML = comp.rows.map(([lab, pct, txt, col]) => `
    <div class="brow">
      <span>${lab}</span>
      <div class="btrack"><i style="width:${Math.max(0, Math.min(100, Number(pct))).toFixed(1)}%;background:${col}"></i></div>
      <b>${txt}</b>
    </div>
  `).join('');

  // KV exact readout
  const kvEl = document.getElementById('in-kv');
  const skip = new Set(['id', 'fromBranch', 'toBranch', 'priorArt', 'zones', 'ranking', 'blockers']);
  const entries = Object.entries(c).filter(([k]) => !skip.has(k));
  kvEl.innerHTML = entries.map(([k, v]) => {
    const val = v && typeof v === 'object' ? JSON.stringify(v) : String(v);
    return `<div><span>${k}</span><b>${val}</b></div>`;
  }).join('');

  // C10 blockers
  const c10 = lastTree.correlations[9];
  document.getElementById('c10-blockers').innerHTML = c10.blockers.map((b) =>
    `<div><span>Bloqueo verificado</span><b style="color:var(--sun)">${b}</b></div>`
  ).join('');
}

function renderSliders() {
  const m = META[selectedIdx];
  const box = document.getElementById('in-sliders');
  box.innerHTML = '';
  for (const ctl of m.controls) {
    const lab = document.createElement('label');
    if (ctl.type === 'checkbox') {
      lab.className = 'chk';
      const inp = document.createElement('input');
      inp.type = 'checkbox';
      inp.checked = Boolean(state[ctl.key]);
      inp.addEventListener('change', () => { state[ctl.key] = inp.checked; recompute(); });
      const sp = document.createElement('span');
      sp.textContent = ctl.label;
      lab.append(inp, sp);
    } else {
      const row = document.createElement('div');
      row.className = 'lrow';
      const sp = document.createElement('span');
      sp.textContent = ctl.label;
      const valB = document.createElement('b');
      valB.textContent = String(state[ctl.key]);
      row.append(sp, valB);
      const inp = document.createElement('input');
      inp.type = 'range';
      inp.min = String(ctl.min);
      inp.max = String(ctl.max);
      inp.step = String(ctl.step);
      inp.value = String(state[ctl.key]);
      inp.addEventListener('input', () => {
        state[ctl.key] = Number(inp.value);
        valB.textContent = String(state[ctl.key]);
        recompute();
      });
      lab.append(row, inp);
    }
    box.appendChild(lab);
  }
}

function recompute() {
  const t0 = performance.now();
  lastTree = evaluateMasterTree(buildScenarioFromState(state));
  const dt = performance.now() - t0;

  document.getElementById('exec-ms').textContent = `${dt.toFixed(1)} ms`;
  document.getElementById('k-fp').textContent = `${lastTree.falsePositivesBlockedCount}/10`;
  const c01 = lastTree.correlations[0];
  document.getElementById('k-gain').textContent = `${c01.deliveryGain >= 0 ? '+' : ''}${Math.round(c01.deliveryGain * 100)} pp`;
  document.getElementById('k-verdict').textContent = lastTree.operationalReady ? 'MEDIDO' : 'SIMULACIÓN';

  const vp = document.getElementById('global-verdict');
  vp.className = `verdict-pill mono ${lastTree.operationalReady ? 'ok' : ''}`;
  vp.querySelector('span').textContent = `${lastTree.globalVerdict} · 0/2 móviles físicos`;

  // Left list
  const ul = document.getElementById('corr-list');
  ul.innerHTML = lastTree.correlations.map((c, i) => `
    <li>
      <button type="button" data-idx="${i}" class="${i === selectedIdx ? 'sel' : ''}">
        <i class="sq ${badgeTone(c)}"></i>
        <span>
          <span class="ctitle"><span class="cid">${c.id}</span> · ${META[i].title}</span>
          <span class="csub">${c.gate}</span>
        </span>
        <span class="cval">${shortMetric(c)}</span>
      </button>
    </li>
  `).join('');

  ul.querySelectorAll('button[data-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedIdx = Number(btn.getAttribute('data-idx'));
      renderSliders();
      recompute();
    });
  });

  renderInspector();
  drawTree();
}

// Event bindings
document.querySelectorAll('button[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    activePreset = btn.getAttribute('data-preset') || 'dana';
    document.querySelectorAll('button[data-preset]').forEach((b) => b.classList.toggle('on', b === btn));
    state = baseState(activePreset);
    renderSliders();
    recompute();
  });
});

document.getElementById('mode-btn')?.addEventListener('click', (e) => {
  const b = /** @type {HTMLButtonElement} */ (e.currentTarget);
  const next = !document.body.classList.contains('mode-sci');
  document.body.classList.toggle('mode-sci', next);
  b.setAttribute('aria-pressed', String(next));
});

document.getElementById('btn-trap')?.addEventListener('click', () => {
  META[selectedIdx].trap();
  renderSliders();
  recompute();
});

document.getElementById('btn-reset-corr')?.addEventListener('click', () => {
  state = baseState(activePreset);
  renderSliders();
  recompute();
});

const canvasEl = /** @type {HTMLCanvasElement} */ (document.getElementById('tree-canvas'));
canvasEl?.addEventListener('click', (ev) => {
  const r = canvasEl.getBoundingClientRect();
  const x = ev.clientX - r.left, y = ev.clientY - r.top;
  for (const h of arcHitRegions) {
    if (Math.hypot(x - h.x, y - h.y) <= h.r) {
      selectedIdx = h.idx;
      renderSliders();
      recompute();
      break;
    }
  }
});

window.addEventListener('resize', drawTree);

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (!reduced && canvasEl) {
  let visible = true;
  const io = new IntersectionObserver((es) => { visible = es[0]?.isIntersecting ?? true; });
  io.observe(canvasEl);
  const tick = () => {
    if (visible) { animPhase = (animPhase + 0.0045) % 1; drawTree(); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

renderSliders();
recompute();
