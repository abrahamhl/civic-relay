// @ts-check
/**
 * SENDA · SendaBundle v1: esquema CDDL de la «Especificación Maestra» (audit/PROTOCOL_CBOR_COSE.md),
 * codificado en CBOR determinista y firmado con COSE_Sign1 EdDSA (Ed25519).
 *
 *   SendaBundle   = [version: 1, bundle_type, transport_meta, cose_payload]
 *   TransportMeta = [hop_count ≤ 32, ttl_remaining_sec (4 B), ephemeral_sender_id (8 B), route_bloom (16 B)]
 *   COSE_Sign1_Senda = [protected, unprotected, payload, signature (64 B)]   (sin tag 18, como en el CDDL)
 *
 * Desviaciones respecto al texto de la especificación, todas por seguridad o por norma, y PENDIENTES DE
 * DECISIÓN DEL FUNDADOR (docs/audit/COMPLIANCE_MATRIX.md §Decisiones):
 *   1. Etiquetas de cabecera. El texto usa 10..13, que el registro IANA «COSE Header Parameters» ya asigna
 *      (10 kid context, 11 Countersignature version 2, 12 Countersignature0 version 2, 13 kcwt). Se ofrecen
 *      dos perfiles y quien llama elige uno explícitamente: SPEC_LITERAL (el texto tal cual) o PRIVATE_USE
 *      (etiquetas < −65536, rango de uso privado del registro).
 *   2. `kid` en ambas cabeceras: RFC 9052 §3 prohíbe que una etiqueta aparezca en la protegida y en la no
 *      protegida. Aquí el kid va SOLO en la protegida; una no protegida no vacía se rechaza.
 *   3. `bundle_type` y `version` quedan fuera de la firma en el texto: un relevo podría cambiar el tipo.
 *      Se ligan con external_aad = CBOR([version, bundle_type]) (RFC 9052 §4.3), sin cambiar el formato.
 *   4. `trust_tier` lo declara el propio firmante. Aquí debe coincidir con el nivel que el ANILLO DE CLAVES
 *      local asigna a ese kid; si no coincide, es DROPPED_UNTRUSTED.
 *   5. TransportMeta no está firmado (lo dice el propio texto): un relevo puede poner hop_count a 0 o subir el
 *      ttl. La cota que no se puede falsificar es expires_at (firmado).
 */
import { encode, decode, CborError } from './cbor-det.mjs';
import { signSign1, verifySign1, COSE_ALG } from './cose-sign1.mjs';
import { blake2b } from './blake2b.mjs';

export const BUNDLE_VERSION = 1;
export const BUNDLE_TYPE = Object.freeze({ CRL_REVOCATION: 1, CAP_ALERT_FULL: 2, RS_SHARD_BLOCK: 3, NODE_BEACON_EPHEMERAL: 4 });
export const MAX_HOPS = 32;
export const TRUST_TIER = Object.freeze({ OFFICIAL: 1, COMMUNITY: 2 });
export const HEADER_PROFILES = Object.freeze({
  SPEC_LITERAL: Object.freeze({ name: 'SPEC_LITERAL', trustTier: 10, issuedAt: 11, expiresAt: 12, seq: 13 }),
  PRIVATE_USE: Object.freeze({ name: 'PRIVATE_USE', trustTier: -65537, issuedAt: -65538, expiresAt: -65539, seq: -65540 }),
});
export const CAP_MSG_TYPE = Object.freeze({ Alert: 1, Update: 2, Cancel: 3, Ack: 4, Error: 5 });
export const CAP_SEVERITY = Object.freeze({ Extreme: 1, Severe: 2, Moderate: 3, Minor: 4 });
export const CAP_URGENCY = Object.freeze({ Immediate: 1, Expected: 2, Future: 3, Past: 4 });
export const CAP_CERTAINTY = Object.freeze({ Observed: 1, Likely: 2, Possible: 3, Unlikely: 4 });
export const CRL_REASON = Object.freeze({ Compromise: 1, Superseded: 2, Decommissioned: 3, Policy: 4 });

const isU = (x, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(x) && x >= 0 && x <= max;
const isB = (x, n) => x instanceof Uint8Array && (n === undefined || x.length === n);
const isT = (x) => typeof x === 'string';
const inR = (x, a, b) => Number.isInteger(x) && x >= a && x <= b;
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const fail = (reason) => ({ ok: false, reason });

/** kid = BLAKE2b-64 de la clave pública Ed25519 en bruto (32 B). */
export function kidOf(rawPublicKey) {
  if (!isB(rawPublicKey, 32)) throw new RangeError('clave pública Ed25519 en bruto: 32 bytes');
  return blake2b(rawPublicKey, 8);
}
const profileOf = (p) => { if (!p || !HEADER_PROFILES[p.name]) throw new RangeError('perfil de cabecera obligatorio: HEADER_PROFILES.SPEC_LITERAL o .PRIVATE_USE'); return p; };
const aad = (type) => encode([BUNDLE_VERSION, type]);

// ---------- payloads canónicos ----------
export function encodeCapPayload(c) {
  const v = [c.msgId, c.senderUri, c.msgType, c.references, c.severity, c.urgency, c.certainty, c.areaGeohash, c.capXmlZstd, c.capSha256];
  const r = checkCap(v); if (!r.ok) throw new RangeError(`CapCanonicalPayload: ${r.reason}`);
  return encode(v);
}
function checkCap(v) {
  if (!Array.isArray(v) || v.length !== 10) return fail('CAP_ARITY');
  const [id, snd, mt, refs, sev, urg, cer, area, xml, sha] = v;
  if (!isT(id) || !id || !isT(snd) || !snd) return fail('CAP_ID');
  if (!inR(mt, 1, 5) || !inR(sev, 1, 4) || !inR(urg, 1, 4) || !inR(cer, 1, 4)) return fail('CAP_ENUM');
  if (!Array.isArray(refs) || !refs.every(isT)) return fail('CAP_REFS');
  if ((mt === 2 || mt === 3) && refs.length === 0) return fail('CAP_REFS_REQUIRED');
  if (!Array.isArray(area) || !area.every(isT)) return fail('CAP_AREA');
  if (!isB(xml) || !isB(sha, 32)) return fail('CAP_BLOB');
  return { ok: true, value: { msgId: id, senderUri: snd, msgType: mt, references: refs, severity: sev, urgency: urg, certainty: cer, areaGeohash: area, capXmlZstd: xml, capSha256: sha } };
}
export function encodeShardPayload(s) {
  const v = [s.objectRootHash, s.rsK, s.rsM, s.shardIndex, s.totalBytes, s.shardData];
  const r = checkShard(v); if (!r.ok) throw new RangeError(`RsShardPayload: ${r.reason}`);
  return encode(v);
}
function checkShard(v) {
  if (!Array.isArray(v) || v.length !== 6) return fail('RS_ARITY');
  const [root, k, m, idx, total, data] = v;
  if (!isB(root, 32)) return fail('RS_ROOT');
  if (!inR(k, 1, 255) || !inR(m, 0, 255) || k + m > 255) return fail('RS_KM'); // GF(256): n = k + m ≤ 255
  if (!inR(idx, 0, k + m - 1)) return fail('RS_INDEX');
  if (!isU(total, 0xffffffff) || total === 0) return fail('RS_TOTAL');
  if (!isB(data) || data.length !== Math.ceil(total / k)) return fail('RS_SHARD_LEN');
  return { ok: true, value: { objectRootHash: root, rsK: k, rsM: m, shardIndex: idx, totalBytes: total, shardData: data } };
}
export function encodeCrlPayload(c) {
  const v = [c.crlSeq, c.issuedAt, c.revoked.map((r) => [r.kid, r.revokedFrom, r.reason])];
  const r = checkCrl(v); if (!r.ok) throw new RangeError(`CrlPayload: ${r.reason}`);
  return encode(v);
}
function checkCrl(v) {
  if (!Array.isArray(v) || v.length !== 3) return fail('CRL_ARITY');
  const [seq, iat, list] = v;
  if (!isU(seq) || !isU(iat) || !Array.isArray(list)) return fail('CRL_FIELDS');
  const seen = new Set();
  for (const e of list) {
    if (!Array.isArray(e) || e.length !== 3 || !isB(e[0], 8) || !isU(e[1]) || !inR(e[2], 1, 4)) return fail('CRL_ENTRY');
    const h = hex(e[0]); if (seen.has(h)) return fail('CRL_DUP_KID'); seen.add(h);
  }
  return { ok: true, value: { crlSeq: seq, issuedAt: iat, revoked: list.map(([kid, from, reason]) => ({ kid, revokedFrom: from, reason })) } };
}
const PAYLOAD_CHECK = { 1: checkCrl, 2: checkCap, 3: checkShard };

// ---------- sobre ----------
/**
 * @param {{type:number, payload:Uint8Array, header:{trustTier:number, issuedAt:number, expiresAt:number, seq:number},
 *          privateKey:CryptoKey, rawPublicKey:Uint8Array, profile:any,
 *          meta:{hopCount:number, ttlSec:number, ephemeralSenderId:Uint8Array, routeBloom:Uint8Array}}} a
 */
export async function signBundle({ type, payload, header, privateKey, rawPublicKey, profile, meta }) {
  const P = profileOf(profile);
  if (!(/** @type {number[]} */ (Object.values(BUNDLE_TYPE))).includes(type)) throw new RangeError('bundle_type');
  const { trustTier, issuedAt, expiresAt, seq } = header;
  if (!inR(trustTier, 1, 2) || !isU(issuedAt) || !isU(expiresAt) || expiresAt <= issuedAt || !isU(seq)) throw new RangeError('cabecera: tier 1|2, issued < expires, seq ≥ 0');
  /** @type {Map<number, any>} */
  const ph = new Map(/** @type {[number, any][]} */ ([[1, COSE_ALG.EdDSA], [4, kidOf(rawPublicKey)], [P.trustTier, trustTier], [P.issuedAt, issuedAt], [P.expiresAt, expiresAt], [P.seq, seq]]));
  const cose = /** @type {any} */ (decode(await signSign1({ protectedHeader: ph, payload, externalAad: aad(type), key: privateKey }), { allowedTags: [18] })).value;
  return encode([BUNDLE_VERSION, type, metaArray(meta), cose]);
}
function metaArray(m) {
  const v = [m.hopCount, m.ttlSec, m.ephemeralSenderId, m.routeBloom];
  if (!checkMeta(v).ok) throw new RangeError('TransportMeta');
  return v;
}
function checkMeta(v) {
  if (!Array.isArray(v) || v.length !== 4) return fail('META_ARITY');
  const [h, ttl, eid, bloom] = v;
  if (!isU(h, 255)) return fail('META_HOP_SIZE');
  if (h > MAX_HOPS) return fail('HOP_LIMIT');
  if (!isU(ttl, 0xffffffff)) return fail('META_TTL_SIZE');
  if (ttl === 0) return fail('TTL_ZERO');
  if (!isB(eid, 8) || !isB(bloom, 16)) return fail('META_IDS');
  return { ok: true, value: { hopCount: h, ttlSec: ttl, ephemeralSenderId: eid, routeBloom: bloom } };
}

/** Solo esquema (sin firma). Fallo → DROPPED_INVALID. */
export function parseBundle(bytes, { profile }) {
  const P = profileOf(profile);
  let v;
  try { v = decode(bytes, { maxDepth: 8 }); } catch (e) { return fail(`CBOR_${e instanceof CborError ? e.code : 'ERROR'}`); }
  if (!Array.isArray(v) || v.length !== 4) return fail('BUNDLE_ARITY');
  const [ver, type, metaV, cose] = v;
  if (ver !== BUNDLE_VERSION) return fail('VERSION');
  if (!Object.values(BUNDLE_TYPE).includes(type)) return fail('BUNDLE_TYPE');
  const meta = checkMeta(metaV); if (!meta.ok) return meta;
  if (!Array.isArray(cose) || cose.length !== 4) return fail('COSE_ARITY');
  const [pb, uh, payload, sig] = cose;
  if (!isB(pb) || !(uh instanceof Map) || !isB(payload) || !isB(sig, 64)) return fail('COSE_FIELDS');
  if (uh.size !== 0) return fail('UNPROTECTED_NOT_EMPTY');
  let ph; try { ph = decode(pb, { maxDepth: 2 }); } catch (e) { return fail('PROTECTED_CBOR'); }
  if (!(ph instanceof Map) || ph.size !== 6) return fail('PROTECTED_LABELS');
  const kid = ph.get(4), tier = ph.get(P.trustTier), iat = ph.get(P.issuedAt), exp = ph.get(P.expiresAt), seq = ph.get(P.seq);
  if (ph.get(1) !== COSE_ALG.EdDSA) return fail('ALG');
  if (!isB(kid, 8) || !inR(tier, 1, 2) || !isU(iat) || !isU(exp) || !isU(seq)) return fail('PROTECTED_LABELS');
  if (exp <= iat) return fail('EXPIRES_BEFORE_ISSUED');
  let body = { ok: true, value: payload };
  if (PAYLOAD_CHECK[type]) {
    let pv; try { pv = decode(payload, { maxDepth: 4 }); } catch (e) { return fail(`PAYLOAD_CBOR_${e instanceof CborError ? e.code : 'ERROR'}`); }
    body = PAYLOAD_CHECK[type](pv); if (!body.ok) return body;
  }
  return {
    ok: true, type, meta: meta.value, cose: encode(cose), payloadBytes: payload, body: body.value,
    payloadSchema: PAYLOAD_CHECK[type] ? 'CDDL' : 'NO_ESPECIFICADO_EN_LA_ESPEC',
    header: { kid, kidHex: hex(kid), trustTier: tier, issuedAt: iat, expiresAt: exp, seq },
  };
}

/**
 * Esquema + firma. `keyring`: Map(kidHex → {publicKey: CryptoKey, tier: 1|2, role?: 'ROOT'|'OPERATIONAL'}).
 * Devuelve {ok, stage} con stage = 'INVALID' (→ DROPPED_INVALID) o 'UNTRUSTED' (→ DROPPED_UNTRUSTED) si falla.
 * La caducidad, la CRL y la precedencia CAP las decide la máquina de estados (dtn-state.mjs).
 */
export async function verifyBundle(bytes, { profile, keyring }) {
  const p = parseBundle(bytes, { profile });
  if (!p.ok) return { ...p, stage: 'INVALID' };
  const entry = keyring.get(p.header.kidHex);
  if (!entry) return { ok: false, stage: 'UNTRUSTED', reason: 'UNKNOWN_KID' };
  if (entry.tier !== p.header.trustTier) return { ok: false, stage: 'UNTRUSTED', reason: 'TIER_MISMATCH' };
  if (p.type === BUNDLE_TYPE.CRL_REVOCATION && entry.role !== 'ROOT') return { ok: false, stage: 'UNTRUSTED', reason: 'CRL_NOT_ROOT' };
  /** @type {any} */
  const r = await verifySign1(p.cose, { resolveKey: () => entry.publicKey, externalAad: aad(p.type), requireTag: false });
  if (!r.ok) return { ok: false, stage: 'UNTRUSTED', reason: r.reason };
  return { ...p, signer: entry };
}
