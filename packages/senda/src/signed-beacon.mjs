// @ts-check
/**
 * SENDA · Baliza de pasarela firmada, con geocerca, caducidad y anti-replay.
 *
 * Defensa pasiva: una pasarela (Punto SENDA, móvil con Internet, faro) anuncia «estoy aquí y puedo
 * enlazar». El teléfono no obedece a cualquier anuncio: exige firma ECDSA P-256, tarjeta de contacto
 * esperada, vigencia, nonce no repetido y que la posición declarada esté dentro del radio.
 *
 * No es jamming ni interceptación: no emite contra otros, no suplanta identidades y no promete
 * resistencia física. Es el contrato mínimo para que una pasarela no sea un señuelo trivial.
 */
import { fingerprint } from './envelope.mjs';
import { b64, unb64 } from './b64.mjs';

const enc = new TextEncoder();
const KIND = 'SENDA_GATEWAY_BEACON';
const VERSION = 1;
const SKEW_MS = 5 * 60 * 1000;
const R_EARTH_M = 6_371_000;

const nonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;
const isInt = (v) => Number.isSafeInteger(v);

export function distanceM(a, b) {
  if (!a || !b || !Number.isFinite(a.lat) || !Number.isFinite(a.lon) || !Number.isFinite(b.lat) || !Number.isFinite(b.lon)) return null;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat), dLon = toRad(b.lon - a.lon);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R_EARTH_M * Math.asin(Math.min(1, Math.sqrt(s))));
}

export function createBeaconReplayCache({ ttlMs = 10 * 60_000, max = 4096 } = {}) {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) throw new RangeError('ttlMs debe ser > 0');
  if (!isInt(max) || max < 1) throw new RangeError('max debe ser entero ≥ 1');
  const seen = new Map();
  return {
    has(nonce, now = Date.now()) {
      const until = seen.get(nonce);
      if (until === undefined) return false;
      if (now > until) { seen.delete(nonce); return false; }
      return true;
    },
    add(nonce, now = Date.now()) {
      if (seen.size >= max) seen.delete(seen.keys().next().value);
      seen.set(nonce, now + ttlMs);
    },
    size: () => seen.size,
  };
}

export function canonicalBeacon(p) {
  return JSON.stringify([p.v, p.kind, p.gatewayFingerprint, p.gatewaySignFingerprint, p.lat, p.lon, p.radiusM, p.at, p.expiresAt, p.nonce, p.capabilities]);
}

function validatePayload(p) {
  if (!p || typeof p !== 'object') return 'PAYLOAD_MISSING';
  if (p.v !== VERSION || p.kind !== KIND) return 'BAD_KIND';
  if (!nonEmpty(p.gatewayFingerprint) || !nonEmpty(p.gatewaySignFingerprint)) return 'BAD_GATEWAY';
  if (!Number.isFinite(p.lat) || p.lat < -90 || p.lat > 90) return 'BAD_LAT';
  if (!Number.isFinite(p.lon) || p.lon < -180 || p.lon > 180) return 'BAD_LON';
  if (!Number.isFinite(p.radiusM) || p.radiusM <= 0 || p.radiusM > 100_000) return 'BAD_RADIUS';
  if (!isInt(p.at) || !isInt(p.expiresAt) || p.expiresAt <= p.at) return 'BAD_TIME';
  if (!nonEmpty(p.nonce) || p.nonce.length > 128) return 'BAD_NONCE';
  if (!Array.isArray(p.capabilities) || !p.capabilities.every((x) => typeof x === 'string' && x.length <= 64)) return 'BAD_CAPABILITIES';
  return null;
}

/**
 * @param {{gateway:object, lat:number, lon:number, radiusM:number, at?:number, expiresAt?:number, nonce?:string, capabilities?:string[]}} p
 */
export async function createSignedBeacon({ gateway, lat, lon, radiusM, at = Date.now(), expiresAt = at + 5 * 60_000, nonce, capabilities = [] }) {
  if (!gateway?.sign?.privateKey || !gateway?.publicIdentity) throw new TypeError('gateway debe ser una identidad con clave de firma');
  const gatewayFingerprint = gateway.publicIdentity.fingerprint;
  const gatewaySignFingerprint = await fingerprint(gateway.publicIdentity.signPub);
  const n = nonce ?? b64(globalThis.crypto.getRandomValues(new Uint8Array(16)));
  const payload = {
    v: VERSION, kind: KIND, gatewayFingerprint, gatewaySignFingerprint,
    lat, lon, radiusM, at, expiresAt, nonce: n,
    capabilities: [...new Set(capabilities)].sort(),
  };
  const bad = validatePayload(payload);
  if (bad) throw new Error(bad);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, gateway.sign.privateKey, enc.encode(canonicalBeacon(payload)));
  return { v: VERSION, kind: KIND, payload, sig: b64(new Uint8Array(sig)), gateway: { fingerprint: gatewayFingerprint, signPub: gateway.publicIdentity.signPub, boxPub: gateway.publicIdentity.boxPub } };
}

function sameKey(a, b) {
  return !!a && !!b && a.kty === b.kty && a.crv === b.crv && a.x === b.x && a.y === b.y;
}

/**
 * Verifica una baliza. Sin tarjeta esperada, `requirePinned` (por defecto true) la rechaza.
 * La geocerca usa la posición del teléfono si se aporta; estar fuera no invalida la firma, pero
 * la baliza no es usable como pasarela local.
 * @param {{beacon:object, now?:number, expectedGateway?:object|null, requirePinned?:boolean, replayCache?:object|null, position?:{lat:number,lon:number}|null}} p
 */
export async function verifySignedBeacon({ beacon, now = Date.now(), expectedGateway = null, requirePinned = true, replayCache = null, position = null }) {
  const p = beacon?.payload;
  const bad = validatePayload(p);
  if (bad) return { ok: false, reason: bad, binding: 'NONE', usable: false };
  if (!beacon?.gateway?.signPub || !beacon?.gateway?.boxPub || !nonEmpty(beacon?.sig)) return { ok: false, reason: 'BEACON_SHAPE', binding: 'NONE', usable: false };
  if (now > p.expiresAt) return { ok: false, reason: 'EXPIRED', binding: 'NONE', usable: false };
  if (now + SKEW_MS < p.at) return { ok: false, reason: 'BEACON_IN_FUTURE', binding: 'NONE', usable: false };
  if (replayCache?.has(p.nonce, now)) return { ok: false, reason: 'REPLAY', binding: 'NONE', usable: false };

  const boxFp = await fingerprint(beacon.gateway.boxPub);
  const signFp = await fingerprint(beacon.gateway.signPub);
  if (boxFp !== p.gatewayFingerprint || signFp !== p.gatewaySignFingerprint) return { ok: false, reason: 'GATEWAY_FINGERPRINT_MISMATCH', binding: 'NONE', usable: false };
  if (beacon.gateway.fingerprint !== p.gatewayFingerprint) return { ok: false, reason: 'GATEWAY_FIELD_MISMATCH', binding: 'NONE', usable: false };

  const exp = expectedGateway?.publicIdentity ?? expectedGateway;
  if (exp) {
    if (exp.fingerprint !== p.gatewayFingerprint) return { ok: false, reason: 'GATEWAY_NOT_PINNED', binding: 'NONE', usable: false };
    if (!sameKey(exp.signPub, beacon.gateway.signPub)) return { ok: false, reason: 'GATEWAY_SIGN_KEY_MISMATCH', binding: 'NONE', usable: false };
  } else if (requirePinned) {
    return { ok: false, reason: 'UNPINNED_GATEWAY', binding: 'UNPINNED', usable: false };
  }

  const key = await crypto.subtle.importKey('jwk', { ...beacon.gateway.signPub, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  if (!(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64(beacon.sig), enc.encode(canonicalBeacon(p))))) {
    return { ok: false, reason: 'BAD_SIGNATURE', binding: exp ? 'PINNED' : 'UNPINNED', usable: false };
  }
  replayCache?.add(p.nonce, now);
  let distance = null;
  if (position) distance = distanceM(position, { lat: p.lat, lon: p.lon });
  const withinRadius = distance === null ? null : distance <= p.radiusM;
  return {
    ok: true, reason: withinRadius === false ? 'OUTSIDE_RADIUS' : null,
    binding: exp ? 'PINNED' : 'UNPINNED',
    usable: withinRadius !== false,
    nonce: p.nonce, distanceM: distance, withinRadius, payload: p,
  };
}
