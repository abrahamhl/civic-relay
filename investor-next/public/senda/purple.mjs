// @ts-check
import {
  runPurpleTeamCampaign,
} from '/senda/core/purple-team-propagation.mjs';

const T0 = 1_700_000_000_000;

function makeState(preset) {
  if (preset === 'benign') {
    return {
      // PT01: uniform crowd
      flowSpread: 0.0, chaffBudgetJ: 12,
      // PT02: honest car mule (12 km in 15 min)
      hopDistKm: 12.0, hopElapsedSec: 900,
      // PT03: pure rain erasure, 0 poisoned shards, 0 junk
      poisonCount: 0, junkShards: 0, batteryJ: 155,
      // PT04: natural isolated valley, 0 Byzantine droppers
      byzantineBridge: false, naturalSplit: true, orthoBridge: true, leaseMin: 12,
      // PT05: benign independent fading (no selective jammer)
      jamSeverity: 0.85, adversarialBurst: false,
    };
  }
  if (preset === 'red_raw') {
    return {
      flowSpread: 1.0, chaffBudgetJ: 0,
      hopDistKm: 24.0, hopElapsedSec: 3,
      poisonCount: 1, junkShards: 75, batteryJ: 145,
      byzantineBridge: true, naturalSplit: false, orthoBridge: false, leaseMin: 55,
      jamSeverity: 0.88, adversarialBurst: true,
    };
  }
  if (preset === 'energy_tight') {
    return {
      flowSpread: 0.85, chaffBudgetJ: 2.5,
      hopDistKm: 18.0, hopElapsedSec: 4,
      poisonCount: 1, junkShards: 90, batteryJ: 124,
      byzantineBridge: true, naturalSplit: false, orthoBridge: true, leaseMin: 10,
      jamSeverity: 0.90, adversarialBurst: true,
    };
  }
  // 'full'
  return {
    flowSpread: 1.0, chaffBudgetJ: 12,
    hopDistKm: 22.0, hopElapsedSec: 3,
    poisonCount: 1, junkShards: 60, batteryJ: 140,
    byzantineBridge: true, naturalSplit: false, orthoBridge: true, leaseMin: 12,
    jamSeverity: 0.85, adversarialBurst: true,
  };
}

let activePreset = 'full';
let st = makeState('full');
let selectedIdx = 0;
let lastCampaign = null;

function buildCampaignInput(s) {
  const sp = s.flowSpread;
  const flows = [
    { id: 'Familia-A', ratePerMin: 2 + 4.0 * sp, burstShards: Math.round(4 - 2 * sp), nextInterArrivalSec: 60 / (2 + 4.0 * sp), nextBurstShards: Math.round(4 - 2 * sp) },
    { id: 'Familia-B', ratePerMin: 2 - 1.0 * sp, burstShards: Math.round(4 + 2 * sp), nextInterArrivalSec: 60 / Math.max(0.3, 2 - 1.0 * sp), nextBurstShards: Math.round(4 + 2 * sp) },
    { id: 'Familia-C', ratePerMin: 2 - 1.5 * sp, burstShards: Math.round(4 + 5 * sp), nextInterArrivalSec: 60 / Math.max(0.3, 2 - 1.5 * sp), nextBurstShards: Math.round(4 + 5 * sp) },
    { id: 'Familia-D', ratePerMin: 2 + 0.8 * sp, burstShards: Math.round(4 + 9 * sp), nextInterArrivalSec: 60 / (2 + 0.8 * sp), nextBurstShards: Math.round(4 + 9 * sp) },
  ];

  const latDelta = s.hopDistKm / 111.32;
  const hops = [
    {
      hopId: 'salto-local-honesto',
      relayId: 'rele-vecino-01',
      bearer: 'BLE',
      fromLat: 39.4700, fromLon: -0.3760,
      toLat: 39.4718, toLon: -0.3760,
      txWitnessIntervals: [{ lo: T0, hi: T0 + 600 }, { lo: T0 + 100, hi: T0 + 700 }],
      rxWitnessIntervals: [{ lo: T0 + 2500, hi: T0 + 3200 }, { lo: T0 + 2600, hi: T0 + 3300 }],
      maxFaultyWitnesses: 0,
    },
    {
      hopId: 'salto-auditado-principal',
      relayId: s.hopDistKm > 0.5 && s.hopElapsedSec < 30 ? 'rele-wormhole-X' : 'mula-vehicular-02',
      bearer: 'BLE',
      fromLat: 39.4700, fromLon: -0.3760,
      toLat: 39.4700 + latDelta, toLon: -0.3760,
      txWitnessIntervals: [{ lo: T0, hi: T0 + 800 }, { lo: T0 + 100, hi: T0 + 900 }],
      rxWitnessIntervals: [
        { lo: T0 + s.hopElapsedSec * 1000, hi: T0 + s.hopElapsedSec * 1000 + 1200 },
        { lo: T0 + s.hopElapsedSec * 1000 + 100, hi: T0 + s.hopElapsedSec * 1000 + 1300 },
      ],
      maxFaultyWitnesses: 0,
    },
  ];

  const payload = new TextEncoder().encode('SOS Chiva sector barranco: 4 vecinos en planta alta, puente cortado');
  const poisonedIndices = s.poisonCount >= 1 ? [1] : [];

  const contacts = [];
  for (let t = 1; t <= 52; t += 2.5) {
    for (let i = 0; i < 4; i++) contacts.push({ t: t + i * 0.1, a: i, b: i + 1 });
    if (!s.naturalSplit) contacts.push({ t: t + 0.5, a: 4, b: 5 });
    for (let i = 5; i < 9; i++) contacts.push({ t: t + 0.6 + (i - 5) * 0.1, a: i, b: i + 1 });
  }

  const bearers = [
    { id: 'LTE_A', baseSuccessProb: 0.92, failureDomain: 'TORRE_NORTE', energyJ: 1.2, verifiedEvidence: true },
    { id: 'LTE_B', baseSuccessProb: 0.88, failureDomain: 'TORRE_NORTE', energyJ: 1.3, verifiedEvidence: true },
    { id: 'LORA_868', baseSuccessProb: 0.79, failureDomain: 'MALLA_SUBGHZ', energyJ: 0.8, verifiedEvidence: true },
    { id: 'SAT_BANDA_L', baseSuccessProb: 0.76, failureDomain: 'ORBITAL_L', energyJ: 4.4, verifiedEvidence: true },
  ];

  return {
    pt01: { flows, maxLinkRisk: 0.30, chaffCostJPerShard: 0.25, availableChaffBudgetJ: s.chaffBudgetJ },
    pt02: { hops, alpha: 0.01 },
    pt03: {
      payloadBytes: payload,
      k: 4,
      n: 8,
      droppedIndices: [6],
      poisonedIndices,
      vampireJunkShards: s.junkShards,
      batteryConfig: { energyJ: s.batteryJ, sosCostJ: 15, sosReserveCount: 3, idleW: 0.02, horizonH: 1 },
      perPeerEnergyCapJ: 0.015,
    },
    pt04: {
      n: 10,
      contacts,
      horizonMin: 56,
      alertSource: 0,
      alertAtMin: 1,
      retractionAtMin: 6,
      alertTtlMin: 52,
      leaseMin: s.leaseMin,
      byzantineTombstoneDroppers: s.byzantineBridge && !s.naturalSplit ? [5] : [],
      orthogonalBridgeAvailable: s.orthoBridge,
    },
    pt05: {
      bearers,
      jammerDomainDegradation: s.jamSeverity,
      observedCorrelatedBurstLoss: s.adversarialBurst,
      rounds: 450,
      seed: 19,
    },
  };
}

const META = [
  {
    id: 'PT01', axis: 'PRODUCTO INTERNO · METADATOS', mod: 'rotating-mailbox.mjs',
    title: 'Enlace Inter-Época en Buzones Rotatorios ↔ Chaff y estimación heurística',
    plain: 'Rotar el buzón con HMAC en cada época impide seguir la etiqueta en estático, pero un relé pasivo que mira el ritmo y el tamaño de ráfaga al cruzar de la época e a e+1 re-identifica a las familias por emparejamiento bipartito. PT01 cuantiza las salidas e inyecta relleno, pero declara una ESTIMACIÓN HEURÍSTICA: Fano no demuestra precisión 1/K para un adversario concreto.',
    eq: 'Estimación heurística; garantía de anonimato = NONE',
    benign: () => { st.flowSpread = 0; st.chaffBudgetJ = 10; },
    controls: [
      { key: 'flowSpread', label: 'Asimetría de cadencia/ráfaga entre familias', min: 0, max: 1, step: 0.05 },
      { key: 'chaffBudgetJ', label: 'Presupuesto energético para relleno (J)', min: 0, max: 15, step: 0.5 },
    ],
  },
  {
    id: 'PT02', axis: 'PROPAGACIÓN MULTI-SALTO · ESPACIO-TIEMPO', mod: 'witness-clock.mjs · envelope.mjs',
    title: 'Túnel Wormhole con Firma Ed25519 Válida ↔ Cono de Luz RF (puntuación heurística)',
    plain: 'Dos nodos coludidos capturan un paquete BLE auténtico y lo reinyectan a 22 km por Internet oculto para deformar el mapa de apagón sin tocar la firma Ed25519. PT02 cruza el reloj de testigos de Marzullo con la envolvente física del portador; una violación del cono es una imposibilidad bajo el modelo declarado, no un e-proceso de Ville. No se afirma garantía de falsas alarmas.',
    eq: 'd_geo ≤ d_PHY(b) + v_max·(t_hi,rx − t_lo,tx) ; E_t = Π e_s ≥ 1/α',
    benign: () => { st.hopDistKm = 12; st.hopElapsedSec = 900; },
    controls: [
      { key: 'hopDistKm', label: 'Distancia geográfica del salto BLE (km)', min: 0.2, max: 30, step: 0.4 },
      { key: 'hopElapsedSec', label: 'Tiempo transcurrido entre testigos (s)', min: 2, max: 1200, step: 10 },
    ],
  },
  {
    id: 'PT03', axis: 'PRODUCTO + DIFUSIÓN · CÓDIGOS Y BATERÍA', mod: 'erasure.mjs · survival-relay.mjs',
    title: 'Vampiro Energético y Envenenamiento Reed-Solomon ↔ Síndrome Cauchy GF(256)',
    plain: 'En difusión abierta, decodeShards(.slice(0,k)) falla si 1 solo fragmento entre los primeros k está corrupto, y probar combinaciones C(m,k) vacía la batería. PT03 usa el síndrome Cauchy de 16 B solo como filtro preliminar y exige HMAC-SHA-256 sobre el fragmento completo; un ataque que toca bytes posteriores al 16 pasa el síndrome y lo detecta la autenticación.',
    eq: '∀ i ∈ Honest: c_i · S_sketch = frag_i[0..16]  (GF(2^8)) ; E_rem ≥ E_survival',
    benign: () => { st.poisonCount = 0; st.junkShards = 0; st.batteryJ = 155; },
    controls: [
      { key: 'poisonCount', label: 'Fragmentos envenenados en primeras k posiciones', min: 0, max: 1, step: 1 },
      { key: 'junkShards', label: 'Ráfaga de fragmentos basura Vampiro', min: 0, max: 100, step: 5 },
      { key: 'batteryJ', label: 'Energía total restante (J; reserva=117 J)', min: 118, max: 180, step: 2 },
    ],
  },
  {
    id: 'PT04', axis: 'PROPAGACIÓN EPIDÉMICA · GRAFOS', mod: 'offline-alert-sim.mjs',
    title: 'Eclipse Bizantino de Lápidas ↔ Corte Espectral de Fiedler λ₂(L) y Lease-TTL',
    plain: 'Si un nodo puente malicioso reenvía las alertas pero descarta silenciosamente sus retiradas (lápidas), la alerta cancelada queda zombi en el valle eclipsado. PT04 localiza el cuello de botella con el autovalor de Fiedler λ₂(L), siembra la retirada en el hemisferio opuesto y aplica caducidad corta renovable.',
    eq: 'λ_2(L) = min_{x⊥1} (x^T L x)/(x^T x) < τ ⇒ Seed(sign(v_2) opuesto) ∧ LeaseTTL',
    benign: () => { st.byzantineBridge = false; st.naturalSplit = true; },
    controls: [
      { key: 'byzantineBridge', label: 'Nodo puente bizantino suprime lápidas de retirada', type: 'checkbox' },
      { key: 'orthoBridge', label: ' Salto ortogonal disponible (LoRa/Satélite) para cruce Fiedler', type: 'checkbox' },
      { key: 'leaseMin', label: 'Duración de lease renovable de alerta (min)', min: 8, max: 52, step: 2 },
    ],
  },
  {
    id: 'PT05', axis: 'PROPAGACIÓN MULTICANAL · TEORÍA DE JUEGOS', mod: 'adaptive-router.mjs',
    title: 'Explotación del Router Predecible ↔ Equilibrio Minimax Suma-Cero (Hedge/MW)',
    plain: 'Un router determinista que elige siempre la mejor vía nominal pierde hasta el 88 % de los envíos frente a un interferidor/censor selectivo que deduce esa misma elección. PT05 resuelve el equilibrio de silla de montar de von Neumann mediante Pesos Multiplicativos Optimistas con brecha de dualidad certificada.',
    eq: 'V* = max_p min_q p^T M q  (Hedge/MW comparado con LP independiente)',
    benign: () => { st.adversarialBurst = false; },
    controls: [
      { key: 'jamSeverity', label: 'Degradación inducida en el dominio atacado', min: 0.2, max: 0.95, step: 0.05 },
      { key: 'adversarialBurst', label: 'Pérdida selectiva correlacionada detectada', type: 'checkbox' },
    ],
  },
];

function shortBadge(v) {
  switch (v.id) {
    case 'PT01': return `${Math.round(v.redLinkPrecision * 100)}%→${Math.round(v.blueLinkPrecisionEstimate * 100)}%`;
    case 'PT02': return v.quarantinedRelays.length ? `${v.quarantinedRelays.length} AISLADO` : 'CONO OK';
    case 'PT03': return v.rejectedShardIndices?.length ? `RECHAZADO #${v.rejectedShardIndices[0]}` : 'LIMPIO';
    case 'PT04': return v.exposureReductionPct > 0 ? `−${v.exposureReductionPct}%` : `λ₂=${v.lambda2Fiedler.toFixed(2)}`;
    case 'PT05': return v.minimaxGainPp > 0 ? `+${Math.round(v.minimaxGainPp)} pp` : 'ÓPTIMO DET.';
    default: return '';
  }
}

function dotTone(v) {
  if (v.falsePositivePrevented) return 'amber';
  if (v.id === 'PT02' && v.quarantinedRelays.length > 0) return 'crimson';
  return 'mint';
}

function duelData(v) {
  switch (v.id) {
    case 'PT01':
      return {
        desc: `Conjunto de anonimato K=${v.anonymitySetSize} (azar puro = ${(v.uniformRandomGuess * 100).toFixed(0)} %). Fuga reducida de ${v.leakedBitsBefore} bits a ${v.leakedBitsAfter} bits (${v.chaffInjectedShards} fragmentos chaff).`,
        rows: [
          ['Éxito re-identificación Red', v.redLinkPrecision * 100, `${(v.redLinkPrecision * 100).toFixed(0)} %`, '#ff556b'],
          ['Estimación heurística Blue (no garantía)', v.blueLinkPrecisionEstimate * 100, `${(v.blueLinkPrecisionEstimate * 100).toFixed(0)} %`, '#2ee59d'],
        ],
      };
    case 'PT02': {
      const mainHop = v.hopAudits[v.hopAudits.length - 1];
      return {
        desc: `Salto principal: distancia ${mainHop.distM} m frente a radio causal máximo ${mainHop.causalRadiusM ?? 0} m. Detector heurístico: ${v.detectorType}; e-proceso de Ville válido = ${v.villeEProcessValid}; garantía de falsas alarmas = ${v.falseAlarmGuarantee}.`,
        rows: [
          ['Exceso sobre cono de luz RF', Math.min(100, (mainHop.excessRatio ?? 0) * 35), `×${mainHop.excessRatio ?? 0}`, '#ff556b'],
          ['Puntuación heurística acumulada', Math.min(100, Math.max(4, Math.log10(Math.max(1, v.maxHeuristicScore)) * 38)), `score=${v.maxHeuristicScore}`, v.quarantinedRelays.length ? '#b58cff' : '#2ee59d'],
        ],
      };
    }
    case 'PT03':
      return {
        desc: `Factor de amplificación vampiro reducido de ×${v.redAmplificationGamma} a ×${v.blueAmplificationGamma}. Reserva vital de 3 SOS (${v.reserveFloorJ} J) intacta: quedan ${v.remainingBatteryJ} J.`,
        rows: [
          ['Drenaje inducido sin defensa', Math.min(100, v.redVictimEnergyJ * 1.4), `${v.redVictimEnergyJ.toFixed(2)} J`, '#ff556b'],
          ['Coste con HMAC + síndrome preliminar', Math.max(2, Math.min(100, v.blueVictimEnergyJ * 20)), `${v.blueVictimEnergyJ.toFixed(3)} J`, '#2ee59d'],
        ],
      };
    case 'PT04':
      return {
        desc: `Conectividad espectral de Fiedler λ₂(L) = ${v.lambda2Fiedler}. Solo se propaga con ACK y ventana de contacto; inyecciones directas = ${v.retractionDirectInjections}. Nodos eclipsados: ${v.redEclipsedNodes} (Red) → ${v.blueEclipsedNodes} (Blue).`,
        rows: [
          ['Exposición alerta zombi (Red)', Math.min(100, v.redStaleExposurePersonMin / 2), `${v.redStaleExposurePersonMin} p·min`, '#ff556b'],
          ['Exposición con puente Fiedler', Math.min(100, v.blueStaleExposurePersonMin / 2), `${v.blueStaleExposurePersonMin} p·min`, '#2ee59d'],
        ],
      };
    case 'PT05':
      return {
        desc: `Brecha de dualidad certificada de von Neumann = ${v.dualityGap}. Portador sorteado en esta época: ${v.sampledBearer ?? v.deterministicChoice}.`,
        rows: [
          ['Peor caso router predecible', v.deterministicWorstCaseProb * 100, `${(v.deterministicWorstCaseProb * 100).toFixed(1)} %`, '#ff556b'],
          ['Suelo garantizado Minimax Blue', v.minimaxWorstCaseProb * 100, `${(v.minimaxWorstCaseProb * 100).toFixed(1)} %`, '#2ee59d'],
        ],
      };
    default:
      return { desc: '', rows: [] };
  }
}

function drawStage() {
  const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('purple-canvas'));
  if (!canvas || !lastCampaign) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const rect = canvas.getBoundingClientRect();
  const W = Math.max(320, rect.width);
  const H = Math.max(280, rect.height);
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, W, H);

  const v = lastCampaign.vectors[selectedIdx];

  if (selectedIdx === 0) {
    // PT01: Bipartite Epoch e -> Epoch e+1 Matching Diagram
    const K = 4;
    const xL = W * 0.22, xR = W * 0.78;
    ctx.fillStyle = '#8fa3b8';
    ctx.font = '600 12px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ÉPOCA e (HMAC tag_e)', xL, 28);
    ctx.fillText('ÉPOCA e+1 (HMAC tag_e+1)', xR, 28);

    const ys = Array.from({ length: K }, (_, i) => 76 + i * ((H - 120) / (K - 1)));
    const shielded = v.blueLinkPrecisionEstimate <= v.uniformRandomGuess + 0.05;

    for (let i = 0; i < K; i++) {
      for (let j = 0; j < K; j++) {
        const isTrueLink = i === j;
        ctx.beginPath();
        ctx.moveTo(xL + 48, ys[i]);
        ctx.bezierCurveTo(W * 0.45, ys[i], W * 0.55, ys[j], xR - 48, ys[j]);
        if (shielded) {
          ctx.strokeStyle = 'rgba(46,229,157,0.28)';
          ctx.lineWidth = 1.6;
        } else {
          ctx.strokeStyle = isTrueLink ? '#ff556b' : 'rgba(143,163,184,0.12)';
          ctx.lineWidth = isTrueLink ? 3.0 : 1.0;
        }
        ctx.stroke();
      }
    }

    for (let i = 0; i < K; i++) {
      for (const [x, prefix, col] of [[xL, 'tag_e#', '#b58cff'], [xR, 'tag_e+1#', shielded ? '#2ee59d' : '#ff556b']]) {
        ctx.fillStyle = '#0e1624';
        ctx.strokeStyle = String(col);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(Number(x) - 46, ys[i] - 15, 92, 30, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#eef3f7';
        ctx.font = '600 11.5px "IBM Plex Mono", monospace';
        ctx.fillText(`${prefix}${i + 1}`, Number(x), ys[i] + 4);
      }
    }

    ctx.fillStyle = shielded ? '#2ee59d' : '#ff556b';
    ctx.font = '600 12px "Inter", sans-serif';
    ctx.fillText(
      shielded
        ? `Estimación heurística: ${Math.round(v.blueLinkPrecisionEstimate * 100)} % (no es garantía; azar 1/${K})`
        : `Sin chaff: estimación de enlace inter-época ${Math.round(v.blueLinkPrecisionEstimate * 100)} %`,
      W / 2,
      H - 16,
      W - 28,
    );
  } else if (selectedIdx === 1) {
    // PT02: Relativistic / RF Spacetime Light Cone
    const ox = W * 0.16, oy = H - 52;
    const maxX = W - 32, maxY = 42;
    ctx.strokeStyle = '#253549';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(ox, maxY);
    ctx.lineTo(ox, oy);
    ctx.lineTo(maxX, oy);
    ctx.stroke();

    // Causal cone boundary
    ctx.fillStyle = 'rgba(46,229,157,0.09)';
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + (maxX - ox) * 0.58, maxY);
    ctx.lineTo(ox, maxY);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#2ee59d';
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + (maxX - ox) * 0.58, maxY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#2ee59d';
    ctx.font = '600 11.5px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('CONO CAUSAL (d ≤ d_PHY + v_max·Δt)', ox + 10, maxY + 18, maxX - ox - 16);

    const hop = v.hopAudits[v.hopAudits.length - 1];
    const ratio = hop.excessRatio ?? 0.3;
    const px = Math.min(maxX - 24, ox + (maxX - ox) * Math.min(0.92, ratio * 0.52));
    const py = oy - (oy - maxY) * 0.66;
    const bad = ratio > 1;

    ctx.strokeStyle = bad ? '#ff556b' : '#7dd3fc';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(px, py);
    ctx.stroke();

    ctx.fillStyle = bad ? '#ff556b' : '#7dd3fc';
    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '600 11.5px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      bad ? `WORMHOLE AISLADO (score=${v.maxHeuristicScore})` : `MULA HONESTA (score=${v.maxHeuristicScore})`,
      Math.max(ox + 95, Math.min(maxX - 95, px)),
      py - 14,
      190,
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = '#8fa3b8';
    ctx.fillText('Distancia geodésica d_geo →', maxX, oy + 24, maxX - ox);
    ctx.save();
    ctx.translate(22, (oy + maxY) / 2 + 50);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'left';
    ctx.fillText('Tiempo Marzullo Δt →', 0, 0);
    ctx.restore();
  } else if (selectedIdx === 2) {
    // PT03: GF(256) Cauchy Syndrome Grid (responsive 4x2 below 540px, 8x1 on wide) + Battery Reserve Shield
    const n = 8;
    const pad = 22;
    const cols = W < 540 ? 4 : 8;
    const gap = 8;
    const boxW = (W - pad * 2 - (cols - 1) * gap) / cols;
    const boxH = cols === 4 ? 46 : 62;
    const y0 = 52;
    ctx.fillStyle = '#8fa3b8';
    ctx.font = '600 11.5px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('CAUCHY GF(2^8) · k=4 datos + 4 paridad:', pad, 34, W - pad * 2);

    for (let i = 0; i < n; i++) {
      const colIdx = i % cols;
      const rowIdx = Math.floor(i / cols);
      const x = pad + colIdx * (boxW + gap);
      const y = y0 + rowIdx * (boxH + 8);
      const isDropped = i === 6;
      const isPoison = (v.rejectedShardIndices ?? []).includes(i) || (st.poisonCount > 0 && i === 1);
      const col = isPoison ? '#ff556b' : (isDropped ? '#475569' : '#2ee59d');
      ctx.fillStyle = '#0e1624';
      ctx.strokeStyle = col;
      ctx.lineWidth = isPoison ? 2.4 : 1.5;
      ctx.beginPath();
      ctx.roundRect(x, y, boxW, boxH, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = col;
      ctx.font = '700 11.5px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`#${i}`, x + boxW / 2, y + (cols === 4 ? 19 : 23));
      ctx.font = '600 10px "Inter", sans-serif';
      const tag = isPoison ? 'EXTIRP.' : (isDropped ? 'CAÍDO' : (i < 4 ? 'DATO' : 'PARID.'));
      ctx.fillText(tag, x + boxW / 2, y + (cols === 4 ? 36 : 44), boxW - 6);
    }

    // Battery reserve gauge
    const by = cols === 4 ? 184 : 168;
    const bw = W - pad * 2;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#eef3f7';
    ctx.font = '600 11.5px "Inter", sans-serif';
    ctx.fillText(`Reserva vital 3 SOS: ${v.reserveFloorJ} J · Restante: ${v.remainingBatteryJ} J · Basura bloq.: ${v.rejectedByEnergyCap}`, pad, by, bw);

    ctx.fillStyle = '#0b1018';
    ctx.strokeStyle = '#253549';
    ctx.beginPath();
    ctx.roundRect(pad, by + 12, bw, 26, 6);
    ctx.fill();
    ctx.stroke();

    const reservePct = Math.min(1, v.reserveFloorJ / 180);
    const remPct = Math.min(1, v.remainingBatteryJ / 180);
    ctx.fillStyle = 'rgba(251,191,36,0.28)';
    ctx.fillRect(pad + 2, by + 14, (bw - 4) * reservePct, 22);
    ctx.fillStyle = 'rgba(46,229,157,0.55)';
    ctx.fillRect(pad + 2 + (bw - 4) * reservePct, by + 14, Math.max(0, (bw - 4) * (remPct - reservePct)), 22);

    ctx.fillStyle = '#2ee59d';
    ctx.font = '600 11.5px "IBM Plex Mono", monospace';
    ctx.fillText(
      v.blueRecovered
        ? `✔ Reconstrucción exacta solo con fragmentos autenticados (HMAC); rechazados=${v.authRejectedShardIndices.join(',') || 'ninguno'}${v.tailAttackDetected ? '; ataque de cola detectado' : ''}`
        : '⚠ Sin fragmentos íntegros suficientes',
      pad,
      H - 22,
      bw,
    );
  } else if (selectedIdx === 3) {
    // PT04: Two-cluster Fiedler Topological Bridge & Tombstone Eclipse
    const cy = H * 0.52;
    const leftC = W * 0.27, rightC = W * 0.73;
    const r = Math.min(68, W * 0.11);
    const pts = [];
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      pts.push({ x: leftC + Math.cos(a) * r, y: cy + Math.sin(a) * r, side: 0 });
    }
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 + Math.PI / 2;
      pts.push({ x: rightC + Math.cos(a) * r, y: cy + Math.sin(a) * r, side: 1 });
    }

    // Intra-cluster edges
    ctx.strokeStyle = '#2a3d56';
    ctx.lineWidth = 1.5;
    for (const base of [0, 5]) {
      for (let i = 0; i < 5; i++) {
        const p1 = pts[base + i], p2 = pts[base + ((i + 1) % 5)];
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      }
    }

    // Bridge 4 <-> 5
    if (!st.naturalSplit) {
      ctx.strokeStyle = st.byzantineBridge ? '#ff556b' : '#7dd3fc';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(pts[4].x, pts[4].y);
      ctx.lineTo(pts[5].x, pts[5].y);
      ctx.stroke();
    }

    // Orthogonal Fiedler jump if active
    if (st.orthoBridge && v.spectralBottleneckDetected) {
      ctx.strokeStyle = '#b58cff';
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.quadraticCurveTo(W / 2, 34, pts[7].x, pts[7].y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#b58cff';
      ctx.font = '600 11.5px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('PUENTE ORTOGONAL FIEDLER (v₂ opuesto)', W / 2, 30);
    }

    pts.forEach((p, idx) => {
      const isByz = st.byzantineBridge && !st.naturalSplit && idx === 5;
      const isEclipsed = v.blueEclipsedNodes > 0 && idx > 5;
      ctx.fillStyle = isByz ? '#ff556b' : (isEclipsed ? '#fbbf24' : '#102331');
      ctx.strokeStyle = isByz ? '#ff556b' : '#2ee59d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#eef3f7';
      ctx.font = '600 11px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(String(idx), p.x, p.y + 4);
    });

    ctx.fillStyle = '#eef3f7';
    ctx.font = '600 12px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`λ₂(L) = ${v.lambda2Fiedler} · Reducción exposición alerta zombi: −${v.exposureReductionPct} %`, W / 2, H - 20);
  } else {
    // PT05: Zero-Sum Minimax Mixed Portfolio Bars
    const dist = v.mixedDistribution || [];
    const pad = 38;
    ctx.fillStyle = '#8fa3b8';
    ctx.font = '600 12px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`ESTRATEGIA MIXTA MINIMAX SENDA (brecha de dualidad = ${v.dualityGap}):`, pad, 42);

    dist.forEach((item, i) => {
      const y = 74 + i * 62;
      ctx.fillStyle = '#eef3f7';
      ctx.font = '600 12.5px "IBM Plex Mono", monospace';
      ctx.fillText(`${item.id} (${item.domain})`, pad, y);
      ctx.fillStyle = '#0b1018';
      ctx.strokeStyle = '#253549';
      ctx.beginPath();
      ctx.roundRect(pad, y + 8, W - pad * 2 - 70, 22, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = item.id === v.sampledBearer ? '#b58cff' : '#7dd3fc';
      ctx.beginPath();
      ctx.roundRect(pad + 2, y + 10, Math.max(4, (W - pad * 2 - 74) * item.weight), 18, 4);
      ctx.fill();
      ctx.fillStyle = '#eef3f7';
      ctx.fillText(`${(item.weight * 100).toFixed(1)} %`, W - pad - 56, y + 24);
    });
  }

  ctx.restore();
}

function renderControls() {
  const m = META[selectedIdx];
  const box = document.getElementById('in-ctrls');
  box.innerHTML = '';
  for (const ctl of m.controls) {
    if (ctl.type === 'checkbox') {
      const lab = document.createElement('label');
      lab.className = 'chk-lbl';
      const inp = document.createElement('input');
      inp.type = 'checkbox';
      inp.checked = Boolean(st[ctl.key]);
      inp.addEventListener('change', () => { st[ctl.key] = inp.checked; recompute(); });
      const sp = document.createElement('span');
      sp.textContent = ctl.label;
      lab.append(inp, sp);
      box.appendChild(lab);
    } else {
      const lab = document.createElement('label');
      lab.className = 'ctrl-lbl';
      const top = document.createElement('div');
      top.className = 'top';
      const sp = document.createElement('span');
      sp.textContent = ctl.label;
      const val = document.createElement('b');
      val.textContent = String(st[ctl.key]);
      top.append(sp, val);
      const inp = document.createElement('input');
      inp.type = 'range';
      inp.min = String(ctl.min);
      inp.max = String(ctl.max);
      inp.step = String(ctl.step);
      inp.value = String(st[ctl.key]);
      inp.addEventListener('input', () => {
        st[ctl.key] = Number(inp.value);
        val.textContent = String(st[ctl.key]);
        recompute();
      });
      lab.append(top, inp);
      box.appendChild(lab);
    }
  }
}

async function recompute() {
  const t0 = performance.now();
  lastCampaign = await runPurpleTeamCampaign(buildCampaignInput(st));
  const dt = performance.now() - t0;

  document.getElementById('pt-ms').textContent = `${dt.toFixed(1)} ms`;
  const [r1, r2, r3, , r5] = lastCampaign.vectors;
  document.getElementById('k-fano').textContent = `${r1.leakedBitsAfter.toFixed(2)} b`;
  document.getElementById('k-worm').textContent = String(r2.quarantinedRelays.length);
  document.getElementById('k-syndrome').textContent = r3.blueRecovered ? 'ÍNT. 100%' : 'FALLO';
  document.getElementById('k-minimax').textContent = `${r5.minimaxGainPp >= 0 ? '+' : ''}${Math.round(r5.minimaxGainPp)} pp`;

  const ul = document.getElementById('vec-list');
  ul.innerHTML = lastCampaign.vectors.map((v, idx) => `
    <li>
      <button type="button" data-idx="${idx}" class="${idx === selectedIdx ? 'sel' : ''}">
        <i class="dot ${dotTone(v)}"></i>
        <span>
          <span class="vtitle">${v.id} · ${META[idx].title}</span>
          <span class="vsub">${v.gate}</span>
        </span>
        <span class="vbadge">${shortBadge(v)}</span>
      </button>
    </li>
  `).join('');

  ul.querySelectorAll('button[data-idx]').forEach((b) => {
    b.addEventListener('click', () => {
      selectedIdx = Number(b.getAttribute('data-idx'));
      renderControls();
      recompute();
    });
  });

  const cur = lastCampaign.vectors[selectedIdx];
  const m = META[selectedIdx];
  document.getElementById('stage-title').textContent = `${cur.id} · ${m.title}`;
  document.getElementById('stage-sub').textContent = m.mod;
  document.getElementById('in-kicker').textContent = `${cur.id} · ${m.axis}`;
  document.getElementById('in-title').textContent = m.title;
  document.getElementById('in-plain').textContent = m.plain;
  document.getElementById('in-gate').textContent = cur.gate;
  document.getElementById('sci-prior').textContent = cur.priorArt;
  document.getElementById('sci-eq').textContent = m.eq;

  const duel = duelData(cur);
  document.getElementById('duel-title').textContent = `${cur.id} · Ataque Red frente a Defensa Blue SENDA`;
  document.getElementById('duel-desc').textContent = duel.desc;
  document.getElementById('duel-bars').innerHTML = duel.rows.map(([lab, pct, txt, col]) => `
    <div class="brow">
      <span>${lab}</span>
      <div class="btrack"><i style="width:${Math.max(2, Math.min(100, Number(pct))).toFixed(1)}%;background:${col}"></i></div>
      <b>${txt}</b>
    </div>
  `).join('');

  const skip = new Set(['id', 'priorArt', 'hopAudits', 'mixedDistribution', 'adversaryEquilibriumFocus']);
  document.getElementById('in-kv').innerHTML = Object.entries(cur)
    .filter(([k]) => !skip.has(k))
    .map(([k, val]) => `<div><span>${k}</span><b>${Array.isArray(val) ? JSON.stringify(val) : String(val)}</b></div>`)
    .join('');

  drawStage();
}

document.querySelectorAll('button[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    activePreset = btn.getAttribute('data-preset') || 'full';
    document.querySelectorAll('button[data-preset]').forEach((b) => b.classList.toggle('on', b === btn));
    st = makeState(activePreset);
    renderControls();
    recompute();
  });
});

document.getElementById('mode-sci-btn')?.addEventListener('click', (ev) => {
  const b = /** @type {HTMLButtonElement} */ (ev.currentTarget);
  const on = !document.body.classList.contains('mode-sci');
  document.body.classList.toggle('mode-sci', on);
  b.setAttribute('aria-pressed', String(on));
});

document.getElementById('btn-benign-vec')?.addEventListener('click', () => {
  META[selectedIdx].benign();
  renderControls();
  recompute();
});

document.getElementById('btn-reset-vec')?.addEventListener('click', () => {
  st = makeState(activePreset);
  renderControls();
  recompute();
});

window.addEventListener('resize', drawStage);

renderControls();
recompute();
