// @ts-check
/**
 * SENDA · Código fuente sin tasa (LT, Luby 2002) con decodificación de máxima verosimilitud sobre GF(2).
 *
 * Qué amplía: Reed-Solomon de `erasure.mjs` está limitado a n ≤ 255 fragmentos y hay que fijar n antes de
 * enviar. Con LT el emisor genera símbolos sin fin (semilla de 32 bits: 4 294 967 296 símbolos distintos por
 * mensaje) y el receptor reconstruye con CUALESQUIERA ≈K(1+ε) de ellos, vengan del canal que vengan y en el
 * orden que sea. Sirve para difundir por muchos canales a la vez sin coordinar índices, para reenviar símbolos
 * nuevos en lugar de repetir los perdidos y para K de hasta 65 535 bloques.
 *
 * Grados: distribución soliton robusta (Luby, «LT Codes», FOCS 2002, def. 11). Sus constantes c y δ son
 * parámetros de diseño, no datos medidos: no tienen valor por defecto y quien codifica los declara.
 * Decodificación: eliminación gaussiana incremental sobre GF(2) (decodificador óptimo: reconstruye en cuanto
 * los símbolos recibidos tienen rango K). Sin pelado (peeling): más lento, nunca peor.
 *
 * Los símbolos NO van autenticados aquí: para canales hostiles se sellan uno a uno con `foreign-path.mjs`
 * (pareja) o se cubren con una firma; un símbolo falso solo puede hacer fallar la comprobación final
 * (`check`: SHA-256 del mensaje, 8 B), nunca producir un mensaje aceptado.
 */

const MAGIC = [0x4c, 0x31]; // "L1"
export const LT_HEADER = 2 + 8 + 2 + 2 + 4 + 8 + 4; // magic, id, K, B, len, check, seed

/** PRNG determinista (mulberry32): emisor y receptor regeneran el mismo grado y vecinos desde la semilla. */
function prng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** CDF de la soliton robusta μ(d), d = 1..K. */
export function robustSolitonCdf(K, c, delta) {
  if (!(Number.isInteger(K) && K >= 1)) throw new RangeError('K ≥ 1');
  if (!(c > 0 && delta > 0 && delta < 1)) throw new RangeError('c > 0 y 0 < δ < 1 son obligatorios (parámetros de diseño)');
  const R = c * Math.log(K / delta) * Math.sqrt(K);
  const spike = Math.max(1, Math.min(K, Math.floor(K / R)));
  const mu = new Float64Array(K + 1);
  for (let d = 1; d <= K; d++) {
    const rho = d === 1 ? 1 / K : 1 / (d * (d - 1));
    let tau = 0;
    if (d < spike) tau = R / (d * K); else if (d === spike) tau = (R * Math.log(R / delta)) / K;
    mu[d] = rho + Math.max(0, tau);
  }
  const Z = mu.reduce((s, v) => s + v, 0);
  const cdf = new Float64Array(K + 1);
  for (let d = 1; d <= K; d++) cdf[d] = cdf[d - 1] + mu[d] / Z;
  cdf[K] = 1;
  return cdf;
}

/** Vecinos (índices de bloque fuente) del símbolo con esta semilla. */
export function neighbours(seed, K, cdf) {
  const r = prng(seed);
  const u = r(); let d = 1; while (d < K && cdf[d] < u) d++;
  const set = new Set();
  while (set.size < d) set.add(Math.floor(r() * K));
  return [...set];
}

async function check8(bytes) { return new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes)).slice(0, 8); }

/**
 * @param {Uint8Array} message
 * @param {{blockSize:number, c:number, delta:number, id?:Uint8Array}} opts
 */
export async function createLtEncoder(message, { blockSize, c, delta, id = globalThis.crypto.getRandomValues(new Uint8Array(8)) }) {
  if (!(message instanceof Uint8Array) || !message.length || message.length > 0xffffffff) throw new RangeError('mensaje vacío');
  if (!(Number.isInteger(blockSize) && blockSize >= 1 && blockSize <= 0xffff)) throw new RangeError('blockSize 1..65535');
  const K = Math.ceil(message.length / blockSize);
  if (K > 0xffff) throw new RangeError('K ≤ 65535: aumenta blockSize');
  const cdf = robustSolitonCdf(K, c, delta);
  const blocks = Array.from({ length: K }, (_, i) => { const b = new Uint8Array(blockSize); b.set(message.subarray(i * blockSize, (i + 1) * blockSize)); return b; });
  const check = await check8(message);
  const header = (seed) => { const h = new Uint8Array(LT_HEADER); const dv = new DataView(h.buffer); h.set(MAGIC); h.set(id, 2); dv.setUint16(10, K); dv.setUint16(12, blockSize); dv.setUint32(14, message.length); h.set(check, 18); dv.setUint32(26, seed >>> 0); return h; };
  return {
    K, id, params: { c, delta },
    /** Símbolo con la semilla dada (cualquier entero de 32 bits). */
    symbol(seed) {
      const out = new Uint8Array(LT_HEADER + blockSize); out.set(header(seed));
      for (const j of neighbours(seed >>> 0, K, cdf)) { const b = blocks[j]; for (let x = 0; x < blockSize; x++) out[LT_HEADER + x] ^= b[x]; }
      return out;
    },
  };
}

/**
 * Decodificador. Los parámetros de la distribución (c, δ) se acuerdan fuera de banda o van en el perfil
 * del canal; deben coincidir con los del emisor.
 */
export function createLtDecoder({ c, delta }) {
  const groups = new Map();
  return {
    /** @returns {Promise<{status:string, rank?:number, K?:number, data?:Uint8Array}>} */
    async add(sym) {
      if (!(sym instanceof Uint8Array) || sym.length <= LT_HEADER || sym[0] !== MAGIC[0] || sym[1] !== MAGIC[1]) return { status: 'MALFORMED' };
      const dv = new DataView(sym.buffer, sym.byteOffset, sym.byteLength);
      const idHex = [...sym.subarray(2, 10)].map((x) => x.toString(16).padStart(2, '0')).join('');
      const K = dv.getUint16(10), B = dv.getUint16(12), len = dv.getUint32(14), seed = dv.getUint32(26);
      if (sym.length !== LT_HEADER + B || K < 1 || len > K * B || len <= (K - 1) * B) return { status: 'MALFORMED' };
      let g = groups.get(idHex);
      if (!g) {
        g = { K, B, len, check: sym.slice(18, 26), cdf: robustSolitonCdf(K, c, delta), words: Math.ceil(K / 32), pivots: new Array(K).fill(null), rank: 0, done: false, data: null, seen: new Set(), failed: false };
        groups.set(idHex, g);
      }
      if (g.K !== K || g.B !== B || g.len !== len || [...g.check].join() !== [...sym.subarray(18, 26)].join()) return { status: 'INCONSISTENT' };
      if (g.done) return { status: 'COMPLETE', data: g.data, rank: g.K, K };
      if (g.seen.has(seed)) return { status: 'DUPLICATE', rank: g.rank, K };
      g.seen.add(seed);
      const row = new Uint32Array(g.words);
      for (const j of neighbours(seed, K, g.cdf)) row[j >>> 5] ^= 1 << (j & 31);
      const data = sym.slice(LT_HEADER);
      // Reducción contra los pivotes existentes (forma escalonada por el bit más bajo).
      for (;;) {
        let low = -1;
        for (let w = 0; w < g.words; w++) if (row[w]) { low = w * 32 + (31 - Math.clz32(row[w] & -row[w])); break; }
        if (low < 0) return { status: 'REDUNDANT', rank: g.rank, K };
        const p = g.pivots[low];
        if (!p) { g.pivots[low] = { row, data }; g.rank++; break; }
        for (let w = 0; w < g.words; w++) row[w] ^= p.row[w];
        for (let x = 0; x < g.B; x++) data[x] ^= p.data[x];
      }
      if (g.rank < K) return { status: 'NEED_MORE', rank: g.rank, K };
      // Sustitución hacia atrás: de la última columna a la primera.
      for (let col = K - 1; col >= 0; col--) {
        const p = g.pivots[col];
        for (let j = col + 1; j < K; j++) if (p.row[j >>> 5] & (1 << (j & 31))) { const q = g.pivots[j].data; for (let x = 0; x < g.B; x++) p.data[x] ^= q[x]; }
      }
      const out = new Uint8Array(K * B);
      for (let i = 0; i < K; i++) out.set(g.pivots[i].data, i * B);
      const msg = out.slice(0, len);
      const ok = [...(await check8(msg))].join() === [...g.check].join();
      if (!ok) { g.failed = true; return { status: 'CHECK_FAILED', rank: g.rank, K }; }
      g.done = true; g.data = msg;
      return { status: 'COMPLETE', data: msg, rank: K, K };
    },
  };
}
