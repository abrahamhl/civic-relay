// @ts-check
/**
 * SENDA · Fragmentos comprometidos con un árbol de Merkle firmado (para difusión y multiportador).
 *
 * Hueco que cierra: `erasure.mjs › createReassembler` (usado por `bearers.mjs`) acepta cualquier fragmento con
 * el id correcto; uno falso completa el grupo, entrega basura y bloquea los buenos. `foreign-path.mjs` lo
 * resuelve entre dos contactos con clave de pareja; aquí se resuelve SIN clave compartida, para mensajes que
 * cualquiera debe poder verificar (alertas, estados públicos, radioaficionado, donde cifrar está prohibido).
 *
 * Esquema:
 *  - El emisor trocea con Reed-Solomon k-de-n, calcula una hoja por fragmento y la raíz de Merkle, y firma un
 *    MANIFIESTO (id, k, n, longitud, raíz) con ECDSA P-256. El manifiesto ocupa 102 B y viaja aparte (o repetido).
 *  - Cada fragmento lleva su ruta de Merkle: ⌈log2 n⌉ nodos de 16 B.
 *  - El receptor guarda candidatos acotados por índice hasta tener un manifiesto firmado por una clave de su
 *    llavero; después solo acepta fragmentos cuya ruta lleva a la raíz firmada. Nunca cierra un grupo con un
 *    fragmento no verificado, y un fragmento falso no desplaza al bueno.
 *
 * Nodos truncados a 16 B (128 bits): una segunda preimagen cuesta ~2^128 evaluaciones de SHA-256; una colisión
 * genérica ~2^64, pero el árbol lo construye el firmante, así que una colisión solo le sirve a él mismo.
 * Separación de dominio hoja/nodo (0x00/0x01), como RFC 6962 §2.1, para impedir hacer pasar un nodo por hoja.
 */
import { encodeShards, decodeShards } from './erasure.mjs';

const subtle = globalThis.crypto.subtle;
export const NODE_BYTES = 16;
const MANIFEST_MAGIC = [0x4d, 0x31]; // "M1"
const SHARD_MAGIC = [0x43, 0x31]; // "C1"
export const MANIFEST_BYTES = 2 + 8 + 8 + 1 + 1 + 2 + NODE_BYTES + 64;
export const COMMITTED_SHARD_HEADER = 2 + 8 + 1 + 1 + 1 + 2 + 1;

const cat = (parts) => { const n = parts.reduce((s, p) => s + p.length, 0); const o = new Uint8Array(n); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; };
const H = async (parts) => new Uint8Array(await subtle.digest('SHA-256', cat(parts))).slice(0, NODE_BYTES);
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

export const leafHash = (id, index, data) => H([Uint8Array.of(0x00), id, Uint8Array.of(index), data]);
export const nodeHash = (l, r) => H([Uint8Array.of(0x01), l, r]);

/** Niveles del árbol. Con un número impar de nodos, el último sube sin combinar. */
export async function merkleLevels(leaves) {
  const levels = [leaves];
  while (levels[levels.length - 1].length > 1) {
    const cur = levels[levels.length - 1], next = [];
    for (let i = 0; i < cur.length; i += 2) next.push(i + 1 < cur.length ? await nodeHash(cur[i], cur[i + 1]) : cur[i]);
    levels.push(next);
  }
  return levels;
}
export function merkleProof(levels, index) {
  const proof = [];
  for (let l = 0, i = index; l < levels.length - 1; l++, i >>= 1) { const s = i ^ 1; if (s < levels[l].length) proof.push(levels[l][s]); }
  return proof;
}
export async function verifyMerkle(leaf, index, n, proof, root) {
  let h = leaf, i = index, size = n, p = 0;
  while (size > 1) {
    if ((i ^ 1) < size) { const s = proof[p++]; if (!s) return false; h = i & 1 ? await nodeHash(s, h) : await nodeHash(h, s); }
    i >>= 1; size = Math.ceil(size / 2);
  }
  return p === proof.length && hex(h) === hex(root);
}

export async function keyIdOf(publicJwk) {
  return new Uint8Array(await subtle.digest('SHA-256', new TextEncoder().encode(`senda-kid:${publicJwk.x}:${publicJwk.y}`))).slice(0, 8);
}

/**
 * @param {{bytes:Uint8Array, k:number, n:number, signer:{privateKey:CryptoKey, publicJwk:JsonWebKey}, id?:Uint8Array}} p
 */
export async function commitShards({ bytes, k, n, signer, id = globalThis.crypto.getRandomValues(new Uint8Array(8)) }) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > 0xffff) throw new RangeError('1..65535 bytes');
  if (!(Number.isInteger(k) && Number.isInteger(n) && k >= 1 && n >= k && n <= 255)) throw new RangeError('1 ≤ k ≤ n ≤ 255');
  const { shards } = encodeShards(bytes, k, n);
  const leaves = [];
  for (let i = 0; i < n; i++) leaves.push(await leafHash(id, i, shards[i]));
  const levels = await merkleLevels(leaves);
  const root = levels[levels.length - 1][0];
  const body = cat([Uint8Array.from(MANIFEST_MAGIC), await keyIdOf(signer.publicJwk), id, Uint8Array.of(k, n, bytes.length >> 8, bytes.length & 255), root]);
  const sig = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signer.privateKey, body));
  const manifest = cat([body, sig]);
  const frames = shards.map((data, i) => {
    const proof = merkleProof(levels, i);
    return cat([Uint8Array.from(SHARD_MAGIC), id, Uint8Array.of(k, n, i, bytes.length >> 8, bytes.length & 255, proof.length), ...proof, data]);
  });
  return { id, root, manifest, frames };
}

function parseShard(b) {
  if (!(b instanceof Uint8Array) || b.length < COMMITTED_SHARD_HEADER || b[0] !== SHARD_MAGIC[0] || b[1] !== SHARD_MAGIC[1]) return null;
  const depth = b[15], start = COMMITTED_SHARD_HEADER + depth * NODE_BYTES;
  if (b.length <= start || depth > 8) return null;
  const proof = [];
  for (let d = 0; d < depth; d++) proof.push(b.slice(COMMITTED_SHARD_HEADER + d * NODE_BYTES, COMMITTED_SHARD_HEADER + (d + 1) * NODE_BYTES));
  return { id: b.slice(2, 10), k: b[10], n: b[11], index: b[12], len: (b[13] << 8) | b[14], proof, data: b.slice(start) };
}

/**
 * Reensamblador verificado. `keyring`: Map(hex(kid) → JWK pública) de firmantes en los que se confía.
 * `maxCandidatesPerIndex` acota la memoria que un inundador puede ocupar antes de que llegue el manifiesto.
 */
export function createCommittedReassembler({ keyring, maxCandidatesPerIndex }) {
  if (!(keyring instanceof Map)) throw new TypeError('keyring: Map');
  if (!(Number.isInteger(maxCandidatesPerIndex) && maxCandidatesPerIndex >= 1)) throw new RangeError('maxCandidatesPerIndex obligatorio (≥1)');
  const groups = new Map();
  const counters = { forgedManifest: 0, unknownSigner: 0, badProof: 0, dropped: 0, accepted: 0 };
  const group = (idHex) => { let g = groups.get(idHex); if (!g) { g = { manifest: null, candidates: new Map(), good: new Map(), done: false, data: null, vias: new Set() }; groups.set(idHex, g); } return g; };

  async function tryComplete(g) {
    if (!g.manifest || g.done) return null;
    for (const [index, list] of g.candidates) {
      if (g.good.has(index)) { g.candidates.delete(index); continue; }
      for (const c of list) {
        if (c.k !== g.manifest.k || c.n !== g.manifest.n || c.len !== g.manifest.len || index >= g.manifest.n) { counters.badProof++; continue; }
        if (await verifyMerkle(await leafHash(g.manifest.id, index, c.data), index, g.manifest.n, c.proof, g.manifest.root)) { g.good.set(index, c.data); g.vias.add(c.via); counters.accepted++; break; }
        counters.badProof++;
      }
      g.candidates.delete(index);
    }
    if (g.good.size >= g.manifest.k) {
      g.done = true;
      g.data = decodeShards([...g.good].map(([index, data]) => ({ index, data })), { k: g.manifest.k, len: g.manifest.len });
      return { complete: true, data: g.data, signer: g.manifest.kidHex, via: [...g.vias] };
    }
    return null;
  }

  return {
    async addManifest(b) {
      if (!(b instanceof Uint8Array) || b.length !== MANIFEST_BYTES || b[0] !== MANIFEST_MAGIC[0] || b[1] !== MANIFEST_MAGIC[1]) { counters.forgedManifest++; return { accepted: false, reason: 'MALFORMED' }; }
      const kidHex = hex(b.slice(2, 10)), jwk = keyring.get(kidHex);
      if (!jwk) { counters.unknownSigner++; return { accepted: false, reason: 'UNKNOWN_SIGNER' }; }
      const key = await subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      const body = b.slice(0, MANIFEST_BYTES - 64);
      if (!(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b.slice(MANIFEST_BYTES - 64), body))) { counters.forgedManifest++; return { accepted: false, reason: 'BAD_SIGNATURE' }; }
      const id = b.slice(10, 18), g = group(hex(id));
      if (!g.manifest) g.manifest = { kidHex, id, k: b[18], n: b[19], len: (b[20] << 8) | b[21], root: b.slice(22, 22 + NODE_BYTES) };
      return { accepted: true, ...(await tryComplete(g)) };
    },
    async addShard(b, via = '?') {
      const s = parseShard(b); if (!s) return { accepted: false, reason: 'MALFORMED' };
      const g = group(hex(s.id));
      if (g.done) return { accepted: false, reason: 'ALREADY_COMPLETE' };
      if (g.good.has(s.index)) return { accepted: false, reason: 'DUPLICATE' };
      const list = g.candidates.get(s.index) ?? [];
      if (list.length >= maxCandidatesPerIndex) { counters.dropped++; return { accepted: false, reason: 'CANDIDATE_LIMIT' }; }
      list.push({ ...s, via }); g.candidates.set(s.index, list);
      const r = await tryComplete(g);
      return { accepted: true, pendingManifest: !g.manifest, ...(r ?? {}) };
    },
    counters: () => ({ ...counters }),
  };
}
