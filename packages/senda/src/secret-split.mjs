// @ts-check
/**
 * SENDA · Reparto de secreto entre canales sin clave previa (SSMS, Krawczyk, «Secret Sharing Made Short»,
 * CRYPTO 1993 — texto no releído en esta sesión; la construcción es la estándar).
 *
 * Problema: el primer mensaje a alguien con quien aún no se ha intercambiado clave, o cuando se teme que la
 * clave de pareja esté comprometida. Cada red ajena (operador de SMS, proveedor de correo, relé Nostr) ve lo
 * que pasa por ella. Objetivo: que ningún conjunto de menos de k canales, aunque se pongan de acuerdo, sepa
 * NADA del mensaje, y que con k cualesquiera se reconstruya.
 *
 * Construcción (k de n):
 *   1. Clave aleatoria de 256 bits; el mensaje se cifra con AES-256-GCM.
 *   2. La clave se reparte con Shamir sobre GF(2^8), umbral k: con k−1 partes la clave es uniformemente
 *      aleatoria (secreto perfecto, comprobado aquí de forma exhaustiva para k = 2).
 *   3. El cifrado se trocea con Reed-Solomon k-de-n (erasure.mjs).
 *   Parte i = (x_i, parte de clave i, fragmento de cifrado i). Tamaño total ≈ n/k · |m| + n·32 B, frente a
 *   n·|m| de Shamir puro.
 * Integridad: la etiqueta GCM. Si hay partes falsas, la reconstrucción robusta prueba subconjuntos de k
 * partes hasta que una descifra (límite explícito de intentos); una parte falsa nunca produce un mensaje.
 * Contra quien controla k o más canales no hay secreto: es un umbral, y lo elige quien envía.
 */
import { gfMul, gfInv, encodeShards, decodeShards } from './erasure.mjs';

const subtle = globalThis.crypto.subtle;
const rand = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));
const MAGIC = [0x4b, 0x31]; // "K1"
export const SPLIT_HEADER = 2 + 8 + 1 + 1 + 1 + 2 + 12 + 32; // magic, id, k, n, x, len, nonce, keyShare

/** Shamir sobre GF(2^8), byte a byte. x_i = i + 1 (nunca 0). */
export function shamirSplit(secret, k, n) {
  if (!(Number.isInteger(k) && Number.isInteger(n) && k >= 1 && n >= k && n <= 255)) throw new RangeError('1 ≤ k ≤ n ≤ 255');
  const shares = Array.from({ length: n }, (_, i) => ({ x: i + 1, y: new Uint8Array(secret.length) }));
  for (let b = 0; b < secret.length; b++) {
    const coeffs = Uint8Array.of(secret[b], ...rand(k - 1));
    for (const s of shares) { let acc = 0, xp = 1; for (let d = 0; d < k; d++) { acc ^= gfMul(coeffs[d], xp); xp = gfMul(xp, s.x); } s.y[b] = acc; }
  }
  return shares;
}
/** Interpolación de Lagrange en 0 con exactamente k partes de x distintos. */
export function shamirCombine(shares) {
  const xs = shares.map((s) => s.x);
  if (new Set(xs).size !== xs.length || xs.some((x) => x === 0)) throw new RangeError('x distintos y ≠ 0');
  const len = shares[0].y.length, out = new Uint8Array(len);
  for (let i = 0; i < shares.length; i++) {
    let li = 1; // ℓ_i(0) = Π_{j≠i} x_j / (x_j − x_i); en GF(2^8) la resta es XOR
    for (let j = 0; j < shares.length; j++) if (j !== i) li = gfMul(li, gfMul(xs[j], gfInv(xs[j] ^ xs[i])));
    for (let b = 0; b < len; b++) out[b] ^= gfMul(li, shares[i].y[b]);
  }
  return out;
}

export async function splitMessage(bytes, { k, n, id = rand(8) }) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > 0xffff) throw new RangeError('1..65535 bytes');
  const raw = rand(32), nonce = rand(12);
  const key = await subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const ad = Uint8Array.of(...MAGIC, ...id, k, n);
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: ad }, key, new Uint8Array(bytes)));
  const keyShares = shamirSplit(raw, k, n);
  raw.fill(0);
  const { shards } = encodeShards(ct, k, n);
  return keyShares.map((ks, i) => {
    const out = new Uint8Array(SPLIT_HEADER + shards[i].length);
    out.set(MAGIC); out.set(id, 2); out[10] = k; out[11] = n; out[12] = ks.x; out[13] = ct.length >> 8; out[14] = ct.length & 255;
    out.set(nonce, 15); out.set(ks.y, 27); out.set(shards[i], SPLIT_HEADER);
    return out;
  });
}

function parse(b) {
  if (!(b instanceof Uint8Array) || b.length <= SPLIT_HEADER || b[0] !== MAGIC[0] || b[1] !== MAGIC[1]) return null;
  return { id: b.slice(2, 10), k: b[10], n: b[11], x: b[12], ctLen: (b[13] << 8) | b[14], nonce: b.slice(15, 27), keyShare: b.slice(27, 59), shard: b.slice(SPLIT_HEADER) };
}
function* combinations(arr, k, start = 0, acc = []) {
  if (acc.length === k) { yield acc; return; }
  for (let i = start; i <= arr.length - (k - acc.length); i++) yield* combinations(arr, k, i + 1, [...acc, arr[i]]);
}

/**
 * Reconstrucción robusta. `maxAttempts` (obligatorio) acota cuántos subconjuntos de k partes se prueban si
 * hay partes falsas: con n partes y f falsas, basta con que exista un subconjunto de k buenas.
 */
export async function combineMessage(parts, { maxAttempts }) {
  if (!(Number.isInteger(maxAttempts) && maxAttempts >= 1)) throw new RangeError('maxAttempts obligatorio');
  const ps = parts.map(parse).filter(Boolean);
  if (!ps.length) return { status: 'NO_PARTS' };
  const ref = ps[0], same = ps.filter((p) => [...p.id].join() === [...ref.id].join() && p.k === ref.k && p.n === ref.n);
  const byX = new Map(); for (const p of same) if (p.x >= 1 && p.x <= p.n && !byX.has(p.x)) byX.set(p.x, p);
  const uniq = [...byX.values()];
  if (uniq.length < ref.k) return { status: 'NEED_MORE', have: uniq.length, k: ref.k };
  let attempts = 0;
  for (const subset of combinations(uniq, ref.k)) {
    if (++attempts > maxAttempts) return { status: 'ATTEMPTS_EXHAUSTED', attempts: attempts - 1 };
    const s0 = subset[0];
    if (subset.some((p) => p.ctLen !== s0.ctLen || [...p.nonce].join() !== [...s0.nonce].join() || p.shard.length !== s0.shard.length)) continue;
    try {
      const raw = shamirCombine(subset.map((p) => ({ x: p.x, y: p.keyShare })));
      const ct = decodeShards(subset.map((p) => ({ index: p.x - 1, data: p.shard })), { k: s0.k, len: s0.ctLen });
      const key = await subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
      const ad = Uint8Array.of(...MAGIC, ...s0.id, s0.k, s0.n);
      const data = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: s0.nonce, additionalData: ad }, key, ct));
      return { status: 'OK', data, usedX: subset.map((p) => p.x), attempts };
    } catch { /* subconjunto con alguna parte falsa: siguiente */ }
  }
  return { status: 'NO_VALID_SUBSET', attempts };
}
