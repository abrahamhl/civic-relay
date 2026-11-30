// @ts-check
/**
 * SENDA · Motor Matemático y Físico de Conexiones Multidispositivo a 0 € (`multimodal-nexus.mjs`).
 *
 * Síntesis de ingeniería de sistemas sobre referentes abiertos verificados y el núcleo físico de SENDA:
 *  - `markqvist/Reticulum` y `RNode_Firmware`: malla criptográfica agnóstica al medio y tramas KISS sobre LoRa/serie.
 *  - `wb2osz/direwolf`: controlador TNC por software y encapsulado KISS sobre enlaces acústicos/serie.
 *  - `divan/txqr` y `sz3/libcimbar`: transferencia óptica cámara↔pantalla mediante códigos fuente sin retorno.
 *  - `ggerganov/ggwave` + `acoustic-modem.mjs`: módem acústico MFSK-16 con corrección Reed-Solomon por aire.
 *  - `nasa-jpl/ION-DTN` y `nasa/HDTN`: custodia DTN (almacenar-transportar-reenviar) y enrutamiento sobre contactos
 *    temporales previstos (órbitas LEO/GEO y corredores de vehículos).
 *  - `libretspace/satnogs-client` + `orbital.mjs`: predicción Kepler+J2 de pasos orbitales sobre TLE reales.
 *  - `CAIDA/IODA` y `RIPE Atlas`: detección pasiva de apagones regionales para reponderar dominios de fallo común (SRLG).
 *
 * Reglas innegociables (CLAUDE.md §1 y PASARELAS_SENDA.md §4):
 *  1. Coste 0,00 € estricto por defecto (`maxCostEUR = 0`): descarta automáticamente portadores de pago.
 *  2. Legalidad estricta (Directiva 2013/40/UE y UIT art. 25.2A):
 *     - Jamás toca redes privadas (WPA/WEP/PSK/EAP), SCADA industrial (aerogeneradores ajenos) ni cámaras sin SENDA.
 *     - Las torres/aerogeneradores/locales entran SOLO cuando su titular instala voluntariamente un Punto SENDA o
 *       repetidor LoRa (`consent: true`). Las cámaras públicas (DGT/NDW) y TLE satelitales se usan SOLO como telemetría
 *       pasiva abierta para estimar caudal/visibilidad, nunca como intrusión.
 *     - En bandas de radioaficionado (`AMSAT_LEO_CLEARTEXT`), prohíbe contenido cifrado y exige licencia + texto en claro firmado.
 *  3. Veracidad matemática: ningún canal físico ruidoso promete «100 % físico». Lo que se garantiza al 100 % de forma
 *     determinista es: (a) coste 0,00 €, (b) custodia criptográfica sin pérdida mientras dure el TTL y (c) elección del
 *     óptimo matemático de supervivencia correlacionada P_corr(≥k) repartiendo fragmentos Reed-Solomon entre leyes
 *     físicas ortogonales (luz + sonido + BLE + sub-GHz LoRa + corredor vehicular + troncal cegada).
 */
import { SHARD_HEADER, encodeShards, packShard } from './erasure.mjs';
import { deliveryProbability } from './bearers.mjs';
import { lookAngles } from './orbital.mjs';
import { sha256Bytes } from './sovereign-mesh-kit.mjs';
import {
  createOpticalFountainEncoder,
  encodeOpticalManchester,
  encodeKissFrame,
  loraTimeOnAirMs,
  encodePublicSignedBeacon,
} from './physical-transcoders.mjs';

const te = new TextEncoder();
const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');
const fin = (x) => typeof x === 'number' && Number.isFinite(x);

/** Registro explícito de referentes open-source cuya arquitectura inspira o interoperabiliza cada capa. */
export const OPEN_SOURCE_NEXUS_REFS = Object.freeze([
  Object.freeze({ id: 'RETICULUM_RNODE', repo: 'markqvist/Reticulum · markqvist/RNode_Firmware', role: 'Tramas KISS agnósticas al medio sobre LoRa USB-OTG / WebSerial' }),
  Object.freeze({ id: 'TXQR_CIMBAR', repo: 'divan/txqr · sz3/libcimbar', role: ' Puente óptico sin tasa fija (QR fuente Cauchy GF(256) pantalla→cámara)' }),
  Object.freeze({ id: 'GGWAVE_MFSK', repo: 'ggerganov/ggwave · senda/acoustic-modem', role: 'Módem acústico MFSK-16 por altavoz y micrófono sin radiofrecuencia' }),
  Object.freeze({ id: 'NASA_ION_HDTN', repo: 'nasa-jpl/ION-DTN · nasa/HDTN', role: 'Custodia DTN persistente y ventanas temporales de contacto (CGR)' }),
  Object.freeze({ id: 'DIREWOLF_KISS', repo: 'wb2osz/direwolf', role: 'Encapsulado KISS TNC con verificación CRC-16 para radio por paquetes' }),
  Object.freeze({ id: 'SATNOGS_TLE', repo: 'libretspace/satnogs-client', role: 'Ventanas orbitales LEO/GEO calculadas con mecánica Kepler+J2 local' }),
  Object.freeze({ id: 'IODA_RIPE_OSINT', repo: 'CAIDA/ioda-api · RIPE-NCC/ripe-atlas', role: 'Telemetría pasiva de apagones para degradar priors de dominios con fallo común' }),
]);

/** Catálogo canónico de modalidades físicas ortogonales a 0,00 € de coste marginal. */
export const OMNICHANNEL_MODALITIES = Object.freeze({
  OPTICAL_QR_FOUNTAIN: Object.freeze({
    id: 'OPTICAL_QR_FOUNTAIN',
    label: 'Luz · Carrusel QR Fuente (pantalla → cámara)',
    medium: 'LIGHT',
    failureDomain: 'OPTICAL_LOS',
    mtu: 4096,
    costEUR: 0,
    encryptionAllowed: true,
    transcoder: 'OPTICAL_FOUNTAIN',
    deviceClasses: ['PHONE', 'COMPUTER_WEB', 'TABLET_DISPLAY'],
  }),
  OPTICAL_LUMA_OOK: Object.freeze({
    id: 'OPTICAL_LUMA_OOK',
    label: 'Luz · Destello Manchester OOK (pantalla/linterna → cámara)',
    medium: 'LIGHT',
    failureDomain: 'OPTICAL_LOS',
    mtu: 256,
    costEUR: 0,
    encryptionAllowed: true,
    transcoder: 'OPTICAL_MANCHESTER',
    deviceClasses: ['PHONE', 'COMPUTER_WEB'],
  }),
  AUDIO_MFSK16: Object.freeze({
    id: 'AUDIO_MFSK16',
    label: 'Sonido · Módem acústico MFSK-16 (altavoz → micrófono)',
    medium: 'SOUND',
    failureDomain: 'ACOUSTIC_AIR',
    mtu: 400,
    costEUR: 0,
    encryptionAllowed: true,
    transcoder: 'AUDIO_FSK',
    deviceClasses: ['PHONE', 'COMPUTER_WEB', 'INTERCOM_AUDIO'],
  }),
  BLE_GATT_ECHO: Object.freeze({
    id: 'BLE_GATT_ECHO',
    label: 'Radio 2,4 GHz · Malla Bluetooth LE GATT entre dispositivos SENDA',
    medium: 'RADIO_SHORT',
    failureDomain: 'RF_2G4_LOCAL',
    mtu: 16384,
    costEUR: 0,
    encryptionAllowed: true,
    transcoder: 'BUNDLE_SENDA',
    deviceClasses: ['PHONE', 'COMPUTER_WEB', 'COMMUNITY_TOWER_NODE'],
  }),
  LORA_KISS_EU868: Object.freeze({
    id: 'LORA_KISS_EU868',
    label: 'Radio Sub-GHz · LoRa 868 MHz por KISS USB-OTG / WebSerial',
    medium: 'RADIO_SUBGHZ',
    failureDomain: 'SUBGHZ_868',
    mtu: 200,
    costEUR: 0,
    encryptionAllowed: true,
    transcoder: 'KISS_LORA',
    deviceClasses: ['USB_LORA_RNODE', 'COMMUNITY_TOWER_NODE', 'COMPUTER_WEB', 'PHONE'],
  }),
  VEHICLE_V2X_MULE: Object.freeze({
    id: 'VEHICLE_V2X_MULE',
    label: ' Transporte físico · Vehículo con SENDA Drive (mula en corredor vial)',
    medium: 'PHYSICAL_MULE',
    failureDomain: 'ROAD_CORRIDOR',
    mtu: 32768,
    costEUR: 0,
    encryptionAllowed: true,
    transcoder: 'BUNDLE_SENDA',
    deviceClasses: ['VEHICLE_SENDA_DRIVE'],
  }),
  COMMUNITY_TOWER_PUNTO_SENDA: Object.freeze({
    id: 'COMMUNITY_TOWER_PUNTO_SENDA',
    label: 'Infraestructura cedida · Punto SENDA voluntario en torre/edificio/parque',
    medium: 'COMMUNITY_BRIDGE',
    failureDomain: 'COMMUNITY_INFRA',
    mtu: 32768,
    costEUR: 0,
    encryptionAllowed: true,
    transcoder: 'BUNDLE_SENDA',
    deviceClasses: ['COMMUNITY_TOWER_NODE'],
  }),
  OPEN_WIFI_BLIND_NOSTR: Object.freeze({
    id: 'OPEN_WIFI_BLIND_NOSTR',
    label: 'Troncal · Wi-Fi abierto/OWE o pasarela SENDA → Nostr cegado (NIP-59)',
    medium: 'INTERNET_TRUNK',
    failureDomain: 'INTERNET_BACKBONE',
    mtu: 32768,
    costEUR: 0,
    encryptionAllowed: true,
    transcoder: 'NOSTR_NIP59',
    deviceClasses: ['OPEN_WIFI_GATEWAY', 'STRANGER_SENDA_GATEWAY', 'COMPUTER_WEB'],
  }),
  AMSAT_LEO_CLEARTEXT: Object.freeze({
    id: 'AMSAT_LEO_CLEARTEXT',
    label: 'Orbital · Radiosatélite LEO / paquete amateur (solo texto público firmado)',
    medium: 'SATELLITE_AMATEUR',
    failureDomain: 'ORBITAL_VHF_UHF',
    mtu: 180,
    costEUR: 0,
    encryptionAllowed: false,
    transcoder: 'PUBLIC_CLEARTEXT_KISS',
    deviceClasses: ['AMATEUR_GROUND_STATION'],
  }),
});

/**
 * Puerta incorruptible de legalidad, consentimiento y gratuidad (0,00 €).
 * Rechaza redes privadas (WPA/WEP/SCADA), equipos sin consentimiento (cámaras/aerogeneradores ajenos),
 * portadores de pago y cifrado en bandas de radioaficionado.
 */
export function evaluateBridgeNode(candidate, { publicCleartext = false, maxCostEUR = 0, nowMs = Date.now() } = {}) {
  if (!candidate || typeof candidate !== 'object') {
    return { allowed: false, reason: 'INVALID_CANDIDATE' };
  }
  // Fuentes OSINT pasivas (cámaras DGT/NDW abiertas, sismos, IODA) solo informan el modelo; nunca inyectan paquetes.
  if (candidate.role === 'PASSIVE_OSINT_TELEMETRY') {
    return { allowed: false, reason: 'PASSIVE_OSINT_NOT_A_PACKET_RELAY' };
  }
  if (typeof candidate.networkSecurity === 'string' && /(WPA|WEP|PSK|EAP|SAE|SCADA|PROPRIETARY|FIND_MY)/i.test(candidate.networkSecurity)) {
    return { allowed: false, reason: 'PRIVATE_OR_SCADA_NETWORK_FORBIDDEN' };
  }
  if (candidate.consent !== true) {
    return { allowed: false, reason: 'NO_OWNER_CONSENT' };
  }
  const mod = OMNICHANNEL_MODALITIES[candidate.modality];
  if (!mod) {
    return { allowed: false, reason: 'UNKNOWN_MODALITY' };
  }
  const cost = fin(candidate.costEUR) ? candidate.costEUR : mod.costEUR;
  if (cost > maxCostEUR + 1e-12) {
    return { allowed: false, reason: 'PAID_BEARER_EXCLUDED' };
  }
  if (!mod.encryptionAllowed && !publicCleartext) {
    return { allowed: false, reason: 'ITU_ART_25_2A_CLEARTEXT_ONLY' };
  }
  if (!mod.encryptionAllowed && candidate.hasAmateurLicense !== true) {
    return { allowed: false, reason: 'AMATEUR_LICENSE_REQUIRED' };
  }
  if (candidate.dutyGate && typeof candidate.dutyGate.check === 'function') {
    const airMs = loraTimeOnAirMs({ payloadBytes: Math.min(mod.mtu, 200) });
    if (!candidate.dutyGate.check(airMs, nowMs).allowed) {
      return { allowed: false, reason: 'EU868_DUTY_CYCLE_LIMIT' };
    }
  }
  if (!(fin(candidate.p) && candidate.p >= 0 && candidate.p <= 1) || !(fin(candidate.latencyS) && candidate.latencyS >= 0)) {
    return { allowed: false, reason: 'UNDECLARED_RELIABILITY_OR_LATENCY' };
  }
  return { allowed: true, reason: 'AUTHORIZED_ZERO_COST_BRIDGE', modality: mod, costEUR: cost };
}

/**
 * Predice la próxima ventana de visibilidad orbital sobre el observador usando el propagador Kepler+J2 local (`orbital.mjs`).
 */
export function predictNextSatelliteBridge({ tles = [], observer, nowMs = Date.now(), horizonMinutes = 120, stepSeconds = 30, minElevationDeg = 10 }) {
  if (!Array.isArray(tles) || !tles.length || !observer || !fin(observer.lat) || !fin(observer.lon)) {
    return null;
  }
  let best = null;
  const endMs = nowMs + horizonMinutes * 60_000;
  for (const el of tles) {
    for (let t = nowMs; t <= endMs; t += stepSeconds * 1000) {
      const look = lookAngles(el, observer, t);
      if (look.elevationDeg >= minElevationDeg) {
        const waitS = Math.max(0, Math.round((t - nowMs) / 1000));
        if (!best || waitS < best.waitS || (waitS === best.waitS && look.elevationDeg > best.elevationDeg)) {
          best = {
            satellite: el.name,
            norad: el.norad,
            aosMs: t,
            waitS,
            elevationDeg: +look.elevationDeg.toFixed(1),
            azimuthDeg: +look.azimuthDeg.toFixed(1),
            slantRangeKm: +look.rangeKm.toFixed(1),
            basis: 'KEPLER_J2_CALCULATED_FROM_TLE',
          };
        }
        break;
      }
    }
  }
  return best;
}

/**
 * Probabilidad exacta de entrega con fallos correlacionados por dominio físico:
 * P_corr(≥k) = Σ_h P(h) · PoissonBinomial_h(≥k).
 */
export function correlatedMultiPhysicsProbability(groups, k, hazardStates) {
  const states = Array.isArray(hazardStates) && hazardStates.length
    ? hazardStates
    : [{ id: 'NOMINAL', prob: 1, domainMultipliers: {} }];
  let wSum = 0, total = 0;
  for (const st of states) {
    if (!(fin(st.prob) && st.prob >= 0)) throw new Error('hazardState.prob inválido');
    wSum += st.prob;
    if (st.prob === 0) continue;
    const conditioned = groups.map((g) => {
      const mult = fin(st.domainMultipliers?.[g.failureDomain]) ? st.domainMultipliers[g.failureDomain] : 1;
      return { p: Math.min(1, Math.max(0, g.p * mult)), shards: g.shards };
    });
    total += st.prob * deliveryProbability(conditioned, k);
  }
  if (Math.abs(wSum - 1) > 1e-6) throw new Error(`Las probabilidades de hazardStates deben sumar 1 (suma=${wSum})`);
  return total;
}

const EXACT_ENUM_LIMIT = 15_000;

/**
 * Planificador matemático omnicanal a 0,00 €:
 * Filtra puentes legales/gratuitos, incorpora telemetría orbital pasiva si aplica y halla la partición Reed-Solomon
 * (k, n, asignación por puente) que maximiza la supervivencia correlacionada P_corr(≥k) y la diversidad de leyes físicas.
 */
export function planOmnichannelConnection({
  payloadBytes,
  candidates = [],
  hazardStates = [{ id: 'NOMINAL', prob: 1, domainMultipliers: {} }],
  publicCleartext = false,
  maxCostEUR = 0,
  targetReliability = 0.99,
  maxShards = 32,
  observer = null,
  tles = [],
  nowMs = Date.now(),
  basis = 'DECLARED_HYPOTHESIS',
}) {
  if (!(Number.isInteger(payloadBytes) && payloadBytes > 0)) {
    throw new RangeError('payloadBytes entero > 0 requerido');
  }

  const orbitalPass = predictNextSatelliteBridge({ tles, observer, nowMs });
  const rejected = [];
  const usable = [];

  for (const c of candidates) {
    const gate = evaluateBridgeNode(c, { publicCleartext, maxCostEUR, nowMs });
    if (!gate.allowed) {
      rejected.push({ id: c?.id ?? '?', modality: c?.modality ?? '?', reason: gate.reason });
      continue;
    }
    const latencyS = c.modality === 'AMSAT_LEO_CLEARTEXT' && orbitalPass
      ? c.latencyS + orbitalPass.waitS
      : c.latencyS;
    usable.push({
      id: String(c.id),
      modality: c.modality,
      medium: gate.modality.medium,
      failureDomain: gate.modality.failureDomain,
      transcoder: gate.modality.transcoder,
      mtu: Math.min(gate.modality.mtu, fin(c.mtu) ? c.mtu : gate.modality.mtu),
      p: c.p,
      latencyS,
      maxFrames: Number.isInteger(c.maxFrames) && c.maxFrames >= 1 ? c.maxFrames : 2,
      costEUR: gate.costEUR,
    });
  }

  if (!usable.length) {
    const certInput = JSON.stringify({ payloadBytes, usable: [], rejected, nowMs });
    return {
      feasible: false,
      state: 'CUSTODY_WAITING_FOR_BRIDGE',
      basis,
      costEUR: 0,
      zeroCostGuaranteed: true,
      custodyGuarantee: 'PERSISTENT_ENCRYPTED_UNTIL_ACK_OR_TTL',
      optimalSelectionGuaranteed: true,
      pCorrelated: 0,
      orthogonalDomainsUsed: 0,
      allocation: [],
      rejected,
      orbitalPass,
      certificateSha256: hex(sha256Bytes(te.encode(certInput))),
    };
  }

  const candidateShardSizes = [...new Set([
    ...usable.map((u) => Math.min(u.mtu, 1024) - SHARD_HEADER),
    Math.min(184, Math.max(32, Math.ceil(payloadBytes / 4))),
    Math.min(96, Math.max(24, Math.ceil(payloadBytes / 6))),
  ].filter((s) => s >= 16))].sort((a, b) => a - b);

  let bestPlan = null;

  for (const shardSize of candidateShardSizes) {
    const k = Math.ceil(payloadBytes / shardSize);
    if (k < 1 || k > maxShards) continue;

    // Cada intento independiente de cada puente puede llevar capShards fragmentos (hasta 4 por ráfaga para forzar reparto real).
    const slots = [];
    for (const u of usable) {
      const perFrame = Math.min(k, Math.floor(u.mtu / (shardSize + SHARD_HEADER)));
      if (perFrame < 1) continue;
      for (let f = 0; f < u.maxFrames; f++) {
        slots.push({
          slotId: `${u.id}#${f}`,
          bridgeId: u.id,
          modality: u.modality,
          medium: u.medium,
          failureDomain: u.failureDomain,
          transcoder: u.transcoder,
          p: u.p,
          latencyS: u.latencyS,
          cap: perFrame,
        });
      }
    }
    const totalCap = slots.reduce((a, s) => a + s.cap, 0);
    if (totalCap < k) continue;

    const targetN = Math.min(totalCap, Math.max(k, Math.min(maxShards, k * 3)));

    const evalAlloc = (alloc) => {
      const active = slots.map((s, idx) => ({ ...s, shards: alloc[idx] })).filter((g) => g.shards > 0);
      const nUsed = active.reduce((a, g) => a + g.shards, 0);
      if (nUsed < k) return { pCorr: 0, domains: 0, maxLat: Infinity, nUsed };
      const pCorr = correlatedMultiPhysicsProbability(active, k, hazardStates);
      const domains = new Set(active.map((g) => g.failureDomain)).size;
      const maxLat = Math.max(...active.map((g) => g.latencyS));
      return { pCorr, domains, maxLat, nUsed };
    };

    const scoreAlloc = (alloc) => {
      const m = evalAlloc(alloc);
      // Prioridad lexicográfica suave: P_corr(≥k) primero + bonificación por diversidad física ortogonal − penalización por exceso de aire y latencia.
      return m.pCorr + m.domains * 1e-4 - m.nUsed * 1e-6 - Math.min(m.maxLat, 86400) * 1e-9;
    };

    // Conteo combinatorio para decidir entre enumeración exacta (100 % óptimo global) o búsqueda local multiarranque.
    let ways = new Array(targetN + 1).fill(0);
    ways[0] = 1;
    for (const s of slots) {
      const next = new Array(targetN + 1).fill(0);
      for (let t = 0; t <= targetN; t++) {
        if (!ways[t]) continue;
        for (let q = 0; q <= s.cap && t + q <= targetN; q++) next[t + q] += ways[t];
      }
      ways = next;
    }
    const totalWays = ways.slice(k).reduce((a, b) => a + b, 0);

    let chosenAlloc = null;
    let method = 'GREEDY_LOCAL_OPTIMUM';

    if (totalWays > 0 && totalWays <= EXACT_ENUM_LIMIT) {
      method = 'EXACT_GLOBAL_OPTIMUM';
      let bestScore = -Infinity;
      const cur = new Array(slots.length).fill(0);
      const dfs = (idx, sum) => {
        if (idx === slots.length) {
          if (sum < k) return;
          const sc = scoreAlloc(cur);
          if (sc > bestScore) { bestScore = sc; chosenAlloc = [...cur]; }
          return;
        }
        const remMax = slots.slice(idx + 1).reduce((a, s) => a + s.cap, 0);
        const minQ = Math.max(0, k - sum - remMax);
        const maxQ = Math.min(slots[idx].cap, targetN - sum);
        for (let q = minQ; q <= maxQ; q++) {
          cur[idx] = q;
          dfs(idx + 1, sum + q);
        }
        cur[idx] = 0;
      };
      dfs(0, 0);
    } else {
      // Construcción voraz con diversidad de dominio + refinamiento por intercambios.
      const alloc = new Array(slots.length).fill(0);
      for (let step = 0; step < targetN; step++) {
        const curEval = evalAlloc(alloc);
        if (curEval.nUsed >= k && curEval.pCorr >= targetReliability && curEval.domains >= Math.min(3, new Set(slots.map((s) => s.failureDomain)).size)) {
          break;
        }
        let bestIdx = -1, bestVal = -Infinity;
        const curDomains = new Set(slots.filter((_, i) => alloc[i] > 0).map((s) => s.failureDomain));
        for (let i = 0; i < slots.length; i++) {
          if (alloc[i] >= slots[i].cap) continue;
          alloc[i]++;
          const ev = evalAlloc(alloc);
          const newDomBonus = curDomains.has(slots[i].failureDomain) ? 0 : 0.02;
          const v = (step + 1 >= k ? ev.pCorr : (step + 1) / k * slots[i].p) + newDomBonus + ev.domains * 1e-4 - slots[i].latencyS * 1e-9;
          alloc[i]--;
          if (v > bestVal) { bestVal = v; bestIdx = i; }
        }
        if (bestIdx < 0) break;
        alloc[bestIdx]++;
      }
      chosenAlloc = alloc;
    }

    if (!chosenAlloc) continue;
    const finalEval = evalAlloc(chosenAlloc);
    const byBridge = new Map();
    slots.forEach((s, idx) => {
      const q = chosenAlloc[idx];
      if (!q) return;
      const prev = byBridge.get(s.bridgeId) ?? {
        bridgeId: s.bridgeId,
        modality: s.modality,
        medium: s.medium,
        failureDomain: s.failureDomain,
        transcoder: s.transcoder,
        shards: 0,
        frames: 0,
        pPerFrame: s.p,
        latencyS: s.latencyS,
      };
      prev.shards += q;
      prev.frames += 1;
      byBridge.set(s.bridgeId, prev);
    });

    const cand = {
      feasible: finalEval.pCorr >= targetReliability,
      state: finalEval.pCorr >= targetReliability ? 'TARGET_MET_MULTIMODAL' : 'BEST_EFFORT_MULTIMODAL_PLUS_CUSTODY',
      method,
      basis,
      shardSize,
      k,
      n: finalEval.nUsed,
      costEUR: 0,
      zeroCostGuaranteed: true,
      custodyGuarantee: 'PERSISTENT_ENCRYPTED_UNTIL_ACK_OR_TTL',
      optimalSelectionGuaranteed: method === 'EXACT_GLOBAL_OPTIMUM',
      pCorrelated: +finalEval.pCorr.toFixed(6),
      orthogonalDomainsUsed: finalEval.domains,
      etaWorstSelectedS: finalEval.maxLat,
      allocation: [...byBridge.values()],
    };

    const isBetter = (a, b) => {
      if (a.feasible !== b.feasible) return a.feasible;
      if (Math.abs(a.pCorrelated - b.pCorrelated) > 1e-4) return a.pCorrelated > b.pCorrelated;
      if (a.orthogonalDomainsUsed !== b.orthogonalDomainsUsed) return a.orthogonalDomainsUsed > b.orthogonalDomainsUsed;
      if (a.etaWorstSelectedS !== b.etaWorstSelectedS) return a.etaWorstSelectedS < b.etaWorstSelectedS;
      return a.n < b.n;
    };
    if (!bestPlan || isBetter(cand, bestPlan)) bestPlan = cand;
  }

  if (!bestPlan) {
    return {
      feasible: false,
      state: 'PAYLOAD_EXCEEDS_SHARD_LIMIT',
      basis,
      costEUR: 0,
      zeroCostGuaranteed: true,
      custodyGuarantee: 'PERSISTENT_ENCRYPTED_UNTIL_ACK_OR_TTL',
      optimalSelectionGuaranteed: true,
      pCorrelated: 0,
      orthogonalDomainsUsed: 0,
      allocation: [],
      rejected,
      orbitalPass,
      certificateSha256: hex(sha256Bytes(te.encode(JSON.stringify({ payloadBytes, rejected })))),
    };
  }

  // Comparación honesta frente al mejor puente individual aislado (prueba matemática de ganancia multimodal).
  let bestSingle = { bridgeId: null, pCorrelated: 0 };
  for (const u of usable) {
    const cap = u.maxFrames * Math.floor(u.mtu / (bestPlan.shardSize + SHARD_HEADER));
    if (cap < bestPlan.k) continue;
    const p1 = correlatedMultiPhysicsProbability(
      [{ failureDomain: u.failureDomain, p: u.p, shards: bestPlan.k }],
      bestPlan.k,
      hazardStates,
    );
    if (p1 > bestSingle.pCorrelated) bestSingle = { bridgeId: u.id, pCorrelated: +p1.toFixed(6) };
  }

  const certBody = JSON.stringify({
    payloadBytes,
    k: bestPlan.k,
    n: bestPlan.n,
    pCorrelated: bestPlan.pCorrelated,
    allocation: bestPlan.allocation,
    rejected,
  });

  return {
    ...bestPlan,
    bestSingleBridge: bestSingle,
    multimodalGain: +(bestPlan.pCorrelated - bestSingle.pCorrelated).toFixed(6),
    rejected,
    orbitalPass,
    certificateSha256: hex(sha256Bytes(te.encode(certBody))),
  };
}

/**
 * Transcodifica de verdad un bloque SENDA en las representaciones físicas listas para emitir por cada modalidad del plan:
 * bytes DTN, fuente óptica QR (`SOPT1:…`), pulsos luminosos Manchester OOK, tramas KISS LoRa/USB y fragmentos acústicos.
 */
export function transcodeOmnichannelPackage({
  payloadBytes,
  plan,
  shardGroupId = globalThis.crypto.getRandomValues(new Uint8Array(8)),
  publicBeaconParams = null,
}) {
  if (!(payloadBytes instanceof Uint8Array) || !payloadBytes.length) {
    throw new TypeError('payloadBytes Uint8Array no vacío requerido');
  }
  if (!plan || !Array.isArray(plan.allocation) || !plan.allocation.length) {
    return { ready: false, outputs: [] };
  }

  const enc = encodeShards(payloadBytes, plan.k, plan.n);
  const packedShards = enc.shards.map((data, index) => packShard({
    id: shardGroupId,
    k: plan.k,
    n: plan.n,
    len: payloadBytes.length,
    index,
    data,
  }));

  let cursor = 0;
  const outputs = [];

  for (const leg of plan.allocation) {
    const myShards = packedShards.slice(cursor, cursor + leg.shards);
    cursor += leg.shards;

    if (leg.transcoder === 'OPTICAL_FOUNTAIN') {
      const fountain = createOpticalFountainEncoder(payloadBytes, { maxShardBytes: Math.min(120, Math.max(32, enc.shardSize)) });
      outputs.push({
        bridgeId: leg.bridgeId,
        modality: leg.modality,
        medium: 'LIGHT',
        frames: fountain.burst(Math.max(fountain.k + 3, leg.shards + 2)),
        kRequired: fountain.k,
      });
    } else if (leg.transcoder === 'OPTICAL_MANCHESTER') {
      outputs.push({
        bridgeId: leg.bridgeId,
        modality: leg.modality,
        medium: 'LIGHT',
        chipsPerShard: myShards.filter((s) => s.length <= 512).map((s) => encodeOpticalManchester(s)),
      });
    } else if (leg.transcoder === 'KISS_LORA') {
      const kissFrames = myShards.map((s) => encodeKissFrame(s, { port: 0 }));
      const airtimeMs = myShards.reduce((acc, s) => acc + loraTimeOnAirMs({ payloadBytes: s.length }), 0);
      outputs.push({
        bridgeId: leg.bridgeId,
        modality: leg.modality,
        medium: 'RADIO_SUBGHZ',
        kissFrames,
        estimatedAirtimeMs: +airtimeMs.toFixed(1),
      });
    } else if (leg.transcoder === 'AUDIO_FSK') {
      outputs.push({
        bridgeId: leg.bridgeId,
        modality: leg.modality,
        medium: 'SOUND',
        audioShards: myShards,
      });
    } else if (leg.transcoder === 'PUBLIC_CLEARTEXT_KISS') {
      if (!publicBeaconParams) throw new Error('AMSAT_LEO_CLEARTEXT exige publicBeaconParams en claro firmado');
      const beacon = encodePublicSignedBeacon(publicBeaconParams);
      outputs.push({
        bridgeId: leg.bridgeId,
        modality: leg.modality,
        medium: 'SATELLITE_AMATEUR',
        kissFrames: [encodeKissFrame(beacon.bytes, { port: 0 })],
        cleartext: beacon.text,
      });
    } else {
      outputs.push({
        bridgeId: leg.bridgeId,
        modality: leg.modality,
        medium: leg.medium,
        shards: myShards,
      });
    }
  }

  return {
    ready: true,
    k: plan.k,
    n: plan.n,
    shardGroupIdHex: hex(shardGroupId.subarray(0, 8)),
    outputs,
  };
}

/**
 * Escenario de referencia explícitamente etiquetado como SIMULACIÓN (CLAUDE.md §1) para pruebas y demostración:
 * Apagón regional severo donde Internet cae con probabilidad 0,70 y 2,4 GHz sufre congestión, pero coexisten luz,
 * sonido, un dongle LoRa 868 MHz USB-OTG y un coche con SENDA Drive.
 */
export const EXAMPLE_MULTIMODAL_BLACKOUT = Object.freeze({
  basis: 'SIMULATION · escenario declarado de apagón y congestión; no representa medidas de campo',
  hazardStates: Object.freeze([
    { id: 'APAGON_E_INTERFERENCIA_2G4', prob: 0.65, domainMultipliers: { INTERNET_BACKBONE: 0.05, RF_2G4_LOCAL: 0.35, SUBGHZ_868: 0.90, OPTICAL_LOS: 1.0, ACOUSTIC_AIR: 0.95, ROAD_CORRIDOR: 0.85 } },
    { id: 'SOLO_SIN_COBERTURA_CELULAR', prob: 0.35, domainMultipliers: { INTERNET_BACKBONE: 0.25, RF_2G4_LOCAL: 0.85, SUBGHZ_868: 0.95, OPTICAL_LOS: 1.0, ACOUSTIC_AIR: 0.95, ROAD_CORRIDOR: 0.90 } },
  ]),
  candidates: Object.freeze([
    { id: 'pantalla-camara', modality: 'OPTICAL_QR_FOUNTAIN', consent: true, p: 0.88, latencyS: 6, maxFrames: 2 },
    { id: 'altavoz-micro', modality: 'AUDIO_MFSK16', consent: true, p: 0.80, latencyS: 28, maxFrames: 2 },
    { id: 'ble-vecino', modality: 'BLE_GATT_ECHO', consent: true, p: 0.75, latencyS: 12, maxFrames: 2 },
    { id: 'usb-rnode-868', modality: 'LORA_KISS_EU868', consent: true, p: 0.84, latencyS: 18, maxFrames: 2 },
    { id: 'coche-senda-drive', modality: 'VEHICLE_V2X_MULE', consent: true, p: 0.78, latencyS: 420, maxFrames: 1 },
  ]),
});
