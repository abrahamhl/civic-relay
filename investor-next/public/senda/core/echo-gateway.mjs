/**
 * SENDA · Motor autónomo de eco multicircunferencia y pasarelas legítimas (`echo-gateway.mjs`).
 *
 * Objetivo de ingeniería: que dos personas con SENDA que han intercambiado su código de usuario (`SENDA:…`)
 * puedan enviarse mensajes y recibir confirmación de entrega (`✓✓ entregado`) con CERO conexión propia,
 * haciéndose eco automáticamente de cualquier pasarela legítima que entre en las circunferencias telemétricas
 * de su dispositivo o de los dispositivos intermedios hasta abrirse camino al destinatario.
 *
 * Cuatro circunferencias telemétricas reales (sin inventar cobertura ni medidas de campo — CLAUDE.md §1):
 *   - Anillo 0 (`RING_0_PROXIMITY`, nominal < 1,5 m): Módem acústico FSK por altavoz/micrófono, QR animado y `.senda`.
 *   - Anillo 1 (`RING_1_BLE_MESH`, nominal 1–60 m): Malla Bluetooth Low Energy GATT (`BleMailbox`) + bus local
 *     anti-entropía (`BroadcastChannel`). Lleva baliza de 12 B en `scanResponse` (cabe en los 31 B BLE 4.x sin
 *     Company ID propietario: 2 B cabecera AD + 16 B UUID SENDA + 12 B = 30 B ≤ 31 B).
 *   - Anillo 2 (`RING_2_OPEN_GATEWAY`, nominal 10–150 m): Pasarelas SENDA cercanas con consentimiento (`HAS_UPLINK`)
 *     y redes Wi-Fi ABIERTAS / OWE detectadas pasivamente (`WifiSecurity.isOpen`: jamás WPA/WEP/PSK/EAP ajenas).
 *   - Anillo 3 (`RING_3_BLIND_TRUNK`, global): Troncal cegada sobre relés Nostr públicos (`kind: 1059` NIP-59,
 *     ida y recibo pre-envueltos + bajada cegada con señuelos) y relés HTTP SENDA federados.
 *
 * Propiedades garantizadas:
 *   1. Cero inanición de copias: el envío BLE usa `reserveFor` y SOLO ejecuta `commit()` cuando la radio confirma
 *      entrega física (`sent.ok > 0`); un barrido sin pares jamás quema copias.
 *   2. Entrega directa con `copies === 1`: la baliza de 12 B anuncia `wantTag32(fingerprint, ranura10m)` (SHA-256
 *      truncado rotatorio cada 10 min, tolerancia ±10 min); una mula con 1 última copia reconoce al destinatario
 *      sin revelar su identidad estática y le entrega el sobre.
 *   3. Ida Y vuelta 100 % sin red en ambos extremos: el destinatario sin red abre el sobre, genera el recibo y su
 *      envoltorio ciego (`prewrapReceipt`), que viaja de vuelta por mulas o pasarelas desconocidas hasta el emisor.
 */
import { b64, unb64 } from './b64.mjs';
import { serializeBundlePacket, importBundleFile } from './bundle.mjs';
import { blindPullPubs, openBlindDrops } from './nostr-mailbox.mjs';
import { sha256Bytes } from './sovereign-mesh-kit.mjs';

const te = new TextEncoder();
const td = new TextDecoder();

export const ECHO_BEACON_VERSION = 1;
export const ECHO_BEACON_BYTES = 12;
export const ECHO_SLOT_MS = 600_000;          // 10 minutos por ranura de etiqueta efímera
export const ECHO_NONCE_ROTATE_MS = 1_800_000; // 30 minutos por identificador efímero de par
export const ECHO_PEER_COOLDOWN_MS = 45_000;   // evita tormentas de reenvío ante el mismo estado
export const ECHO_PEER_STALE_MS = 180_000;     // 3 minutos de vigencia de telemetría de par cercano

export const ECHO_FLAG = Object.freeze({
  HAS_UPLINK: 1,
  OPEN_WIFI_NEAR: 2,
  CARRYING_SOS: 4,
  RELAY_READY: 8,
});

export const ECHO_UPLINK_KINDS = Object.freeze([
  'NONE',
  'CELL_OR_WIFI',
  'NOSTR_TRUNK',
  'SENDA_RELAY',
  'HYBRID',
]);

/** Especificación honesta de las 4 circunferencias telemétricas (geometría nominal de protocolo, nunca medida fingida). */
export const RING_SPECS = Object.freeze([
  Object.freeze({
    id: 'RING_0_PROXIMITY',
    index: 0,
    shortLabel: 'A0 · Acústico / QR',
    label: 'Anillo 0 · Proximidad física (< 1,5 m nominales)',
    nominalRangeM: [0, 1.5],
    rangeBasis: 'ALCANCE_NOMINAL_PROTOCOLO',
    bearers: ['AUDIO_FSK', 'QR_OPTICAL', 'FILE_SENDA'],
  }),
  Object.freeze({
    id: 'RING_1_BLE_MESH',
    index: 1,
    shortLabel: 'A1 · Malla BLE',
    label: 'Anillo 1 · Malla Bluetooth GATT y eco local (1–60 m nominales)',
    nominalRangeM: [1, 60],
    rangeBasis: 'ALCANCE_NOMINAL_PROTOCOLO',
    bearers: ['BLE_GATT', 'LOCAL_BUS'],
  }),
  Object.freeze({
    id: 'RING_2_OPEN_GATEWAY',
    index: 2,
    shortLabel: 'A2 · Pasarela / Wi-Fi abierto',
    label: 'Anillo 2 · Pasarela de desconocido y Wi-Fi cívico abierto (10–150 m nominales)',
    nominalRangeM: [10, 150],
    rangeBasis: 'ALCANCE_NOMINAL_PROTOCOLO',
    bearers: ['STRANGER_BLE_GATEWAY', 'OPEN_OWE_WIFI'],
  }),
  Object.freeze({
    id: 'RING_3_BLIND_TRUNK',
    index: 3,
    shortLabel: 'A3 · Troncal cegada',
    label: 'Anillo 3 · Troncal cegada Nostr (NIP-59) y relés federados (alcance global)',
    nominalRangeM: null,
    rangeBasis: 'RED_TRONCAL_CEGADA',
    bearers: ['NOSTR_NIP59', 'SENDA_FEDERATED_RELAY'],
  }),
]);

export const slot10mOf = (nowMs) => Math.floor(nowMs / ECHO_SLOT_MS);

function fnv1a32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Resumen compacto de 32 bits e independiente del orden del almacén DTN.
 * Cambia al instante cuando entra/sale un sobre, recibo, difusión o descarga cegada.
 */
export function computeStoreDigest32(summary = {}) {
  let acc = 0;
  const fold = (prefix, list) => {
    if (!Array.isArray(list)) return;
    for (const x of list) acc = (acc ^ fnv1a32(`${prefix}:${x}`)) >>> 0;
  };
  fold('e', summary.ids);
  fold('r', summary.receipts);
  fold('p', summary.pendingReceipts);
  fold('b', summary.broadcasts);
  fold('d', summary.blindDrops);
  return acc >>> 0;
}

/** Etiqueta efímera de 32 bits para anunciar qué huella espera correo en la ranura actual de 10 min. */
export function computeWantTag32(fingerprint, slot10m) {
  if (typeof fingerprint !== 'string' || !fingerprint) return 0;
  const h = sha256Bytes(te.encode(`senda-want/v1|${fingerprint}|${slot10m}`));
  return new DataView(h.buffer, h.byteOffset, 4).getUint32(0) >>> 0;
}

/** Comprueba si una huella coincide con la etiqueta efímera de un par (tolerancia de reloj ±10 min). */
export function matchesWantTag(fingerprint, wantTag32, nowMs) {
  if (!fingerprint || !Number.isInteger(wantTag32) || wantTag32 === 0) return false;
  const s = slot10mOf(nowMs);
  return computeWantTag32(fingerprint, s) === (wantTag32 >>> 0)
    || computeWantTag32(fingerprint, s - 1) === (wantTag32 >>> 0)
    || computeWantTag32(fingerprint, s + 1) === (wantTag32 >>> 0);
}

/**
 * Codifica la baliza de eco de 12 B para `AdvertiseData` Service Data del UUID SENDA:
 * `[ver<<4|flags][uplink<<4|batNibble][wantTag32 (4 B)][storeDigest32 (4 B)][peerNonce16 (2 B)]` = 12 B.
 */
export function encodeEchoBeacon({
  flags = {},
  uplink = 'NONE',
  batteryPct = 100,
  wantTag32 = 0,
  storeDigest32 = 0,
  peerNonce16 = 0,
} = {}) {
  const kindIdx = Math.max(0, ECHO_UPLINK_KINDS.indexOf(uplink));
  const f = (flags.hasUplink ? ECHO_FLAG.HAS_UPLINK : 0)
    | (flags.openWifiNear ? ECHO_FLAG.OPEN_WIFI_NEAR : 0)
    | (flags.carryingSos ? ECHO_FLAG.CARRYING_SOS : 0)
    | (flags.relayReady ? ECHO_FLAG.RELAY_READY : 0);
  const batNib = Math.max(0, Math.min(15, Math.round((Math.max(0, Math.min(100, Number(batteryPct) || 0)) / 100) * 15)));
  const out = new Uint8Array(ECHO_BEACON_BYTES);
  const dv = new DataView(out.buffer);
  out[0] = ((ECHO_BEACON_VERSION & 0x0f) << 4) | (f & 0x0f);
  out[1] = ((kindIdx & 0x0f) << 4) | batNib;
  dv.setUint32(2, wantTag32 >>> 0);
  dv.setUint32(6, storeDigest32 >>> 0);
  dv.setUint16(10, peerNonce16 & 0xffff);
  return out;
}

export function decodeEchoBeacon(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== ECHO_BEACON_BYTES) return null;
  const ver = bytes[0] >> 4;
  if (ver !== ECHO_BEACON_VERSION) return null;
  const f = bytes[0] & 0x0f;
  const uplink = ECHO_UPLINK_KINDS[bytes[1] >> 4] ?? null;
  if (!uplink) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, ECHO_BEACON_BYTES);
  return {
    version: ver,
    flags: {
      hasUplink: !!(f & ECHO_FLAG.HAS_UPLINK),
      openWifiNear: !!(f & ECHO_FLAG.OPEN_WIFI_NEAR),
      carryingSos: !!(f & ECHO_FLAG.CARRYING_SOS),
      relayReady: !!(f & ECHO_FLAG.RELAY_READY),
    },
    uplink,
    batteryPctApprox: Math.round(((bytes[1] & 0x0f) / 15) * 100),
    wantTag32: dv.getUint32(2) >>> 0,
    storeDigest32: dv.getUint32(6) >>> 0,
    peerNonce16: dv.getUint16(10),
  };
}

export const encodeEchoBeaconB64 = (p) => b64(encodeEchoBeacon(p));
export function decodeEchoBeaconB64(str) {
  if (typeof str !== 'string' || !str) return null;
  try { return decodeEchoBeacon(unb64(str)); } catch { return null; }
}

/** Filtra defensivamente solo puntos Wi-Fi públicos abiertos u OWE (jamás WPA/WEP/PSK/EAP privados). */
export function filterLawfulOpenWifi(wifiList = []) {
  if (!Array.isArray(wifiList)) return [];
  return wifiList.filter((ap) => {
    if (!ap || typeof ap !== 'object') return false;
    if (ap.open === false) return false;
    if (typeof ap.capabilities === 'string' && /(WPA|WEP|PSK|EAP|SAE|RSN-PSK)/i.test(ap.capabilities)) return false;
    return ap.open === true || (typeof ap.capabilities === 'string' && !/(WPA|WEP|PSK|EAP|SAE)/i.test(ap.capabilities));
  });
}

/**
 * Decide si debemos emitir un eco hacia un par descubierto y con qué modo (`infrastructure` si es pasarela con red).
 */
export function shouldEchoToPeer({
  store,
  hasUplink = false,
  peerBeacon,
  peerMemory = null,
  nowMs = Date.now(),
  cooldownMs = ECHO_PEER_COOLDOWN_MS,
}) {
  if (!peerBeacon || !peerBeacon.flags?.relayReady) {
    return { sync: false, reason: 'PEER_NOT_READY', infrastructure: false };
  }
  const items = store.list();
  const sum = store.summary();
  const myDigest32 = computeStoreDigest32(sum);

  const directHit = items.some((it) => matchesWantTag(it.to, peerBeacon.wantTag32, nowMs));
  if (directHit) {
    return { sync: true, reason: 'DIRECT_RECIPIENT', infrastructure: false };
  }

  const unchanged = peerMemory
    && peerMemory.myDigest32 === myDigest32
    && peerMemory.peerDigest32 === peerBeacon.storeDigest32
    && nowMs - peerMemory.at < cooldownMs;

  if (unchanged) {
    return { sync: false, reason: 'UNCHANGED_COOLDOWN', infrastructure: false };
  }

  const hasSos = items.some((it) => it.priority === 0 && nowMs <= it.expiresAt);
  if (hasSos) {
    return { sync: true, reason: 'SOS_URGENT', infrastructure: !!peerBeacon.flags.hasUplink };
  }

  const hasOutboundWork = items.length > 0 || (store.listReceiptWraps?.().length ?? 0) > 0;
  if (peerBeacon.flags.hasUplink && !hasUplink && hasOutboundWork) {
    return { sync: true, reason: 'GATEWAY_UPLINK', infrastructure: true };
  }

  const hasAnyState = hasOutboundWork || sum.receipts.length > 0 || sum.pendingReceipts.length > 0 || (sum.blindDrops?.length ?? 0) > 0 || peerBeacon.storeDigest32 !== 0;
  if (hasAnyState) {
    return { sync: true, reason: 'NEW_STATE', infrastructure: false };
  }
  return { sync: false, reason: 'IDLE_EMPTY', infrastructure: false };
}

/**
 * Evalúa el estado honesto en tiempo real de las 4 circunferencias telemétricas.
 * Separa estrictamente lo medido por el hardware (`MEDIDO_EN_DISPOSITIVO`) de lo nominal o en guardia.
 */
export function evaluateTelemetryRings({
  audioListening = false,
  bleOpen = false,
  bleSupported = false,
  blePeers = [],
  localPeers = [],
  openWifiAps = [],
  online = false,
  nostrOpenCount = 0,
  nostrTotalCount = 0,
  relayConfigured = false,
  pendingEnvelopes = 0,
  pendingReceiptWraps = 0,
} = {}) {
  const gatewayPeers = [...blePeers, ...localPeers].filter((p) => p.beacon?.flags?.hasUplink);
  const strongestBleRssi = blePeers.reduce((best, p) => (typeof p.rssi === 'number' && p.rssi > best ? p.rssi : best), -Infinity);
  const strongestWifiRssi = openWifiAps.reduce((best, a) => (typeof a.rssi === 'number' && a.rssi > best ? a.rssi : best), -Infinity);

  const ring0 = {
    ...RING_SPECS[0],
    state: audioListening ? 'ACTIVO' : 'DISPONIBLE',
    telemetryBasis: audioListening ? 'MICROFONO_EN_ESCUCHA' : 'LISTO_EN_DISPOSITIVO',
    activeCount: audioListening ? 1 : 0,
    detail: audioListening
      ? 'Módem acústico FSK escuchando + QR/archivo .senda listos'
      : 'Listo sin red: sonido FSK, QR animado y paquete .senda',
  };

  const meshCount = blePeers.length + localPeers.length;
  const ring1 = {
    ...RING_SPECS[1],
    state: blePeers.length > 0 ? 'ACTIVO' : localPeers.length > 0 ? 'ACTIVO' : bleOpen ? 'EN_GUARDIA' : bleSupported ? 'DISPONIBLE' : 'EN_GUARDIA',
    telemetryBasis: blePeers.length > 0 && Number.isFinite(strongestBleRssi)
      ? 'MEDIDO_EN_DISPOSITIVO'
      : localPeers.length > 0 ? 'BUS_LOCAL_MISMO_ORIGEN' : 'EN_GUARDIA',
    activeCount: meshCount,
    blePeerCount: blePeers.length,
    localContextCount: localPeers.length,
    strongestRssiDbm: Number.isFinite(strongestBleRssi) ? strongestBleRssi : null,
    detail: blePeers.length > 0
      ? `${blePeers.length} móvil(es) SENDA por BLE GATT${Number.isFinite(strongestBleRssi) ? ` · RSSI máx. ${strongestBleRssi} dBm (medido)` : ''}${localPeers.length ? ` + ${localPeers.length} contexto(s) local(es)` : ''}`
      : localPeers.length > 0
        ? `${localPeers.length} contexto(s) en bus local (mismo origen/dispositivo); radio BLE en espera`
        : bleOpen
          ? 'Buzón BLE GATT abierto y anunciando baliza de 12 B; esperando cruce'
          : 'Eco local activo; en Android abre el buzón BLE para radio móvil a móvil',
  };

  const gwCount = gatewayPeers.length + openWifiAps.length;
  const ring2 = {
    ...RING_SPECS[2],
    state: gwCount > 0 ? 'ACTIVO' : 'EN_GUARDIA',
    telemetryBasis: gwCount > 0 ? 'MEDIDO_EN_DISPOSITIVO' : 'EN_GUARDIA',
    activeCount: gwCount,
    gatewayPeerCount: gatewayPeers.length,
    openWifiCount: openWifiAps.length,
    strongestWifiRssiDbm: Number.isFinite(strongestWifiRssi) ? strongestWifiRssi : null,
    detail: gwCount > 0
      ? `${gatewayPeers.length} pasarela(s) SENDA con salida · ${openWifiAps.length} Wi-Fi abierto(s)/OWE${Number.isFinite(strongestWifiRssi) ? ` (${strongestWifiRssi} dBm)` : ''}`
      : 'Vigilando pasarelas SENDA con datos y puntos Wi-Fi abiertos/OWE (nunca redes privadas)',
  };

  const directTrunk = online && (nostrOpenCount > 0 || relayConfigured);
  const bridgedTrunk = !directTrunk && gatewayPeers.length > 0;
  const ring3 = {
    ...RING_SPECS[3],
    state: directTrunk || bridgedTrunk ? 'ACTIVO' : pendingEnvelopes + pendingReceiptWraps > 0 ? 'EN_GUARDIA' : 'DISPONIBLE',
    telemetryBasis: directTrunk ? 'CONEXION_VERIFICADA' : bridgedTrunk ? 'PUENTE_PASARELA_CERCANA' : 'CUSTODIA_CIFRADA',
    activeCount: directTrunk ? Math.max(1, nostrOpenCount) : gatewayPeers.length,
    bridgedViaPeer: bridgedTrunk,
    detail: directTrunk
      ? `Troncal directa activa (${nostrOpenCount}/${nostrTotalCount} relés Nostr WS${relayConfigured ? ' + relé HTTP' : ''})`
      : bridgedTrunk
        ? `Salida indirecta disponible a través de ${gatewayPeers.length} pasarela(s) SENDA cercana(s)`
        : pendingEnvelopes + pendingReceiptWraps > 0
          ? `${pendingEnvelopes} sobre(s) y ${pendingReceiptWraps} recibo(s) pre-cifrados esperando la primera pasarela`
          : 'Buzones cegados listos para transporte diferido',
  };

  return [ring0, ring1, ring2, ring3];
}

/**
 * Controlador autónomo de eco multicircunferencia.
 * Coordina el bus local (`BroadcastChannel`), la malla BLE nativa (`bleBridge`), las pasarelas Wi-Fi abiertas
 * (`onRadioScan`) y la troncal cegada Nostr / HTTP (`nostr` + `syncRelays`).
 */
export function createEchoController({
  getIdentity,
  getContacts = () => [],
  getStore,
  onEnvelope = async () => {},
  onBroadcast = async () => {},
  onReceiptVerified = async () => {},
  onStateChange = () => {},
  log = () => {},
  bleBridge = null,
  getNostr = () => null,
  syncRelays = null,
  isRelayConfigured = () => false,
  isOnline = () => false,
  isAudioListening = () => false,
  getBatteryPct = () => 100,
  BroadcastChannelImpl = globalThis.BroadcastChannel ?? null,
  channelName = 'senda-echo-v1',
  clock = () => Date.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  heartbeatMs = 20_000,
  cooldownMs = ECHO_PEER_COOLDOWN_MS,
} = {}) {
  const randBytes = globalThis.crypto.getRandomValues(new Uint8Array(6));
  const nodeId = b64(randBytes);
  let peerNonce16 = ((randBytes[0] << 8) | randBytes[1]) & 0xffff;
  let nonceRotatedAt = clock();

  let running = false;
  let timer = null;
  let bc = null;
  let lastBeaconB64 = '';
  let activeBleRes = null;
  let pulsing = false;
  let queuedPulse = false;

  const blePeers = new Map();    // key → { key, rssi, beacon, seenAt }
  const localPeers = new Map();  // nodeId → { nodeId, beacon, summary, seenAt }
  const peerMemory = new Map();  // key → { myDigest32, peerDigest32, at }
  let openWifiAps = [];
  const stats = {
    pulses: 0,
    bleSentOk: 0,
    bleRollbacks: 0,
    localSynced: 0,
    blindDropsUnwrapped: 0,
    blindPullsServed: 0,
    trunkFlushes: 0,
    lastEvent: 'EN_GUARDIA',
  };

  function currentNonce16(now) {
    if (now - nonceRotatedAt >= ECHO_NONCE_ROTATE_MS) {
      const r = globalThis.crypto.getRandomValues(new Uint8Array(2));
      peerNonce16 = ((r[0] << 8) | r[1]) & 0xffff;
      nonceRotatedAt = now;
    }
    return peerNonce16;
  }

  function pruneStale(now) {
    for (const [k, p] of blePeers) if (now - p.seenAt > ECHO_PEER_STALE_MS) blePeers.delete(k);
    for (const [k, p] of localPeers) if (now - p.seenAt > ECHO_PEER_STALE_MS) localPeers.delete(k);
  }

  function nostrCounts() {
    const n = getNostr();
    const st = n?.status?.() ?? [];
    return { open: st.filter((x) => x.open).length, total: st.length, active: !!n?.active?.() };
  }

  function hasTrunkUplink() {
    const nc = nostrCounts();
    return !!isOnline() && (nc.open > 0 || !!isRelayConfigured());
  }

  function uplinkKind() {
    const nc = nostrCounts();
    const rel = !!isRelayConfigured();
    if (!isOnline()) return 'NONE';
    if (nc.open > 0 && rel) return 'HYBRID';
    if (nc.open > 0) return 'NOSTR_TRUNK';
    if (rel) return 'SENDA_RELAY';
    return 'CELL_OR_WIFI';
  }

  function buildBeacon(now = clock()) {
    const id = getIdentity();
    const store = getStore();
    if (!id || !store) return null;
    const sum = store.summary();
    const items = store.list();
    const uplink = uplinkKind();
    return {
      bytes: encodeEchoBeacon({
        flags: {
          hasUplink: hasTrunkUplink(),
          openWifiNear: openWifiAps.length > 0,
          carryingSos: items.some((it) => it.priority === 0 && now <= it.expiresAt),
          relayReady: running,
        },
        uplink,
        batteryPct: getBatteryPct(),
        wantTag32: computeWantTag32(id.publicIdentity.fingerprint, slot10mOf(now)),
        storeDigest32: computeStoreDigest32(sum),
        peerNonce16: currentNonce16(now),
      }),
    };
  }

  function syncBleBeacon(now = clock()) {
    if (!bleBridge?.setBeacon) return null;
    const built = buildBeacon(now);
    if (!built) return null;
    const encoded = b64(built.bytes);
    if (encoded !== lastBeaconB64) {
      lastBeaconB64 = encoded;
      try { bleBridge.setBeacon(encoded); } catch { /* */ }
    }
    return encoded;
  }

  async function processUnwrappedDrops(drops, via = 'pasarela-nostr') {
    const id = getIdentity(), store = getStore(), contacts = getContacts();
    if (!id || !store || !drops?.length || !contacts.length) return { envelopes: 0, receipts: 0 };
    const opened = await openBlindDrops({ identity: id, contacts, drops, nowMs: clock() });
    if (opened.eventIds.length) store.removeBlindDrops?.(opened.eventIds);
    for (const r of opened.receipts) {
      const det = await store.acceptReceiptDetailed(r, { now: clock() });
      if (det.ok) {
        stats.blindDropsUnwrapped++;
        await onReceiptVerified(r, via);
      }
    }
    for (const env of opened.envelopes) {
      stats.blindDropsUnwrapped++;
      await onEnvelope(env, via);
    }
    return { envelopes: opened.envelopes.length, receipts: opened.receipts.length };
  }

  async function ingestPacketText(packetText, via = 'eco') {
    const store = getStore();
    if (!store || typeof packetText !== 'string') return null;
    const now = clock();
    const beforeReceipts = new Set(store.summary().receipts);
    const res = await importBundleFile(store, packetText, { now });
    for (const rId of store.summary().receipts) {
      if (!beforeReceipts.has(rId)) await onReceiptVerified({ id: rId }, via);
    }
    for (const b of res.newBroadcasts ?? []) await onBroadcast(b, via);
    for (const env of res.forMe ?? []) await onEnvelope(env, via);
    if (res.newBlindDrops?.length) {
      await processUnwrappedDrops(res.newBlindDrops, `${via}+nostr`);
    }
    const nostr = getNostr();
    if (res.pullPubs?.length && nostr?.pullForPeers && hasTrunkUplink()) {
      const pulled = await nostr.pullForPeers(res.pullPubs);
      if (pulled?.fetched > 0) {
        stats.blindPullsServed += pulled.fetched;
        stats.lastEvent = `PULL_CIEGO (${pulled.fetched})`;
      }
    }
    syncBleBeacon(clock());
    const learnedTransit = (res.stored?.length ?? 0) > 0
      || (res.receipts ?? 0) > 0
      || (res.newBlindDrops?.length ?? 0) > 0;
    if (learnedTransit) {
      if (hasTrunkUplink()) await flushTrunk('transit-ingest');
      schedulePulse('multi-hop-forward', 80);
    }
    onStateChange(snapshot());
    return res;
  }

  async function flushTrunk(reason = 'auto') {
    const nostr = getNostr();
    let flushed = 0;
    if (nostr?.flush && (nostr.active?.() || nostrCounts().open > 0)) {
      try {
        const res = await nostr.flush();
        flushed += Array.isArray(res) ? res.filter((x) => x.ok).length : 0;
      } catch { /* */ }
    }
    if (syncRelays && isOnline() && isRelayConfigured()) {
      try { await syncRelays({ silent: true }); } catch { /* */ }
    }
    if (flushed > 0) {
      stats.trunkFlushes += flushed;
      stats.lastEvent = `TRONCAL_PUBLICADA (${flushed})`;
      log({ ev: 'ECO_TRONCAL', reason, count: flushed });
    }
    return flushed;
  }

  async function currentPullPubs(now) {
    const id = getIdentity(), contacts = getContacts();
    if (!id || !contacts.length || hasTrunkUplink()) return [];
    const { pubs } = await blindPullPubs({ identity: id, contacts, nowMs: now, back: 2, decoysPerReal: 2, maxPubs: 18 });
    return pubs;
  }

  async function broadcastHello(now = clock()) {
    if (!bc || !running) return;
    const id = getIdentity(), store = getStore();
    if (!id || !store) return;
    const built = buildBeacon(now);
    if (!built) return;
    const pullPubs = await currentPullPubs(now);
    try {
      bc.postMessage({
        type: 'HELLO',
        nodeId,
        beaconB64: b64(built.bytes),
        summary: store.summary(),
        ...(pullPubs.length ? { pullPubs } : {}),
      });
    } catch { /* */ }
  }

  async function handleChannelMessage(raw) {
    if (!running || !raw || typeof raw !== 'object' || raw.nodeId === nodeId) return;
    const store = getStore();
    if (!store) return;
    const now = clock();

    if (raw.type === 'HELLO') {
      const beacon = decodeEchoBeaconB64(raw.beaconB64);
      if (!beacon) return;
      localPeers.set(raw.nodeId, { nodeId: raw.nodeId, beacon, summary: raw.summary ?? {}, seenAt: now });

      // Si somos pasarela con troncal y el par sin red pide buzones cegados, descargamos primero antes de responder.
      const nostr = getNostr();
      if (Array.isArray(raw.pullPubs) && raw.pullPubs.length && nostr?.pullForPeers && hasTrunkUplink()) {
        const pulled = await nostr.pullForPeers(raw.pullPubs);
        if (pulled?.fetched > 0) stats.blindPullsServed += pulled.fetched;
      }

      const mem = peerMemory.get(`loc:${raw.nodeId}`) ?? null;
      const decision = shouldEchoToPeer({ store, hasUplink: hasTrunkUplink(), peerBeacon: beacon, peerMemory: mem, nowMs: now, cooldownMs });
      const res = store.reserveFor(raw.summary ?? {}, {
        now,
        infrastructure: decision.infrastructure,
        recipientMatch: (to) => matchesWantTag(to, beacon.wantTag32, now),
      });
      const hasPayload = res.envelopes.length > 0 || res.receipts.length > 0 || res.broadcasts.length > 0 || (res.blindDrops?.length ?? 0) > 0;
      if (hasPayload) {
        const pullPubs = await currentPullPubs(now);
        const packetText = serializeBundlePacket(res, { from: store.owner, now, pullPubs });
        try {
          bc.postMessage({ type: 'BUNDLE', nodeId, toNode: raw.nodeId, packetText });
          res.commit();
          stats.localSynced++;
          stats.lastEvent = `ECO_LOCAL (${decision.reason})`;
          peerMemory.set(`loc:${raw.nodeId}`, {
            myDigest32: computeStoreDigest32(store.summary()),
            peerDigest32: beacon.storeDigest32,
            at: now,
          });
          syncBleBeacon(now);
        } catch {
          res.rollback();
        }
      } else {
        res.rollback();
      }
      // Si el par no nos conocía o su estado difiere, le respondemos con nuestro resumen una vez por ventana.
      if (!mem || mem.peerDigest32 !== beacon.storeDigest32 || now - mem.at >= cooldownMs) {
        peerMemory.set(`loc:${raw.nodeId}`, {
          myDigest32: computeStoreDigest32(store.summary()),
          peerDigest32: beacon.storeDigest32,
          at: now,
        });
        await broadcastHello(now);
      }
      onStateChange(snapshot());
      return;
    }

    if (raw.type === 'BUNDLE' && (!raw.toNode || raw.toNode === nodeId)) {
      await ingestPacketText(raw.packetText, 'eco-local');
    }
  }

  async function pulseBle(now = clock()) {
    const store = getStore();
    if (!store || !bleBridge?.send || !bleBridge.isSupported?.()) return false;
    // No solapar una reserva BLE en vuelo todavía pendiente de confirmación del hardware.
    if (activeBleRes) return false;

    pruneStale(now);
    const peers = [...blePeers.values()];
    const sum = store.summary();
    const myDigest32 = computeStoreDigest32(sum);

    // Si conocemos las balizas de los pares cercanos y ninguno necesita nada nuevo, ahorramos aire y batería.
    let anyNeedsSync = peers.length === 0;
    let useInfra = false;
    for (const p of peers) {
      const dec = shouldEchoToPeer({
        store,
        hasUplink: hasTrunkUplink(),
        peerBeacon: p.beacon,
        peerMemory: peerMemory.get(`ble:${p.key}`) ?? null,
        nowMs: now,
        cooldownMs,
      });
      if (dec.sync) anyNeedsSync = true;
      if (dec.infrastructure) useInfra = true;
    }

    const pullPubs = await currentPullPubs(now);
    const hasLocalWork = store.count() > 0 || sum.receipts.length > 0 || sum.pendingReceipts.length > 0 || (sum.blindDrops?.length ?? 0) > 0 || pullPubs.length > 0;
    if (!anyNeedsSync || !hasLocalWork) return false;

    // Si aún no hemos leído balizas previas, comprobamos si todas las memorias BLE siguen en enfriamiento con el mismo digest.
    if (peers.length === 0) {
      const prevAny = peerMemory.get('ble:__broadcast__');
      if (prevAny && prevAny.myDigest32 === myDigest32 && now - prevAny.at < cooldownMs) return false;
    }

    const res = store.reserveFor(
      { owner: null, ids: [], receipts: [] },
      {
        now,
        maxBytes: 128 * 1024,
        infrastructure: useInfra,
        firstHopEscape: true,
        recipientMatch: (to) => peers.some((p) => p.beacon && matchesWantTag(to, p.beacon.wantTag32, now)),
      },
    );
    const hasPacketWork = res.envelopes.length > 0 || res.receipts.length > 0 || res.broadcasts.length > 0 || (res.blindDrops?.length ?? 0) > 0 || pullPubs.length > 0;
    if (!hasPacketWork) {
      res.rollback();
      return false;
    }

    const packetText = serializeBundlePacket(res, { from: store.owner, now, pullPubs });
    activeBleRes = { res, myDigest32, startedAt: now };
    try {
      const started = bleBridge.send(b64(te.encode(packetText)));
      if (started === false) {
        res.rollback();
        activeBleRes = null;
        stats.bleRollbacks++;
        return false;
      }
      return true;
    } catch {
      res.rollback();
      activeBleRes = null;
      stats.bleRollbacks++;
      return false;
    }
  }

  async function pulse(reason = 'manual') {
    if (!running) return snapshot();
    if (pulsing) { queuedPulse = true; return snapshot(); }
    pulsing = true;
    try {
      const now = clock();
      stats.pulses++;
      pruneStale(now);
      syncBleBeacon(now);
      if (hasTrunkUplink()) await flushTrunk(reason);
      await broadcastHello(now);
      await pulseBle(now);
      onStateChange(snapshot());
    } finally {
      pulsing = false;
      if (queuedPulse) {
        queuedPulse = false;
        schedulePulse('queued', 60);
      }
    }
    return snapshot();
  }

  let scheduledId = null;
  function schedulePulse(reason, delayMs = 40) {
    if (!running || scheduledId !== null) return;
    scheduledId = setTimer(() => {
      scheduledId = null;
      pulse(reason);
    }, delayMs);
  }

  /** Recibe eventos del puente nativo Android (`window.sendaP2P`: `rx`, `peers`, `sent`, `open`, `adv`). */
  async function onBleEvent(ev) {
    if (!ev || typeof ev !== 'object') return;
    const now = clock();

    if (ev.event === 'peers' && Array.isArray(ev.peers)) {
      let trigger = false;
      const store = getStore();
      for (const p of ev.peers) {
        const beacon = decodeEchoBeaconB64(p.beacon ?? '');
        const key = beacon ? `n:${beacon.peerNonce16}` : String(p.id ?? p.rssi ?? blePeers.size);
        blePeers.set(key, { key, rssi: typeof p.rssi === 'number' ? p.rssi : null, beacon, seenAt: now });
        if (beacon && store) {
          const dec = shouldEchoToPeer({
            store,
            hasUplink: hasTrunkUplink(),
            peerBeacon: beacon,
            peerMemory: peerMemory.get(`ble:${key}`) ?? null,
            nowMs: now,
            cooldownMs,
          });
          if (dec.sync) trigger = true;
        }
      }
      if (trigger) schedulePulse('ble-peer-discovered', 50);
      onStateChange(snapshot());
      return;
    }

    if (ev.event === 'sent') {
      const pendingRes = activeBleRes;
      activeBleRes = null;
      const ok = Number(ev.ok) || 0;
      if (pendingRes) {
        if (ok > 0) {
          pendingRes.res.commit();
          stats.bleSentOk += ok;
          stats.lastEvent = `BLE_ENTREGADO (${ok}/${ev.total ?? ok})`;
          const nowDigest = computeStoreDigest32(getStore()?.summary() ?? {});
          peerMemory.set('ble:__broadcast__', { myDigest32: nowDigest, peerDigest32: 0, at: now });
          for (const [k, p] of blePeers) {
            if (p.beacon) peerMemory.set(`ble:${k}`, { myDigest32: nowDigest, peerDigest32: p.beacon.storeDigest32, at: now });
          }
          syncBleBeacon(now);
          log({ ev: 'ECO_BLE_CONFIRMADO', via: 'BLE', ok, total: ev.total ?? ok });
        } else {
          pendingRes.res.rollback();
          stats.bleRollbacks++;
          peerMemory.set('ble:__broadcast__', { myDigest32: pendingRes.myDigest32, peerDigest32: 0, at: now });
          stats.lastEvent = 'BLE_SIN_PARES_COPIAS_INTACTAS';
        }
      }
      onStateChange(snapshot());
      return;
    }

    if ((ev.event === 'received' || ev.event === 'rx') && typeof ev.b64 === 'string') {
      const bytes = unb64(ev.b64);
      if (bytes[0] === 0xa5) return; // paquete binario de avisos de carretera: lo gestiona hazard-share en app.mjs
      const text = td.decode(bytes);
      stats.lastEvent = 'BLE_PAQUETE_RECIBIDO';
      await ingestPacketText(text, 'BLUETOOTH');
    }
  }

  /** Recibe el barrido pasivo legal de radios (`RadioScan.java`: solo Wi-Fi abiertas/OWE + BLE ambiental). */
  function onRadioScan(scan) {
    if (!scan || typeof scan !== 'object') return;
    openWifiAps = filterLawfulOpenWifi(scan.wifi);
    syncBleBeacon(clock());
    onStateChange(snapshot());
  }

  function snapshot() {
    const now = clock();
    pruneStale(now);
    const store = getStore();
    const nc = nostrCounts();
    const rings = evaluateTelemetryRings({
      audioListening: !!isAudioListening(),
      bleOpen: !!bleBridge?.isOpen?.(),
      bleSupported: !!bleBridge?.isSupported?.(),
      blePeers: [...blePeers.values()],
      localPeers: [...localPeers.values()],
      openWifiAps,
      online: !!isOnline(),
      nostrOpenCount: nc.open,
      nostrTotalCount: nc.total,
      relayConfigured: !!isRelayConfigured(),
      pendingEnvelopes: store?.count() ?? 0,
      pendingReceiptWraps: store?.listReceiptWraps?.().length ?? 0,
    });
    return {
      running,
      nodeId,
      rings,
      blePeerCount: blePeers.size,
      localPeerCount: localPeers.size,
      openWifiCount: openWifiAps.length,
      stats: { ...stats },
    };
  }

  function start() {
    if (running) return snapshot();
    running = true;
    if (BroadcastChannelImpl && !bc) {
      try {
        bc = new BroadcastChannelImpl(channelName);
        bc.onmessage = (ev) => { handleChannelMessage(ev?.data ?? ev); };
      } catch { bc = null; }
    }
    if (bleBridge?.isSupported?.() && !bleBridge.isOpen?.()) {
      try { bleBridge.start?.(); } catch { /* */ }
    }
    syncBleBeacon(clock());
    timer = setTimer(function tick() {
      if (!running) return;
      if (activeBleRes && clock() - activeBleRes.startedAt > 15_000) {
        activeBleRes.res.rollback();
        activeBleRes = null;
        stats.bleRollbacks++;
      }
      pulse('heartbeat');
      timer = setTimer(tick, heartbeatMs);
    }, heartbeatMs);
    schedulePulse('start', 20);
    return snapshot();
  }

  function stop() {
    running = false;
    if (timer !== null) { clearTimer(timer); timer = null; }
    if (scheduledId !== null) { clearTimer(scheduledId); scheduledId = null; }
    if (activeBleRes) { activeBleRes.res.rollback(); activeBleRes = null; }
    if (bc) { try { bc.close(); } catch { /* */ } bc = null; }
    syncBleBeacon(clock());
    onStateChange(snapshot());
    return snapshot();
  }

  return {
    start,
    stop,
    pulse,
    onBleEvent,
    onRadioScan,
    ingestPacketText,
    processUnwrappedDrops,
    flushTrunk,
    snapshot,
    isRunning: () => running,
  };
}
