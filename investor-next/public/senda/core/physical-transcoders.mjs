// @ts-check
/**
 * SENDA · Transcodificadores físicos multimodales a 0 € (`physical-transcoders.mjs`).
 *
 * Convierte sobres o fragmentos Reed-Solomon (`erasure.mjs`) en señales físicas ortogonales
 * para atravesar cualquier brecha sin red cuando fallan las radios convencionales:
 *
 *  1. LUZ · Fuente óptica sin tasa fija (`OPTICAL_FOUNTAIN`, inspirado en `divan/txqr` sobre Cauchy GF(2^8)):
 *     Genera un carrusel continuo de tramas `SOPT1:<base64url>` con CRC-16 para QR animado pantalla→cámara.
 *     El receptor captura tramas en cualquier orden (saltándose reflejos o desenfoques) y reconstruye el
 *     mensaje exacto en cuanto reúne k cualesquiera.
 *  2. LUZ · Pulso óptico diferencial Manchester OOK (`OPTICAL_MANCHESTER`):
 *     Codifica bytes en pulsos de luminancia balanceados en continua (pantalla blanca/negra o linterna → cámara)
 *     inmunes al brillo ambiental mediante umbral adaptativo local.
 *  3. CABLE / RADIO EXTERNA · Tramas KISS TNC + LoRa (`encodeKissFrame` / `createKissStreamDecoder`,
 *     compatible con `markqvist/Reticulum`, `RNode` y `wb2osz/direwolf` sobre Android USB-OTG y WebSerial)
 *     + limitador estricto de ciclo de trabajo ETSI EN 300 220 (banda libre UE 868 MHz).
 *  4. SATÉLITE / RADIOAFICIONADO LEGAL · Baliza pública firmada en claro (`encodePublicSignedBeacon`),
 *     cumpliendo el art. 25.2A del Reglamento de Radiocomunicaciones de la UIT (prohibido cifrar en bandas
 *     de aficionado: solo estados públicos en claro con firma ECDSA verificable).
 *
 * Cero dependencias externas npm.
 */
import { b64, unb64 } from './b64.mjs';
import { encodeShards, decodeShards } from './erasure.mjs';
import { sha256Bytes } from './sovereign-mesh-kit.mjs';

const te = new TextEncoder();
const td = new TextDecoder();

export const OPTICAL_FOUNTAIN_PREFIX = 'SOPT1:';
export const PUBLIC_BEACON_PREFIX = 'SENDA-PUB1|';

export const KISS_FEND = 0xc0;
export const KISS_FESC = 0xdb;
export const KISS_TFEND = 0xdc;
export const KISS_TFESC = 0xdd;
export const KISS_CMD_DATA = 0x00;

/** CRC-16/CCITT-FALSE (polinomio 0x1021, valor inicial 0xFFFF). */
export function crc16Ccitt(bytes) {
  let crc = 0xffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i] << 8;
    for (let b = 0; b < 8; b++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc & 0xffff;
}

/* ───────────────────────── 1. Fuente Óptica QR (Cauchy GF(256) Rateless Carousel) ───────────────────────── */

const FOUNTAIN_HDR = 12;

/**
 * Crea un emisor continuo de tramas ópticas `SOPT1:…` a partir de cualquier bloque binario (≤ 65 535 B).
 * @param {Uint8Array} payload
 * @param {{maxShardBytes?: number, maxSymbols?: number}} [opts]
 */
export function createOpticalFountainEncoder(payload, { maxShardBytes = 96, maxSymbols } = {}) {
  if (!(payload instanceof Uint8Array) || payload.length === 0 || payload.length > 65535) {
    throw new RangeError('payload debe ser Uint8Array de 1..65535 bytes');
  }
  if (!(Number.isInteger(maxShardBytes) && maxShardBytes >= 16 && maxShardBytes <= 512)) {
    throw new RangeError('maxShardBytes debe estar entre 16 y 512');
  }
  const k = Math.ceil(payload.length / maxShardBytes);
  if (k > 120) throw new RangeError(`payload requiere k=${k} > 120 fragmentos; aumenta maxShardBytes`);
  const nPool = Math.min(255, maxSymbols ?? Math.max(k + 16, k * 3));
  const encoded = encodeShards(payload, k, nPool);
  const digest = sha256Bytes(payload);
  const streamId = new DataView(digest.buffer, digest.byteOffset, 4).getUint32(0) >>> 0;
  let cursor = 0;

  function frameAt(index) {
    const idx = ((index % nPool) + nPool) % nPool;
    const shard = encoded.shards[idx];
    const raw = new Uint8Array(FOUNTAIN_HDR + shard.length);
    const dv = new DataView(raw.buffer);
    dv.setUint32(0, streamId);
    raw[4] = k;
    raw[5] = idx;
    dv.setUint16(6, payload.length);
    dv.setUint16(8, encoded.shardSize);
    raw.set(shard, FOUNTAIN_HDR);
    dv.setUint16(10, 0);
    const crc = crc16Ccitt(raw);
    dv.setUint16(10, crc);
    return OPTICAL_FOUNTAIN_PREFIX + b64(raw);
  }

  return {
    streamId,
    k,
    nPool,
    shardSize: encoded.shardSize,
    totalBytes: payload.length,
    frameAt,
    nextFrame() {
      const f = frameAt(cursor);
      cursor = (cursor + 1) % nPool;
      return f;
    },
    burst(count = k + 4) {
      return Array.from({ length: count }, () => this.nextFrame());
    },
  };
}

/**
 * Receptor óptico tolerante a pérdidas y desorden: reconstruye el bloque al reunir k cualesquiera tramas válidas.
 */
export function createOpticalFountainDecoder({ maxStreams = 8 } = {}) {
  const streams = new Map();

  function pushFrame(frameText) {
    if (typeof frameText !== 'string' || !frameText.startsWith(OPTICAL_FOUNTAIN_PREFIX)) {
      return { ok: false, complete: false, reason: 'NOT_OPTICAL_FOUNTAIN' };
    }
    let raw;
    try { raw = unb64(frameText.slice(OPTICAL_FOUNTAIN_PREFIX.length).trim()); }
    catch { return { ok: false, complete: false, reason: 'BAD_BASE64' }; }
    if (raw.length <= FOUNTAIN_HDR) return { ok: false, complete: false, reason: 'TRUNCATED' };

    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const streamId = dv.getUint32(0) >>> 0;
    const k = raw[4];
    const index = raw[5];
    const totalLen = dv.getUint16(6);
    const shardSize = dv.getUint16(8);
    const expectedCrc = dv.getUint16(10);
    if (k < 1 || k > 120 || totalLen < 1 || raw.length !== FOUNTAIN_HDR + shardSize) {
      return { ok: false, complete: false, reason: 'BAD_HEADER' };
    }

    const checkBuf = Uint8Array.from(raw);
    new DataView(checkBuf.buffer).setUint16(10, 0);
    if (crc16Ccitt(checkBuf) !== expectedCrc) {
      return { ok: false, complete: false, reason: 'BAD_CRC' };
    }

    let st = streams.get(streamId);
    if (!st) {
      if (streams.size >= maxStreams) streams.delete(streams.keys().next().value);
      st = { streamId, k, totalLen, shardSize, got: new Map(), done: false, result: null };
      streams.set(streamId, st);
    }
    if (st.done) {
      return { ok: true, complete: true, duplicate: true, streamId, have: st.k, need: st.k, data: st.result };
    }
    if (st.k !== k || st.totalLen !== totalLen || st.shardSize !== shardSize) {
      return { ok: false, complete: false, reason: 'STREAM_MISMATCH' };
    }
    st.got.set(index, { index, data: Uint8Array.from(raw.subarray(FOUNTAIN_HDR)) });
    if (st.got.size < st.k) {
      return { ok: true, complete: false, streamId, have: st.got.size, need: st.k };
    }

    const rebuilt = decodeShards([...st.got.values()], { k: st.k, len: st.totalLen });
    const digest = sha256Bytes(rebuilt);
    const checkId = new DataView(digest.buffer, digest.byteOffset, 4).getUint32(0) >>> 0;
    if (checkId !== streamId) {
      st.got.clear();
      return { ok: false, complete: false, reason: 'INTEGRITY_MISMATCH' };
    }
    st.done = true;
    st.result = rebuilt;
    return { ok: true, complete: true, streamId, have: st.k, need: st.k, data: rebuilt };
  }

  return {
    pushFrame,
    reset() { streams.clear(); },
    activeStreams: () => [...streams.values()].map((s) => ({ streamId: s.streamId, have: s.got.size, need: s.k, done: s.done })),
  };
}

/* ───────────────────────── 2. Módem Óptico Manchester OOK (Pantalla / Linterna → Cámara) ───────────────────────── */

const OOK_SYNC_WORD = 0xd391;
const OOK_MAX_BYTES = 512;

function byteToManchesterChips(byte, out, offset) {
  for (let b = 7; b >= 0; b--) {
    const bit = (byte >> b) & 1;
    out[offset++] = bit ? 1 : 0;
    out[offset++] = bit ? 0 : 1;
  }
  return offset;
}

/**
 * Codifica hasta 512 B en chips luminosos diferenciales Manchester (0 = oscuro, 1 = brillante).
 * Balanceado al 50 % exacto para evitar que la autoexposición de la cámara derive.
 */
export function encodeOpticalManchester(payload) {
  if (!(payload instanceof Uint8Array) || payload.length === 0 || payload.length > OOK_MAX_BYTES) {
    throw new RangeError(`payload OOK debe tener 1..${OOK_MAX_BYTES} bytes`);
  }
  const crc = crc16Ccitt(payload);
  const frameBytes = new Uint8Array(4 + payload.length + 2);
  frameBytes[0] = (OOK_SYNC_WORD >> 8) & 0xff;
  frameBytes[1] = OOK_SYNC_WORD & 0xff;
  frameBytes[2] = (payload.length >> 8) & 0xff;
  frameBytes[3] = payload.length & 0xff;
  frameBytes.set(payload, 4);
  frameBytes[4 + payload.length] = (crc >> 8) & 0xff;
  frameBytes[5 + payload.length] = crc & 0xff;

  const preambleChips = 16; // alternancia pura para fijar ganancia
  const out = new Uint8Array(preambleChips + frameBytes.length * 16 + 2);
  for (let i = 0; i < preambleChips; i++) out[i] = (i & 1) === 0 ? 1 : 0;
  let pos = preambleChips;
  for (let i = 0; i < frameBytes.length; i++) pos = byteToManchesterChips(frameBytes[i], out, pos);
  out[pos] = 0; out[pos + 1] = 0; // guarda final oscura
  return out;
}

const SYNC_CHIPS = (() => {
  const c = new Uint8Array(32);
  let p = byteToManchesterChips((OOK_SYNC_WORD >> 8) & 0xff, c, 0);
  byteToManchesterChips(OOK_SYNC_WORD & 0xff, c, p);
  return c;
})();

/**
 * Decodifica una serie temporal de luminancia media (0..255 o arbitraria) capturada por cámara o fotodiodo.
 * Soporta sobremuestreo entero (`samplesPerChip >= 1`) y desplazamiento/escala de luz ambiente.
 */
export function decodeOpticalManchester(lumaSamples, { samplesPerChip = 1, minContrast = 6 } = {}) {
  if (!lumaSamples || lumaSamples.length < 64) return { ok: false, reason: 'TOO_SHORT' };
  const spc = Math.max(1, Math.round(samplesPerChip));

  // Probamos cada fase de submuestreo (0 .. spc-1) para no exigir sincronización de reloj previa.
  for (let phase = 0; phase < spc; phase++) {
    const nChips = Math.floor((lumaSamples.length - phase) / spc);
    if (nChips < 64) continue;
    const avg = new Float64Array(nChips);
    for (let i = 0; i < nChips; i++) {
      let s = 0;
      const base = phase + i * spc;
      for (let k = 0; k < spc; k++) s += lumaSamples[base + k];
      avg[i] = s / spc;
    }

    // Umbral adaptativo por ventana deslizante (±16 chips) inmune a luz ambiente.
    const bits = new Uint8Array(nChips);
    let maxSpan = 0;
    for (let i = 0; i < nChips; i++) {
      const lo = Math.max(0, i - 16), hi = Math.min(nChips - 1, i + 16);
      let mn = Infinity, mx = -Infinity;
      for (let j = lo; j <= hi; j++) {
        if (avg[j] < mn) mn = avg[j];
        if (avg[j] > mx) mx = avg[j];
      }
      if (mx - mn > maxSpan) maxSpan = mx - mn;
      bits[i] = avg[i] >= (mn + mx) * 0.5 ? 1 : 0;
    }
    if (maxSpan < minContrast) continue;

    for (let start = 0; start + 32 + 64 <= nChips; start++) {
      let match = true;
      for (let s = 0; s < 32; s++) {
        if (bits[start + s] !== SYNC_CHIPS[s]) { match = false; break; }
      }
      if (!match) continue;

      const decodeByteAt = (chipPos) => {
        if (chipPos + 16 > nChips) return -1;
        let val = 0;
        for (let b = 0; b < 8; b++) {
          const c0 = bits[chipPos + b * 2], c1 = bits[chipPos + b * 2 + 1];
          if (c0 === c1) return -1; // violación Manchester
          val = (val << 1) | (c0 === 1 ? 1 : 0);
        }
        return val;
      };

      const p0 = start + 32;
      const lenHi = decodeByteAt(p0), lenLo = decodeByteAt(p0 + 16);
      if (lenHi < 0 || lenLo < 0) continue;
      const len = (lenHi << 8) | lenLo;
      if (len < 1 || len > OOK_MAX_BYTES) continue;
      if (p0 + (2 + len + 2) * 16 > nChips) continue;

      const out = new Uint8Array(len);
      let valid = true;
      for (let i = 0; i < len; i++) {
        const v = decodeByteAt(p0 + (2 + i) * 16);
        if (v < 0) { valid = false; break; }
        out[i] = v;
      }
      if (!valid) continue;
      const crcHi = decodeByteAt(p0 + (2 + len) * 16);
      const crcLo = decodeByteAt(p0 + (3 + len) * 16);
      if (crcHi < 0 || crcLo < 0) continue;
      if (((crcHi << 8) | crcLo) === crc16Ccitt(out)) {
        return { ok: true, data: out, phase };
      }
    }
  }
  return { ok: false, reason: 'NO_VALID_FRAME' };
}

/** Extrae la luminancia media ITU-R BT.601 de la región central de un fotograma RGBA (`ImageData.data`). */
export function lumaFromRgba(rgba, width, height, { roiFraction = 0.4, stride = 4 } = {}) {
  if (!rgba || !width || !height) return 0;
  const x0 = Math.floor(width * (0.5 - roiFraction * 0.5));
  const x1 = Math.ceil(width * (0.5 + roiFraction * 0.5));
  const y0 = Math.floor(height * (0.5 - roiFraction * 0.5));
  const y1 = Math.ceil(height * (0.5 + roiFraction * 0.5));
  let sum = 0, count = 0;
  const step = Math.max(1, stride);
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const idx = (y * width + x) * 4;
      sum += 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
      count++;
    }
  }
  return count ? sum / count : 0;
}

/* ───────────────────────── 3. KISS TNC + LoRa / RNode / USB-OTG / WebSerial ───────────────────────── */

/**
 * Empaqueta una carga útil en trama KISS estándar (`0xC0 [port<<4|cmd] …datos escapados… 0xC0`)
 * con CRC-16/CCITT opcional al final para proteger enlaces serie/radio sin control de errores propio.
 */
export function encodeKissFrame(payload, { port = 0, command = KISS_CMD_DATA, withCrc16 = true } = {}) {
  if (!(payload instanceof Uint8Array) || payload.length === 0) throw new TypeError('payload Uint8Array no vacío requerido');
  const inner = new Uint8Array(payload.length + (withCrc16 ? 2 : 0));
  inner.set(payload, 0);
  if (withCrc16) {
    const crc = crc16Ccitt(payload);
    inner[payload.length] = (crc >> 8) & 0xff;
    inner[payload.length + 1] = crc & 0xff;
  }
  const out = [KISS_FEND, ((port & 0x0f) << 4) | (command & 0x0f)];
  for (let i = 0; i < inner.length; i++) {
    const b = inner[i];
    if (b === KISS_FEND) out.push(KISS_FESC, KISS_TFEND);
    else if (b === KISS_FESC) out.push(KISS_FESC, KISS_TFESC);
    else out.push(b);
  }
  out.push(KISS_FEND);
  return Uint8Array.from(out);
}

/**
 * Decodificador en flujo (streaming) de tramas KISS para `UsbSerialBridge` (Android) y `navigator.serial` (WebSerial).
 * Tolera troceado arbitrario de paquetes USB y basura entre delimitadores `0xC0`.
 */
export function createKissStreamDecoder({ withCrc16 = true, maxFrameBytes = 2048 } = {}) {
  let buf = [];
  let inFrame = false;
  let escaped = false;

  return {
    push(chunk) {
      const frames = [];
      if (!(chunk instanceof Uint8Array)) return frames;
      for (let i = 0; i < chunk.length; i++) {
        const b = chunk[i];
        if (b === KISS_FEND) {
          if (inFrame && buf.length >= (withCrc16 ? 4 : 2)) {
            const cmdByte = buf[0];
            const raw = Uint8Array.from(buf.slice(1));
            if (withCrc16) {
              const data = raw.subarray(0, raw.length - 2);
              const gotCrc = (raw[raw.length - 2] << 8) | raw[raw.length - 1];
              if (crc16Ccitt(data) === gotCrc) {
                frames.push({ port: (cmdByte >> 4) & 0x0f, command: cmdByte & 0x0f, data });
              }
            } else {
              frames.push({ port: (cmdByte >> 4) & 0x0f, command: cmdByte & 0x0f, data: raw });
            }
          }
          buf = [];
          inFrame = true;
          escaped = false;
          continue;
        }
        if (!inFrame) continue;
        if (escaped) {
          escaped = false;
          if (b === KISS_TFEND) buf.push(KISS_FEND);
          else if (b === KISS_TFESC) buf.push(KISS_FESC);
          else { buf = []; inFrame = false; continue; } // escape inválido: descarta trama corrupta
        } else if (b === KISS_FESC) {
          escaped = true;
        } else {
          buf.push(b);
        }
        if (buf.length > maxFrameBytes) {
          buf = [];
          inFrame = false;
          escaped = false;
        }
      }
      return frames;
    },
    reset() { buf = []; inFrame = false; escaped = false; },
  };
}

/**
 * Tiempo exacto en aire LoRa (ms) según hoja de datos Semtech SX1261/SX1276 §6.1.4.
 * `cr` ∈ {1,2,3,4} equivale a tasa de codificación 4/5 .. 4/8.
 */
export function loraTimeOnAirMs({
  payloadBytes,
  sf = 9,
  bwHz = 125_000,
  cr = 1,
  preambleSymbols = 8,
  crc = true,
  explicitHeader = true,
}) {
  if (!(sf >= 5 && sf <= 12) || !(bwHz > 0) || !(cr >= 1 && cr <= 4) || !(payloadBytes >= 1)) {
    throw new RangeError('Parámetros LoRa fuera de rango');
  }
  const tSymMs = ((2 ** sf) / bwHz) * 1000;
  const lowDataRateOpt = tSymMs >= 16 ? 1 : 0;
  const ih = explicitHeader ? 0 : 1;
  const crcBit = crc ? 1 : 0;
  const tPreamble = (preambleSymbols + 4.25) * tSymMs;
  const num = 8 * payloadBytes - 4 * sf + 28 + 16 * crcBit - 20 * ih;
  const den = 4 * (sf - 2 * lowDataRateOpt);
  const payloadSymbNb = 8 + Math.max(Math.ceil(num / den) * (cr + 4), 0);
  return tPreamble + payloadSymbNb * tSymMs;
}

/**
 * Puerta legal de ciclo de trabajo para la banda ISM europea 868 MHz (ETSI EN 300 220: p. ej. 10 % en 869,4–869,65 MHz o 1 % general).
 */
export function createEu868DutyCycleGate({ maxDutyFraction = 0.10, windowMs = 3_600_000 } = {}) {
  if (!(maxDutyFraction > 0 && maxDutyFraction <= 1) || !(windowMs > 0)) {
    throw new RangeError('maxDutyFraction ∈ (0,1] y windowMs > 0');
  }
  const budgetMs = maxDutyFraction * windowMs;
  const history = []; // { atMs, airtimeMs }

  function prune(nowMs) {
    while (history.length && history[0].atMs <= nowMs - windowMs) history.shift();
  }

  function usedMs(nowMs) {
    prune(nowMs);
    return history.reduce((acc, h) => acc + h.airtimeMs, 0);
  }

  return {
    budgetMs,
    check(airtimeMs, nowMs = Date.now()) {
      const used = usedMs(nowMs);
      const allowed = used + airtimeMs <= budgetMs + 1e-9;
      let waitMs = 0;
      if (!allowed && history.length) {
        let freed = 0;
        for (const h of history) {
          freed += h.airtimeMs;
          if (used - freed + airtimeMs <= budgetMs + 1e-9) {
            waitMs = Math.max(0, h.atMs + windowMs - nowMs);
            break;
          }
        }
      }
      return { allowed, airtimeMs, usedMs: used, remainingMs: Math.max(0, budgetMs - used), waitMs };
    },
    commit(airtimeMs, nowMs = Date.now()) {
      const st = this.check(airtimeMs, nowMs);
      if (!st.allowed) return { committed: false, ...st };
      history.push({ atMs: nowMs, airtimeMs });
      return { committed: true, ...this.check(0, nowMs) };
    },
  };
}

/* ───────────────────────── 4. Baliza Pública en Claro Firmada (Bandas de Aficionado / Satélite LEO) ───────────────────────── */

/**
 * Formatea un aviso de emergencia PÚBLICO EN CLARO con firma ECDSA adjunta, apto para radioaficionados con licencia
 * (APRS, paquete VHF/UHF, QO-100, radiosatélites LEO) conforme al art. 25.2A del RR de la UIT (sin cifrado).
 */
export function encodePublicSignedBeacon({ callsign, status, lat, lon, timestampS, signatureB64, note = '' }) {
  if (typeof callsign !== 'string' || !/^[A-Z0-9/-]{3,12}$/i.test(callsign.trim())) {
    throw new Error('Se requiere indicativo de radioaficionado válido para emitir en banda de aficionado');
  }
  if (!['OK', 'NEED_HELP', 'TRAPPED', 'SOS'].includes(status)) {
    throw new Error('Estado público desconocido');
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    throw new RangeError('Coordenadas fuera de rango');
  }
  if (typeof signatureB64 !== 'string' || !/^[A-Za-z0-9_-]{40,128}$/.test(signatureB64)) {
    throw new Error('Firma ECDSA pública base64url requerida');
  }
  const cleanNote = String(note ?? '').replace(/[|\r\n]/g, ' ').trim().slice(0, 48);
  const frame = `${PUBLIC_BEACON_PREFIX}${callsign.trim().toUpperCase()}|${Math.floor(timestampS)}|${status}|${lat.toFixed(4)},${lon.toFixed(4)}|${cleanNote}|${signatureB64}`;
  return { text: frame, bytes: te.encode(frame), encrypted: false, legalBasis: 'ITU_RR_ART_25_2A_CLEARTEXT_SIGNED' };
}

export function decodePublicSignedBeacon(input) {
  const text = input instanceof Uint8Array ? td.decode(input) : String(input ?? '');
  if (!text.startsWith(PUBLIC_BEACON_PREFIX)) return null;
  const parts = text.slice(PUBLIC_BEACON_PREFIX.length).split('|');
  if (parts.length !== 6) return null;
  const [callsign, tsStr, status, coords, note, signatureB64] = parts;
  const [latStr, lonStr] = coords.split(',');
  const lat = Number(latStr), lon = Number(lonStr), timestampS = Number(tsStr);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(timestampS)) return null;
  return { callsign, timestampS, status, lat, lon, note, signatureB64, encrypted: false };
}
