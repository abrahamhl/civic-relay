/**
 * Almacenar-transportar-reenviar (DTN) entre teléfonos.
 *
 * Cada teléfono con SENDA guarda sobres CIFRADOS de otros y los entrega al cruzarse con
 * otro teléfono por cualquier medio: sonido, archivo por Quick Share/AirDrop/Bluetooth,
 * Wi-Fi local, USB. Funciona con cero infraestructura.
 *
 * Protocolo de sincronización (anti-entropía, 2 pasos):
 *   1. Cada par envía su RESUMEN: ids que tiene + recibos de entrega que conoce.
 *   2. Cada par envía lo que al otro le falta, por orden: dirigido a ese par → prioridad
 *      (SOS primero) → caducidad más cercana; dentro de un presupuesto de bytes.
 * Control de inundación: «spray-and-wait» binario (cada sobre nace con L copias; al
 * pasarlo se reparte la mitad; con 1 copia solo se entrega al destinatario). Las copias
 * solo se descuentan cuando el transporte confirma la entrega (reserve/commit), no al
 * preparar el paquete.
 * Recibos: el destinatario publica el secreto de acuse; cualquiera verifica su hash
 * contra la cabecera y BORRA sus copias. Un recibo sin sobre se guarda en CUARENTENA:
 * no se considera verificado ni suprime la entrega hasta que llegue el sobre.
 */
import { ackHashOf, validateEnvelopeShape, MAX_ENVELOPE_BYTES, MAX_TTL_S } from './envelope.mjs';
import { unb64 } from './b64.mjs';

export const BUNDLE_FORMAT = 'senda-bundle/1';
export const MAX_PENDING_RECEIPTS = 1024;
export const MAX_VERIFIED_RECEIPTS = 8192;
const MAX_PENDING_SECRETS_PER_ID = 2;
const MAX_BROADCAST_BYTES = 16 * 1024;
const MAX_BROADCASTS = 200;
const MAX_COPIES = 4096;
const MAX_WRAP_BYTES = 160 * 1024;
const MAX_RECEIPT_WRAPS = 256;
const MAX_BLIND_DROPS = 64;
const HEX = (n) => new RegExp(`^[0-9a-f]{${n}}$`);
/**
 * «Sobre exterior» opcional que viaja pegado al sobre: un evento de buzón ya firmado y cifrado por el REMITENTE
 * (nostr-mailbox.mjs), opaco para quien transporta. Así un transportista que gana Internet solo lo reenvía tal cual:
 * no necesita saber nada del destinatario ni usar ningún buzón que revele quién recibe. Aquí solo se valida la forma;
 * la firma la comprueba el relé que lo recibe.
 */
export function isWrapShape(w) {
  if (!w || typeof w !== 'object' || w.kind !== 1059) return false;
  if (!HEX(64).test(w.id ?? '') || !HEX(64).test(w.pubkey ?? '') || !HEX(128).test(w.sig ?? '')) return false;
  if (!Number.isSafeInteger(w.created_at) || !Array.isArray(w.tags) || typeof w.content !== 'string') return false;
  return JSON.stringify(w).length <= MAX_WRAP_BYTES;
}

export function createBundleStore({
  owner,
  /** Alias propios además de `owner` (p. ej. etiquetas de época EFS). Función → array de strings. */
  ownAliases = null,
  quotaBytes = 8 * 1024 * 1024,
  initialCopies = 8,
  maxHops = 24,
  maxEnvelopeBytes = MAX_ENVELOPE_BYTES,
  maxTtlS = MAX_TTL_S,
  maxVerifiedReceipts = MAX_VERIFIED_RECEIPTS,
  maxPendingReceipts = MAX_PENDING_RECEIPTS,
  pendingReceiptTtlS = 7 * 86400,
  maxIngestEnvelopes = 1000,
  maxIngestReceipts = 5000,
} = {}) {
  const items = new Map();        // id → {env, copies, hops, size, storedAt, wrap?}
  // Direcciones propias: huella estática + alias vivos (EFS). Las etiquetas de época las conoce un par solo
  // si sincroniza DIRECTAMENTE conmigo (igual que ya conoce `owner`); las mulas intermedias no las ven.
  const aliasList = () => { try { const a = typeof ownAliases === 'function' ? ownAliases() : []; return Array.isArray(a) ? a.filter((x) => typeof x === 'string').slice(0, 200) : []; } catch { return []; } };
  const isMine = (to) => to === owner || aliasList().includes(to);
  const receipts = new Map();     // id → ackSecret (verificado con el sobre)
  const pending = new Map();      // id → Map<ackSecret, expiresAt> (recibido sin sobre: cuarentena)
  const receiptWraps = new Map(); // id → {wrap, own} (evento Nostr kind 1059 de recibo para transporte ciego)
  const blindDrops = new Map();   // evId → {ev, expiresAt} (eventos Nostr kind 1059 bajados por pasarela para pares sin red)
  const broadcasts = new Map();   // id → {payload, expiresAt}: alertas/órdenes FIRMADAS (públicas) para toda una zona
  const encoder = new TextEncoder();
  let used = 0;

  const size = (env) => encoder.encode(JSON.stringify(env)).length;
  const isId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{22}$/.test(id) && unb64(id).length === 16;
  const isSecret = (s) => typeof s === 'string' && s.length === 22 && /^[A-Za-z0-9_-]+$/.test(s) && unb64(s).length === 16;

  function rememberReceiptWrap(id, wrap, own = false) {
    if (!wrap || !isWrapShape(wrap)) return false;
    const prev = receiptWraps.get(id);
    if (prev) { prev.own = prev.own || !!own; return true; }
    if (receiptWraps.size >= MAX_RECEIPT_WRAPS) {
      const victim = [...receiptWraps.entries()].find(([, v]) => !v.own)?.[0] ?? receiptWraps.keys().next().value;
      if (victim) receiptWraps.delete(victim);
    }
    receiptWraps.set(id, { wrap, own: !!own });
    return true;
  }

  function rememberVerified(id, secret) {
    if (receipts.has(id)) return false;
    if (receipts.size >= maxVerifiedReceipts) receipts.delete(receipts.keys().next().value);
    receipts.set(id, secret);
    pending.delete(id);
    return true;
  }

  function addPending(id, secret, now) {
    if (!isId(id) || !isSecret(secret)) return false;
    let group = pending.get(id);
    if (!group) {
      if (pending.size >= maxPendingReceipts) return false;
      group = new Map();
      pending.set(id, group);
    }
    if (group.has(secret)) return false;
    if (group.size >= MAX_PENDING_SECRETS_PER_ID) return false;
    group.set(secret, now + pendingReceiptTtlS * 1000);
    return true;
  }

  async function matchingPending(id, env, now) {
    const group = pending.get(id);
    if (!group) return null;
    for (const [secret, expiresAt] of group) {
      if (now > expiresAt) { group.delete(secret); continue; }
      if ((await ackHashOf(unb64(secret))) === env.header.ackHash) return secret;
    }
    if (group.size === 0) pending.delete(id);
    return null;
  }

  /**
   * Hace sitio para `bytes`. Prioridad: 0 = más urgente. Solo se desalojan sobres ajenos de
   * prioridad igual o menos urgente que el entrante (un aluvión de baja prioridad no puede
   * expulsar un SOS) y no se toca nada si, aun desalojando, no cabría (auditoría 2026-11-30, SEC-05).
   * @param {number} bytes
   * @param {number} [incomingPriority] prioridad del sobre entrante; sin ella, se permite cualquier víctima.
   * @param {string} [keepId] sobre que no puede ser víctima (p. ej. el que se está ampliando).
   */
  function evictFor(bytes, incomingPriority = Number.POSITIVE_INFINITY, keepId = null) {
    if (bytes > quotaBytes) return false;
    if (used + bytes <= quotaBytes) return true;
    const victims = [...items.values()]
      .filter((i) => !isMine(i.env.header.to) && i.env.header.id !== keepId
        && (incomingPriority === Number.POSITIVE_INFINITY || i.env.header.priority >= incomingPriority))
      .sort((a, b) => b.env.header.priority - a.env.header.priority || a.env.header.expiresAt - b.env.header.expiresAt);
    let freeable = 0;
    for (const v of victims) freeable += v.size;
    if (used - freeable + bytes > quotaBytes) return false;
    while (used + bytes > quotaBytes && victims.length) { const v = victims.shift(); items.delete(v.env.header.id); used -= v.size; }
    return used + bytes <= quotaBytes;
  }

  /**
   * `infrastructure: true` → el par es un relé fijo (servidor SENDA, Punto SENDA) o pasarela con enlace troncal:
   * se le entrega aunque solo quede 1 copia, porque no inunda y sirve de puente de larga distancia.
   * `recipientMatch` → coincidencia con etiqueta efímera de baliza (p. ej. `wantTag32` de 12 B en BLE) para entregar
   * la última copia (`copies === 1`) directamente al destinatario antes incluso de conocer su huella completa.
   * `firstHopEscape: true` → si el sobre sigue en el teléfono emisor (`hops === 0`) y bajó a `copies === 1` sin
   * haber salido, permite emitir 1 copia sin vaciar al emisor para impedir el bloqueo por inanición.
   */
  function planTransfers(peerSummary = {}, { maxBytes = 512 * 1024, now = Date.now(), infrastructure = false, recipientMatch = null, firstHopEscape = false } = {}) {
    const peerHas = new Set(Array.isArray(peerSummary.ids) ? peerSummary.ids : []);
    const peerReceipts = new Set(Array.isArray(peerSummary.receipts) ? peerSummary.receipts : []);
    const peerPending = new Set(Array.isArray(peerSummary.pendingReceipts) ? peerSummary.pendingReceipts : []);

    const attachWrap = (id, ackSecret) => {
      const rw = receiptWraps.get(id);
      return rw ? { id, ackSecret, wrap: rw.wrap } : { id, ackSecret };
    };
    const outReceipts = [...receipts].filter(([id]) => !peerReceipts.has(id)).map(([id, ackSecret]) => attachWrap(id, ackSecret));
    for (const [id, group] of pending) {
      if (peerReceipts.has(id) || peerPending.has(id)) continue;
      for (const [ackSecret, expiresAt] of group) {
        if (now <= expiresAt) outReceipts.push(attachWrap(id, ackSecret));
      }
    }
    outReceipts.length = Math.min(outReceipts.length, maxIngestReceipts);

    const peerAliases = Array.isArray(peerSummary?.aliases) ? peerSummary.aliases.filter((x) => typeof x === 'string').slice(0, 200) : [];
    const isDirect = (to) => to === peerSummary.owner || peerAliases.includes(to) || (typeof recipientMatch === 'function' && !!recipientMatch(to));
    const canEscape = (i) => firstHopEscape && i.copies === 1 && i.hops === 0;

    const cands = [...items.values()].filter((i) => !peerHas.has(i.env.header.id) && !peerReceipts.has(i.env.header.id) && now <= i.env.header.expiresAt)
      .filter((i) => isDirect(i.env.header.to) || i.copies > 1 || infrastructure || canEscape(i))
      .sort((a, b) => Number(isDirect(b.env.header.to)) - Number(isDirect(a.env.header.to))
        || a.env.header.priority - b.env.header.priority || a.env.header.expiresAt - b.env.header.expiresAt);
    const envelopes = []; const commits = []; let bytes = 0;
    for (const i of cands) {
      if (bytes + i.size > maxBytes) continue;
      const direct = isDirect(i.env.header.to);
      const escape = !direct && !infrastructure && canEscape(i);
      const give = direct || escape ? 1 : infrastructure ? Math.max(1, Math.floor(i.copies / 2)) : Math.floor(i.copies / 2);
      if (!direct && !escape && give < 1) continue;
      envelopes.push({ env: i.env, copies: give, hops: i.hops + 1, ...(i.wrap ? { wrap: i.wrap } : {}) });
      // Al relé se le cede la mitad; con 1 sola copia (o escape de primer salto) no se deja al emisor en 0.
      if (!direct && !escape && !(infrastructure && i.copies <= 1)) commits.push({ id: i.env.header.id, give });
      bytes += i.size;
    }

    const peerB = new Set(Array.isArray(peerSummary.broadcasts) ? peerSummary.broadcasts : []);
    const outB = [...broadcasts.values()].filter((b) => !peerB.has(b.payload.id) && now <= b.expiresAt).map((b) => b.payload);
    const peerDrops = new Set(Array.isArray(peerSummary.blindDrops) ? peerSummary.blindDrops : []);
    const outDrops = [];
    for (const d of blindDrops.values()) {
      if (peerDrops.has(d.ev.id) || now > d.expiresAt) continue;
      const ds = size(d.ev);
      if (bytes + ds > maxBytes || outDrops.length >= 32) break;
      outDrops.push(d.ev);
      bytes += ds;
    }
    return { envelopes, receipts: outReceipts, broadcasts: outB, ...(outDrops.length ? { blindDrops: outDrops } : {}), commits };
  }

  function applyCommits(commits) {
    for (const { id, give } of commits) {
      const it = items.get(id);
      if (it) it.copies = Math.max(0, it.copies - give);
    }
  }

  return {
    owner,
    has: (id) => items.has(id),
    get: (id) => items.get(id)?.env,
    getWrap: (id) => items.get(id)?.wrap ?? null,
    getReceiptWrap: (id) => receiptWraps.get(id)?.wrap ?? null,
    listReceiptWraps: () => [...receiptWraps].map(([id, v]) => ({ id, wrap: v.wrap, own: v.own })),
    count: () => items.size,
    bytesUsed: () => used,
    copiesOf: (id) => items.get(id)?.copies,

    /** Guarda un evento Nostr `kind: 1059` opaco descargado por esta pasarela para entregarlo a pares sin red. */
    putBlindDrop(ev, { now = Date.now() } = {}) {
      if (!isWrapShape(ev)) return { stored: false, reason: 'BAD_WRAP' };
      const expTag = ev.tags.find((t) => Array.isArray(t) && t[0] === 'expiration')?.[1];
      const expMs = expTag !== undefined ? Number(expTag) * 1000 : now + Math.min(maxTtlS, 7 * 86400) * 1000;
      if (!Number.isFinite(expMs) || expMs <= now) return { stored: false, reason: 'EXPIRED' };
      if (expMs - now > maxTtlS * 1000 + 86_400_000) return { stored: false, reason: 'TTL_TOO_LONG' };
      if (blindDrops.has(ev.id)) return { stored: false, reason: 'DUPLICATE' };
      if (blindDrops.size >= MAX_BLIND_DROPS) blindDrops.delete(blindDrops.keys().next().value);
      blindDrops.set(ev.id, { ev, expiresAt: expMs });
      return { stored: true };
    },
    listBlindDrops: ({ now = Date.now() } = {}) => [...blindDrops.values()].filter((d) => now <= d.expiresAt).map((d) => d.ev),
    removeBlindDrops(ids = []) { for (const id of ids) blindDrops.delete(id); },

    /** Añade un sobre propio o recibido. Valida forma, caducidad, saltos y cuota. */
    put(env, { copies = initialCopies, hops = 0, now = Date.now(), wrap = null } = {}) {
      if (!env || typeof env !== 'object' || !env.header) return { stored: false, reason: 'MALFORMED_ENVELOPE' };
      const shape = validateEnvelopeShape(env, { now, maxBytes: maxEnvelopeBytes, maxTtlS });
      if (!shape.ok) return { stored: false, reason: shape.reason };
      const id = env.header.id;
      if (receipts.has(id)) return { stored: false, reason: 'ALREADY_DELIVERED' };
      // La cuarentena de recibos se verifica en ingest() (necesita hash as��ncrono).
      // put() directo nunca deja que un recibo pendiente suprima el sobre.
      if (now > env.header.expiresAt) return { stored: false, reason: 'EXPIRED' };
      if (!Number.isSafeInteger(hops) || hops < 0 || hops > maxHops) return { stored: false, reason: 'HOP_LIMIT' };
      if (!Number.isSafeInteger(copies) || copies < 0 || copies > MAX_COPIES) return { stored: false, reason: 'BAD_COPIES' };
      const okWrap = wrap && isWrapShape(wrap) ? wrap : null;
      if (items.has(id)) {
        const it = items.get(id); it.copies = Math.max(it.copies, copies);
        if (!it.wrap && okWrap) { const extra = size(okWrap); if (evictFor(extra, it.env.header.priority, id) && items.get(id) === it) { it.wrap = okWrap; it.size += extra; used += extra; } } // el primero que llega se queda
        return { stored: false, reason: 'DUPLICATE' };
      }
      const s = size(env) + (okWrap ? size(okWrap) : 0);
      if (s > maxEnvelopeBytes + 64 * 1024) return { stored: false, reason: 'ENVELOPE_TOO_LARGE' };
      if (!evictFor(s, env.header.priority)) return { stored: false, reason: 'QUOTA' };
      items.set(id, { env, copies, hops, size: s, storedAt: now, ...(okWrap ? { wrap: okWrap } : {}) }); used += s;
      return { stored: true };
    },

    /** Elimina caducados (sobres, difusiones, descargas cegadas y recibos en cuarentena). */
    purgeExpired(now) {
      let n = 0;
      for (const [id, i] of items) if (now > i.env.header.expiresAt) { items.delete(id); used -= i.size; n++; }
      for (const [id, b] of broadcasts) if (now > b.expiresAt) { broadcasts.delete(id); n++; }
      for (const [id, d] of blindDrops) if (now > d.expiresAt) { blindDrops.delete(id); n++; }
      for (const [id, group] of pending) {
        for (const [secret, expiresAt] of group) if (now > expiresAt) group.delete(secret);
        if (group.size === 0) { pending.delete(id); if (!receipts.has(id)) receiptWraps.delete(id); }
      }
      return n;
    },

    /** Difusión firmada (alerta u orden de coordinador). Se transporta a todos; cada teléfono verifica la firma. */
    putBroadcast(payload, { now = Date.now() } = {}) {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { stored: false, reason: 'EXPIRED_OR_INVALID' };
      if (typeof payload.id !== 'string' || payload.id.length === 0 || payload.id.length > 128) return { stored: false, reason: 'EXPIRED_OR_INVALID' };
      if (!Number.isSafeInteger(payload.expiresAt) || !(payload.expiresAt > now)) return { stored: false, reason: 'EXPIRED_OR_INVALID' };
      if (payload.expiresAt - now > maxTtlS * 1000 + 300_000) return { stored: false, reason: 'TTL_TOO_LONG' };
      if (broadcasts.has(payload.id)) return { stored: false, reason: 'DUPLICATE' };
      if (broadcasts.size >= MAX_BROADCASTS) return { stored: false, reason: 'QUOTA' };
      if (encoder.encode(JSON.stringify(payload)).length > MAX_BROADCAST_BYTES) return { stored: false, reason: 'BROADCAST_TOO_LARGE' };
      broadcasts.set(payload.id, { payload, expiresAt: payload.expiresAt }); return { stored: true };
    },
    listBroadcasts: () => [...broadcasts.values()].map((b) => b.payload),

    /** Registra un recibo. Solo devuelve true si se verificó contra un sobre local. */
    async acceptReceipt({ id, ackSecret, wrap = null, own = false } = {}, { now = Date.now() } = {}) {
      const res = await this.acceptReceiptDetailed({ id, ackSecret, wrap, own }, { now });
      return res.ok && res.state === 'VERIFIED_NOW';
    },

    /** Variante observable: VERIFIED_NOW | ALREADY_VERIFIED | PENDING | ALREADY_PENDING | MALFORMED | HASH_MISMATCH | QUOTA. */
    async acceptReceiptDetailed({ id, ackSecret, wrap = null, own = false } = {}, { now = Date.now() } = {}) {
      if (!isId(id) || !isSecret(ackSecret)) return { ok: false, state: 'MALFORMED' };
      if (receipts.has(id)) {
        if (receipts.get(id) === ackSecret) rememberReceiptWrap(id, wrap, own);
        return { ok: true, state: 'ALREADY_VERIFIED' };
      }
      const it = items.get(id);
      if (it) {
        if ((await ackHashOf(unb64(ackSecret))) !== it.env.header.ackHash) return { ok: false, state: 'HASH_MISMATCH' };
        rememberVerified(id, ackSecret);
        rememberReceiptWrap(id, wrap, own);
        items.delete(id); used -= it.size;
        return { ok: true, state: 'VERIFIED_NOW' };
      }
      if (!addPending(id, ackSecret, now)) {
        if (pending.get(id)?.has(ackSecret)) rememberReceiptWrap(id, wrap, own);
        return { ok: false, state: pending.has(id) ? 'ALREADY_PENDING' : 'QUOTA' };
      }
      rememberReceiptWrap(id, wrap, own);
      return { ok: true, state: 'PENDING' };
    },

    summary() {
      const aliases = aliasList();
      return {
        owner,
        ...(aliases.length ? { aliases } : {}),
        ids: [...items.keys()],
        receipts: [...receipts.keys()],
        pendingReceipts: [...pending.keys()],
        broadcasts: [...broadcasts.keys()],
        ...(blindDrops.size ? { blindDrops: [...blindDrops.keys()] } : {}),
      };
    },

    /** Lista de lo que transporta este teléfono (solo cabeceras: nunca contenido). */
    list() { return [...items.values()].map((i) => ({ id: i.env.header.id, to: i.env.header.to, priority: i.env.header.priority, kind: i.env.header.kind, expiresAt: i.env.header.expiresAt, copies: i.copies, hops: i.hops })); },

    /** Instantánea serializable para persistir en el dispositivo (IndexedDB / disco). */
    snapshot() {
      return {
        owner,
        items: [...items.values()].map(({ env, copies, hops, storedAt, wrap }) => ({ env, copies, hops, storedAt, ...(wrap ? { wrap } : {}) })),
        receipts: [...receipts],
        pendingReceipts: [...pending].map(([id, group]) => [id, [...group.keys()]]),
        ...(receiptWraps.size ? { receiptWraps: [...receiptWraps].map(([id, v]) => [id, v.wrap, v.own]) } : {}),
        ...(blindDrops.size ? { blindDrops: [...blindDrops.values()].map((d) => d.ev) } : {}),
        broadcasts: [...broadcasts.values()].map((b) => b.payload),
      };
    },
    restore(snap, { now = Date.now() } = {}) {
      if (!snap || typeof snap !== 'object') return this;
      const snapItems = new Map();
      for (const it of Array.isArray(snap.items) ? snap.items : []) {
        if (it?.env?.header?.id) snapItems.set(it.env.header.id, it);
      }
      // La instantánea es estado local de confianza: conserva los recibos ya verificados
      // y evita resucitar los sobres que purgaron. Los recibos nunca verificados viven
      // en cuarentena y no suprimen nada.
      for (const [id, secret] of Array.isArray(snap.receipts) ? snap.receipts : []) {
        if (!isId(id) || !isSecret(secret)) continue;
        rememberVerified(id, secret);
        snapItems.delete(id);
      }
      for (const [id, secrets] of Array.isArray(snap.pendingReceipts) ? snap.pendingReceipts : []) {
        for (const secret of Array.isArray(secrets) ? secrets : []) addPending(id, secret, now);
      }
      for (const [id, wrap, own] of Array.isArray(snap.receiptWraps) ? snap.receiptWraps : []) {
        if (isId(id) && (receipts.has(id) || pending.has(id))) rememberReceiptWrap(id, wrap, !!own);
      }
      for (const ev of Array.isArray(snap.blindDrops) ? snap.blindDrops : []) this.putBlindDrop(ev, { now });
      for (const it of snapItems.values()) this.put(it.env, { copies: it.copies, hops: it.hops, now, wrap: it.wrap ?? null });
      for (const b of Array.isArray(snap.broadcasts) ? snap.broadcasts : []) this.putBroadcast(b, { now });
      return this;
    },

    /**
     * Qué enviar a un par a partir de su resumen. Respeta spray-and-wait y presupuesto.
     * `reserveFor` NO descuenta copias hasta que el transporte confirma (commit).
     * @returns {{envelopes:Array<{env,copies,hops}>, receipts:Array<{id,ackSecret,wrap?:object}>}}
     */
    prepareFor(peerSummary, options = {}) {
      const plan = planTransfers(peerSummary, options);
      applyCommits(plan.commits);
      return { envelopes: plan.envelopes, receipts: plan.receipts, broadcasts: plan.broadcasts, ...(plan.blindDrops ? { blindDrops: plan.blindDrops } : {}) };
    },

    /** Reserva un envío; el descuento de copias ocurre en commit() (ACK del transporte). */
    reserveFor(peerSummary, options = {}) {
      const plan = planTransfers(peerSummary, options);
      let open = true;
      return {
        envelopes: plan.envelopes,
        receipts: plan.receipts,
        broadcasts: plan.broadcasts,
        ...(plan.blindDrops ? { blindDrops: plan.blindDrops } : {}),
        commit() { if (!open) return false; open = false; applyCommits(plan.commits); return true; },
        rollback() { open = false; },
        committed: () => !open,
      };
    },

    /** Ingiere lo recibido de un par. Devuelve los sobres dirigidos a mí. */
    async ingest({ envelopes = [], receipts: rs = [], broadcasts: bs = [], blindDrops: ds = [] } = {}, { now = Date.now() } = {}) {
      const inEnvelopes = Array.isArray(envelopes) ? envelopes.slice(0, maxIngestEnvelopes) : [];
      const inReceipts = Array.isArray(rs) ? rs.slice(0, maxIngestReceipts) : [];
      const inBroadcasts = Array.isArray(bs) ? bs.slice(0, MAX_BROADCASTS) : [];
      const inDrops = Array.isArray(ds) ? ds.slice(0, MAX_BLIND_DROPS) : [];
      let acceptedReceipts = 0;
      for (const r of inReceipts) {
        const res = await this.acceptReceiptDetailed({ id: r?.id, ackSecret: r?.ackSecret, wrap: r?.wrap ?? null, own: false }, { now });
        if (res.ok) acceptedReceipts++;
      }
      const newBroadcasts = inBroadcasts.filter((b) => this.putBroadcast(b, { now }).stored);
      const newBlindDrops = inDrops.filter((ev) => this.putBlindDrop(ev, { now }).stored);
      const forMe = [], stored = []; let rejected = 0;
      for (const entry of inEnvelopes) {
        const env = entry?.env;
        const shape = validateEnvelopeShape(env, { now, maxBytes: maxEnvelopeBytes, maxTtlS });
        if (!shape.ok) { rejected++; continue; }
        const id = env.header.id;
        if (isMine(env.header.to)) {
          if (receipts.has(id)) continue;
          if (pending.has(id)) {
            const secret = await matchingPending(id, env, now);
            if (secret) { rememberVerified(id, secret); continue; }
            pending.delete(id); receiptWraps.delete(id); // el sobre demuestra que el recibo pendiente era falso
          }
          if (!forMe.some((e) => e.header.id === id)) forMe.push(env);
          continue;
        }
        if (pending.has(id)) {
          const secret = await matchingPending(id, env, now);
          if (secret) { rememberVerified(id, secret); continue; }
          pending.delete(id); receiptWraps.delete(id);
        }
        const res = this.put(env, { copies: entry.copies, hops: entry.hops, now, wrap: entry.wrap ?? null });
        if (res.stored) stored.push(id);
      }
      return { forMe, stored, newBroadcasts, ...(newBlindDrops.length ? { newBlindDrops } : {}), rejected, receipts: acceptedReceipts };
    },
  };
}

/** Sesión completa entre dos teléfonos (simétrica). Sirve para cualquier transporte. */
export async function syncPair(a, b, { now = Date.now(), maxBytes } = {}) {
  const sa = a.summary(), sb = b.summary();
  const toB = a.reserveFor(sb, { now, maxBytes }), toA = b.reserveFor(sa, { now, maxBytes });
  try {
    const rb = await b.ingest(toB, { now }), ra = await a.ingest(toA, { now });
    // El transporte solo confirma aquí; si ingest lanza, las copias no se consumen.
    toB.commit(); toA.commit();
    return { aReceived: ra.forMe, bReceived: rb.forMe, transferred: toB.envelopes.length + toA.envelopes.length };
  } catch (err) {
    toB.rollback(); toA.rollback();
    throw err;
  }
}

/** Serializa una reserva o paquete DTN sin descontar copias por sí mismo (usar con `reserveFor` + `commit()` tras ACK físico). */
export function serializeBundlePacket(packet, { from = null, now = Date.now(), pullPubs = undefined } = {}) {
  return JSON.stringify({
    format: BUNDLE_FORMAT,
    createdAt: now,
    from,
    envelopes: packet.envelopes ?? [],
    receipts: packet.receipts ?? [],
    broadcasts: packet.broadcasts ?? [],
    ...(packet.blindDrops?.length ? { blindDrops: packet.blindDrops } : {}),
    ...(pullPubs?.length ? { pullPubs } : {}),
  });
}

/** Archivo portátil `.senda` (para Quick Share / AirDrop / Bluetooth / USB / correo). */
/**
 * Auditoría P2-2: exportar a fichero NO descuenta copias (un fichero puede no llegar nunca a nadie).
 * Quien sepa que el paquete fue entregado usa `reserveBundleFile` y llama a `commit()` tras el ACK.
 */
export function exportBundleFile(store, { now = Date.now(), peerSummary = { owner: null, ids: [], receipts: [] }, maxBytes = 4 * 1024 * 1024, firstHopEscape = false } = {}) {
  return reserveBundleFile(store, { now, peerSummary, maxBytes, firstHopEscape }).text;
}

/** Como `exportBundleFile`, pero devuelve la reserva: `commit()` solo cuando el par confirme. */
export function reserveBundleFile(store, { now = Date.now(), peerSummary = { owner: null, ids: [], receipts: [] }, maxBytes = 4 * 1024 * 1024, firstHopEscape = false } = {}) {
  const r = store.reserveFor(peerSummary, { now, maxBytes, firstHopEscape });
  return { text: serializeBundlePacket(r, { from: store.owner, now }), commit: r.commit, rollback: r.rollback, committed: r.committed };
}

export async function importBundleFile(store, text, { now = Date.now() } = {}) {
  const data = JSON.parse(text);
  if (data.format !== BUNDLE_FORMAT) throw new Error('Formato de paquete desconocido');
  const res = await store.ingest(data, { now });
  if (Array.isArray(data.pullPubs) && data.pullPubs.length) res.pullPubs = data.pullPubs.filter((p) => typeof p === 'string' && /^[0-9a-f]{64}$/.test(p)).slice(0, 24);
  return res;
}
