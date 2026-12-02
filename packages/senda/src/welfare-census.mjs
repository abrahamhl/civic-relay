// @ts-check
/**
 * SENDA · Censo «Estoy bien» sin servidor: ¿cuántas personas distintas de esta zona han dicho que están
 * bien, aunque nadie tenga red?
 *
 * Bloqueo real: tras una catástrofe, el 112 se satura con llamadas de «¿sabéis algo de…?» y nadie sabe
 * cuántos vecinos están a salvo. Contar sin servidor es difícil: el mismo «estoy bien» llega por diez
 * caminos y se contaría diez veces.
 *
 * Reinterpretación: cada móvil lleva un boceto HyperLogLog (Flajolet et al., 2007) de 256 registros
 * (256 B). Fusionar dos bocetos es tomar el máximo registro a registro: es idempotente, conmutativo y
 * asociativo, así que da igual por cuántos caminos llegue cada «estoy bien»: nunca cuenta doble.
 *
 * Garantías (tests/welfare-census.test.mjs):
 *  H1 merge(a, a) = a; merge(a, b) = merge(b, a); merge(merge(a, b), c) = merge(a, merge(b, c)).
 *  H2 Error típico ≈ 1,04/√m (m = 256 → ≈ 6,5 %); comprobado en 200 ensayos.
 *  H3 Privacidad: se inserta un seudónimo HMAC(clave de campaña, identificador), no el identificador.
 * Lo que NO hace: decir QUIÉN está bien (eso es el mensaje familiar), ni autenticar que cada «estoy
 * bien» es de una persona real (ver seniority-buffer.mjs para acotar inundaciones).
 */

export const P = 8;
export const M = 1 << P;

/** Hash de 32 bits (FNV-1a + mezcla final de murmur3) sobre bytes. Determinista y sin dependencias. */
export function hash32(bytes) {
  let h = 0x811c9dc5;
  for (const b of bytes) { h ^= b; h = Math.imul(h, 0x01000193); }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return h >>> 0;
}

export function emptySketch() { return new Uint8Array(M); }

/** Inserta un seudónimo (bytes). */
export function add(sketch, pseudonymBytes) {
  const h = hash32(pseudonymBytes);
  const idx = h >>> (32 - P);
  const w = (h << P) >>> 0;
  const rho = w === 0 ? 32 - P + 1 : Math.clz32(w) + 1;
  if (rho > sketch[idx]) sketch[idx] = rho;
  return sketch;
}

/** Fusión idempotente: máximo registro a registro. */
export function merge(a, b) {
  const out = new Uint8Array(M);
  for (let i = 0; i < M; i++) out[i] = Math.max(a[i], b[i]);
  return out;
}

/** Estimación con corrección de rango pequeño (conteo lineal). */
export function estimate(sketch) {
  const alpha = 0.7213 / (1 + 1.079 / M);
  let z = 0, zeros = 0;
  for (let i = 0; i < M; i++) { z += 2 ** -sketch[i]; if (sketch[i] === 0) zeros++; }
  const raw = (alpha * M * M) / z;
  const value = raw <= 2.5 * M && zeros > 0 ? M * Math.log(M / zeros) : raw;
  const se = 1.04 / Math.sqrt(M);
  return { estimate: Math.round(value), relStdError: +se.toFixed(4), ci95: [Math.round(value * (1 - 1.96 * se)), Math.round(value * (1 + 1.96 * se))], basis: 'PROBABILISTIC_SKETCH' };
}

/** Seudónimo: HMAC-SHA-256(clave de campaña, identificador del móvil), truncado a 16 B. */
export async function pseudonym(campaignKey, deviceIdBytes) {
  const mac = new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', campaignKey, deviceIdBytes));
  return mac.subarray(0, 16);
}
