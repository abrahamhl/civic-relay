// @ts-check
/**
 * SENDA · CBOR determinista (RFC 8949 §4.2.1) con decodificador ESTRICTO.
 *
 * Perfil (subconjunto deliberado, documentado en docs/audit/PROTOCOL_CBOR_COSE.md):
 *   - enteros (Number seguro o BigInt hasta 64 bits), byte strings (Uint8Array), text strings (UTF-8 válido),
 *     arrays, maps (JS Map; claves entero o texto), false / true / null, y tags solo si quien decodifica los
 *     permite explícitamente (`allowedTags`; COSE_Sign1 usa el 18).
 *   - SIN floats, sin undefined, sin simples distintos de 20/21/22, sin longitudes indefinidas.
 * Reglas de §4.2.1 que se exigen al codificar Y al decodificar:
 *   - argumento en su forma más corta;
 *   - longitudes definidas;
 *   - claves de map ordenadas por orden lexicográfico de bytes de su codificación, sin duplicados.
 * Además el decodificador rechaza bytes sobrantes, UTF-8 inválido, profundidad > maxDepth y longitudes que
 * superan el búfer o `maxItems` (defensa contra agotamiento de memoria con cabeceras falsas).
 * Oráculo: vectores del apéndice A de RFC 8949.
 */

export class Tagged { /** @param {number} tag @param {any} value */ constructor(tag, value) { this.tag = tag; this.value = value; } }
export class CborError extends Error { constructor(code, msg) { super(`${code}: ${msg}`); this.code = code; } }

const te = new TextEncoder();
const td = new TextDecoder('utf-8', { fatal: true });

function head(major, arg, out) {
  const n = typeof arg === 'bigint' ? arg : BigInt(arg);
  if (n < 0n || n > 0xffffffffffffffffn) throw new CborError('RANGE', 'argumento fuera de 64 bits');
  const m = major << 5;
  if (n < 24n) out.push(m | Number(n));
  else if (n <= 0xffn) out.push(m | 24, Number(n));
  else if (n <= 0xffffn) out.push(m | 25, Number(n >> 8n), Number(n & 0xffn));
  else if (n <= 0xffffffffn) { out.push(m | 26); for (let s = 24n; s >= 0n; s -= 8n) out.push(Number((n >> s) & 0xffn)); }
  else { out.push(m | 27); for (let s = 56n; s >= 0n; s -= 8n) out.push(Number((n >> s) & 0xffn)); }
}

function enc(v, out, depth) {
  if (depth > 64) throw new CborError('DEPTH', 'demasiada anidación');
  if (v === false) out.push(0xf4);
  else if (v === true) out.push(0xf5);
  else if (v === null) out.push(0xf6);
  else if (typeof v === 'number') {
    if (!Number.isSafeInteger(v)) throw new CborError('TYPE', 'solo enteros seguros (sin floats)');
    if (v >= 0) head(0, v, out); else head(1, -1 - v, out);
  } else if (typeof v === 'bigint') {
    if (v >= 0n) head(0, v, out); else head(1, -1n - v, out);
  } else if (v instanceof Uint8Array) { head(2, v.length, out); for (const b of v) out.push(b); }
  else if (typeof v === 'string') { const b = te.encode(v); head(3, b.length, out); for (const x of b) out.push(x); }
  else if (Array.isArray(v)) { head(4, v.length, out); for (const x of v) enc(x, out, depth + 1); }
  else if (v instanceof Map) {
    const entries = [];
    for (const [k, val] of v) {
      if (!(typeof k === 'string' || typeof k === 'bigint' || Number.isSafeInteger(k))) throw new CborError('KEY', 'clave de map: entero o texto');
      const kb = []; enc(k, kb, depth + 1); const vb = []; enc(val, vb, depth + 1);
      entries.push([kb, vb]);
    }
    entries.sort((a, b) => cmpBytes(a[0], b[0]));
    for (let i = 1; i < entries.length; i++) if (cmpBytes(entries[i - 1][0], entries[i][0]) === 0) throw new CborError('DUP', 'clave duplicada');
    head(5, entries.length, out);
    for (const [kb, vb] of entries) { for (const x of kb) out.push(x); for (const x of vb) out.push(x); }
  } else if (v instanceof Tagged) { head(6, v.tag, out); enc(v.value, out, depth + 1); }
  else throw new CborError('TYPE', `tipo no admitido en el perfil: ${Object.prototype.toString.call(v)}`);
}

function cmpBytes(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

/** @returns {Uint8Array} codificación determinista */
export function encode(value) { const out = []; enc(value, out, 0); return Uint8Array.from(out); }

/**
 * @param {Uint8Array} bytes
 * @param {{maxDepth?:number, maxItems?:number, allowedTags?:number[]}} [opts]
 *   maxDepth (16) y maxItems (65 536 elementos por array/map) son límites de recursos del decodificador,
 *   no parámetros del protocolo; quien lo integre puede cambiarlos.
 */
export function decode(bytes, { maxDepth = 16, maxItems = 65536, allowedTags = [] } = {}) {
  if (!(bytes instanceof Uint8Array)) throw new CborError('TYPE', 'entrada: Uint8Array');
  let p = 0;
  const need = (n) => { if (p + n > bytes.length) throw new CborError('TRUNC', 'datos truncados'); };
  const readArg = (ai) => {
    if (ai < 24) return BigInt(ai);
    const len = ai === 24 ? 1 : ai === 25 ? 2 : ai === 26 ? 4 : ai === 27 ? 8 : 0;
    if (!len) throw new CborError(ai === 31 ? 'INDEF' : 'RESERVED', `información adicional ${ai} no admitida`);
    need(len);
    let n = 0n; for (let i = 0; i < len; i++) n = (n << 8n) | BigInt(bytes[p++]);
    const min = ai === 24 ? 24n : ai === 25 ? 0x100n : ai === 26 ? 0x10000n : 0x100000000n;
    if (n < min) throw new CborError('NONMIN', 'argumento no mínimo');
    return n;
  };
  const toNum = (n) => (n <= BigInt(Number.MAX_SAFE_INTEGER) && n >= BigInt(Number.MIN_SAFE_INTEGER) ? Number(n) : n);
  const item = (depth) => {
    if (depth > maxDepth) throw new CborError('DEPTH', 'anidación excesiva');
    need(1);
    const start = p, ib = bytes[p++], major = ib >> 5, ai = ib & 31;
    if (major === 7) {
      if (ai === 20) return false; if (ai === 21) return true; if (ai === 22) return null;
      throw new CborError(ai >= 25 && ai <= 27 ? 'FLOAT' : 'SIMPLE', 'valor simple o float fuera del perfil');
    }
    const arg = readArg(ai);
    switch (major) {
      case 0: return toNum(arg);
      case 1: return toNum(-1n - arg);
      case 2: case 3: {
        if (arg > BigInt(bytes.length - p)) throw new CborError('TRUNC', 'longitud mayor que el búfer');
        const n = Number(arg), s = bytes.slice(p, p + n); p += n;
        if (major === 2) return s;
        try { return td.decode(s); } catch { throw new CborError('UTF8', 'texto UTF-8 inválido'); }
      }
      case 4: {
        if (arg > BigInt(maxItems) || arg > BigInt(bytes.length - p)) throw new CborError('SIZE', 'array demasiado grande');
        const a = []; for (let i = 0; i < Number(arg); i++) a.push(item(depth + 1)); return a;
      }
      case 5: {
        if (arg > BigInt(maxItems) || arg * 2n > BigInt(bytes.length - p)) throw new CborError('SIZE', 'map demasiado grande');
        const m = new Map(); let prev = null;
        for (let i = 0; i < Number(arg); i++) {
          const ks = p, k = item(depth + 1), kb = bytes.subarray(ks, p);
          if (!(typeof k === 'string' || typeof k === 'number' || typeof k === 'bigint')) throw new CborError('KEY', 'clave de map: entero o texto');
          if (prev) { const c = cmpBytes(prev, kb); if (c === 0) throw new CborError('DUP', 'clave duplicada'); if (c > 0) throw new CborError('ORDER', 'claves no ordenadas (RFC 8949 §4.2.1)'); }
          prev = kb; m.set(k, item(depth + 1));
        }
        return m;
      }
      case 6: {
        const tag = Number(arg);
        if (!allowedTags.includes(tag)) throw new CborError('TAG', `tag ${tag} no permitido`);
        return new Tagged(tag, item(depth + 1));
      }
    }
    throw new CborError('INTERNAL', `tipo mayor ${major} en ${start}`);
  };
  const v = item(0);
  if (p !== bytes.length) throw new CborError('TRAILING', 'bytes sobrantes tras el elemento');
  return v;
}
