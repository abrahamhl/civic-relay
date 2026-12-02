// @ts-check
/**
 * SENDA · Detector de campañas coordinadas en reportes ciudadanos (desinformación en una emergencia).
 *
 * Técnicas conocidas combinadas: MinHash (Broder, 1997) para estimar la similitud de Jaccard entre textos
 * con firmas de 64 valores, LSH por bandas para no comparar todos con todos, verificación con la
 * similitud exacta y una regla de sincronía: un grupo de textos casi iguales, enviados por al menos K
 * claves distintas dentro de una ventana W, es una POSIBLE campaña coordinada.
 *
 * La salida es una bandera para revisión humana, nunca un bloqueo automático: un aviso real también se
 * reenvía mucho y con textos parecidos. Umbral de similitud, K y W los decide el comité (`committeeReview`).
 */
const SHINGLE = 5, PERM = 64, BANDS = 16, ROWS = PERM / BANDS;

function shingles(text) {
  const t = String(text).toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/\s+/g, ' ').trim();
  const s = new Set();
  for (let i = 0; i + SHINGLE <= t.length; i++) s.add(t.slice(i, i + SHINGLE));
  if (!s.size && t) s.add(t);
  return s;
}
function h32(str, seed) {
  let h = 0x811c9dc5 ^ seed;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return h >>> 0;
}
export function minhash(text) {
  const sh = [...shingles(text)], sig = new Uint32Array(PERM).fill(0xffffffff);
  for (const s of sh) for (let k = 0; k < PERM; k++) { const v = h32(s, k * 0x9e3779b1); if (v < sig[k]) sig[k] = v; }
  return sig;
}
export function jaccard(a, b) {
  const A = shingles(a), B = shingles(b);
  let inter = 0; for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter || 1);
}

/**
 * @param {{id:string, key:string, text:string, tMs:number}[]} reports
 * @param {{similarity:number, minKeys:number, windowMs:number}} p
 */
export function detectCoordination(reports, { similarity, minKeys, windowMs }) {
  if (!(similarity > 0 && similarity <= 1)) throw new RangeError('similarity (decide el comité) requerido');
  if (!(Number.isInteger(minKeys) && minKeys >= 2)) throw new RangeError('minKeys ≥ 2 requerido');
  if (!(windowMs > 0)) throw new RangeError('windowMs requerido');
  const sigs = reports.map((r) => minhash(r.text));
  const buckets = new Map(), candidates = new Set();
  sigs.forEach((sig, i) => {
    for (let b = 0; b < BANDS; b++) {
      const key = `${b}:${Array.from(sig.subarray(b * ROWS, (b + 1) * ROWS)).join(',')}`;
      const list = buckets.get(key) ?? [];
      for (const j of list) candidates.add(j < i ? `${j}|${i}` : `${i}|${j}`);
      list.push(i); buckets.set(key, list);
    }
  });
  // unión-búsqueda con verificación exacta
  const parent = reports.map((_, i) => i), find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const verifiedPairs = [];
  for (const c of candidates) {
    const [i, j] = c.split('|').map(Number);
    if (jaccard(reports[i].text, reports[j].text) >= similarity) { parent[find(i)] = find(j); verifiedPairs.push([i, j]); }
  }
  const groups = new Map();
  reports.forEach((_, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); });
  const flagged = [];
  for (const idx of groups.values()) {
    if (idx.length < minKeys) continue;
    const ts = idx.map((i) => reports[i].tMs).sort((a, b) => a - b);
    // ventana deslizante: máximo de claves distintas dentro de W
    let best = 0;
    for (let a = 0, b = 0; b < ts.length; b++) {
      while (ts[b] - ts[a] > windowMs) a++;
      const keys = new Set(idx.filter((i) => reports[i].tMs >= ts[a] && reports[i].tMs <= ts[b]).map((i) => reports[i].key));
      best = Math.max(best, keys.size);
    }
    if (best >= minKeys) flagged.push({ reportIds: idx.map((i) => reports[i].id), distinctKeysInWindow: best, status: 'POSSIBLE_COORDINATION_REVIEW' });
  }
  return { flagged, verifiedPairs: verifiedPairs.length, candidatePairs: candidates.size, committeeReview: ['Umbral de similitud', 'Mínimo de claves distintas y ventana', 'Qué hacer con un grupo marcado (nunca borrado automático)'] };
}
