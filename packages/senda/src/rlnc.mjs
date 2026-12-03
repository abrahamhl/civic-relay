// @ts-check
/**
 * SENDA · Codificación de red lineal aleatoria (RLNC) sobre GF(2^8) con MAC homomórfico multi-etiqueta.
 *
 * Qué amplía: hasta ahora un relevo SENDA solo reenvía fragmentos tal cual (spray-and-wait en bundle.mjs).
 * Con RLNC cada relevo MEZCLA lo que lleva —combinaciones lineales aleatorias— sin descifrar nada. Teoría:
 * con codificación de red se alcanza la capacidad de multidifusión (mín. corte a cada destino), cosa que el
 * reenvío no consigue en general (Ahlswede, Cai, Li, Yeung, «Network Information Flow», IEEE Trans. IT 2000;
 * códigos aleatorios: Ho et al., IEEE Trans. IT 2006). La prueba de la «mariposa» lo muestra con 2 paquetes.
 *
 * Problema clásico: la contaminación. Un relevo hostil inyecta un vector basura, se mezcla con todo y el
 * destino no puede decodificar. Defensa: MAC homomórfico (Agrawal y Boneh, «Homomorphic MACs: MAC-based
 * integrity for network coding», ACNS 2009 — texto no releído en esta sesión; aquí se implementa la idea y se
 * prueba su propiedad). Para el vector aumentado u = (c ‖ y) ∈ GF(2^8)^(k+m):
 *       t_l(u) = ⟨K_l, u⟩ + Σ_i c_i · R_l(gen, i)        l = 1..L
 * es lineal en u, así que la etiqueta de una mezcla es la mezcla de las etiquetas: los relevos combinan
 * etiquetas sin conocer la clave. El destino (que tiene la clave de pareja) verifica CADA paquete antes de
 * usarlo. Un vector fuera del subespacio pasa una etiqueta con probabilidad 1/256; con L etiquetas
 * independientes, 256^−L (L = 8 → 2^−64). L no tiene valor por defecto: es una decisión de seguridad declarada.
 *
 * Nota de diseño: como K_l y R_l se derivan de nuevo para cada generación, el término R se funde con la parte
 * de coeficientes de K (c_i·K_i ⊕ c_i·R_i = c_i·(K_i ⊕ R_i)); la seguridad descansa en que la clave lineal es
 * secreta y FRESCA por generación. Un mismo identificador de generación no debe reutilizarse con la misma
 * clave de pareja para mensajes distintos: el atacante vería más de k vectores etiquetados y podría falsificar.
 *
 * Límite que no depende de nosotros: verifica solo quien tiene la clave (el destino). Los relevos no pueden
 * filtrar basura; si se quiere filtrado en ruta hace falta firma homomórfica (otro coste), pendiente.
 */
import { gfMul, gfInv } from './erasure.mjs';

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();

/** Flujo pseudoaleatorio HMAC-SHA-256 en modo contador (PRF) para derivar claves por generación. */
async function prfStream(rawKey, label, nBytes) {
  const key = await subtle.importKey('raw', rawKey, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const out = new Uint8Array(nBytes);
  for (let ctr = 0, off = 0; off < nBytes; ctr++, off += 32) {
    const block = new Uint8Array(await subtle.sign('HMAC', key, enc.encode(`${label}|${ctr}`)));
    out.set(block.subarray(0, Math.min(32, nBytes - off)), off);
  }
  return out;
}

/**
 * Claves de la generación `gen`: K_l (k+m bytes) y R_l(i) (k bytes) para l = 1..L.
 * @param {Uint8Array} rawKey 32 B de la pareja  @param {string} gen  @param {{k:number, m:number, L:number}} dims
 */
export async function deriveHomMacKeys(rawKey, gen, { k, m, L }) {
  if (!(Number.isInteger(L) && L >= 1 && L <= 32)) throw new RangeError('L (número de etiquetas) obligatorio, 1..32');
  const s = await prfStream(rawKey, `senda-rlnc-hommac|${gen}|${k}|${m}|${L}`, L * (k + m + k));
  const Kv = [], R = [];
  for (let l = 0; l < L; l++) { const o = l * (2 * k + m); Kv.push(s.slice(o, o + k + m)); R.push(s.slice(o + k + m, o + 2 * k + m)); }
  return { k, m, L, Kv, R };
}

function tagOf(keys, coeffs, payload) {
  const t = new Uint8Array(keys.L);
  for (let l = 0; l < keys.L; l++) {
    let acc = 0; const K = keys.Kv[l], R = keys.R[l];
    for (let i = 0; i < keys.k; i++) acc ^= gfMul(K[i], coeffs[i]) ^ gfMul(coeffs[i], R[i]);
    for (let j = 0; j < keys.m; j++) acc ^= gfMul(K[keys.k + j], payload[j]);
    t[l] = acc;
  }
  return t;
}

/** Emisor: k paquetes fuente de m bytes, cada uno con su vector unitario y su etiqueta. */
export function sourcePackets(keys, blocks) {
  if (blocks.length !== keys.k || blocks.some((b) => b.length !== keys.m)) throw new RangeError('k bloques de m bytes');
  return blocks.map((b, i) => { const c = new Uint8Array(keys.k); c[i] = 1; return { coeffs: c, payload: Uint8Array.from(b), tag: tagOf(keys, c, b) }; });
}

/** Relevo: combinación lineal aleatoria de lo que tiene (no necesita clave ni descifrar). */
export function recombine(packets, rand = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n))) {
  if (!packets.length) throw new RangeError('sin paquetes');
  const k = packets[0].coeffs.length, m = packets[0].payload.length, L = packets[0].tag.length;
  const a = rand(packets.length);
  const out = { coeffs: new Uint8Array(k), payload: new Uint8Array(m), tag: new Uint8Array(L) };
  packets.forEach((p, idx) => {
    const x = a[idx]; if (!x) return;
    for (let i = 0; i < k; i++) out.coeffs[i] ^= gfMul(x, p.coeffs[i]);
    for (let j = 0; j < m; j++) out.payload[j] ^= gfMul(x, p.payload[j]);
    for (let l = 0; l < L; l++) out.tag[l] ^= gfMul(x, p.tag[l]);
  });
  return out;
}

export const verifyPacket = (keys, p) => {
  if (p?.coeffs?.length !== keys.k || p?.payload?.length !== keys.m || p?.tag?.length !== keys.L) return false;
  const t = tagOf(keys, p.coeffs, p.payload);
  let d = 0; for (let l = 0; l < keys.L; l++) d |= t[l] ^ p.tag[l];
  return d === 0;
};

/** Destino: verifica cada paquete, elimina gaussianamente sobre GF(2^8) y devuelve los k bloques al tener rango k. */
export function createRlncDecoder(keys) {
  const rows = []; // forma escalonada reducida: [{pivot, coeffs, payload}]
  const counters = { rejected: 0, redundant: 0, innovative: 0 };
  return {
    add(p) {
      if (!verifyPacket(keys, p)) { counters.rejected++; return { status: 'REJECTED', rank: rows.length }; }
      const c = Uint8Array.from(p.coeffs), y = Uint8Array.from(p.payload);
      for (const r of rows) { const f = c[r.pivot]; if (!f) continue; for (let i = 0; i < keys.k; i++) c[i] ^= gfMul(f, r.coeffs[i]); for (let j = 0; j < keys.m; j++) y[j] ^= gfMul(f, r.payload[j]); }
      const pivot = c.findIndex((v) => v !== 0);
      if (pivot < 0) { counters.redundant++; return { status: 'REDUNDANT', rank: rows.length }; }
      const inv = gfInv(c[pivot]);
      for (let i = 0; i < keys.k; i++) c[i] = gfMul(c[i], inv);
      for (let j = 0; j < keys.m; j++) y[j] = gfMul(y[j], inv);
      for (const r of rows) { const f = r.coeffs[pivot]; if (!f) continue; for (let i = 0; i < keys.k; i++) r.coeffs[i] ^= gfMul(f, c[i]); for (let j = 0; j < keys.m; j++) r.payload[j] ^= gfMul(f, y[j]); }
      rows.push({ pivot, coeffs: c, payload: y }); counters.innovative++;
      if (rows.length < keys.k) return { status: 'NEED_MORE', rank: rows.length };
      const blocks = new Array(keys.k); for (const r of rows) blocks[r.pivot] = r.payload;
      return { status: 'COMPLETE', rank: keys.k, blocks };
    },
    counters: () => ({ ...counters }),
  };
}
