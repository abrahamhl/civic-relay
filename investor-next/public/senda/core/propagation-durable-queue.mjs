// @ts-check
/**
 * SENDA · Cola de propagación durable y runtime con recuperación (UF-03).
 *
 * Este módulo separa DOS cosas que no son lo mismo:
 *   1. Persistencia local durable: sobrevive al cierre/reapertura del proceso mediante un
 *      journal append-only con fsync o SQLite WAL (si `node:sqlite` está disponible).
 *   2. Replicación distribuida: NO existe aquí. `distributedReplication: false` es explícito.
 *
 * El journal es una secuencia de operaciones con sello SHA-256 encadenado. Reabrir la cola
 * reproduce la secuencia y reconstruye el estado: objetos pendientes, checkpoint de nodo y
 * protocolo, historial de segmentos, recibos persistentes, reintentos y expiraciones.
 *
 * Garantías ejecutables en Node:
 *  - ENQUEUE idempotente por (objectId, targetId); un objeto ya entregado no se reenvía.
 *  - Checkpoint tras cada segmento para reanudar tras interrupción.
 *  - DELIVERED solo se registra con un recibo cuyo `delivered === true`.
 *  - Expiración por TTL y reintento con backoff acotado.
 *  - Priorización SOS > URGENT > NORMAL > BULK y, a igual prioridad, por plazo.
 *
 * No importa módulos nativos de Node en el nivel superior para que el índice siga siendo
 * importable en navegador; los builtins se resuelven dentro de las funciones.
 */

import { canonicalJson } from './event-fabric.mjs';
import { validateInformationObject } from './information-object.mjs';
import { LINK_POLICIES } from './connectivity-graph.mjs';
import { createPropagationRuntime } from './propagation-runtime.mjs';

export const DURABLE_QUEUE_SCHEMA = 'senda.propagation-durable-queue/v1';
export const DURABLE_JOURNAL_SCHEMA = 'senda.propagation-journal/v1';

export const ITEM_STATUSES = Object.freeze(['QUEUED', 'IN_TRANSIT', 'DEFERRED', 'DELIVERED', 'FAILED', 'EXPIRED', 'DROPPED']);
export const ACTIVE_STATUSES = Object.freeze(['QUEUED', 'IN_TRANSIT', 'DEFERRED']);
export const PRIORITY_RANK = Object.freeze({ SOS: 0, URGENT: 1, NORMAL: 2, BULK: 3 });
const ZERO_HASH = '0'.repeat(64);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;

function nodeCrypto() {
  const mod = /** @type {any} */ (globalThis.process)?.getBuiltinModule?.('node:crypto');
  if (!mod?.createHash) throw new Error('NODE_CRYPTO_UNAVAILABLE');
  return mod;
}

function sha256Hex(text) {
  return nodeCrypto().createHash('sha256').update(text, 'utf8').digest('hex');
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function journalHash(record) {
  return sha256Hex(canonicalJson({
    schema: DURABLE_JOURNAL_SCHEMA,
    seq: record.seq,
    atMs: record.atMs,
    type: record.type,
    key: record.key,
    data: record.data,
    prevHash: record.prevHash,
  }));
}

function makeRecord({ seq, atMs, type, key, data, prevHash }) {
  const base = { seq, atMs, type, key, data, prevHash };
  return Object.freeze({ ...base, hash: journalHash(base) });
}

function verifyRecords(records) {
  let prev = ZERO_HASH;
  let expectedSeq = 1;
  for (const r of records) {
    if (r.seq !== expectedSeq) return { ok: false, reason: 'SEQ_GAP', seq: r.seq, expectedSeq };
    if (r.prevHash !== prev) return { ok: false, reason: 'CHAIN_PREV_MISMATCH', seq: r.seq };
    if (r.hash !== journalHash(r)) return { ok: false, reason: 'ROW_HASH_MISMATCH', seq: r.seq };
    prev = r.hash;
    expectedSeq++;
  }
  return { ok: true, records: records.length, headHash: prev };
}

/**
 * Journal append-only en disco con fsync por operación. Útil donde `node:sqlite` no existe
 * (Node < 22.5) y para pruebas de recuperación reales.
 * @param {string} filePath
 * @param {{simulateCrashBeforeAppend?: boolean}} [opts]
 */
export function createFileJournalStore(filePath, opts = {}) {
  if (!isStr(filePath)) throw new TypeError('filePath requerido');
  const fs = /** @type {any} */ (globalThis.process)?.getBuiltinModule?.('node:fs');
  if (!fs) throw new Error('NODE_FS_UNAVAILABLE');
  /** @type {any[]} */
  let cache = null;
  let truncatedTail = 0;
  let crashNext = Boolean(opts.simulateCrashBeforeAppend);

  function loadRecords() {
    if (cache) return cache;
    if (!fs.existsSync(filePath)) { cache = []; return cache; }
    const text = fs.readFileSync(filePath, 'utf8');
    const lines = text.split('\n');
    const out = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        out.push(JSON.parse(line));
      } catch {
        // Una escritura interrumpida puede dejar una última línea parcial: se descarta y se
        // registra como recuperación, sin reutilizarla como estado válido.
        truncatedTail++;
      }
    }
    cache = out;
    return cache;
  }

  function load() {
    const records = loadRecords();
    const check = verifyRecords(records);
    if (!check.ok) throw new Error(`STORAGE_CORRUPTION_DETECTED:${check.reason}:${check.seq ?? ''}`);
    return records;
  }

  function append({ type, key, data, atMs = Date.now() }) {
    const records = load();
    if (crashNext) { crashNext = false; throw new Error('SIMULATED_INTERRUPTED_WRITE_BEFORE_FSYNC'); }
    const seq = records.length ? records[records.length - 1].seq + 1 : 1;
    const prevHash = records.length ? records[records.length - 1].hash : ZERO_HASH;
    const record = makeRecord({ seq, atMs, type, key, data, prevHash });
    const fd = fs.openSync(filePath, 'a');
    try {
      fs.writeSync(fd, `${JSON.stringify(record)}\n`);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    records.push(record);
    return record;
  }

  return {
    kind: 'FILE_JOURNAL_DURABLE',
    path: filePath,
    append,
    replay() { return [...load()]; },
    verifyIntegrity() {
      const check = verifyRecords(loadRecords());
      return { ...check, recoveredTruncatedTail: truncatedTail };
    },
    armSimulatedCrashBeforeNextAppend() { crashNext = true; },
    close() { cache = null; },
  };
}

/**
 * Journal con SQLite WAL nativo (requiere Node con `node:sqlite`, p. ej. ≥ 22.5).
 * Mismas operaciones y sellos que el journal de fichero.
 * @param {string} filePath
 * @param {{simulateCrashBeforeAppend?: boolean}} [opts]
 */
export function createSqliteJournalStore(filePath, opts = {}) {
  if (!isStr(filePath)) throw new TypeError('filePath requerido');
  const sqlite = /** @type {any} */ (globalThis.process)?.getBuiltinModule?.('node:sqlite');
  if (!sqlite?.DatabaseSync) throw new Error('NODE_SQLITE_UNAVAILABLE');
  const db = new sqlite.DatabaseSync(filePath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS propagation_journal (
      seq INTEGER PRIMARY KEY,
      at_ms INTEGER NOT NULL,
      type TEXT NOT NULL,
      item_key TEXT NOT NULL,
      data_json TEXT NOT NULL,
      prev_hash TEXT NOT NULL,
      hash TEXT NOT NULL
    ) STRICT;
  `);
  let crashNext = Boolean(opts.simulateCrashBeforeAppend);

  function replay() {
    const rows = /** @type {any[]} */ (db.prepare('SELECT * FROM propagation_journal ORDER BY seq ASC').all());
    return rows.map((r) => ({
      seq: r.seq, atMs: r.at_ms, type: r.type, key: r.item_key,
      data: JSON.parse(r.data_json), prevHash: r.prev_hash, hash: r.hash,
    }));
  }

  function append({ type, key, data, atMs = Date.now() }) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const last = /** @type {any} */ (db.prepare('SELECT seq, hash FROM propagation_journal ORDER BY seq DESC LIMIT 1').get());
      const seq = last ? last.seq + 1 : 1;
      const prevHash = last ? last.hash : ZERO_HASH;
      const record = makeRecord({ seq, atMs, type, key, data, prevHash });
      if (crashNext) { crashNext = false; throw new Error('SIMULATED_INTERRUPTED_WRITE_BEFORE_COMMIT'); }
      db.prepare('INSERT INTO propagation_journal (seq, at_ms, type, item_key, data_json, prev_hash, hash) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(record.seq, record.atMs, record.type, record.key, JSON.stringify(record.data), record.prevHash, record.hash);
      db.exec('COMMIT');
      return record;
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch { /* rollback limpio */ }
      throw error;
    }
  }

  return {
    kind: 'SQLITE_WAL_DURABLE',
    path: filePath,
    append,
    replay,
    verifyIntegrity() {
      const check = verifyRecords(replay());
      const journal = /** @type {any} */ (db.prepare('PRAGMA journal_mode').get())?.journal_mode ?? 'unknown';
      return { ...check, journalMode: journal };
    },
    armSimulatedCrashBeforeNextAppend() { crashNext = true; },
    close() { db.close(); },
  };
}

/**
 * Abre el backend disponible. `auto` prefiere SQLite WAL y degrada a journal de fichero,
 * declarando el backend real en `kind`. No finge SQLite cuando no está.
 * @param {{filePath?: string, backend?: 'auto'|'sqlite'|'file'}} options
 */
export function openDurablePropagationStore({ filePath = null, backend = 'auto' } = {}) {
  if (!['auto', 'sqlite', 'file'].includes(backend)) throw new Error(`backend inválido: ${backend}`);
  if (!isStr(filePath)) throw new TypeError('filePath requerido');
  if (backend === 'sqlite' || backend === 'auto') {
    try {
      return createSqliteJournalStore(filePath);
    } catch (error) {
      if (backend === 'sqlite') throw error;
    }
  }
  const fallbackPath = /\.sqlite$/i.test(filePath) ? filePath.replace(/\.sqlite$/i, '.journal.ndjson') : filePath;
  return createFileJournalStore(fallbackPath);
}

function keyOf(objectId, targetId) {
  return `${objectId}|${targetId}`;
}

function priorityOf(item) {
  return PRIORITY_RANK[item.priority] ?? PRIORITY_RANK.NORMAL;
}

function compareItems(a, b) {
  if (priorityOf(a) !== priorityOf(b)) return priorityOf(a) - priorityOf(b);
  const da = a.expiresAtMs ?? Number.MAX_SAFE_INTEGER;
  const db = b.expiresAtMs ?? Number.MAX_SAFE_INTEGER;
  if (da !== db) return da - db;
  if (a.enqueuedAtMs !== b.enqueuedAtMs) return a.enqueuedAtMs - b.enqueuedAtMs;
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

/**
 * Cola durable event-sourced sobre un store (SQLite WAL o journal de fichero).
 * @param {{store:any, now?:() => number}} params
 */
export function createDurablePropagationQueue({ store, now = () => Date.now() } = /** @type {any} */ ({})) {
  if (!store || typeof store.append !== 'function' || typeof store.replay !== 'function') {
    throw new TypeError('createDurablePropagationQueue: store con append/replay requerido');
  }
  const nowFn = typeof now === 'function' ? now : () => now;
  /** @type {Map<string, any>} */
  const items = new Map();
  /** @type {Map<string, any>} */
  const receipts = new Map();
  let applied = 0;

  function apply(record) {
    applied++;
    const { type, key, data } = record;
    if (type === 'ENQUEUE') {
      if (!items.has(key)) {
        items.set(key, {
          key,
          objectId: data.objectId,
          targetId: data.targetId,
          originId: data.originId,
          priority: data.priority,
          createdAtMs: data.createdAtMs,
          expiresAtMs: data.expiresAtMs ?? null,
          object: data.object,
          enqueuedAtMs: record.atMs,
          updatedAtMs: record.atMs,
          status: 'QUEUED',
          reason: null,
          currentNodeId: data.originId,
          protocol: data.protocol ?? null,
          attempts: 0,
          nextRetryAtMs: record.atMs,
          lastAttemptAtMs: null,
          segments: [],
          receiptIds: [],
          deliveredAtMs: null,
          receiptId: null,
        });
      }
      return;
    }
    const item = items.get(key);
    if (!item) return;
    item.updatedAtMs = record.atMs;
    switch (type) {
      case 'CHECKPOINT':
        if (data.object) item.object = data.object;
        if (data.currentNodeId) item.currentNodeId = data.currentNodeId;
        if (data.protocol) item.protocol = data.protocol;
        break;
      case 'SEGMENT':
        item.segments.push(data.segment);
        if (data.segment?.toNodeId) item.currentNodeId = data.segment.toNodeId;
        if (data.segment?.protocol) item.protocol = data.segment.protocol;
        item.status = 'IN_TRANSIT';
        break;
      case 'RECEIPT':
        receipts.set(data.receipt.id, data.receipt);
        if (!item.receiptIds.includes(data.receipt.id)) item.receiptIds.push(data.receipt.id);
        break;
      case 'STATUS':
        if (data.status) item.status = data.status;
        item.reason = data.reason ?? item.reason;
        if (data.currentNodeId) item.currentNodeId = data.currentNodeId;
        if (data.protocol) item.protocol = data.protocol;
        if (Number.isSafeInteger(data.attempts)) item.attempts = data.attempts;
        if (data.nextRetryAtMs !== undefined) item.nextRetryAtMs = data.nextRetryAtMs;
        break;
      case 'RETRY':
        item.attempts += 1;
        item.lastAttemptAtMs = record.atMs;
        item.nextRetryAtMs = data.retryAtMs;
        item.status = 'DEFERRED';
        item.reason = data.reason ?? item.reason;
        if (data.currentNodeId) item.currentNodeId = data.currentNodeId;
        if (data.protocol) item.protocol = data.protocol;
        break;
      case 'DELIVERED':
        item.status = 'DELIVERED';
        item.deliveredAtMs = record.atMs;
        item.receiptId = data.receiptId;
        item.nextRetryAtMs = null;
        break;
      case 'EXPIRED':
        item.status = 'EXPIRED';
        item.reason = data.reason ?? 'TTL_EXPIRED';
        item.nextRetryAtMs = null;
        break;
      case 'FAILED':
        item.status = 'FAILED';
        item.reason = data.reason ?? item.reason;
        item.nextRetryAtMs = null;
        break;
      case 'DROPPED':
        item.status = 'DROPPED';
        item.reason = data.reason ?? item.reason;
        item.nextRetryAtMs = null;
        break;
      default:
        break;
    }
  }

  function recover() {
    items.clear();
    receipts.clear();
    applied = 0;
    for (const record of store.replay()) apply(record);
    return { items: items.size, receipts: receipts.size, records: applied };
  }
  recover();

  function append(type, key, data, atMs = nowFn()) {
    const record = store.append({ type, key, data, atMs });
    apply(record);
    return record;
  }

  function get(key) {
    const item = items.get(key);
    return item ? cloneJson(item) : null;
  }

  function list({ status = null, activeOnly = false } = {}) {
    let out = [...items.values()];
    if (status) out = out.filter((i) => i.status === status);
    if (activeOnly) out = out.filter((i) => ACTIVE_STATUSES.includes(i.status));
    return out.sort(compareItems).map((i) => cloneJson(i));
  }

  function enqueue(object, { targetId = null, originId = null, dedupeKey = null } = {}) {
    const check = validateInformationObject(object);
    if (!check.ok) throw new Error(`enqueue: ${check.errors.join('; ')}`);
    const dest = targetId ?? object.destination?.id ?? null;
    if (!isStr(dest)) throw new Error('enqueue: targetId requerido');
    const origin = originId ?? object.source?.id ?? null;
    if (!isStr(origin)) throw new Error('enqueue: originId requerido');
    const key = dedupeKey ?? keyOf(object.id, dest);
    const existing = items.get(key);
    if (existing && !['EXPIRED', 'DROPPED'].includes(existing.status)) {
      return {
        status: existing.status === 'DELIVERED' ? 'DUPLICATE_DELIVERED' : 'DUPLICATE',
        key,
        item: cloneJson(existing),
      };
    }
    const at = nowFn();
    append('ENQUEUE', key, {
      objectId: object.id,
      targetId: dest,
      originId: origin,
      priority: object.priority,
      createdAtMs: object.createdAtMs,
      expiresAtMs: object.expiresAtMs ?? null,
      object: cloneJson(object),
      protocol: object.representation?.protocol ?? object.routing?.targetProtocol ?? null,
    }, at);
    return { status: 'ENQUEUED', key, item: get(key) };
  }

  function checkpoint(key, { object = null, currentNodeId = null, protocol = null } = {}) {
    if (!items.has(key)) throw new Error('checkpoint: item desconocido');
    return append('CHECKPOINT', key, {
      object: object ? cloneJson(object) : null,
      currentNodeId,
      protocol,
    });
  }

  function markSegment(key, segment, receipt = null, atMs = nowFn()) {
    if (!items.has(key)) throw new Error('markSegment: item desconocido');
    append('SEGMENT', key, { segment }, atMs);
    if (receipt) append('RECEIPT', key, { receipt }, atMs);
    return get(key);
  }

  function markDelivered(key, receipt, atMs = nowFn()) {
    if (!items.has(key)) throw new Error('markDelivered: item desconocido');
    if (!receipt || receipt.delivered !== true) throw new Error('markDelivered: recibo con delivered=true requerido');
    if (receipt.id) append('RECEIPT', key, { receipt }, atMs);
    append('DELIVERED', key, { receiptId: receipt.id ?? null }, atMs);
    return get(key);
  }

  function defer(key, { reason = 'DEFERRED', retryAtMs = null, currentNodeId = null, protocol = null, status = 'DEFERRED' } = {}) {
    if (!items.has(key)) throw new Error('defer: item desconocido');
    const at = nowFn();
    append('RETRY', key, { reason, retryAtMs, currentNodeId, protocol }, at);
    append('STATUS', key, { status, reason, currentNodeId, protocol }, at);
    return get(key);
  }

  function markFailed(key, { reason = 'FAILED' } = {}) {
    if (!items.has(key)) throw new Error('markFailed: item desconocido');
    append('FAILED', key, { reason });
    return get(key);
  }

  function drop(key, { reason = 'DROPPED' } = {}) {
    if (!items.has(key)) throw new Error('drop: item desconocido');
    append('DROPPED', key, { reason });
    return get(key);
  }

  function expire(atMs = nowFn()) {
    const expired = [];
    for (const item of items.values()) {
      if (!ACTIVE_STATUSES.includes(item.status)) continue;
      if (item.expiresAtMs !== null && atMs >= item.expiresAtMs) {
        append('EXPIRED', item.key, { reason: 'TTL_EXPIRED' }, atMs);
        expired.push(item.key);
      }
    }
    return expired;
  }

  function due(atMs = nowFn()) {
    expire(atMs);
    return list({ activeOnly: true })
      .filter((i) => i.nextRetryAtMs === null || i.nextRetryAtMs <= atMs)
      .sort(compareItems);
  }

  function stats() {
    const counts = Object.fromEntries(ITEM_STATUSES.map((s) => [s, 0]));
    for (const item of items.values()) counts[item.status] = (counts[item.status] ?? 0) + 1;
    return { items: items.size, receipts: receipts.size, records: applied, counts };
  }

  return {
    schema: DURABLE_QUEUE_SCHEMA,
    storeKind: store.kind,
    recover,
    enqueue,
    checkpoint,
    markSegment,
    markDelivered,
    defer,
    markFailed,
    drop,
    expire,
    due,
    get,
    list,
    pending: () => list({ activeOnly: true }),
    receipts: () => [...receipts.values()].map((r) => cloneJson(r)),
    itemCount: () => items.size,
    stats,
    keys: () => [...items.keys()],
  };
}

/**
 * Runtime de propagación con cola durable. Ejecuta un objeto, persiste cada segmento y
 * reanuda desde el checkpoint tras reinicio. No replica a otros nodos.
 * @param {{store:any, registry:any, connectivity:any, adapters:any, now?:() => number,
 *          retryBaseMs?:number, retryMaxMs?:number}} params
 */
export function createDurablePropagationRuntime({
  store, registry, connectivity, adapters, now = () => Date.now(), retryBaseMs = 1000, retryMaxMs = 60000,
} = /** @type {any} */ ({})) {
  if (!store) throw new TypeError('createDurablePropagationRuntime: store requerido');
  const nowFn = typeof now === 'function' ? now : () => now;
  const queue = createDurablePropagationQueue({ store, now: nowFn });
  const runtime = createPropagationRuntime({ registry, connectivity, adapters, now: nowFn });

  const backoffMs = (attempts) => Math.min(retryMaxMs, retryBaseMs * (2 ** Math.min(attempts, 10)));

  async function processItem(key) {
    const item = queue.get(key);
    if (!item) return { key, status: 'UNKNOWN_ITEM' };
    if (item.status === 'DELIVERED') return { key, status: 'ALREADY_DELIVERED', item };
    if (item.expiresAtMs !== null && nowFn() >= item.expiresAtMs) {
      queue.expire(nowFn());
      return { key, status: 'EXPIRED', item: queue.get(key) };
    }
    const startNode = item.currentNodeId ?? item.originId;
    let plan;
    try {
      plan = runtime.planForObject(item.object, {
        originId: startNode,
        targetId: item.targetId,
        linkPolicy: LINK_POLICIES.EXECUTABLE,
      });
    } catch (error) {
      queue.defer(key, { reason: String(error?.message ?? error), retryAtMs: nowFn() + backoffMs(item.attempts), currentNodeId: startNode, protocol: item.protocol });
      return { key, status: 'DEFERRED', reason: 'PLAN_ERROR', item: queue.get(key) };
    }
    if (!plan.feasible) {
      queue.defer(key, { reason: plan.reason ?? 'NO_PLAN', retryAtMs: nowFn() + backoffMs(item.attempts), currentNodeId: startNode, protocol: item.protocol });
      return { key, status: 'DEFERRED', reason: plan.reason ?? 'NO_PLAN', plan, item: queue.get(key) };
    }

    let run;
    try {
      run = await runtime.execute({
        object: item.object,
        plan,
        targetId: item.targetId,
        onSegment: async ({ object, receipt, executed, currentNodeId, protocol, delivered, final }) => {
          queue.checkpoint(key, { object, currentNodeId, protocol });
          queue.markSegment(key, executed, receipt);
          if (final && delivered) queue.markDelivered(key, receipt);
        },
      });
    } catch (error) {
      queue.markFailed(key, { reason: String(error?.message ?? error) });
      return { key, status: 'FAILED', error: String(error?.message ?? error), item: queue.get(key) };
    }

    const current = queue.get(key);
    if (current?.status === 'DELIVERED') return { key, status: 'DELIVERED', run, item: current };
    if (run.status === 'DELIVERED') {
      const receipt = [...run.receipts].reverse().find((r) => r.delivered === true);
      if (receipt) {
        queue.markDelivered(key, receipt);
        return { key, status: 'DELIVERED', run, item: queue.get(key) };
      }
      queue.markFailed(key, { reason: 'DELIVERED_WITHOUT_RECEIPT' });
      return { key, status: 'FAILED', reason: 'DELIVERED_WITHOUT_RECEIPT', run, item: queue.get(key) };
    }
    queue.defer(key, {
      reason: run.reason ?? run.status,
      retryAtMs: nowFn() + backoffMs(current?.attempts ?? item.attempts),
      currentNodeId: run.finalNodeId,
      protocol: run.finalProtocol,
      status: run.status === 'IN_TRANSIT' ? 'IN_TRANSIT' : 'DEFERRED',
    });
    return { key, status: run.status, run, item: queue.get(key) };
  }

  function enqueue(object, options = {}) {
    return queue.enqueue(object, options);
  }

  async function processQueue({ limit = 10, atMs = null } = {}) {
    const at = atMs ?? nowFn();
    const due = queue.due(at).slice(0, limit);
    const results = [];
    for (const item of due) results.push(await processItem(item.key));
    return results;
  }

  async function processNext({ atMs = null } = {}) {
    const due = queue.due(atMs ?? nowFn());
    if (due.length === 0) return null;
    return processItem(due[0].key);
  }

  async function recoverAndResume({ limit = 10, atMs = null } = {}) {
    const recovered = queue.recover();
    const results = await processQueue({ limit, atMs });
    return { recovered, results };
  }

  function snapshot(at = nowFn()) {
    const runtimeSnapshot = runtime.snapshot(at);
    const stats = queue.stats();
    return Object.freeze({
      schema: 'senda.durable-runtime-snapshot/v1',
      generatedAt: at,
      durability: Object.freeze({
        localDurable: true,
        distributedReplication: false,
        backend: store.kind,
        note: 'Persistencia local verificable; la replicación entre nodos no está implementada en este módulo.',
      }),
      runtime: runtimeSnapshot,
      durable: Object.freeze({
        schema: DURABLE_QUEUE_SCHEMA,
        backend: store.kind,
        stats,
        items: queue.list(),
        receipts: queue.receipts(),
      }),
      health: Object.freeze({
        backend: store.kind,
        pending: stats.counts.QUEUED + stats.counts.IN_TRANSIT + stats.counts.DEFERRED,
        delivered: stats.counts.DELIVERED,
        deferred: stats.counts.DEFERRED,
        expired: stats.counts.EXPIRED,
        failed: stats.counts.FAILED,
        receipts: stats.receipts,
        distributedReplication: false,
      }),
    });
  }

  return {
    runtime,
    queue,
    store,
    durability: Object.freeze({ localDurable: true, distributedReplication: false, backend: store.kind }),
    enqueue,
    processItem,
    processQueue,
    processNext,
    recoverAndResume,
    expire: (at) => queue.expire(at),
    snapshot,
    receipts: () => queue.receipts(),
  };
}
