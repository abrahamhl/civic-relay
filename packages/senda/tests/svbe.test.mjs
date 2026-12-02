import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SVBE_HEADER_BYTES, SVBE_MAX_PAYLOAD_BYTES, SVBE_FLAGS,
  encodeSvbe, decodeSvbe, validateSvbe, validateSvbeOrEnvelopeV2,
} from '../src/svbe.mjs';
import { generateIdentity, sealMessage } from '../src/envelope.mjs';
import { b64 } from '../src/b64.mjs';

const NOW = 1_700_000_000_000;
const id16 = b64(new Uint8Array(16).fill(7));
const to16 = b64(new Uint8Array(16).fill(9));
const base = (over = {}) => ({
  version: 1, flags: SVBE_FLAGS.ENCRYPTED | SVBE_FLAGS.ACK_REQUIRED, kind: 'SOS',
  priority: 0, ttlS: 3600, createdAt: NOW, messageId: id16, recipient: to16,
  payload: new Uint8Array([1, 2, 3, 4, 5]), ...over,
});

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

test('SVBE: ida y vuelta determinista con cabecera fija y CRC', () => {
  const obj = base();
  const bytes = encodeSvbe(obj, { now: NOW });
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes.length, SVBE_HEADER_BYTES + 5 + 4);
  const out = decodeSvbe(bytes);
  assert.equal(out.ok, true, out.reason);
  assert.equal(out.value.kind, 'SOS');
  assert.equal(out.value.priority, 0);
  assert.equal(out.value.ttlS, 3600);
  assert.equal(out.value.createdAt, NOW);
  assert.equal(out.value.messageId, id16);
  assert.equal(out.value.recipient, to16);
  assert.deepEqual([...out.value.payload], [1, 2, 3, 4, 5]);
  assert.deepEqual([...encodeSvbe(obj, { now: NOW })], [...bytes], 'codificación determinista');
});

test('SVBE: vectores límite rechazados con código, sin lanzar en validación', () => {
  assert.equal(validateSvbe(base({ version: 2 }), { now: NOW }).reason, 'BAD_VERSION');
  assert.equal(validateSvbe(base({ kind: 'NO_EXISTE' }), { now: NOW }).reason, 'BAD_KIND');
  assert.equal(validateSvbe(base({ priority: 10 }), { now: NOW }).reason, 'BAD_PRIORITY');
  assert.equal(validateSvbe(base({ ttlS: 91 * 86400 }), { now: NOW }).reason, 'TTL_TOO_LONG');
  assert.equal(validateSvbe(base({ createdAt: NOW + 10 * 60 * 1000 }), { now: NOW }).reason, 'CREATED_IN_FUTURE');
  assert.equal(validateSvbe(base({ messageId: 'x' }), { now: NOW }).reason, 'BAD_MESSAGE_ID');
  assert.equal(validateSvbe(base({ payload: new Uint8Array(SVBE_MAX_PAYLOAD_BYTES + 1) }), { now: NOW }).reason, 'PAYLOAD_TOO_LARGE');
  assert.equal(validateSvbe(null, { now: NOW }).reason, 'MALFORMED_SVBE');
});

test('SVBE: escritura falla ruidosamente y lectura falla cerrada', () => {
  assert.throws(() => encodeSvbe(base({ kind: 'NO_EXISTE' }), { now: NOW }), /BAD_KIND/);
  const bytes = encodeSvbe(base(), { now: NOW });
  assert.equal(decodeSvbe(bytes.subarray(0, 10)).reason, 'TRUNCATED');
  const badMagic = bytes.slice(); badMagic[0] = 0;
  assert.equal(decodeSvbe(badMagic).reason, 'BAD_MAGIC');
  const badCrc = bytes.slice(); badCrc[badCrc.length - 1] ^= 0xff;
  assert.equal(decodeSvbe(badCrc).reason, 'BAD_CRC');
  const extra = new Uint8Array(bytes.length + 1); extra.set(bytes);
  assert.equal(decodeSvbe(extra).reason, 'BAD_LENGTH');
  assert.equal(decodeSvbe('no bytes').reason, 'BAD_INPUT_TYPE');
});

test('SVBE: fuzz de bytes arbitrarios nunca lanza', () => {
  const r = rng(20261202);
  for (let i = 0; i < 500; i++) {
    const n = Math.floor(r() * 200);
    const b = new Uint8Array(n);
    for (let j = 0; j < n; j++) b[j] = Math.floor(r() * 256);
    if (n >= 4) { b[0] = 0x53; b[1] = 0x56; b[2] = 0x42; b[3] = 0x31; }
    const out = decodeSvbe(b);
    assert.equal(typeof out.ok, 'boolean');
    if (!out.ok) assert.equal(typeof out.reason, 'string');
  }
});

test('SVBE: compatibilidad con el sobre v2 real sin reescribirlo', async () => {
  const a = await generateIdentity(), b = await generateIdentity();
  const env = await sealMessage({ sender: a, recipient: b.publicIdentity, body: 'hola', priority: 0, ttlS: 600, now: NOW, kind: 'SOS' });
  const out = validateSvbeOrEnvelopeV2(env, { now: NOW });
  assert.equal(out.ok, true, out.reason);
  assert.equal(out.value.format, 'ENVELOPE_V2');
  assert.equal(out.value.kind, 'SOS');
  assert.equal(out.value.messageId, env.header.id);
  assert.equal(out.value.recipient, env.header.to);
  assert.equal(env.header.v, 2, 'el v2 no se modifica');
  const tampered = { ...env, header: { ...env.header, expiresAt: NOW + 10 ** 15 } };
  assert.equal(validateSvbeOrEnvelopeV2(tampered, { now: NOW }).ok, false);
});
