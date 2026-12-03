import test from 'node:test';
import assert from 'node:assert/strict';
import { createLtEncoder, createLtDecoder, robustSolitonCdf, neighbours, LT_HEADER } from '../src/lt-fountain.mjs';

// Parámetros de diseño declarados para las pruebas (no son datos medidos).
const P = { c: 0.03, delta: 0.5 };
function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

test('soliton robusta: CDF monótona que acaba en 1; parámetros sin valor por defecto', () => {
  const cdf = robustSolitonCdf(500, P.c, P.delta);
  for (let d = 1; d <= 500; d++) assert.ok(cdf[d] >= cdf[d - 1]);
  assert.equal(cdf[500], 1);
  assert.throws(() => robustSolitonCdf(500), /obligatorios/);
  // Comprobación contra la definición: sin la espiga, ρ(1) = 1/K y ρ(d) = 1/(d(d−1)) suman 1.
  let s = 1 / 500; for (let d = 2; d <= 500; d++) s += 1 / (d * (d - 1)); assert.ok(Math.abs(s - 1) < 1e-12);
});

test('vecinos deterministas desde la semilla y sin repeticiones', () => {
  const cdf = robustSolitonCdf(100, P.c, P.delta);
  for (let seed = 0; seed < 300; seed++) {
    const a = neighbours(seed, 100, cdf), b = neighbours(seed, 100, cdf);
    assert.deepEqual(a, b); assert.equal(new Set(a).size, a.length); assert.ok(a.every((j) => j >= 0 && j < 100));
  }
});

test('reconstruye con símbolos de semillas arbitrarias (sin coordinar índices) y en cualquier orden', async () => {
  const msg = new Uint8Array(4321).map((_, i) => (i * 131 + 7) & 255);
  const enc = await createLtEncoder(msg, { blockSize: 40, ...P });
  assert.equal(enc.K, 109);
  const dec = createLtDecoder(P);
  const r = rng(7); let out, used = 0;
  while (!out || out.status !== 'COMPLETE') { out = await dec.add(enc.symbol(Math.floor(r() * 2 ** 32))); used++; assert.ok(used < 400); }
  assert.deepEqual(out.data, msg);
});

test('simulación declarada: 60 mensajes, pérdidas del 50 %; símbolos necesarios / K se calcula, no se supone', async () => {
  const ratios = [];
  for (let t = 0; t < 60; t++) {
    const msg = new Uint8Array(2000).map((_, i) => (i * (t + 3)) & 255);
    const enc = await createLtEncoder(msg, { blockSize: 20, ...P });
    const dec = createLtDecoder(P);
    const r = rng(1000 + t); let received = 0, out;
    for (let seed = 0; ; seed++) { if (r() < 0.5) continue; out = await dec.add(enc.symbol(seed)); received++; if (out.status === 'COMPLETE') break; assert.ok(received < 4 * enc.K); }
    assert.deepEqual(out.data, msg);
    ratios.push(received / enc.K);
  }
  ratios.sort((a, b) => a - b);
  // Con decodificación de máxima verosimilitud nunca hacen falta menos de K símbolos.
  assert.ok(ratios[0] >= 1);
  // Cifra calculada por este código (K = 100); se imprime para el informe, no se presenta como medida de campo.
  console.log(`LT K=100: símbolos/K mediana ${ratios[30].toFixed(3)}, máx ${ratios.at(-1).toFixed(3)} (simulación)`);
});

test('más allá de Reed-Solomon: K = 2000 bloques (n sin tope de 255)', async () => {
  const msg = new Uint8Array(2000 * 4).map((_, i) => i & 255);
  const enc = await createLtEncoder(msg, { blockSize: 4, ...P });
  assert.equal(enc.K, 2000);
  const dec = createLtDecoder(P); let out, seed = 0;
  do out = await dec.add(enc.symbol(seed++)); while (out.status !== 'COMPLETE' && seed < 3000);
  assert.deepEqual(out.data, msg);
});

test('símbolo falso: nunca produce un mensaje aceptado (falla la comprobación final)', async () => {
  const msg = new TextEncoder().encode('Mensaje de prueba con bastantes bloques para que el ataque tenga sitio'.repeat(5));
  const enc = await createLtEncoder(msg, { blockSize: 16, ...P });
  const dec = createLtDecoder(P);
  const forged = enc.symbol(12345); forged[LT_HEADER + 3] ^= 0x55;
  await dec.add(forged);
  let out, seed = 0; do out = await dec.add(enc.symbol(seed++)); while (!['COMPLETE', 'CHECK_FAILED'].includes(out.status) && seed < 500);
  assert.equal(out.status, 'CHECK_FAILED');
  assert.equal((await dec.add(new Uint8Array(10))).status, 'MALFORMED');
});
