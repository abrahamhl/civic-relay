// Base criptográfica del protocolo: BLAKE2b (RFC 7693), CBOR determinista (RFC 8949), COSE_Sign1 (RFC 9052).
// Oráculos externos: vectores oficiales de los RFC y valores de CPython hashlib (anotados en cada prueba).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blake2b } from '../src/blake2b.mjs';
import { encode, decode, Tagged } from '../src/cbor-det.mjs';
import { signSign1, verifySign1, COSE_ALG } from '../src/cose-sign1.mjs';

const hx = (b) => Buffer.from(b).toString('hex');
const unhx = (s) => Uint8Array.from(Buffer.from(s.replace(/\s+/g, ''), 'hex'));
const utf = (s) => new TextEncoder().encode(s);
const b64u = (b) => Buffer.from(b).toString('base64url');

test('BLAKE2b: RFC 7693 apéndice A (BLAKE2b-512 de "abc")', () => {
  assert.equal(hx(blake2b(utf('abc'))), 'ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d17d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923');
});
test('BLAKE2b: longitudes 32 y 8, varios bloques y con clave (oráculo CPython hashlib)', () => {
  assert.equal(hx(blake2b(new Uint8Array(0), 32)), '0e5751c026e543b2e8ab2eb06099daa1d1e5df47778f7787faab45cdf12fe3a8');
  assert.equal(hx(blake2b(new Uint8Array(0), 8)), 'e4a6a0577479b2b4');
  assert.equal(hx(blake2b(utf('abc'), 32)), 'bddd813c634239723171ef3fee98579b94964e3bb1cb3e427262c8c068d52319');
  assert.equal(hx(blake2b(utf('abc'), 8)), 'd8bb14d833d59559');
  const fox = utf('The quick brown fox jumps over the lazy dog');
  assert.equal(hx(blake2b(fox, 32)), '01718cec35cd3d796dd00020e0bfecb473ad23457d063b75eff29c0ffa2e58a9');
  assert.equal(hx(blake2b(fox, 8)), '4c4531b978d589f8');
  const big = Uint8Array.from({ length: 768 }, (_, i) => i & 255);
  assert.equal(hx(blake2b(big, 32)), 'b8007121274217790e2923e0ad7027986e5a99d5531ef6ae7d294140fc81615d');
  assert.equal(hx(blake2b(big, 8)), '6cdb98d18e1d1970');
  assert.equal(hx(blake2b(utf('abc'), 32, utf('senda'))), '1dd7f3ee991b3fe3f7b5266a525013073d7cb3e8dd8d6cf54e2e31a3af04f434');
  assert.throws(() => blake2b(utf('x'), 0)); assert.throws(() => blake2b(utf('x'), 65));
});

test('CBOR: vectores del apéndice A de RFC 8949 (codificar y decodificar)', () => {
  const v = [
    [0, '00'], [1, '01'], [10, '0a'], [23, '17'], [24, '1818'], [25, '1819'], [100, '1864'], [1000, '1903e8'],
    [1000000, '1a000f4240'], [1000000000000, '1b000000e8d4a51000'], [18446744073709551615n, '1bffffffffffffffff'],
    [-18446744073709551616n, '3bffffffffffffffff'], [-1, '20'], [-10, '29'], [-100, '3863'], [-1000, '3903e7'],
    [false, 'f4'], [true, 'f5'], [null, 'f6'], [new Uint8Array(0), '40'], [unhx('01020304'), '4401020304'],
    ['', '60'], ['a', '6161'], ['IETF', '6449455446'], ['"\\', '62225c'], ['ü', '62c3bc'], ['水', '63e6b0b4'],
    ['𐅑', '64f0908591'], [[], '80'], [[1, 2, 3], '83010203'], [[1, [2, 3], [4, 5]], '8301820203820405'],
    [Array.from({ length: 25 }, (_, i) => i + 1), '98190102030405060708090a0b0c0d0e0f101112131415161718181819'],
    [new Map(), 'a0'], [new Map([[1, 2], [3, 4]]), 'a201020304'],
    [new Map([['a', 1], ['b', [2, 3]]]), 'a26161016162820203'], [['a', new Map([['b', 'c']])], '826161a161626163'],
    [new Map([['a', 'A'], ['b', 'B'], ['c', 'C'], ['d', 'D'], ['e', 'E']]), 'a56161614161626142616361436164614461656145'],
  ];
  for (const [val, h] of v) {
    assert.equal(hx(encode(val)), h, `encode ${h}`);
    assert.deepEqual(decode(unhx(h)), val, `decode ${h}`);
  }
});
test('CBOR: orden determinista de claves (§4.2.1: bytes de la clave codificada) y entrada desordenada', () => {
  // 10 (0x0a) < 100 (0x1864) < -1 (0x20) < "z" (0x617a) < "aa" (0x626161)
  const m = new Map([['aa', 0], [-1, 0], ['z', 0], [100, 0], [10, 0]]);
  assert.equal(hx(encode(m)), 'a50a00186400200061' + '7a00' + '62616100');
});
test('CBOR: el decodificador estricto rechaza todo lo no determinista o fuera de perfil', () => {
  const bad = {
    NONMIN: ['1817', '190017', '1a000000ff', '1b00000000ffffffff', '5800'],
    INDEF: ['5f4100ff', '9fff', 'bfff'], FLOAT: ['f93c00', 'fa3f800000', 'fb3ff0000000000000'], SIMPLE: ['f7', 'f0'],
    ORDER: ['a203040102'], DUP: ['a201020103'], TRAILING: ['0000'], TRUNC: ['1a0001', '4401'], UTF8: ['62c328'],
    TAG: ['c11a514b67b0'], SIZE: ['9b0000000100000000'], KEY: ['a18001'],
  };
  for (const [code, list] of Object.entries(bad)) for (const h of list) {
    assert.throws(() => decode(unhx(h)), (e) => e.code === code, `${code} ${h}`);
  }
  const deep = '81'.repeat(40) + '00';
  assert.throws(() => decode(unhx(deep)), (e) => e.code === 'DEPTH');
  assert.throws(() => encode(1.5)); assert.throws(() => encode(undefined)); assert.throws(() => encode(new Map([[1, 1], [1n, 2]])));
});
test('CBOR: ida y vuelta aleatoria (semilla fija) conserva bytes', () => {
  let s = 20261203; const r = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32);
  const gen = (d) => {
    const t = Math.floor(r() * (d > 3 ? 4 : 7));
    if (t === 0) return Math.floor((r() - 0.5) * 2 ** 40);
    if (t === 1) return Uint8Array.from({ length: Math.floor(r() * 30) }, () => Math.floor(r() * 256));
    if (t === 2) return 'x'.repeat(Math.floor(r() * 30)) + 'ñ';
    if (t === 3) return [true, false, null][Math.floor(r() * 3)];
    if (t === 4) return Array.from({ length: Math.floor(r() * 5) }, () => gen(d + 1));
    if (t === 5) { const m = new Map(); for (let i = 0; i < Math.floor(r() * 5); i++) m.set(Math.floor(r() * 1000) - 500, gen(d + 1)); return m; }
    const m = new Map(); for (let i = 0; i < Math.floor(r() * 5); i++) m.set('k' + Math.floor(r() * 50), gen(d + 1)); return m;
  };
  for (let i = 0; i < 300; i++) { const v = gen(0), b = encode(v); assert.equal(hx(encode(decode(b))), hx(b)); }
});

const p256Jwk = { kty: 'EC', crv: 'P-256', x: b64u(unhx('bac5b11cad8f99f9c72b05cf4b9e26d244dc189f745228255a219a86d6a09eff')), y: b64u(unhx('20138bf82dc1b6d562be0fa54ab7804a3a64b6d72ccfed6b6fb6ed28bbfc117e')) };
const C21 = () => encode(new Tagged(18, [unhx('a10126'), new Map([[4, utf('11')]]), utf('This is the content.'),
  unhx('8eb33e4ca31d1c465ab05aac34cc6b23d58fef5c083106c4d25a91aef0b0117e2af9a291aa32e14ab834dc56ed2a223444547e01f11d3b0916e5a4c345cacb36')]));

test('COSE_Sign1: verifica el ejemplo C.2.1 de RFC 9052 (ES256, 98 bytes) y rechaza alteraciones', async () => {
  const pub = await crypto.subtle.importKey('jwk', p256Jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const msg = C21();
  assert.equal(msg.length, 98);
  const resolveKey = ({ kid }) => (kid instanceof Uint8Array && hx(kid) === '3131' ? pub : null);
  const r = await verifySign1(msg, { resolveKey });
  assert.equal(r.ok, true); assert.equal(new TextDecoder().decode(r.payload), 'This is the content.');
  const t = msg.slice(); t[40] ^= 1;
  assert.equal((await verifySign1(t, { resolveKey })).ok, false);
  assert.equal((await verifySign1(msg, { resolveKey, externalAad: utf('x') })).reason, 'BAD_SIGNATURE');
  assert.equal((await verifySign1(msg, { resolveKey: () => null })).reason, 'UNKNOWN_KID');
});
test('Ed25519 (WebCrypto): reproduce las firmas de RFC 8032 §7.1 TEST 1–3', async () => {
  const vec = [
    ['9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60', 'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a', '', 'e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b'],
    ['4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb', '3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c', '72', '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00'],
    ['c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7', 'fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025', 'af82', '6291d657deec24024827e69c3abe01a30ce548a284743a445e3680d7db5ac3ac18ff9b538d16f290ae67f760984dc6594a7c15e9716ed28dc027beceea1ec40a'],
  ];
  for (const [d, x, m, s] of vec) {
    const k = await crypto.subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', d: b64u(unhx(d)), x: b64u(unhx(x)) }, { name: 'Ed25519' }, false, ['sign']);
    assert.equal(hx(await crypto.subtle.sign({ name: 'Ed25519' }, k, unhx(m))), s);
  }
});
test('COSE_Sign1 EdDSA: firma y verifica; política estricta de cabeceras', async () => {
  const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const kid = unhx('0102030405060708');
  const ph = new Map([[1, COSE_ALG.EdDSA], [4, kid]]);
  const msg = await signSign1({ protectedHeader: ph, payload: utf('hola'), key: privateKey });
  const resolveKey = ({ kid: k }) => (hx(k) === hx(kid) ? publicKey : null);
  assert.equal((await verifySign1(msg, { resolveKey })).ok, true);
  // Confusión de algoritmo: clave ECDSA para un alg EdDSA
  const ec = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  assert.equal((await verifySign1(msg, { resolveKey: () => ec.publicKey })).reason, 'ALG_KEY_MISMATCH');
  // alg solo en la no protegida
  const raw = decode(msg, { allowedTags: [18] }).value;
  const noAlg = encode(new Tagged(18, [encode(new Map([[4, kid]])), new Map([[1, -8]]), raw[2], raw[3]]));
  assert.equal((await verifySign1(noAlg, { resolveKey })).reason, 'ALG_UNPROTECTED');
  // crit no entendido
  const crit = await signSign1({ protectedHeader: new Map([[1, -8], [2, [-65537]], [-65537, 1]]), payload: utf('x'), key: privateKey });
  assert.equal((await verifySign1(crit, { resolveKey: () => publicKey })).reason, 'CRIT');
  assert.equal((await verifySign1(crit, { resolveKey: () => publicKey, understoodCrit: [-65537] })).ok, true);
  // sin tag 18
  assert.equal((await verifySign1(encode(raw), { resolveKey })).reason, 'TAG_MISSING');
  // re-codificación no determinista (longitud no mínima del payload) → rechazo antes de la firma
  const hexMsg = hx(msg), payloadHdr = '44' + hx(utf('hola'));
  const nonMin = unhx(hexMsg.replace(payloadHdr, '5804' + hx(utf('hola'))));
  assert.equal((await verifySign1(nonMin, { resolveKey })).reason, 'CBOR_NONMIN');
});
