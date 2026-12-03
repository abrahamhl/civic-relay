import test from 'node:test';
import assert from 'node:assert/strict';
import { gfMul } from '../src/erasure.mjs';
import { shamirSplit, shamirCombine, splitMessage, combineMessage, SPLIT_HEADER } from '../src/secret-split.mjs';

const msg = new TextEncoder().encode('Primer contacto: soy Ana, estoy en el albergue norte, este es mi código de contacto SENDA.');

test('Shamir: cualquier k de n reconstruyen (todas las combinaciones de 3 de 7)', () => {
  const secret = Uint8Array.from({ length: 32 }, (_, i) => i * 9 + 1);
  const sh = shamirSplit(secret, 3, 7);
  for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++) for (let c = b + 1; c < 7; c++) assert.deepEqual(shamirCombine([sh[a], sh[b], sh[c]]), secret);
});

test('secreto perfecto, exhaustivo para k = 2: una sola parte es compatible con los 256 secretos, cada uno con un único polinomio', () => {
  for (const x of [1, 2, 77, 255]) for (const y of [0, 1, 200]) {
    const count = new Uint16Array(256);
    for (let s = 0; s < 256; s++) for (let a1 = 0; a1 < 256; a1++) if ((s ^ gfMul(a1, x)) === y) count[s]++;
    assert.ok(count.every((c) => c === 1), `x=${x} y=${y}`);
  }
});

test('con k−1 partes la clave no se recupera: Lagrange con k−1 partes da otro valor', () => {
  const secret = Uint8Array.from({ length: 32 }, (_, i) => 255 - i);
  const sh = shamirSplit(secret, 4, 6);
  assert.notDeepEqual(shamirCombine(sh.slice(0, 3)), secret);
});

test('SSMS: tamaño ≈ n/k·|m| + cabecera; cualquier k partes por cualquier canal reconstruyen', async () => {
  const parts = await splitMessage(msg, { k: 3, n: 5 });
  const total = parts.reduce((s, p) => s + p.length, 0);
  const ctLen = msg.length + 16;
  assert.ok(total <= 5 * (SPLIT_HEADER + Math.ceil(ctLen / 3)));
  assert.ok(total < 5 * msg.length + 5 * SPLIT_HEADER, 'más corto que Shamir puro');
  for (const subset of [[0, 1, 2], [4, 2, 0], [1, 3, 4], [3, 4, 0, 1]]) {
    const r = await combineMessage(subset.map((i) => parts[i]), { maxAttempts: 10 });
    assert.equal(r.status, 'OK'); assert.deepEqual(r.data, msg);
  }
  assert.equal((await combineMessage(parts.slice(0, 2), { maxAttempts: 10 })).status, 'NEED_MORE');
});

test('partes falsas: nunca producen mensaje; con k buenas entre ellas, la reconstrucción robusta lo encuentra', async () => {
  const parts = await splitMessage(msg, { k: 3, n: 6 });
  const bad1 = Uint8Array.from(parts[1]); bad1[30] ^= 1; // parte de clave alterada
  const bad2 = Uint8Array.from(parts[4]); bad2[bad2.length - 1] ^= 1; // fragmento de cifrado alterado
  const r = await combineMessage([parts[0], bad1, parts[2], parts[3], bad2], { maxAttempts: 20 });
  assert.equal(r.status, 'OK'); assert.deepEqual(r.data, msg);
  assert.ok(!r.usedX.includes(2) && !r.usedX.includes(5));
  const r2 = await combineMessage([parts[0], bad1, bad2], { maxAttempts: 20 });
  assert.equal(r2.status, 'NO_VALID_SUBSET');
  assert.equal((await combineMessage([parts[0], bad1, parts[2], parts[3], bad2], { maxAttempts: 1 })).status, 'ATTEMPTS_EXHAUSTED');
  await assert.rejects(combineMessage(parts, {}), /obligatorio/);
});

test('cada parte por separado no contiene el texto ni la clave en claro', async () => {
  const parts = await splitMessage(msg, { k: 2, n: 3 });
  const needle = Buffer.from('albergue');
  for (const p of parts) assert.equal(Buffer.from(p).indexOf(needle), -1);
});
