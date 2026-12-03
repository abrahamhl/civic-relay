// @ts-check
/**
 * SENDA · Máquina de estados DTN de la «Especificación Maestra» §3 (docs/audit/STATE_MACHINE_DTN.md).
 *
 *   INGESTED → DROPPED_INVALID | DROPPED_UNTRUSTED | AUTHENTICATED_SHARD | ACTIVE_VALIDATED
 *   AUTHENTICATED_SHARD → EVICTED_QUOTA | EXPIRED | RECONSTRUCTED
 *   RECONSTRUCTED → (el objeto reconstruido se ingiere como bundle propio) → EXPIRED | SUPERSEDED_OR_CANCELED | ACTIVE_VALIDATED
 *   ACTIVE_VALIDATED → REVOKED | EXPIRED | SUPERSEDED_OR_CANCELED | EVICTED_QUOTA
 *
 * Parámetros SIN valor por defecto (CLAUDE.md §1: sin fuente no hay valor; los fija quien despliega):
 *   - maxFutureSkewSec: cuánto puede adelantarse un issued_at al reloj local. El texto (T_mono = max(local,
 *     issued_at)) deja que un único issued_at lejano en el futuro adelante T_mono y caduque todo.
 *   - revocationMode: 'SPEC_ISSUED_AT' (texto literal: revoca si issued_at ≥ revoked_from; un atacante con la
 *     clave robada antedata issued_at y lo esquiva), 'RECEIVED_AT' (también revoca si se RECIBIÓ en T_mono ≥
 *     revoked_from) o 'ALL_FROM_KID' (todo lo de ese kid).
 *   - score(b): la fórmula S(b) se perdió en el texto pegado; sin ella no hay orden dentro de una partición.
 *   - capacityBytes: tamaño del almacén.
 * Valores que SÍ vienen de la especificación: cuotas P0 15 % / P1 45 % / P2 25 % / P3 15 % (máx. 64 objetos
 * incompletos), hop_count ≤ 32.
 * Interpretaciones declaradas (el texto no lo fija):
 *   - El objeto reconstruido de un RS_SHARD_BLOCK es un SendaBundle completo y firmado (no CAP/CRL sueltos:
 *     RsShardPayload no dice de qué tipo es). Se ingiere de nuevo con su propia firma; no puede ser otro shard.
 *   - Todos los fragmentos de un objeto deben venir del mismo kid (el búfer se indexa por kid + raíz).
 *   - «Máx. 64 bloques» de P3 = 64 objetos incompletos. Expulsión: menor recibidos/k y, a igualdad, el más antiguo.
 *   - Cancel y Update anulan las referencias del MISMO sender_uri, y solo si el firmante tiene un nivel de
 *     confianza igual o mejor que el del original (un relé comunitario no cancela una alerta oficial).
 *   - Un (kid, monotonic_seq) ya visto con bytes distintos es EQUIVOCATION (se descarta y se registra).
 * Persistencia: el estado se clona, se modifica y se confirma ENTERO con store.commit (atómico por contrato);
 * si commit falla, el estado anterior sigue vigente. Un adaptador SQLite (WAL, synchronous=FULL) cumpliría el
 * contrato en Node; en el navegador, IndexedDB con una transacción. Solo existe aquí el adaptador en memoria.
 */
import { verifyBundle, BUNDLE_TYPE, MAX_HOPS } from './senda-bundle.mjs';
import { decodeShards } from './erasure.mjs';
import { blake2b } from './blake2b.mjs';
import { encode, decode } from './cbor-det.mjs';

export const STATE = Object.freeze({
  DROPPED_INVALID: 'DROPPED_INVALID', DROPPED_UNTRUSTED: 'DROPPED_UNTRUSTED', AUTHENTICATED_SHARD: 'AUTHENTICATED_SHARD',
  EVICTED_QUOTA: 'EVICTED_QUOTA', EXPIRED: 'EXPIRED', RECONSTRUCTED: 'RECONSTRUCTED',
  SUPERSEDED_OR_CANCELED: 'SUPERSEDED_OR_CANCELED', ACTIVE_VALIDATED: 'ACTIVE_VALIDATED', REVOKED: 'REVOKED',
});
export const PARTITION_SHARE = Object.freeze({ P0: 0.15, P1: 0.45, P2: 0.25, P3: 0.15 });
export const P3_MAX_OBJECTS = 64;
const REVOCATION_MODES = ['SPEC_ISSUED_AT', 'RECEIVED_AT', 'ALL_FROM_KID'];
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

/** Almacén en memoria con commit atómico (copia profunda). `failNext` simula un fallo a mitad de escritura. */
export function createMemoryStore() {
  let saved = null; let failNext = false; const log = [];
  return {
    load: () => (saved ? structuredClone(saved) : null),
    loadLog: () => log.slice(),
    /** Contrato: estado y entradas nuevas del registro se escriben juntos o no se escribe nada. */
    commit(s, newLog = []) { if (failNext) { failNext = false; throw new Error('fallo simulado de escritura'); } saved = structuredClone(s); log.push(...structuredClone(newLog)); },
    failNextCommit() { failNext = true; },
  };
}

function emptyState() {
  return { tMono: 0, crlSeq: 0, revoked: new Map(), records: new Map(), tombstones: new Map(), buffers: new Map(), seqSeen: new Map(), logSeq: 0 };
}

/**
 * @param {{profile:any, keyring:Map<string,any>, clock:{now:()=>number}, store:any, maxFutureSkewSec:number,
 *          revocationMode:string, score:(r:any)=>number, capacityBytes:number}} o
 */
export function createDtnNode({ profile, keyring, clock, store, maxFutureSkewSec, revocationMode, score, capacityBytes }) {
  if (!(Number.isFinite(maxFutureSkewSec) && maxFutureSkewSec >= 0)) throw new RangeError('maxFutureSkewSec obligatorio (sin fuente no hay valor por defecto)');
  if (!REVOCATION_MODES.includes(revocationMode)) throw new RangeError(`revocationMode obligatorio: ${REVOCATION_MODES.join(' | ')}`);
  if (typeof score !== 'function') throw new RangeError('score(b) obligatorio: la fórmula S(b) no está en la especificación recibida');
  if (!(Number.isInteger(capacityBytes) && capacityBytes > 0)) throw new RangeError('capacityBytes obligatorio');
  let S = store.load() ?? emptyState();
  let LOG = store.loadLog();
  let pending = [];
  const quota = Object.fromEntries(Object.entries(PARTITION_SHARE).map(([p, f]) => [p, Math.floor(capacityBytes * f)]));

  const audit = (s, key, from, to, reason) => {
    // Sin datos personales: id = BLAKE2b-64 de la clave del registro; nada del TransportMeta (ids efímeros, Bloom).
    pending.push({ n: ++s.logSeq, tMono: s.tMono, id: hex(blake2b(new TextEncoder().encode(key), 8)), from, to, reason });
  };
  const transition = (s, key, rec, to, reason) => { audit(s, key, rec.state, to, reason); rec.state = to; if (to !== STATE.ACTIVE_VALIDATED) rec.bytes = null; };
  const partitionOf = (r) => {
    if (r.type === BUNDLE_TYPE.CRL_REVOCATION) return 'P0';
    if (r.type !== BUNDLE_TYPE.CAP_ALERT_FULL) return 'P2';
    const sevHigh = r.body.severity <= 2;
    if (r.body.msgType === 3 && sevHigh) return 'P0';
    if (sevHigh && r.body.urgency === 1) return 'P1';
    return 'P2';
  };
  const isRevoked = (s, kidHex, issuedAt, receivedAt) => {
    const e = s.revoked.get(kidHex); if (!e) return false;
    if (revocationMode === 'ALL_FROM_KID') return true;
    if (revocationMode === 'SPEC_ISSUED_AT') return issuedAt >= e.revokedFrom;
    return issuedAt >= e.revokedFrom || receivedAt >= e.revokedFrom;
  };

  function enforceQuota(s, part) {
    const live = [...s.records.entries()].filter(([, r]) => r.state === STATE.ACTIVE_VALIDATED && r.partition === part);
    let used = live.reduce((a, [, r]) => a + r.size, 0);
    live.sort((a, b) => score(a[1]) - score(b[1]));
    for (const [k, r] of live) { if (used <= quota[part]) break; used -= r.size; transition(s, k, r, STATE.EVICTED_QUOTA, `CUOTA_${part}`); }
  }

  async function processVerified(s, v, bytes, depth) {
    const now = clock.now();
    const kidHex = v.header.kidHex, h = v.header;
    const tNow = Math.max(s.tMono, now);
    // 1. Anti-adelanto de reloj
    if (h.issuedAt > tNow + maxFutureSkewSec) return { state: STATE.DROPPED_UNTRUSTED, reason: 'ISSUED_IN_FUTURE' };
    // 2. Caducidad con T_mono (retroceder el reloj del sistema no ayuda: T_mono está persistido)
    if (tNow > h.expiresAt) return { state: STATE.DROPPED_UNTRUSTED, reason: 'EXPIRED_AT_INGEST' };
    // 3. Revocación
    if (isRevoked(s, kidHex, h.issuedAt, tNow)) return { state: STATE.DROPPED_UNTRUSTED, reason: 'KID_REVOKED' };
    // 4. Repetición y equivocación por (kid, seq)
    //    Solo CAP y CRL: los fragmentos repetidos ya son idempotentes (índice) y su equivocación la detecta la
    //    raíz BLAKE2b; así una inundación de fragmentos no hace crecer esta tabla.
    if (v.type !== BUNDLE_TYPE.RS_SHARD_BLOCK) {
      const seqKey = `${kidHex}:${h.seq}`, digest = hex(blake2b(v.cose, 16));
      const seen = s.seqSeen.get(seqKey);
      if (seen && seen.digest === digest) return { state: 'DUPLICATE', reason: 'REPLAY_IDEMPOTENT' };
      if (seen) { audit(s, seqKey, 'INGESTED', STATE.DROPPED_UNTRUSTED, 'EQUIVOCATION'); return { state: STATE.DROPPED_UNTRUSTED, reason: 'EQUIVOCATION' }; }
      s.seqSeen.set(seqKey, { digest, expiresAt: h.expiresAt });
    }
    // T_mono avanza solo con autoridad oficial, y acotado por el punto 1
    s.tMono = Math.max(tNow, v.signer.tier === 1 ? h.issuedAt : 0);
    const receivedMeta = { receivedAt: s.tMono, ttlDeadline: s.tMono + v.meta.ttlSec, hopCount: v.meta.hopCount };

    if (v.type === BUNDLE_TYPE.CRL_REVOCATION) {
      const key = `CRL:${v.body.crlSeq}`;
      if (v.body.crlSeq <= s.crlSeq) return { state: 'DUPLICATE', reason: 'CRL_STALE' };
      for (const [k, r] of s.records) if (r.type === BUNDLE_TYPE.CRL_REVOCATION && r.state === STATE.ACTIVE_VALIDATED) transition(s, k, r, STATE.SUPERSEDED_OR_CANCELED, 'CRL_SUPERADA');
      s.crlSeq = v.body.crlSeq;
      for (const e of v.body.revoked) s.revoked.set(hex(e.kid), { revokedFrom: e.revokedFrom, reason: e.reason });
      let revokedNow = 0;
      for (const [k, r] of s.records) if (r.state === STATE.ACTIVE_VALIDATED && isRevoked(s, r.kidHex, r.issuedAt, r.receivedAt)) { transition(s, k, r, STATE.REVOKED, 'CRL'); revokedNow++; }
      for (const [k, b] of s.buffers) if (isRevoked(s, b.kidHex, b.issuedAt, b.receivedAt)) { audit(s, k, STATE.AUTHENTICATED_SHARD, STATE.DROPPED_UNTRUSTED, 'CRL'); s.buffers.delete(k); }
      const rec = { state: STATE.ACTIVE_VALIDATED, type: v.type, body: v.body, kidHex, issuedAt: h.issuedAt, expiresAt: h.expiresAt, bytes, size: bytes.length, tier: v.signer.tier, ...receivedMeta, partition: 'P0' };
      s.records.set(key, rec); audit(s, key, 'INGESTED', STATE.ACTIVE_VALIDATED, 'CRL_APLICADA');
      enforceQuota(s, 'P0');
      return { state: rec.state, key, revokedNow };
    }

    if (v.type === BUNDLE_TYPE.RS_SHARD_BLOCK) {
      if (depth > 0) return { state: STATE.DROPPED_INVALID, reason: 'NESTED_SHARD' };
      const b = v.body, bkey = `${kidHex}:${hex(b.objectRootHash)}`;
      let buf = s.buffers.get(bkey);
      if (!buf) {
        if (s.buffers.size >= P3_MAX_OBJECTS) {
          const victim = [...s.buffers.entries()].sort((x, y) => (x[1].shards.size / x[1].k) - (y[1].shards.size / y[1].k) || x[1].receivedAt - y[1].receivedAt)[0];
          s.buffers.delete(victim[0]); audit(s, victim[0], STATE.AUTHENTICATED_SHARD, STATE.EVICTED_QUOTA, 'P3_MAX_OBJETOS');
        }
        buf = { k: b.rsK, m: b.rsM, total: b.totalBytes, shards: new Map(), kidHex, issuedAt: h.issuedAt, deadline: Math.min(h.expiresAt, receivedMeta.ttlDeadline), ...receivedMeta, bytes: 0 };
        s.buffers.set(bkey, buf); audit(s, bkey, 'INGESTED', STATE.AUTHENTICATED_SHARD, 'PRIMER_FRAGMENTO');
      }
      if (buf.k !== b.rsK || buf.m !== b.rsM || buf.total !== b.totalBytes) return { state: STATE.DROPPED_INVALID, reason: 'RS_PARAMS_MISMATCH' };
      if (!buf.shards.has(b.shardIndex)) { buf.shards.set(b.shardIndex, b.shardData); buf.bytes += b.shardData.length; }
      // P3 por bytes: si el búfer de ensamblaje supera su cuota, se expulsa con la misma regla
      let p3 = [...s.buffers.values()].reduce((a, x) => a + x.bytes, 0);
      while (p3 > quota.P3 && s.buffers.size > 1) {
        const [vk, vb] = [...s.buffers.entries()].filter(([k]) => k !== bkey).sort((x, y) => (x[1].shards.size / x[1].k) - (y[1].shards.size / y[1].k) || x[1].receivedAt - y[1].receivedAt)[0];
        s.buffers.delete(vk); p3 -= vb.bytes; audit(s, vk, STATE.AUTHENTICATED_SHARD, STATE.EVICTED_QUOTA, 'CUOTA_P3');
      }
      if (buf.shards.size < buf.k) return { state: STATE.AUTHENTICATED_SHARD, have: buf.shards.size, k: buf.k };
      const got = [...buf.shards.entries()].slice(0, buf.k).map(([index, data]) => ({ index, data }));
      let obj;
      try { obj = decodeShards(got, { k: buf.k, len: buf.total }); } catch { obj = null; }
      s.buffers.delete(bkey);
      if (!obj || hex(blake2b(obj, 32)) !== hex(b.objectRootHash)) { audit(s, bkey, STATE.AUTHENTICATED_SHARD, STATE.DROPPED_INVALID, 'ROOT_MISMATCH'); return { state: STATE.DROPPED_INVALID, reason: 'ROOT_MISMATCH' }; }
      audit(s, bkey, STATE.AUTHENTICATED_SHARD, STATE.RECONSTRUCTED, 'K_FRAGMENTOS_Y_RAIZ');
      const inner = await ingestInto(s, obj, depth + 1);
      return { ...inner, reconstructed: true };
    }

    if (v.type === BUNDLE_TYPE.CAP_ALERT_FULL) {
      const c = v.body, key = `${c.senderUri}\n${c.msgId}`;
      /** @type {any} */
      const rec = { state: 'INGESTED', type: v.type, body: c, kidHex, issuedAt: h.issuedAt, expiresAt: h.expiresAt, bytes, size: bytes.length, tier: v.signer.tier, ...receivedMeta };
      rec.partition = partitionOf(rec);
      const prev = s.records.get(key);
      if (prev && prev.state !== STATE.EVICTED_QUOTA) return { state: 'DUPLICATE', reason: 'MSG_ID_YA_PROCESADO', key };
      s.records.set(key, rec);
      const tomb = s.tombstones.get(key);
      if (tomb && tomb.tier <= rec.tier) { transition(s, key, rec, STATE.SUPERSEDED_OR_CANCELED, 'TOMBSTONE_PREVIO'); return { state: rec.state, key }; }
      if (c.msgType === 2 || c.msgType === 3) {
        for (const ref of c.references) {
          const rk = `${c.senderUri}\n${ref}`, target = s.records.get(rk);
          if (target && target.state === STATE.ACTIVE_VALIDATED && v.signer.tier <= target.tier) transition(s, rk, target, STATE.SUPERSEDED_OR_CANCELED, c.msgType === 3 ? 'CANCEL' : 'UPDATE');
          else if (!target) s.tombstones.set(rk, { expiresAt: h.expiresAt, tier: v.signer.tier });
        }
      }
      transition(s, key, rec, STATE.ACTIVE_VALIDATED, 'FIRMA_Y_VIGENCIA');
      rec.bytes = bytes;
      enforceQuota(s, rec.partition);
      return { state: rec.state, key, partition: rec.partition };
    }
    return { state: STATE.DROPPED_INVALID, reason: 'TIPO_SIN_ESQUEMA_DE_PAYLOAD' };
  }

  async function ingestInto(s, bytes, depth) {
    /** @type {any} */
    const v = await verifyBundle(bytes, { profile, keyring });
    if (!v.ok) return { state: v.stage === 'INVALID' ? STATE.DROPPED_INVALID : STATE.DROPPED_UNTRUSTED, reason: v.reason };
    return processVerified(s, v, bytes, depth);
  }

  function sweep(s) {
    const t = Math.max(s.tMono, clock.now()); s.tMono = t;
    for (const [k, r] of s.records) if (r.state === STATE.ACTIVE_VALIDATED && t > r.expiresAt) transition(s, k, r, STATE.EXPIRED, 'EXPIRES_AT');
    for (const [k, b] of s.buffers) if (t > b.deadline) { s.buffers.delete(k); audit(s, k, STATE.AUTHENTICATED_SHARD, STATE.EXPIRED, 'FALTAN_FRAGMENTOS'); }
    for (const [k, tb] of s.tombstones) if (t > tb.expiresAt) s.tombstones.delete(k);
    for (const [k, q] of s.seqSeen) if (t > q.expiresAt) s.seqSeen.delete(k);
  }

  /** Transacción: copia → cambios → commit atómico → sustitución. */
  async function tx(fn) {
    const s = structuredClone(S);
    pending = [];
    const out = await fn(s);
    store.commit(s, pending);
    S = s; LOG = LOG.concat(pending); pending = [];
    return out;
  }

  return {
    ingest: (bytes) => tx(async (s) => { sweep(s); return ingestInto(s, bytes, 0); }),
    tick: () => tx(async (s) => { sweep(s); return { tMono: s.tMono }; }),
    get tMono() { return S.tMono; },
    get crlSeq() { return S.crlSeq; },
    record: (key) => S.records.get(key),
    active: () => [...S.records.entries()].filter(([, r]) => r.state === STATE.ACTIVE_VALIDATED).map(([key, r]) => ({ key, ...r })),
    bufferCount: () => S.buffers.size,
    auditLog: () => LOG.slice(),
    partitionUsage: () => {
      const u = { P0: 0, P1: 0, P2: 0, P3: 0 };
      for (const r of S.records.values()) if (r.state === STATE.ACTIVE_VALIDATED) u[r.partition] += r.size;
      for (const b of S.buffers.values()) u.P3 += b.bytes;
      return { used: u, quota };
    },
    /** Cola de reenvío: P0, P1, P2 y dentro de cada una por S(b) descendente. Sale con hop+1 y TTL rebajado. */
    forwardQueue({ ephemeralSenderId, routeBloomAdd }) {
      const order = { P0: 0, P1: 1, P2: 2 };
      const t = Math.max(S.tMono, clock.now());
      return [...S.records.values()].filter((r) => r.state === STATE.ACTIVE_VALIDATED)
        .sort((a, b) => order[a.partition] - order[b.partition] || score(b) - score(a))
        .map((r) => {
          const v = decode(r.bytes);
          const hop = v[2][0] + 1, ttl = Math.max(0, v[2][1] - Math.max(0, t - r.receivedAt));
          if (hop > MAX_HOPS || ttl === 0) return null;
          v[2] = [hop, ttl, ephemeralSenderId, routeBloomAdd(v[2][3])];
          return encode(v);
        }).filter(Boolean);
    },
    /** Purga de emergencia: sobrescribe con ceros lo que el motor JS permite y confirma un estado vacío. */
    wipe() {
      for (const r of S.records.values()) r.bytes?.fill?.(0);
      for (const b of S.buffers.values()) for (const d of b.shards.values()) d.fill(0);
      const tMono = S.tMono, n = S.logSeq; S = emptyState(); S.tMono = tMono; S.logSeq = n + 1;
      const e = { n: S.logSeq, tMono, id: '0000000000000000', from: '*', to: 'WIPED', reason: 'PURGA_DE_EMERGENCIA' };
      store.commit(S, [e]); LOG = LOG.concat([e]);
    },
  };
}

// ---------- Filtro de Bloom de 128 bits para supresión de bucles (k obligatorio: la especificación no lo fija) ----------
function bloomBits(id, k) {
  const h = blake2b(id, 2 * k);
  return Array.from({ length: k }, (_, i) => ((h[2 * i] << 8) | h[2 * i + 1]) & 127);
}
export function bloomAdd(bloom, id, k) {
  if (!(Number.isInteger(k) && k >= 1 && k <= 32)) throw new RangeError('k obligatorio (1..32)');
  const out = bloom.slice(); for (const b of bloomBits(id, k)) out[b >> 3] |= 1 << (b & 7); return out;
}
export function bloomHas(bloom, id, k) { return bloomBits(id, k).every((b) => (bloom[b >> 3] >> (b & 7)) & 1); }
/** Probabilidad de falso positivo aproximada con n elementos: (1 − e^(−k·n/m))^k, m = 128. */
export function bloomFalsePositive(n, k, m = 128) { return (1 - Math.exp((-k * n) / m)) ** k; }
