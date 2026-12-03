// Utilidades compartidas por las pruebas AUD (no es un archivo de prueba: no termina en .test.mjs).
import { kidOf, signBundle, encodeCapPayload, encodeShardPayload, encodeCrlPayload, HEADER_PROFILES } from '../src/senda-bundle.mjs';
import { createDtnNode, createMemoryStore } from '../src/dtn-state.mjs';
import { encodeShards } from '../src/erasure.mjs';
import { blake2b } from '../src/blake2b.mjs';

export const SEED = 20261203;
export const PROFILE = HEADER_PROFILES.PRIVATE_USE;
export const hex = (b) => Buffer.from(b).toString('hex');
export const utf = (s) => new TextEncoder().encode(s);
/** PRNG determinista (mulberry32) con la semilla de la especificación. */
export function rng(seed = SEED) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** S(b) de PRUEBA: solo el peso W_tier que sí da la especificación (10 oficial / 2 comunitario). La fórmula completa falta. */
export const TEST_SCORE = (r) => (r.tier === 1 ? 10 : 2);
export async function issuer(tier, role = 'OPERATIONAL') {
  const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', publicKey));
  return { privateKey, publicKey, raw, kid: kidOf(raw), tier, role };
}
export const ring = (...ks) => new Map(ks.map((k) => [hex(k.kid), { publicKey: k.publicKey, tier: k.tier, role: k.role }]));
export const meta = (o = {}) => ({ hopCount: 0, ttlSec: 86400, ephemeralSenderId: new Uint8Array(8).fill(1), routeBloom: new Uint8Array(16), ...o });
export const capBody = (o = {}) => ({ msgId: 'A1', senderUri: 'urn:test:auth', msgType: 1, references: [], severity: 1, urgency: 1, certainty: 1,
  areaGeohash: ['ezjm'], capXmlZstd: utf('<alert/>'), capSha256: new Uint8Array(32), ...o });
let seqCounter = 1;
export const T0 = 1_800_000_000;
export async function capBundle(who, body = {}, h = {}, m = {}) {
  return signBundle({ type: 2, payload: encodeCapPayload(capBody(body)), header: { trustTier: who.tier, issuedAt: T0, expiresAt: T0 + 7200, seq: seqCounter++, ...h }, privateKey: who.privateKey, rawPublicKey: who.raw, profile: PROFILE, meta: meta(m) });
}
export async function crlBundle(root, crlSeq, revoked, h = {}) {
  return signBundle({ type: 1, payload: encodeCrlPayload({ crlSeq, issuedAt: h.issuedAt ?? T0, revoked }), header: { trustTier: 1, issuedAt: T0, expiresAt: T0 + 30 * 86400, seq: seqCounter++, ...h }, privateKey: root.privateKey, rawPublicKey: root.raw, profile: PROFILE, meta: meta() });
}
/** Trocea un bundle interior completo en k + m RS_SHARD_BLOCK firmados. */
export async function shardBundles(who, inner, k, m, h = {}) {
  const { shards } = encodeShards(inner, k, k + m);
  const root = blake2b(inner, 32);
  return Promise.all(shards.map((d, i) => signBundle({ type: 3, payload: encodeShardPayload({ objectRootHash: root, rsK: k, rsM: m, shardIndex: i, totalBytes: inner.length, shardData: d }),
    header: { trustTier: who.tier, issuedAt: T0, expiresAt: T0 + 7200, seq: seqCounter++, ...h }, privateKey: who.privateKey, rawPublicKey: who.raw, profile: PROFILE, meta: meta() })));
}
export function node(keyring, o = {}) {
  const clock = { t: o.t ?? T0 + 10, now() { return this.t; } };
  const store = o.store ?? createMemoryStore();
  const n = createDtnNode({ profile: PROFILE, keyring, clock, store, maxFutureSkewSec: o.skew ?? 300, revocationMode: o.revocationMode ?? 'RECEIVED_AT', score: TEST_SCORE, capacityBytes: o.capacityBytes ?? 1_000_000 });
  return { n, clock, store };
}
