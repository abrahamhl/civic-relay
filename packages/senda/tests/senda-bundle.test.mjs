// SendaBundle v1 (CDDL de la Especificación Maestra) sobre CBOR determinista + COSE_Sign1 EdDSA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode, decode } from '../src/cbor-det.mjs';
import { blake2b } from '../src/blake2b.mjs';
import { encodeShards } from '../src/erasure.mjs';
import {
  BUNDLE_TYPE, HEADER_PROFILES, kidOf, signBundle, parseBundle, verifyBundle,
  encodeCapPayload, encodeShardPayload, encodeCrlPayload,
} from '../src/senda-bundle.mjs';

const utf = (s) => new TextEncoder().encode(s);
const hex = (b) => Buffer.from(b).toString('hex');
async function issuer(tier, role) {
  const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', publicKey));
  return { privateKey, publicKey, raw, kid: kidOf(raw), tier, role };
}
const ring = (...ks) => new Map(ks.map((k) => [hex(k.kid), { publicKey: k.publicKey, tier: k.tier, role: k.role }]));
const meta = (o = {}) => ({ hopCount: 0, ttlSec: 3600, ephemeralSenderId: new Uint8Array(8).fill(7), routeBloom: new Uint8Array(16), ...o });
const cap = (o = {}) => ({ msgId: 'ES-2026-1', senderUri: 'urn:test:authority', msgType: 1, references: [], severity: 1, urgency: 1, certainty: 1,
  areaGeohash: ['ezjm'], capXmlZstd: utf('<alert/>'), capSha256: new Uint8Array(32), ...o });
const hdr = (o = {}) => ({ trustTier: 1, issuedAt: 1_800_000_000, expiresAt: 1_800_003_600, seq: 1, ...o });

for (const profile of Object.values(HEADER_PROFILES)) {
  test(`perfil ${profile.name}: firma, verifica y devuelve el payload CAP tipado`, async () => {
    const a = await issuer(1, 'OPERATIONAL');
    const b = await signBundle({ type: BUNDLE_TYPE.CAP_ALERT_FULL, payload: encodeCapPayload(cap()), header: hdr(), privateKey: a.privateKey, rawPublicKey: a.raw, profile, meta: meta() });
    const r = await verifyBundle(b, { profile, keyring: ring(a) });
    assert.equal(r.ok, true, r.reason);
    assert.equal(r.body.msgId, 'ES-2026-1'); assert.equal(r.header.seq, 1); assert.equal(r.header.kidHex, hex(a.kid));
    // decodificar y recodificar da los mismos bytes (CBOR determinista)
    assert.equal(hex(encode(decode(b))), hex(b));
  });
}
test('kid = BLAKE2b-64 de la clave pública', async () => {
  const a = await issuer(1);
  assert.equal(hex(a.kid), hex(blake2b(a.raw, 8)));
});
const P = HEADER_PROFILES.PRIVATE_USE;
test('perfiles no intercambiables: un bundle de un perfil no valida en el otro', async () => {
  const a = await issuer(1);
  const b = await signBundle({ type: 2, payload: encodeCapPayload(cap()), header: hdr(), privateKey: a.privateKey, rawPublicKey: a.raw, profile: P, meta: meta() });
  assert.equal(parseBundle(b, { profile: HEADER_PROFILES.SPEC_LITERAL }).reason, 'PROTECTED_LABELS');
  assert.throws(() => parseBundle(b, { profile: undefined }));
});
test('TransportMeta: hop_count > 32 y TTL = 0 → INVALID; cambiarlo NO rompe la firma (no está firmado)', async () => {
  const a = await issuer(1);
  const mk = (m) => signBundle({ type: 2, payload: encodeCapPayload(cap()), header: hdr(), privateKey: a.privateKey, rawPublicKey: a.raw, profile: P, meta: meta(m) });
  const ok = decode(await mk({}));
  ok[2][0] = 33; assert.equal((await verifyBundle(encode(ok), { profile: P, keyring: ring(a) })).reason, 'HOP_LIMIT');
  ok[2][0] = 0; ok[2][1] = 0; assert.equal((await verifyBundle(encode(ok), { profile: P, keyring: ring(a) })).reason, 'TTL_ZERO');
  ok[2][1] = 999999; assert.equal((await verifyBundle(encode(ok), { profile: P, keyring: ring(a) })).ok, true); // límite documentado
});
test('bundle_type ligado a la firma (external_aad): cambiar el tipo → UNTRUSTED', async () => {
  const a = await issuer(1);
  const shard = encodeShardPayload({ objectRootHash: new Uint8Array(32), rsK: 1, rsM: 0, shardIndex: 0, totalBytes: 3, shardData: utf('abc') });
  const v = decode(await signBundle({ type: 3, payload: shard, header: hdr(), privateKey: a.privateKey, rawPublicKey: a.raw, profile: P, meta: meta() }));
  v[1] = 4; // beacon: payload sin esquema, así que pasa el parser y solo la firma lo detecta
  const r = await verifyBundle(encode(v), { profile: P, keyring: ring(a) });
  assert.equal(r.stage, 'UNTRUSTED'); assert.equal(r.reason, 'BAD_SIGNATURE');
});
test('trust_tier autodeclarado no basta: debe coincidir con el anillo; CRL solo de la raíz', async () => {
  const relay = await issuer(2, 'OPERATIONAL');
  const b = await signBundle({ type: 2, payload: encodeCapPayload(cap()), header: hdr({ trustTier: 1 }), privateKey: relay.privateKey, rawPublicKey: relay.raw, profile: P, meta: meta() });
  assert.equal((await verifyBundle(b, { profile: P, keyring: ring(relay) })).reason, 'TIER_MISMATCH');
  const crl = encodeCrlPayload({ crlSeq: 1, issuedAt: 1_800_000_000, revoked: [{ kid: relay.kid, revokedFrom: 0, reason: 1 }] });
  const op = await issuer(1, 'OPERATIONAL');
  const c = await signBundle({ type: 1, payload: crl, header: hdr(), privateKey: op.privateKey, rawPublicKey: op.raw, profile: P, meta: meta() });
  assert.equal((await verifyBundle(c, { profile: P, keyring: ring(op) })).reason, 'CRL_NOT_ROOT');
  const root = await issuer(1, 'ROOT');
  const c2 = await signBundle({ type: 1, payload: crl, header: hdr(), privateKey: root.privateKey, rawPublicKey: root.raw, profile: P, meta: meta() });
  const r = await verifyBundle(c2, { profile: P, keyring: ring(root) });
  assert.equal(r.ok, true); assert.equal(hex(r.body.revoked[0].kid), hex(relay.kid));
});
test('payloads: validación CDDL (Update/Cancel sin referencias, enums, RS k+m ≤ 255, longitud de fragmento)', () => {
  assert.throws(() => encodeCapPayload(cap({ msgType: 3 })), /CAP_REFS_REQUIRED/);
  assert.throws(() => encodeCapPayload(cap({ severity: 5 })), /CAP_ENUM/);
  assert.throws(() => encodeCapPayload(cap({ capSha256: new Uint8Array(31) })), /CAP_BLOB/);
  const obj = new Uint8Array(1001).map((_, i) => i);
  const { shards } = encodeShards(obj, 8, 12);
  const root = blake2b(obj, 32);
  for (let i = 0; i < 12; i++) encodeShardPayload({ objectRootHash: root, rsK: 8, rsM: 4, shardIndex: i, totalBytes: 1001, shardData: shards[i] });
  assert.throws(() => encodeShardPayload({ objectRootHash: root, rsK: 8, rsM: 4, shardIndex: 12, totalBytes: 1001, shardData: shards[0] }), /RS_INDEX/);
  assert.throws(() => encodeShardPayload({ objectRootHash: root, rsK: 200, rsM: 56, shardIndex: 0, totalBytes: 200, shardData: new Uint8Array(1) }), /RS_KM/);
  assert.throws(() => encodeShardPayload({ objectRootHash: root, rsK: 8, rsM: 4, shardIndex: 0, totalBytes: 1001, shardData: shards[0].slice(1) }), /RS_SHARD_LEN/);
  assert.throws(() => encodeCrlPayload({ crlSeq: 1, issuedAt: 1, revoked: [{ kid: new Uint8Array(8), revokedFrom: 0, reason: 1 }, { kid: new Uint8Array(8), revokedFrom: 0, reason: 2 }] }), /CRL_DUP_KID/);
});
test('cabecera no protegida no vacía (kid duplicado) y firma de longitud distinta de 64 → INVALID', async () => {
  const a = await issuer(1);
  const v = decode(await signBundle({ type: 2, payload: encodeCapPayload(cap()), header: hdr(), privateKey: a.privateKey, rawPublicKey: a.raw, profile: P, meta: meta() }));
  const u = structuredClone(v); u[3][1] = new Map([[4, a.kid]]);
  assert.equal(parseBundle(encode(u), { profile: P }).reason, 'UNPROTECTED_NOT_EMPTY');
  const s = structuredClone(v); s[3][3] = s[3][3].slice(1);
  assert.equal(parseBundle(encode(s), { profile: P }).reason, 'COSE_FIELDS');
});
