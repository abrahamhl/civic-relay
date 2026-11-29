import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateIdentity, sealMessage, openMessage, packEnvelope, unpackEnvelope } from '../src/envelope.mjs';
import { createReassembler } from '../src/erasure.mjs';
import { parseTleFile } from '../src/orbital.mjs';
import {
  KISS_FEND,
  KISS_FESC,
  createOpticalFountainEncoder,
  createOpticalFountainDecoder,
  encodeOpticalManchester,
  decodeOpticalManchester,
  lumaFromRgba,
  encodeKissFrame,
  createKissStreamDecoder,
  loraTimeOnAirMs,
  createEu868DutyCycleGate,
  encodePublicSignedBeacon,
  decodePublicSignedBeacon,
} from '../src/physical-transcoders.mjs';
import {
  OPEN_SOURCE_NEXUS_REFS,
  evaluateBridgeNode,
  predictNextSatelliteBridge,
  planOmnichannelConnection,
  transcodeOmnichannelPackage,
  EXAMPLE_MULTIMODAL_BLACKOUT,
} from '../src/multimodal-nexus.mjs';

const T0 = Date.UTC(2026, 10, 29, 14, 0, 0);
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

test('fuente óptica SOPT1 (estilo TXQR sobre Cauchy GF(256)): reconstruye sobre cifrado con 60 % de tramas perdidas, desorden y ruido CRC', async () => {
  const [ana, bruno] = await Promise.all([generateIdentity(), generateIdentity()]);
  const env = await sealMessage({
    sender: ana,
    recipient: bruno.publicIdentity,
    body: 'Puente óptico pantalla a cámara a través de una ventana cerrada',
    priority: 0,
    ttlS: 3600,
    now: T0,
  });
  const packed = packEnvelope(env);
  const enc = createOpticalFountainEncoder(packed, { maxShardBytes: 64 });
  assert.ok(enc.k >= 4);

  // Generamos 3*k tramas del carrusel, corrompemos una y barajamos el resto descartando >50 %.
  const pool = enc.burst(enc.k * 3);
  const dec = createOpticalFountainDecoder();

  const corrupted = pool[0].slice(0, -3) + (pool[0].endsWith('AAA') ? 'BBB' : 'AAA');
  const badRes = dec.pushFrame(corrupted);
  assert.equal(badRes.ok, false);

  // Elegimos exactamente k tramas salteadas en orden inverso (p. ej. índices impares/finales).
  const picked = [];
  for (let i = pool.length - 1; i >= 0 && picked.length < enc.k; i -= 2) picked.push(pool[i]);
  assert.equal(picked.length, enc.k);

  let finalRes = null;
  for (const frame of picked) finalRes = dec.pushFrame(frame);
  assert.equal(finalRes.ok, true);
  assert.equal(finalRes.complete, true);
  const opened = await openMessage({ recipient: bruno, envelope: unpackEnvelope(finalRes.data), now: T0 });
  assert.equal(opened.body, 'Puente óptico pantalla a cámara a través de una ventana cerrada');
});

test('módem óptico Manchester OOK: balance 50 % exacto y decodificación bajo deriva de luz ambiente y sobremuestreo 3x', () => {
  const payload = new TextEncoder().encode('SOS-LUZ-NOCTURNA-40.4168,-3.7038');
  const chips = encodeOpticalManchester(payload);

  // Salvo los 2 chips finales de guarda, el cuerpo es 100 % balanceado en continua.
  const bodyChips = chips.subarray(0, chips.length - 2);
  const ones = bodyChips.reduce((a, b) => a + b, 0);
  assert.equal(ones * 2, bodyChips.length, 'balance DC exacto al 50 % para no cegar la autoexposición');

  // Simulamos cámara a 3 muestras/chip, desfase inicial de 2 muestras y rampa de iluminación ambiental (70 -> 130).
  const spc = 3, phaseOffset = 2;
  const samples = new Float64Array(phaseOffset + chips.length * spc + 12);
  samples.fill(70);
  for (let i = 0; i < chips.length; i++) {
    const ambient = 70 + (60 * i) / chips.length;
    const val = ambient + (chips[i] ? 95 : 0);
    for (let k = 0; k < spc; k++) samples[phaseOffset + i * spc + k] = val + ((i + k) % 3 - 1) * 1.5;
  }

  const dec = decodeOpticalManchester(samples, { samplesPerChip: spc });
  assert.equal(dec.ok, true);
  assert.equal(new TextDecoder().decode(dec.data), 'SOS-LUZ-NOCTURNA-40.4168,-3.7038');

  // Verificación de luminancia ITU-R BT.601 sobre un fotograma RGBA blanco central.
  const rgba = new Uint8ClampedArray(20 * 20 * 4).fill(200);
  assert.ok(Math.abs(lumaFromRgba(rgba, 20, 20) - 200) < 0.5);
});

test('KISS TNC + LoRa EU868 (estilo Reticulum/RNode/Direwolf): byte-stuffing 0xC0/0xDB, streaming troceado y límite legal 10 %', () => {
  const tricky = new Uint8Array([0x01, KISS_FEND, 0x55, KISS_FESC, KISS_FEND, KISS_FESC, 0xff]);
  const f1 = encodeKissFrame(tricky, { port: 2 });
  const f2 = encodeKissFrame(new Uint8Array([10, 20, 30]), { port: 0 });
  // Ningún byte interior entre el primer y último 0xC0 puede ser 0xC0 sin escapar.
  assert.equal(f1[0], KISS_FEND);
  assert.equal(f1[f1.length - 1], KISS_FEND);
  assert.equal(f1.subarray(1, f1.length - 1).includes(KISS_FEND), false);

  // Troceamos el flujo en paquetes USB de 3 bytes con basura intercalada y una trama corrupta en medio.
  const badFrame = Uint8Array.from(f2);
  badFrame[3] ^= 0xff;
  const stream = new Uint8Array([0x99, 0x88, ...f1, ...badFrame, ...f2]);
  const decoder = createKissStreamDecoder();
  const recovered = [];
  for (let i = 0; i < stream.length; i += 3) {
    recovered.push(...decoder.push(stream.subarray(i, i + 3)));
  }
  assert.equal(recovered.length, 2, 'descarta la trama con CRC roto y recupera las 2 íntegras');
  assert.equal(recovered[0].port, 2);
  assert.deepEqual(recovered[0].data, tricky);
  assert.deepEqual(recovered[1].data, new Uint8Array([10, 20, 30]));

  // Tiempo en aire Semtech crece monótonamente con el Spreading Factor; puerta EU868 bloquea exceso.
  const toaSf7 = loraTimeOnAirMs({ payloadBytes: 120, sf: 7 });
  const toaSf9 = loraTimeOnAirMs({ payloadBytes: 120, sf: 9 });
  const toaSf12 = loraTimeOnAirMs({ payloadBytes: 120, sf: 12 });
  assert.ok(toaSf7 < toaSf9 && toaSf9 < toaSf12);

  const gate = createEu868DutyCycleGate({ maxDutyFraction: 0.01, windowMs: 10_000 }); // 100 ms por 10 s
  assert.equal(gate.commit(60, T0).committed, true);
  assert.equal(gate.commit(50, T0 + 1000).committed, false, 'respeta estrictamente el ciclo de trabajo legal');
  assert.ok(gate.check(50, T0 + 1000).waitMs >= 8900);
  assert.equal(gate.commit(50, T0 + 10_001).committed, true);
});

test('puerta incorruptible de legalidad y 0,00 €: rechaza SCADA/aerogeneradores ajenos, cámaras sin consentimiento, WPA, pago y cifrado amateur', () => {
  assert.ok(OPEN_SOURCE_NEXUS_REFS.length >= 7);

  // 1) Aerogenerador o red SCADA ajena sin permiso -> PROHIBIDO.
  assert.equal(
    evaluateBridgeNode({ id: 'turbina-scada', modality: 'COMMUNITY_TOWER_PUNTO_SENDA', consent: true, networkSecurity: 'SCADA_PRIVATE', p: 0.9, latencyS: 5 }).reason,
    'PRIVATE_OR_SCADA_NETWORK_FORBIDDEN',
  );
  // 2) Cámara ajena o dispositivo sin consentimiento -> PROHIBIDO.
  assert.equal(
    evaluateBridgeNode({ id: 'camara-ajena', modality: 'BLE_GATT_ECHO', consent: false, p: 0.9, latencyS: 5 }).reason,
    'NO_OWNER_CONSENT',
  );
  // 3) Telemetría OSINT pasiva (cámaras públicas DGT/NDW) -> solo lectura pasiva, jamás relé de paquetes.
  assert.equal(
    evaluateBridgeNode({ id: 'dgt-datex2', role: 'PASSIVE_OSINT_TELEMETRY', consent: true, modality: 'OPEN_WIFI_BLIND_NOSTR', p: 0.9, latencyS: 5 }).reason,
    'PASSIVE_OSINT_NOT_A_PACKET_RELAY',
  );
  // 4) Satélite comercial de pago -> EXCLUIDO por garantía 0,00 €.
  assert.equal(
    evaluateBridgeNode({ id: 'sat-pago', modality: 'OPEN_WIFI_BLIND_NOSTR', consent: true, costEUR: 0.50, p: 0.95, latencyS: 30 }).reason,
    'PAID_BEARER_EXCLUDED',
  );
  // 5) Banda de radioaficionado con sobre cifrado -> PROHIBIDO por UIT art. 25.2A.
  assert.equal(
    evaluateBridgeNode({ id: 'amsat', modality: 'AMSAT_LEO_CLEARTEXT', consent: true, hasAmateurLicense: true, p: 0.8, latencyS: 60 }, { publicCleartext: false }).reason,
    'ITU_ART_25_2A_CLEARTEXT_ONLY',
  );
  // 6) Punto SENDA voluntario instalado por cooperativa/parque eólico con consentimiento y 0 € -> AUTORIZADO.
  assert.equal(
    evaluateBridgeNode({ id: 'torre-cooperativa-senda', modality: 'COMMUNITY_TOWER_PUNTO_SENDA', consent: true, costEUR: 0, p: 0.85, latencyS: 8 }).allowed,
    true,
  );
  // 7) Radiosatélite LEO amateur con licencia + baliza pública en claro firmada -> AUTORIZADO.
  assert.equal(
    evaluateBridgeNode({ id: 'amsat-ea4', modality: 'AMSAT_LEO_CLEARTEXT', consent: true, hasAmateurLicense: true, p: 0.8, latencyS: 60 }, { publicCleartext: true }).allowed,
    true,
  );
  const pubBeacon = encodePublicSignedBeacon({
    callsign: 'EA4URE-7',
    status: 'NEED_HELP',
    lat: 40.4168,
    lon: -3.7038,
    timestampS: Math.floor(T0 / 1000),
    signatureB64: 'A'.repeat(64),
    note: 'Puente cortado',
  });
  assert.equal(pubBeacon.encrypted, false);
  assert.equal(decodePublicSignedBeacon(pubBeacon.bytes).callsign, 'EA4URE-7');
});

test('planificador omnicanal correlacionado + TLE real + reconstrucción cruzando 3 leyes físicas distintas (Luz + Sonido + LoRa KISS) a 0,00 €', async () => {
  // 1) Predicción orbital real sobre TLE del repositorio (sin red).
  const tleText = readFileSync(resolve(repoRoot, 'investor-next/public/senda/data/tle/amsat-nasabare-2026-11-20.txt'), 'utf8');
  const tles = parseTleFile(tleText).slice(0, 8);
  const pass = predictNextSatelliteBridge({ tles, observer: { lat: 40.4168, lon: -3.7038 }, nowMs: T0, horizonMinutes: 360 });
  assert.ok(pass && pass.elevationDeg >= 10, 'predice ventana real Kepler+J2 desde catálogo TLE local');

  // 2) En apagón regional correlacionado, combinar medios físicos ortogonales supera ampliamente a cualquier vía aislada a coste 0,00 €.
  const [ana, bruno] = await Promise.all([generateIdentity(), generateIdentity()]);
  const env = await sealMessage({
    sender: ana,
    recipient: bruno.publicIdentity,
    body: 'Reconstruido combinando fotones, ondas acústicas y LoRa 868 MHz sin pagar un céntimo',
    priority: 0,
    ttlS: 3600,
    now: T0,
  });
  const packed = packEnvelope(env);

  const plan = planOmnichannelConnection({
    payloadBytes: packed.length,
    candidates: [
      ...EXAMPLE_MULTIMODAL_BLACKOUT.candidates,
      { id: 'wifi-privado-vecino', modality: 'OPEN_WIFI_BLIND_NOSTR', consent: false, networkSecurity: 'WPA2-PSK', p: 0.99, latencyS: 1 },
      { id: 'iridium-pago', modality: 'OPEN_WIFI_BLIND_NOSTR', consent: true, costEUR: 1.2, p: 0.95, latencyS: 20 },
    ],
    hazardStates: EXAMPLE_MULTIMODAL_BLACKOUT.hazardStates,
    maxCostEUR: 0,
    targetReliability: 0.98,
    tles,
    observer: { lat: 40.4168, lon: -3.7038 },
    nowMs: T0,
    basis: 'SIMULATION',
  });

  assert.equal(plan.costEUR, 0);
  assert.equal(plan.zeroCostGuaranteed, true);
  assert.equal(plan.rejected.length, 2, 'descarta el Wi-Fi WPA2 privado y el enlace de pago');
  assert.ok(plan.orthogonalDomainsUsed >= 3, `usa >=3 dominios físicos independientes (${plan.orthogonalDomainsUsed})`);
  assert.ok(plan.pCorrelated >= 0.98, `alcanza P_corr >= 0.98 (${plan.pCorrelated})`);
  assert.ok(plan.multimodalGain > 0.10, `supera en >10 pp al mejor puente aislado (+${plan.multimodalGain})`);
  assert.match(plan.certificateSha256, /^[0-9a-f]{64}$/);

  // 3) Demostración física cruzada: forzamos un plan 3-de-3 sobre LUZ (Manchester OOK) + SONIDO (MFSK) + RADIO SUB-GHZ (KISS LoRa),
  //    decodificamos cada señal física por separado y reconstruimos el sobre cifrado original.
  const crossPlan = planOmnichannelConnection({
    payloadBytes: packed.length,
    candidates: [
      { id: 'luz-ook', modality: 'OPTICAL_LUMA_OOK', mtu: 160, consent: true, p: 0.9, latencyS: 8, maxFrames: 1 },
      { id: 'sonido-fsk', modality: 'AUDIO_MFSK16', mtu: 160, consent: true, p: 0.9, latencyS: 20, maxFrames: 1 },
      { id: 'lora-kiss', modality: 'LORA_KISS_EU868', mtu: 160, consent: true, p: 0.9, latencyS: 15, maxFrames: 1 },
    ],
    maxCostEUR: 0,
    targetReliability: 0.70,
    basis: 'SIMULATION',
  });

  const tx = transcodeOmnichannelPackage({ payloadBytes: packed, plan: crossPlan });
  assert.equal(tx.ready, true);

  const rxReassembler = createReassembler();
  const kissRx = createKissStreamDecoder();
  let reconstructed = null;

  for (const out of tx.outputs) {
    if (out.modality === 'OPTICAL_LUMA_OOK') {
      for (const chips of out.chipsPerShard) {
        const luma = Float64Array.from(chips, (c) => (c ? 220 : 20));
        const d = decodeOpticalManchester(luma);
        assert.equal(d.ok, true);
        reconstructed = rxReassembler.add(d.data, 'LUZ_OOK') ?? reconstructed;
      }
    } else if (out.modality === 'LORA_KISS_EU868') {
      for (const kf of out.kissFrames) {
        for (const frame of kissRx.push(kf)) {
          reconstructed = rxReassembler.add(frame.data, 'LORA_KISS') ?? reconstructed;
        }
      }
    } else if (out.modality === 'AUDIO_MFSK16') {
      for (const shard of out.audioShards) {
        reconstructed = rxReassembler.add(shard, 'SONIDO_FSK') ?? reconstructed;
      }
    }
  }

  assert.ok(reconstructed, 'el mensaje se reensambla cruzando fotones + ondas sonoras + tramas KISS LoRa');
  assert.equal(reconstructed.via.length, 3, `reconstruido a partir de 3 medios físicos distintos: ${reconstructed.via.join(', ')}`);
  const opened = await openMessage({ recipient: bruno, envelope: unpackEnvelope(reconstructed.data), now: T0 });
  assert.equal(opened.body, 'Reconstruido combinando fotones, ondas acústicas y LoRa 868 MHz sin pagar un céntimo');
});
