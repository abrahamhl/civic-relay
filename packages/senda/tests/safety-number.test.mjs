/** Número de seguridad: simétrico, estable y sensible a cualquier cambio de clave. Claves reales generadas en la prueba. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateIdentity } from '../src/envelope.mjs';
import { safetyNumber } from '../src/safety-number.mjs';

test('igual en los dos móviles, 60 dígitos, y cambia si un atacante sustituye una sola clave', async () => {
  const [a, b, mallory] = await Promise.all([generateIdentity(), generateIdentity(), generateIdentity()]);
  const ab = await safetyNumber(a.publicIdentity, b.publicIdentity, { iterations: 50 });
  const ba = await safetyNumber(b.publicIdentity, a.publicIdentity, { iterations: 50 });
  assert.equal(ab.text, ba.text, 'simétrico');
  assert.equal(ab.groups.length, 12); assert.ok(ab.groups.every((g) => /^\d{5}$/.test(g)));
  assert.equal((await safetyNumber(a.publicIdentity, b.publicIdentity, { iterations: 50 })).text, ab.text, 'estable');
  const swappedBox = { ...b.publicIdentity, boxPub: mallory.publicIdentity.boxPub };
  const swappedSign = { ...b.publicIdentity, signPub: mallory.publicIdentity.signPub };
  assert.notEqual((await safetyNumber(a.publicIdentity, swappedBox, { iterations: 50 })).text, ab.text);
  assert.notEqual((await safetyNumber(a.publicIdentity, swappedSign, { iterations: 50 })).text, ab.text);
  await assert.rejects(() => safetyNumber(a.publicIdentity, {}), TypeError);
});

test('con las iteraciones reales (5200) se calcula en un tiempo usable', async () => {
  const [a, b] = await Promise.all([generateIdentity(), generateIdentity()]);
  const t = performance.now(); await safetyNumber(a.publicIdentity, b.publicIdentity); const ms = performance.now() - t;
  assert.ok(ms < 3000, `tardó ${ms.toFixed(0)} ms`);
  console.log(`# número de seguridad con 5200 iteraciones: ${ms.toFixed(0)} ms (este equipo; medido)`);
});
