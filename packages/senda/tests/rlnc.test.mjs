import test from 'node:test';
import assert from 'node:assert/strict';
import { gfMul } from '../src/erasure.mjs';
import { deriveHomMacKeys, sourcePackets, recombine, verifyPacket, createRlncDecoder } from '../src/rlnc.mjs';

const rawKey = Uint8Array.from({ length: 32 }, (_, i) => i * 7 + 1);
const blocksOf = (k, m, s = 1) => Array.from({ length: k }, (_, i) => Uint8Array.from({ length: m }, (_, j) => (i * 31 + j * s + 5) & 255));
function rng(seed) { let s = seed >>> 0; return (n) => Uint8Array.from({ length: n }, () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) >>> 24)); }

test('la etiqueta es lineal: la mezcla de paquetes válidos verifica sin conocer la clave', async () => {
  const keys = await deriveHomMacKeys(rawKey, 'g1', { k: 4, m: 24, L: 8 });
  const src = sourcePackets(keys, blocksOf(4, 24));
  src.forEach((p) => assert.ok(verifyPacket(keys, p)));
  const r = rng(3);
  let pool = src;
  for (let hop = 0; hop < 6; hop++) pool = Array.from({ length: 4 }, () => recombine(pool, r)); // 6 saltos de mezcla
  pool.forEach((p) => assert.ok(verifyPacket(keys, p)));
});

test('mariposa (Ahlswede et al. 2000): con codificación los dos destinos reciben a y b usando el enlace central una sola vez', async () => {
  const keys = await deriveHomMacKeys(rawKey, 'mariposa', { k: 2, m: 8, L: 8 });
  const [a, b] = sourcePackets(keys, blocksOf(2, 8));
  // El nodo central recibe a y b y emite UNA combinación por el cuello de botella.
  const mid = recombine([a, b], () => Uint8Array.of(1, 1));
  const d1 = createRlncDecoder(keys), d2 = createRlncDecoder(keys);
  d1.add(a); const o1 = d1.add(mid);
  d2.add(b); const o2 = d2.add(mid);
  assert.equal(o1.status, 'COMPLETE'); assert.equal(o2.status, 'COMPLETE');
  assert.deepEqual(o1.blocks, blocksOf(2, 8)); assert.deepEqual(o2.blocks, blocksOf(2, 8));
  // Sin codificación, el enlace central lleva a O b: uno de los dos destinos se queda sin uno de los paquetes.
  const d3 = createRlncDecoder(keys); d3.add(b); assert.equal(d3.add(b).status, 'REDUNDANT');
});

test('contaminación: vectores basura y cargas alteradas se rechazan; el mensaje llega igual', async () => {
  const keys = await deriveHomMacKeys(rawKey, 'g2', { k: 6, m: 32, L: 8 });
  const src = sourcePackets(keys, blocksOf(6, 32, 3));
  const r = rng(11), dec = createRlncDecoder(keys);
  let out;
  for (let i = 0; i < 40 && out?.status !== 'COMPLETE'; i++) {
    const good = recombine(src, r);
    const junk = { coeffs: r(6), payload: r(32), tag: r(8) };
    const altered = { ...good, payload: Uint8Array.from(good.payload) }; altered.payload[5] ^= 1;
    const coeffShift = { ...good, coeffs: Uint8Array.from(good.coeffs) }; coeffShift.coeffs[0] ^= 1;
    for (const p of [junk, altered, coeffShift]) assert.equal(dec.add(p).status, 'REJECTED');
    out = dec.add(good);
  }
  assert.equal(out.status, 'COMPLETE');
  assert.deepEqual(out.blocks, blocksOf(6, 32, 3));
});

test('probabilidad de falsificación ≈ 256^−L: con L = 1, la tasa medida sobre 20 000 vectores aleatorios está cerca de 1/256', async () => {
  const keys = await deriveHomMacKeys(rawKey, 'g3', { k: 3, m: 10, L: 1 });
  const r = rng(99); let pass = 0; const N = 20000;
  for (let i = 0; i < N; i++) if (verifyPacket(keys, { coeffs: r(3), payload: r(10), tag: r(1) })) pass++;
  // Esperado 78,1; desviación típica binomial ≈ 8,8. Banda de ±5σ.
  assert.ok(pass > 34 && pass < 123, `aceptados ${pass}`);
  const keys8 = await deriveHomMacKeys(rawKey, 'g3', { k: 3, m: 10, L: 8 });
  let pass8 = 0; for (let i = 0; i < N; i++) if (verifyPacket(keys8, { coeffs: r(3), payload: r(10), tag: r(8) })) pass8++;
  assert.equal(pass8, 0);
});

test('aislamiento entre generaciones: un paquete válido de la generación A no vale en la B', async () => {
  const kA = await deriveHomMacKeys(rawKey, 'A', { k: 3, m: 10, L: 8 }), kB = await deriveHomMacKeys(rawKey, 'B', { k: 3, m: 10, L: 8 });
  const [p] = sourcePackets(kA, blocksOf(3, 10));
  assert.equal(verifyPacket(kB, p), false);
  await assert.rejects(deriveHomMacKeys(rawKey, 'x', { k: 3, m: 10 }), /obligatorio/);
});

test('oráculo de linealidad: t(αu+βv) = α·t(u) ⊕ β·t(v) para 500 pares (comprobado byte a byte en GF(2^8))', async () => {
  const keys = await deriveHomMacKeys(rawKey, 'lin', { k: 4, m: 6, L: 4 });
  const src = sourcePackets(keys, blocksOf(4, 6));
  const r = rng(5);
  for (let t = 0; t < 500; t++) {
    const u = recombine(src, r), v = recombine(src, r), [al, be] = r(2);
    const w = recombine([u, v], () => Uint8Array.of(al, be));
    for (let l = 0; l < 4; l++) assert.equal(w.tag[l], gfMul(al, u.tag[l]) ^ gfMul(be, v.tag[l]));
    assert.ok(verifyPacket(keys, w));
  }
});
