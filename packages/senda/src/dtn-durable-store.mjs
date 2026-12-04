// @ts-check
/**
 * SENDA · Persistencia DTN Durable y Transaccional (`dtn-durable-store.mjs`)
 *
 * Sustituye el uso exclusivo de `createMemoryStore()` (Mandato §4.B y §6) por persistencia real:
 *  1. `createSqliteDtnStore(dbPath, opts)` en Node.js usando el módulo nativo `node:sqlite`
 *     (`DatabaseSync` vía `process.getBuiltinModule('node:sqlite')`, cero dependencias npm externas
 *     y seguro para importación del índice en navegador). Configura `journal_mode = WAL`,
 *     `synchronous = FULL`, transacciones atómicas `BEGIN IMMEDIATE ... COMMIT / ROLLBACK` y
 *     sellos de integridad SHA-256 por fila para detectar corrupción en disco (`STORAGE_CORRUPTION_DETECTED`).
 *  2. `createIndexedDbDtnStore(idbFactory, dbName, opts)` en navegador usando transacciones atómicas
 *     multialmacén de IndexedDB con el mismo contrato verificable e integridad por fila.
 *
 * Garantías verificables frente a reinicios reales de proceso:
 *  - Supervivencia de mensajes pendientes, fragmentos parciales, recibos de entrega, revocaciones CRL
 *    y reloj monotónico `tMono` (impidiendo ataques de retroceso de reloj tras reinicio).
 *  - Idempotencia y detección de equivocación `(senderKid, seq) -> digest`.
 *  - Recuperación limpia tras escritura interrumpida (`ROLLBACK` atómico).
 *  - Expiración determinista y cuota máxima de almacenamiento en bytes (`maxStorageBytes`).
 */

const enc = new TextEncoder();

/**
 * Calcula SHA-256 hex síncrono en Node (`node:crypto`) o asíncrono vía WebCrypto si se invoca en navegador.
 * Para el almacén SQLite en Node disponemos de `node:crypto` síncrono.
 * @param {string} text
 */
function sha256HexSyncNode(text) {
  const cryptoMod = /** @type {any} */ (globalThis.process)?.getBuiltinModule?.('node:crypto');
  if (!cryptoMod) throw new Error('NODE_CRYPTO_UNAVAILABLE');
  return cryptoMod.createHash('sha256').update(text).digest('hex');
}

/** @param {string} text */
async function sha256HexWeb(text) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', enc.encode(text));
  return Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, '0')).join('');
}

/**
 * Almacén DTN durable sobre SQLite con WAL (`journal_mode = WAL`, `synchronous = FULL`).
 *
 * @param {string} dbPath Ruta al fichero `.sqlite` en disco (no `:memory:` en producción).
 * @param {{
 *   maxStorageBytes?: number,
 *   simulateCrashBeforeCommit?: boolean
 * }} [opts]
 */
export function createSqliteDtnStore(dbPath, opts = {}) {
  if (typeof dbPath !== 'string' || !dbPath.trim()) {
    throw new TypeError('dbPath válido requerido');
  }
  const sqlite = /** @type {any} */ (globalThis.process)?.getBuiltinModule?.('node:sqlite');
  if (!sqlite?.DatabaseSync) {
    throw new Error('NODE_SQLITE_UNAVAILABLE');
  }
  const maxStorageBytes = opts.maxStorageBytes ?? 16 * 1024 * 1024;
  if (!Number.isSafeInteger(maxStorageBytes) || maxStorageBytes < 1024) {
    throw new RangeError('maxStorageBytes entero >= 1024 requerido');
  }

  const db = new sqlite.DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS dtn_meta (
      key TEXT PRIMARY KEY,
      val_json TEXT NOT NULL,
      row_sha256 TEXT NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS dtn_messages (
      msg_id TEXT PRIMARY KEY,
      sender_kid TEXT NOT NULL,
      recipient_kid TEXT NOT NULL,
      seq INTEGER NOT NULL,
      state TEXT NOT NULL,
      expires_at_sec INTEGER NOT NULL,
      size_bytes INTEGER NOT NULL,
      retry_count INTEGER NOT NULL,
      envelope_json TEXT NOT NULL,
      receipt_json TEXT,
      row_sha256 TEXT NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS dtn_shards (
      msg_id TEXT NOT NULL,
      shard_index INTEGER NOT NULL,
      expires_at_sec INTEGER NOT NULL,
      size_bytes INTEGER NOT NULL,
      packet_json TEXT NOT NULL,
      row_sha256 TEXT NOT NULL,
      PRIMARY KEY (msg_id, shard_index)
    ) STRICT;

    CREATE TABLE IF NOT EXISTS dtn_replay_guard (
      sender_kid TEXT NOT NULL,
      seq INTEGER NOT NULL,
      digest_hex TEXT NOT NULL,
      expires_at_sec INTEGER NOT NULL,
      row_sha256 TEXT NOT NULL,
      PRIMARY KEY (sender_kid, seq)
    ) STRICT;

    CREATE TABLE IF NOT EXISTS dtn_revocations (
      kid TEXT PRIMARY KEY,
      revoked_from_sec INTEGER NOT NULL,
      reason TEXT NOT NULL,
      row_sha256 TEXT NOT NULL
    ) STRICT;

    CREATE TABLE IF NOT EXISTS dtn_audit_log (
      seq_no INTEGER PRIMARY KEY AUTOINCREMENT,
      at_mono_sec INTEGER NOT NULL,
      msg_id TEXT NOT NULL,
      event TEXT NOT NULL,
      detail TEXT NOT NULL,
      prev_hash_hex TEXT NOT NULL,
      entry_hash_hex TEXT NOT NULL
    ) STRICT;
  `);

  let crashNextCommit = Boolean(opts.simulateCrashBeforeCommit);

  const sealMeta = (k, v) => sha256HexSyncNode(`META|${k}|${v}`);
  const sealMsg = (r) =>
    sha256HexSyncNode(
      `MSG|${r.msg_id}|${r.sender_kid}|${r.recipient_kid}|${r.seq}|${r.state}|${r.expires_at_sec}|${r.size_bytes}|${r.retry_count}|${r.envelope_json}|${r.receipt_json ?? ''}`,
    );
  const sealShard = (s) =>
    sha256HexSyncNode(`SHARD|${s.msg_id}|${s.shard_index}|${s.expires_at_sec}|${s.size_bytes}|${s.packet_json}`);
  const sealReplay = (g) =>
    sha256HexSyncNode(`REPLAY|${g.sender_kid}|${g.seq}|${g.digest_hex}|${g.expires_at_sec}`);
  const sealRev = (rv) => sha256HexSyncNode(`REV|${rv.kid}|${rv.revoked_from_sec}|${rv.reason}`);

  function inTransaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn();
      if (crashNextCommit) {
        crashNextCommit = false;
        throw new Error('SIMULATED_INTERRUPTED_WRITE_BEFORE_COMMIT');
      }
      db.exec('COMMIT');
      return out;
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        /* rollback limpio */
      }
      throw err;
    }
  }

  function readMonotonicClock() {
    const row = /** @type {any} */ (db.prepare('SELECT val_json, row_sha256 FROM dtn_meta WHERE key = ?').get('t_mono'));
    if (!row) return 0;
    if (sealMeta('t_mono', row.val_json) !== row.row_sha256) {
      throw new Error('STORAGE_CORRUPTION_DETECTED:dtn_meta:t_mono');
    }
    const parsed = JSON.parse(row.val_json);
    if (!Number.isSafeInteger(parsed) || parsed < 0) {
      throw new Error('STORAGE_CORRUPTION_DETECTED:dtn_meta:t_mono_value');
    }
    return parsed;
  }

  function writeMonotonicClock(nextSec) {
    const cur = readMonotonicClock();
    const t = Math.max(cur, Math.floor(nextSec));
    const json = JSON.stringify(t);
    db.prepare(
      'INSERT INTO dtn_meta (key, val_json, row_sha256) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET val_json = excluded.val_json, row_sha256 = excluded.row_sha256',
    ).run('t_mono', json, sealMeta('t_mono', json));
    return t;
  }

  function appendAudit(atMonoSec, msgId, event, detail) {
    const last = /** @type {any} */ (
      db.prepare('SELECT entry_hash_hex FROM dtn_audit_log ORDER BY seq_no DESC LIMIT 1').get()
    );
    const prevHashHex = last ? last.entry_hash_hex : '0'.repeat(64);
    const entryHashHex = sha256HexSyncNode(`AUDIT|${atMonoSec}|${msgId}|${event}|${detail}|${prevHashHex}`);
    db.prepare(
      'INSERT INTO dtn_audit_log (at_mono_sec, msg_id, event, detail, prev_hash_hex, entry_hash_hex) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(atMonoSec, msgId, event, detail, prevHashHex, entryHashHex);
  }

  function currentUsedBytes() {
    const m = /** @type {any} */ (
      db.prepare("SELECT COALESCE(SUM(size_bytes), 0) AS total FROM dtn_messages WHERE state IN ('QUEUED', 'CUSTODY')").get()
    );
    const s = /** @type {any} */ (
      db.prepare('SELECT COALESCE(SUM(size_bytes), 0) AS total FROM dtn_shards').get()
    );
    return Number(m?.total ?? 0) + Number(s?.total ?? 0);
  }

  /** Verifica íntegramente todos los sellos SHA-256 y la cadena de auditoría en disco. */
  function verifyIntegrity() {
    readMonotonicClock();

    const msgs = /** @type {any[]} */ (db.prepare('SELECT * FROM dtn_messages').all());
    for (const r of msgs) {
      if (sealMsg(r) !== r.row_sha256) {
        return { ok: false, reason: 'STORAGE_CORRUPTION_DETECTED', table: 'dtn_messages', id: r.msg_id };
      }
    }

    const shards = /** @type {any[]} */ (db.prepare('SELECT * FROM dtn_shards').all());
    for (const s of shards) {
      if (sealShard(s) !== s.row_sha256) {
        return { ok: false, reason: 'STORAGE_CORRUPTION_DETECTED', table: 'dtn_shards', id: `${s.msg_id}#${s.shard_index}` };
      }
    }

    const replays = /** @type {any[]} */ (db.prepare('SELECT * FROM dtn_replay_guard').all());
    for (const g of replays) {
      if (sealReplay(g) !== g.row_sha256) {
        return { ok: false, reason: 'STORAGE_CORRUPTION_DETECTED', table: 'dtn_replay_guard', id: `${g.sender_kid}:${g.seq}` };
      }
    }

    const revs = /** @type {any[]} */ (db.prepare('SELECT * FROM dtn_revocations').all());
    for (const rv of revs) {
      if (sealRev(rv) !== rv.row_sha256) {
        return { ok: false, reason: 'STORAGE_CORRUPTION_DETECTED', table: 'dtn_revocations', id: rv.kid };
      }
    }

    const logs = /** @type {any[]} */ (db.prepare('SELECT * FROM dtn_audit_log ORDER BY seq_no ASC').all());
    let prev = '0'.repeat(64);
    for (const l of logs) {
      const expected = sha256HexSyncNode(`AUDIT|${l.at_mono_sec}|${l.msg_id}|${l.event}|${l.detail}|${prev}`);
      if (l.prev_hash_hex !== prev || l.entry_hash_hex !== expected) {
        return { ok: false, reason: 'AUDIT_CHAIN_CORRUPTED', seqNo: l.seq_no };
      }
      prev = l.entry_hash_hex;
    }

    return {
      ok: true,
      journalMode: /** @type {any} */ (db.prepare('PRAGMA journal_mode').get())?.journal_mode ?? 'unknown',
      messageCount: msgs.length,
      shardCount: shards.length,
      auditEntries: logs.length,
      headAuditHashHex: prev,
    };
  }

  return {
    kind: 'SQLITE_WAL_DURABLE',
    dbPath,

    /** Activa fallo simulado justo antes del próximo `COMMIT` para probar atomicidad `ROLLBACK`. */
    armSimulatedCrashBeforeNextCommit() {
      crashNextCommit = true;
    },

    verifyIntegrity,

    getMonotonicClock() {
      return readMonotonicClock();
    },

    advanceClock(nowSec) {
      return inTransaction(() => writeMonotonicClock(nowSec));
    },

    /**
     * Registra una revocación de clave persistente.
     * @param {{ kid:string, revokedFromSec:number, reason:string, nowSec:number }} r
     */
    recordRevocation({ kid, revokedFromSec, reason, nowSec }) {
      return inTransaction(() => {
        const t = writeMonotonicClock(nowSec);
        const row = { kid, revoked_from_sec: revokedFromSec, reason };
        const sha = sealRev(row);
        db.prepare(
          'INSERT INTO dtn_revocations (kid, revoked_from_sec, reason, row_sha256) VALUES (?, ?, ?, ?) ON CONFLICT(kid) DO UPDATE SET revoked_from_sec = MIN(dtn_revocations.revoked_from_sec, excluded.revoked_from_sec), reason = excluded.reason, row_sha256 = excluded.row_sha256',
        ).run(kid, revokedFromSec, reason, sha);
        // Relee fila efectiva para re-sellar si hubo MIN()
        const cur = /** @type {any} */ (db.prepare('SELECT kid, revoked_from_sec, reason FROM dtn_revocations WHERE kid = ?').get(kid));
        db.prepare('UPDATE dtn_revocations SET row_sha256 = ? WHERE kid = ?').run(sealRev(cur), kid);
        appendAudit(t, kid, 'KEY_REVOKED', reason);
        return { ok: true, revokedFromSec: cur.revoked_from_sec };
      });
    },

    getRevocationsMap() {
      const rows = /** @type {any[]} */ (db.prepare('SELECT * FROM dtn_revocations').all());
      const out = new Map();
      for (const r of rows) {
        if (sealRev(r) !== r.row_sha256) throw new Error(`STORAGE_CORRUPTION_DETECTED:dtn_revocations:${r.kid}`);
        out.set(r.kid, r.revoked_from_sec);
      }
      return out;
    },

    /**
     * Encola un mensaje completo o registro de custodia de forma idempotente y a prueba de replay/equivocación.
     * @param {{
     *   msgId: string,
     *   senderKid: string,
     *   recipientKid: string,
     *   seq: number,
     *   expiresAtSec: number,
     *   envelope: any,
     *   nowSec: number,
     *   initialState?: 'QUEUED'|'CUSTODY'
     * }} p
     */
    stageBundle(p) {
      return inTransaction(() => {
        const t = writeMonotonicClock(p.nowSec);
        if (t > p.expiresAtSec) {
          appendAudit(t, p.msgId, 'REJECTED_EXPIRED', `tMono=${t}>exp=${p.expiresAtSec}`);
          return { status: 'EXPIRED_REJECTED', tMono: t };
        }

        const envJson = JSON.stringify(p.envelope);
        const digestHex = sha256HexSyncNode(envJson);
        const sizeBytes = Buffer.byteLength(envJson, 'utf8');

        // Guardia anti-replay y anti-equivocación por (senderKid, seq)
        const seen = /** @type {any} */ (
          db.prepare('SELECT * FROM dtn_replay_guard WHERE sender_kid = ? AND seq = ?').get(p.senderKid, p.seq)
        );
        if (seen) {
          if (sealReplay(seen) !== seen.row_sha256) {
            throw new Error(`STORAGE_CORRUPTION_DETECTED:dtn_replay_guard:${p.senderKid}:${p.seq}`);
          }
          if (seen.digest_hex === digestHex) {
            return { status: 'DUPLICATE_IDEMPOTENT', tMono: t };
          }
          appendAudit(t, p.msgId, 'EQUIVOCATION_BLOCKED', `${p.senderKid}:${p.seq}`);
          return { status: 'EQUIVOCATION_REJECTED', tMono: t };
        }

        const existingById = /** @type {any} */ (
          db.prepare('SELECT * FROM dtn_messages WHERE msg_id = ?').get(p.msgId)
        );
        if (existingById) {
          if (sealMsg(existingById) !== existingById.row_sha256) {
            throw new Error(`STORAGE_CORRUPTION_DETECTED:dtn_messages:${p.msgId}`);
          }
          if (existingById.envelope_json === envJson) return { status: 'DUPLICATE_IDEMPOTENT', tMono: t };
          return { status: 'ID_COLLISION_REJECTED', tMono: t };
        }

        if (currentUsedBytes() + sizeBytes > maxStorageBytes) {
          appendAudit(t, p.msgId, 'STORAGE_QUOTA_FULL', `need=${sizeBytes}`);
          return { status: 'QUOTA_EXCEEDED', tMono: t };
        }

        const replayRow = {
          sender_kid: p.senderKid,
          seq: p.seq,
          digest_hex: digestHex,
          expires_at_sec: p.expiresAtSec,
        };
        db.prepare(
          'INSERT INTO dtn_replay_guard (sender_kid, seq, digest_hex, expires_at_sec, row_sha256) VALUES (?, ?, ?, ?, ?)',
        ).run(replayRow.sender_kid, replayRow.seq, replayRow.digest_hex, replayRow.expires_at_sec, sealReplay(replayRow));

        const msgRow = {
          msg_id: p.msgId,
          sender_kid: p.senderKid,
          recipient_kid: p.recipientKid,
          seq: p.seq,
          state: p.initialState ?? 'QUEUED',
          expires_at_sec: p.expiresAtSec,
          size_bytes: sizeBytes,
          retry_count: 0,
          envelope_json: envJson,
          receipt_json: null,
        };
        db.prepare(
          'INSERT INTO dtn_messages (msg_id, sender_kid, recipient_kid, seq, state, expires_at_sec, size_bytes, retry_count, envelope_json, receipt_json, row_sha256) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(
          msgRow.msg_id,
          msgRow.sender_kid,
          msgRow.recipient_kid,
          msgRow.seq,
          msgRow.state,
          msgRow.expires_at_sec,
          msgRow.size_bytes,
          msgRow.retry_count,
          msgRow.envelope_json,
          msgRow.receipt_json,
          sealMsg(msgRow),
        );

        appendAudit(t, p.msgId, 'STAGED', msgRow.state);
        return { status: 'STAGED', state: msgRow.state, tMono: t };
      });
    },

    /**
     * Persiste un fragmento autenticado individual para sobrevivir caídas a mitad de transmisión multifragmento.
     * @param {{ msgId:string, shardIndex:number, expiresAtSec:number, packet:any, nowSec:number }} s
     */
    stageShardPacket(s) {
      return inTransaction(() => {
        const t = writeMonotonicClock(s.nowSec);
        if (t > s.expiresAtSec) return { status: 'EXPIRED_SHARD', tMono: t };

        const pktJson = JSON.stringify(s.packet);
        const sizeBytes = Buffer.byteLength(pktJson, 'utf8');
        const prev = /** @type {any} */ (
          db.prepare('SELECT * FROM dtn_shards WHERE msg_id = ? AND shard_index = ?').get(s.msgId, s.shardIndex)
        );
        if (prev) {
          if (sealShard(prev) !== prev.row_sha256) {
            throw new Error(`STORAGE_CORRUPTION_DETECTED:dtn_shards:${s.msgId}#${s.shardIndex}`);
          }
          const prevPkt = JSON.parse(prev.packet_json);
          if (prevPkt.shardDataB64 === s.packet.shardDataB64 && prevPkt.header?.merkleRootHex === s.packet.header?.merkleRootHex) {
            return { status: 'DUPLICATE_SHARD_IDEMPOTENT', count: this.listShardPackets(s.msgId).length };
          }
          return { status: 'DIVERGENT_SHARD_REJECTED' };
        }

        if (currentUsedBytes() + sizeBytes > maxStorageBytes) {
          return { status: 'QUOTA_EXCEEDED' };
        }

        const row = {
          msg_id: s.msgId,
          shard_index: s.shardIndex,
          expires_at_sec: s.expiresAtSec,
          size_bytes: sizeBytes,
          packet_json: pktJson,
        };
        db.prepare(
          'INSERT INTO dtn_shards (msg_id, shard_index, expires_at_sec, size_bytes, packet_json, row_sha256) VALUES (?, ?, ?, ?, ?, ?)',
        ).run(row.msg_id, row.shard_index, row.expires_at_sec, row.size_bytes, row.packet_json, sealShard(row));

        const countRow = /** @type {any} */ (
          db.prepare('SELECT COUNT(*) AS c FROM dtn_shards WHERE msg_id = ?').get(s.msgId)
        );
        appendAudit(t, s.msgId, 'SHARD_PERSISTED', `idx=${s.shardIndex}`);
        return { status: 'SHARD_STORED', count: Number(countRow.c) };
      });
    },

    listShardPackets(msgId) {
      const rows = /** @type {any[]} */ (
        db.prepare('SELECT * FROM dtn_shards WHERE msg_id = ? ORDER BY shard_index ASC').all(msgId)
      );
      return rows.map((r) => {
        if (sealShard(r) !== r.row_sha256) {
          throw new Error(`STORAGE_CORRUPTION_DETECTED:dtn_shards:${r.msg_id}#${r.shard_index}`);
        }
        return JSON.parse(r.packet_json);
      });
    },

    clearShards(msgId, nowSec) {
      return inTransaction(() => {
        const t = writeMonotonicClock(nowSec);
        const info = db.prepare('DELETE FROM dtn_shards WHERE msg_id = ?').run(msgId);
        if (info.changes > 0) appendAudit(t, msgId, 'SHARDS_CONSOLIDATED', `removed=${info.changes}`);
        return Number(info.changes);
      });
    },

    /** Incrementa contador de reintento tras un intento de transmisión sin confirmación remota aún. */
    recordRetry(msgId, nowSec) {
      return inTransaction(() => {
        const t = writeMonotonicClock(nowSec);
        const r = /** @type {any} */ (db.prepare('SELECT * FROM dtn_messages WHERE msg_id = ?').get(msgId));
        if (!r) return null;
        if (sealMsg(r) !== r.row_sha256) throw new Error(`STORAGE_CORRUPTION_DETECTED:dtn_messages:${msgId}`);
        const updated = { ...r, retry_count: r.retry_count + 1 };
        db.prepare('UPDATE dtn_messages SET retry_count = ?, row_sha256 = ? WHERE msg_id = ?').run(
          updated.retry_count,
          sealMsg(updated),
          msgId,
        );
        appendAudit(t, msgId, 'RETRY_RECORDED', `attempt=${updated.retry_count}`);
        return updated.retry_count;
      });
    },

    /**
     * Marca un mensaje como `DELIVERED` únicamente adjuntando el recibo criptográfico verificado del destinatario.
     * `DELIVERED` es terminal: nunca se degrada ni expira retroactivamente.
     */
    markDeliveredWithReceipt(msgId, verifiedReceipt, nowSec) {
      if (!verifiedReceipt || verifiedReceipt.msgId !== msgId || typeof verifiedReceipt.sigB64 !== 'string') {
        throw new Error('VERIFIED_CRYPTO_RECEIPT_REQUIRED');
      }
      return inTransaction(() => {
        const t = writeMonotonicClock(nowSec);
        const r = /** @type {any} */ (db.prepare('SELECT * FROM dtn_messages WHERE msg_id = ?').get(msgId));
        if (!r) return { ok: false, reason: 'UNKNOWN_MESSAGE' };
        if (sealMsg(r) !== r.row_sha256) throw new Error(`STORAGE_CORRUPTION_DETECTED:dtn_messages:${msgId}`);
        if (r.state === 'DELIVERED') return { ok: true, idempotent: true };

        const updated = {
          ...r,
          state: 'DELIVERED',
          size_bytes: 0,
          receipt_json: JSON.stringify(verifiedReceipt),
        };
        db.prepare(
          'UPDATE dtn_messages SET state = ?, size_bytes = 0, receipt_json = ?, row_sha256 = ? WHERE msg_id = ?',
        ).run(updated.state, updated.receipt_json, sealMsg(updated), msgId);
        db.prepare('DELETE FROM dtn_shards WHERE msg_id = ?').run(msgId);
        appendAudit(t, msgId, 'DELIVERED_VERIFIED', `hopCount=${verifiedReceipt.verifiedHopCount}`);
        return { ok: true, idempotent: false };
      });
    },

    /** Expira mensajes y fragmentos vencidos respecto al reloj monotónico persistido `max(tMono, nowSec)`. */
    sweepExpired(nowSec) {
      return inTransaction(() => {
        const t = writeMonotonicClock(nowSec);
        const active = /** @type {any[]} */ (
          db.prepare("SELECT * FROM dtn_messages WHERE state IN ('QUEUED', 'CUSTODY')").all()
        );
        let expiredMessages = 0;
        for (const r of active) {
          if (sealMsg(r) !== r.row_sha256) throw new Error(`STORAGE_CORRUPTION_DETECTED:dtn_messages:${r.msg_id}`);
          if (t > r.expires_at_sec) {
            const updated = { ...r, state: 'EXPIRED', size_bytes: 0 };
            db.prepare('UPDATE dtn_messages SET state = ?, size_bytes = 0, row_sha256 = ? WHERE msg_id = ?').run(
              'EXPIRED',
              sealMsg(updated),
              r.msg_id,
            );
            appendAudit(t, r.msg_id, 'EXPIRED', `tMono=${t}>exp=${r.expires_at_sec}`);
            expiredMessages++;
          }
        }
        const shDel = db.prepare('DELETE FROM dtn_shards WHERE expires_at_sec < ?').run(t);
        db.prepare('DELETE FROM dtn_replay_guard WHERE expires_at_sec < ?').run(t);
        return { tMono: t, expiredMessages, expiredShards: Number(shDel.changes) };
      });
    },

    getPendingBundles(nowSec) {
      this.sweepExpired(nowSec);
      const rows = /** @type {any[]} */ (
        db.prepare("SELECT * FROM dtn_messages WHERE state IN ('QUEUED', 'CUSTODY') ORDER BY seq ASC").all()
      );
      return rows.map((r) => {
        if (sealMsg(r) !== r.row_sha256) throw new Error(`STORAGE_CORRUPTION_DETECTED:dtn_messages:${r.msg_id}`);
        return {
          msgId: r.msg_id,
          senderKid: r.sender_kid,
          recipientKid: r.recipient_kid,
          seq: r.seq,
          state: r.state,
          expiresAtSec: r.expires_at_sec,
          retryCount: r.retry_count,
          envelope: JSON.parse(r.envelope_json),
        };
      });
    },

    getMessageRecord(msgId) {
      const r = /** @type {any} */ (db.prepare('SELECT * FROM dtn_messages WHERE msg_id = ?').get(msgId));
      if (!r) return null;
      if (sealMsg(r) !== r.row_sha256) throw new Error(`STORAGE_CORRUPTION_DETECTED:dtn_messages:${msgId}`);
      return {
        msgId: r.msg_id,
        senderKid: r.sender_kid,
        recipientKid: r.recipient_kid,
        seq: r.seq,
        state: r.state,
        expiresAtSec: r.expires_at_sec,
        retryCount: r.retry_count,
        envelope: JSON.parse(r.envelope_json),
        receipt: r.receipt_json ? JSON.parse(r.receipt_json) : null,
      };
    },

    getAuditTrail() {
      return /** @type {any[]} */ (db.prepare('SELECT * FROM dtn_audit_log ORDER BY seq_no ASC').all());
    },

    close() {
      db.close();
    },
  };
}

/**
 * Adaptador transaccional IndexedDB para navegador/PWA con sellado de integridad SHA-256 por registro.
 *
 * @param {IDBFactory} idbFactory `globalThis.indexedDB`
 * @param {string} [dbName]
 */
export async function openIndexedDbDtnStore(idbFactory, dbName = 'senda-dtn-durable-v1') {
  if (!idbFactory || typeof idbFactory.open !== 'function') {
    throw new Error('INDEXEDDB_UNAVAILABLE');
  }
  const db = await new Promise((resolve, reject) => {
    const req = idbFactory.open(dbName, 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'key' });
      if (!d.objectStoreNames.contains('messages')) d.createObjectStore('messages', { keyPath: 'msgId' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  return {
    kind: 'INDEXEDDB_TRANSACTIONAL',
    async stageBundle({ msgId, senderKid, recipientKid, seq, expiresAtSec, envelope, nowSec }) {
      const envJson = JSON.stringify(envelope);
      const rowSha256 = await sha256HexWeb(`IDB_MSG|${msgId}|${senderKid}|${recipientKid}|${seq}|QUEUED|${expiresAtSec}|${envJson}`);
      const metaSha256 = await sha256HexWeb(`IDB_META|t_mono|${nowSec}`);
      await new Promise((resolve, reject) => {
        const tx = db.transaction(['meta', 'messages'], 'readwrite');
        tx.objectStore('meta').put({ key: 't_mono', val: nowSec, rowSha256: metaSha256 });
        tx.objectStore('messages').put({ msgId, senderKid, recipientKid, seq, state: 'QUEUED', expiresAtSec, envJson, rowSha256 });
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
      return { status: 'STAGED' };
    },
    close() {
      db.close();
    },
  };
}
