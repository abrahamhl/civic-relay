// @ts-check
/**
 * SENDA · Reconciliación de conjuntos por diferencia: sincronizar dos superficies o dos móviles enviando
 * bytes proporcionales a LO QUE LES FALTA, no a todo lo que tienen.
 *
 * Problema: hoy dos móviles que se cruzan intercambian el resumen de todo lo que llevan (8 B por mensaje).
 * Con 2000 mensajes son 16 KB por contacto: inviable por sonido o LoRa, lento por Bluetooth. Casi siempre
 * comparten casi todo y solo difieren en unos pocos.
 *
 * Técnica conocida: tabla de Bloom invertible (IBLT, Eppstein, Goodrich, Uyeda y Varghese, SIGCOMM 2011;
 * la misma idea que Erlay/minisketch en Bitcoin). Cada móvil resume su conjunto en c celdas de 14 B
 * (contador 2 B + XOR de claves 8 B + XOR de comprobaciones 4 B). Restando la tabla del otro y «pelando»
 * las celdas puras se obtiene la diferencia simétrica exacta. Si c es pequeña para d diferencias, la
 * decodificación falla y se detecta: se reintenta con el doble de celdas (nunca se da por sincronizado
 * sin haber decodificado todo).
 *
 * Garantías (tests/goal-systems.test.mjs): diferencia exacta cuando decodifica; fallo DETECTADO, nunca
 * silencioso; bytes medidos frente al resumen completo.
 */
const K = 3;          // funciones hash por clave (particiones)
export const CELL_BYTES = 14;

/** Mezcla de 32 bits (murmur3 fmix) con semilla. */
function mix(x, seed) {
  let h = (x ^ seed) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return h >>> 0;
}
/** Una clave es un id de 8 B en hexadecimal (16 caracteres) → [hi, lo]. */
function parts(hex) {
  if (!/^[0-9a-f]{16}$/.test(hex)) throw new TypeError('id de 8 B en hexadecimal (16 caracteres)');
  return [parseInt(hex.slice(0, 8), 16) >>> 0, parseInt(hex.slice(8), 16) >>> 0];
}
const toHex = (hi, lo) => hi.toString(16).padStart(8, '0') + lo.toString(16).padStart(8, '0');
const check = (hi, lo) => mix(mix(hi, 0x9e3779b9) ^ lo, 0x7f4a7c15);

export function createIblt(cells) {
  if (!Number.isInteger(cells) || cells < K) throw new RangeError(`cells ≥ ${K}`);
  const c = Math.ceil(cells / K) * K, part = c / K;
  const count = new Int16Array(c), hi = new Uint32Array(c), lo = new Uint32Array(c), chk = new Uint32Array(c);
  const idx = (h, l, i) => i * part + (mix(h ^ Math.imul(l, 0x27d4eb2d), 0x1000193 * (i + 1)) % part);
  function toggle(h, l, sign) {
    const ck = check(h, l);
    for (let i = 0; i < K; i++) { const j = idx(h, l, i); count[j] += sign; hi[j] ^= h; lo[j] ^= l; chk[j] ^= ck; }
  }
  return {
    cells: c, bytes: c * CELL_BYTES,
    insert(hex) { const [h, l] = parts(hex); toggle(h, l, +1); },
    /** this − other (misma forma). */
    subtract(o) {
      if (o.cells !== c) throw new RangeError('tablas de distinto tamaño');
      const r = createIblt(c);
      r._set((j) => [count[j] - o._count[j], hi[j] ^ o._hi[j], lo[j] ^ o._lo[j], chk[j] ^ o._chk[j]]);
      return r;
    },
    _count: count, _hi: hi, _lo: lo, _chk: chk,
    _set(fn) { for (let j = 0; j < c; j++) { const [a, b, x, y] = fn(j); count[j] = a; hi[j] = b; lo[j] = x; chk[j] = y; } },
    /** Pela la tabla diferencia: {ok, onlyMine, onlyTheirs}. ok=false ⇒ faltan celdas (se detecta). */
    decode() {
      const C = Int16Array.from(count), H = Uint32Array.from(hi), L = Uint32Array.from(lo), X = Uint32Array.from(chk);
      const mine = [], theirs = [];
      let progress = true;
      while (progress) {
        progress = false;
        for (let j = 0; j < c; j++) {
          if ((C[j] === 1 || C[j] === -1) && X[j] === check(H[j], L[j])) {
            const h = H[j], l = L[j], s = C[j], ck = X[j];
            (s === 1 ? mine : theirs).push(toHex(h, l));
            for (let i = 0; i < K; i++) { const t = idx(h, l, i); C[t] -= s; H[t] ^= h; L[t] ^= l; X[t] ^= ck; }
            progress = true;
          }
        }
      }
      const clean = C.every((v) => v === 0) && H.every((v) => v === 0) && L.every((v) => v === 0) && X.every((v) => v === 0);
      return { ok: clean, onlyMine: mine, onlyTheirs: theirs };
    },
  };
}

/**
 * Protocolo de contacto: empieza con celdas para `expectedDiff` (declarado o del último contacto) y dobla
 * hasta decodificar o agotar `maxRounds`. Devuelve la diferencia y los bytes enviados en total.
 */
export function reconcile(mineIds, theirIds, { expectedDiff, maxRounds }) {
  if (!(Number.isInteger(expectedDiff) && expectedDiff >= 1)) throw new RangeError('expectedDiff ≥ 1 (declarado o del último contacto)');
  if (!(Number.isInteger(maxRounds) && maxRounds >= 1)) throw new RangeError('maxRounds ≥ 1');
  let cells = Math.max(K * 2, Math.ceil(expectedDiff * 1.5) + 10), bytes = 0;
  for (let round = 1; round <= maxRounds; round++) {
    const a = createIblt(cells), b = createIblt(cells);
    for (const id of mineIds) a.insert(id);
    for (const id of theirIds) b.insert(id);
    bytes += b.bytes; // el otro me envía su tabla; yo resto y decodifico
    const r = a.subtract(b).decode();
    if (r.ok) return { ok: true, rounds: round, bytes, onlyMine: r.onlyMine, onlyTheirs: r.onlyTheirs, naiveSummaryBytes: theirIds.length * 8 };
    cells *= 2;
  }
  return { ok: false, rounds: maxRounds, bytes, reason: 'DIFFERENCE_TOO_LARGE_FOR_BUDGET', naiveSummaryBytes: theirIds.length * 8 };
}
