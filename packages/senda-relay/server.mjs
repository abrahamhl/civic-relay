#!/usr/bin/env node
/**
 * Relé SENDA. Un nodo más de la red de almacenar-transportar-reenviar, con Internet.
 *  - POST /sync  {summary, envelopes, receipts, broadcasts} → ingiere y devuelve lo que al cliente le falta.
 *  - GET  /health
 * No puede leer mensajes (cifrado extremo a extremo); valida forma, tamaño y caducidad,
 * limita peticiones por IP y persiste en disco para sobrevivir a reinicios.
 * Federación: con PEERS (lista de relés https separada por comas) este relé se sincroniza con los otros cada
 * PEER_INTERVAL_S (60 s). Un sobre que entra por el relé de Suecia aparece en el de España sin intervención.
 * Variables: PORT (8787), DATA_DIR (./data), ALLOWED_ORIGINS (coma; vacío por defecto = sin CORS), MAX_BODY (2 MB),
 * PEERS, PEER_INTERVAL_S, PEER_TOKENS (si se define, /nostr-sync exige Bearer), TRUST_PROXY=1, OWNER_QUOTA_PER_HOUR.
 */
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createBundleStore } from '../senda/src/bundle.mjs';
import { validateEnvelopeShape } from '../senda/src/envelope.mjs';
import { syncWithRelay, parseRelayList } from '../senda/src/relay-client.mjs';
import { createNostrRelay } from './nostr-ws.mjs';

/** Backpressure SSE: verdadero si Node ya acumula más bytes de los permitidos para ese cliente. */
export function sseBacklogged(writableLength, maxSseBufferBytes) {
  return Number.isFinite(maxSseBufferBytes) && Number.isFinite(writableLength) && writableLength > maxSseBufferBytes;
}

export function createRelay({ dataDir = process.env.DATA_DIR ?? './data', maxBody = +(process.env.MAX_BODY ?? 2 * 1024 * 1024), maxSseBufferBytes = +(process.env.MAX_SSE_BUFFER_BYTES ?? 1024 * 1024), allowedOrigins = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((x) => x.trim()).filter(Boolean), ratePerMin = 120, ownerQuotaPerHour = +(process.env.OWNER_QUOTA_PER_HOUR ?? 600), peerTokens = (process.env.PEER_TOKENS ?? '').split(',').map((x) => x.trim()).filter(Boolean), trustProxy = (process.env.TRUST_PROXY ?? '0') === '1', now = () => Date.now(), peers = parseRelayList(process.env.PEERS ?? ''), peerIntervalMs = 1000 * +(process.env.PEER_INTERVAL_S ?? 60), fetchImpl = globalThis.fetch, pushOnIngest = (process.env.PUSH_ON_INGEST ?? 'true') !== 'false', pushDebounceMs = +(process.env.PUSH_DEBOUNCE_MS ?? 25), sseHeartbeatMs = 25_000, maxSseClients = +(process.env.MAX_SSE_CLIENTS ?? 256) } = {}) {
  mkdirSync(dataDir, { recursive: true });
  const file = resolve(dataDir, 'store.json');
  const store = createBundleStore({ owner: 'senda-relay', quotaBytes: 256 * 1024 * 1024, initialCopies: 64 });
  if (existsSync(file)) store.restore(JSON.parse(readFileSync(file, 'utf8')), { now: now() });
  // Buzón Nostr (wss://…/nostr): este servidor es también un relé Nostr más para los buzones cifrados SENDA.
  const nostrFile = resolve(dataDir, 'nostr.json');
  // Empuje inmediato a los demás servidores SENDA al recibir un buzón nuevo de un móvil (la federación periódica es la red de seguridad).
  const peerAuth = peerTokens.length ? { authorization: `Bearer ${peerTokens[0]}` } : {};
  const pushToPeers = (ev) => { for (const url of peers) fetchImpl(url + '/nostr-sync', { method: 'POST', headers: { 'content-type': 'application/json', ...peerAuth }, body: JSON.stringify({ have: [], events: [ev], noReply: true }) }).catch(() => {}); };
  const nostr = createNostrRelay({ onNew: (ev) => pushToPeers(ev), now, snapshot: existsSync(nostrFile) ? JSON.parse(readFileSync(nostrFile, 'utf8')) : [] });
  let dirty = false, nostrCount = nostr.count();
  const flush = () => {
    if (nostr.count() !== nostrCount) { nostr.purge(); const tmp = nostrFile + '.tmp'; writeFileSync(tmp, JSON.stringify(nostr.snapshot())); renameSync(tmp, nostrFile); nostrCount = nostr.count(); }
    if (!dirty) return; const tmp = file + '.tmp'; writeFileSync(tmp, JSON.stringify(store.snapshot())); renameSync(tmp, file); dirty = false;
  };
  const timer = setInterval(() => { store.purgeExpired(now()); flush(); }, 5000); timer.unref();
  const buckets = new Map();
  const clientIp = (req) => trustProxy && typeof req.headers['x-forwarded-for'] === 'string'
    ? req.headers['x-forwarded-for'].split(',')[0].trim()
    : req.socket.remoteAddress;
  const allow = (ip) => { const t = now(), b = buckets.get(ip) ?? { n: 0, t }; if (t - b.t > 60_000) { b.n = 0; b.t = t; } b.n++; buckets.set(ip, b); return b.n <= ratePerMin; };
  // Cuota por emisor: un solo móvil no puede llenar el relé y dejar fuera a los demás.
  const ownerBuckets = new Map();
  const ownerAllow = (owner, n, urgent = false) => {
    if (!owner) return true;
    const t = now(), b = ownerBuckets.get(owner) ?? { n: 0, urgent: 0, t };
    if (t - b.t > 3_600_000) { b.n = 0; b.urgent = 0; b.t = t; }
    if (urgent && b.urgent < 5) { b.urgent++; ownerBuckets.set(owner, b); return true; }
    if (b.n + n > ownerQuotaPerHour) { ownerBuckets.set(owner, b); return false; }
    b.n += n; ownerBuckets.set(owner, b); return true;
  };
  const validEnv = (e, t) => validateEnvelopeShape(e, { now: t }).ok;
  const validB = (b) => b && typeof b.id === 'string' && Number.isFinite(b.expiresAt) && b.type === 'SENDA_SIGNED_COMMAND' && typeof b.sig === 'string';
  /* ---------- despertar en tiempo real (SSE) ---------- */
  const sseClients = new Set();
  let sseSeq = 0, pushTimer = null;
  /**
   * Un cliente SSE lento no puede hacer crecer el buffer sin límite. Si Node ya tiene más
   * de `maxSseBufferBytes` pendientes de escribir, se corta esa conexión: el relé prefiere
   * perder un oyente a agotar memoria. No afecta a los sobres, que siguen en disco.
   */
  const shouldDropSseClient = (res) => sseBacklogged(res?.writableLength, maxSseBufferBytes);
  /** Avisa a los clientes SSE de que hay actividad nueva. No incluye contenido ni ids: el relé sigue ciego. */
  function broadcastActivity(event, { excludeClientId = null } = {}) {
    if (!sseClients.size) return;
    const frame = `data: ${JSON.stringify(event)}\n\n`;
    for (const c of sseClients) {
      if (excludeClientId && c.clientId === excludeClientId) continue;
      if (shouldDropSseClient(c.res)) {
        sseClients.delete(c);
        try { c.res.destroy?.(); } catch { /* ya cerrado */ }
        continue;
      }
      try { c.res.write(frame); } catch { sseClients.delete(c); }
    }
  }

  const server = createServer(async (req, res) => {
    const origin = req.headers.origin;
    const cors = allowedOrigins.includes('*') ? '*' : allowedOrigins.includes(origin) ? origin : null;
    if (cors) { res.setHeader('access-control-allow-origin', cors); res.setHeader('access-control-allow-headers', 'content-type'); res.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS'); }
    res.setHeader('cache-control', 'no-store');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    if (req.method === 'GET' && (req.url === '/events' || req.url.startsWith('/events?'))) {
      // SSE de actividad: solo dice «hay algo nuevo»; el contenido sigue cifrado y el relé no lo ve.
      const u = new URL(req.url, 'http://localhost');
      const clientId = String(u.searchParams.get('clientId') ?? '').slice(0, 64);
      if (sseClients.size >= maxSseClients) { res.writeHead(503, { 'retry-after': '5' }); return res.end(); }
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-store',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      });
      res.write('retry: 3000\n\n');
      const client = { res, clientId, id: ++sseSeq };
      sseClients.add(client);
      let closed = false;
      const cleanup = () => { if (closed) return; closed = true; clearInterval(hb); sseClients.delete(client); };
      const hb = setInterval(() => {
        if (shouldDropSseClient(res)) { cleanup(); try { res.destroy?.(); } catch { /* ya cerrado */ } return; }
        try { res.write(': hb\n\n'); } catch { /* cliente ido */ }
      }, sseHeartbeatMs);
      hb.unref?.();
      req.on('close', cleanup); res.on('close', cleanup);
      return;
    }
    if (req.method === 'GET' && (req.url === '/nostr' || req.url === '/') && req.headers.accept === 'application/nostr+json') { res.writeHead(200, { 'content-type': 'application/nostr+json' }); return res.end(JSON.stringify({ name: 'Relé SENDA', description: 'Buzones cifrados SENDA (solo kind 1059). Ciego al contenido.', supported_nips: [1, 11, 40, 59], software: 'senda-relay', limitation: { max_message_length: 131072, auth_required: false, payment_required: false } })); }
    if (req.method === 'GET' && req.url === '/health') {
      const last = federation.last;
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({
        ok: true, items: store.count(), broadcasts: store.listBroadcasts().length, bytes: store.bytesUsed(),
        nostrEvents: nostr.count(), peers: federation.peers.length, federatedAt: last?.at ?? null,
        peersOk: last ? last.results.filter((x) => x.ok).length : null,
        features: ['sse-activity-v1', 'push-on-ingest-v1', 'parallel-federation-v1'],
        sseClients: sseClients.size, maxSseClients, maxSseBufferBytes, pushOnIngest, peerIntervalMs,
        federation: last ? { at: last.at, runs: federation.runs, rttMs: Math.max(...last.results.map((x) => x.rttMs ?? 0)) } : { runs: 0 },
      }));
    }
    if (req.method === 'POST' && req.url === '/nostr-sync') {
      // Federación de buzones entre servidores SENDA: {have:[ids], events:[...]} → {events: los que te faltan, have: mis ids}
      if (peerTokens.length) {
        const auth = String(req.headers.authorization ?? '');
        if (!peerTokens.some((tok) => auth === `Bearer ${tok}`)) { res.writeHead(401); return res.end(); }
      }
      if (!allow(clientIp(req))) { res.writeHead(429); return res.end(); }
      let size = 0; const chunks = [];
      for await (const c of req) { size += c.length; if (size > maxBody * 4) { res.writeHead(413); return res.end(); } chunks.push(c); }
      let body; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { res.writeHead(400); return res.end(); }
      const added = await nostr.acceptMany(body.events);
      const have = Array.isArray(body.have) ? body.have.filter((x) => typeof x === 'string').slice(0, 50_000) : [];
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(body.noReply ? { added } : { added, events: nostr.missingFor(have), have: body.wantIds ? nostr.ids() : undefined }));
    }
    if (req.method !== 'POST' || req.url !== '/sync') { res.writeHead(404); return res.end(); }
    if (!allow(clientIp(req))) { res.writeHead(429); return res.end(); }
    let size = 0; const chunks = [];
    for await (const c of req) { size += c.length; if (size > maxBody) { res.writeHead(413); return res.end(); } chunks.push(c); }
    let body; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { res.writeHead(400); return res.end(); }
    const t = now();
    const rawEnvelopes = Array.isArray(body.envelopes) ? body.envelopes : [];
    const owner = String(body.summary?.owner ?? '');
    const urgent = rawEnvelopes.some((x) => x?.env?.header?.priority === 0);
    if (!ownerAllow(owner, rawEnvelopes.length, urgent)) { res.writeHead(429); return res.end(); }
    const envelopes = rawEnvelopes.filter((x) => validEnv(x?.env, t)).slice(0, 500);
    const broadcasts = (Array.isArray(body.broadcasts) ? body.broadcasts : []).filter(validB).slice(0, 50);
    const receipts = (Array.isArray(body.receipts) ? body.receipts : []).filter((r) => typeof r?.id === 'string' && typeof r?.ackSecret === 'string').slice(0, 1000);
    const summary = {
      owner: String(body.summary?.owner ?? ''),
      ids: (Array.isArray(body.summary?.ids) ? body.summary.ids : []).slice(0, 5000),
      receipts: (Array.isArray(body.summary?.receipts) ? body.summary.receipts : []).slice(0, 5000),
      pendingReceipts: (Array.isArray(body.summary?.pendingReceipts) ? body.summary.pendingReceipts : []).slice(0, 5000),
      broadcasts: (Array.isArray(body.summary?.broadcasts) ? body.summary.broadcasts : []).slice(0, 500),
    };
    const clientId = String(body.clientId ?? req.headers['x-senda-client'] ?? '').slice(0, 64);
    const ingested = await store.ingest({ envelopes, receipts, broadcasts }, { now: t });
    dirty = true;
    const changed = ingested.stored.length + ingested.receipts + ingested.newBroadcasts.length;
    if (changed) {
      // Despierta a las pasarelas conectadas por SSE (salvo al propio que acaba de subir) y empuja a los pares.
      broadcastActivity({ type: 'activity', at: t, source: 'ingest', stored: ingested.stored.length, receipts: ingested.receipts, broadcasts: ingested.newBroadcasts.length }, { excludeClientId: clientId });
      schedulePush();
    }
    // Otro relé (federación) o una pasarela con enlace troncal reciben también con 1 sola copia:
    // son infraestructura, no inundan y el relé conserva su última copia (no se vacía).
    const infrastructure = body.role === 'relay' || body.role === 'gateway';
    const out = store.prepareFor(summary, { now: t, maxBytes: 1024 * 1024, infrastructure });
    if (body.wantSummary === true) out.summary = store.summary();
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(out));
  });
  /* ---------- federación con otros relés ---------- */
  const federation = { peers, last: null, runs: 0 };
  let federationChain = Promise.resolve();
  /** Serializa las federaciones para que dos ejecuciones no reserven las mismas copias a la vez. */
  function runFederation(fn) {
    const next = federationChain.then(fn, fn);
    federationChain = next.catch(() => {});
    return next;
  }
  async function syncPeerHttp(url) {
    const r = await syncWithRelay({ store, url, role: 'relay', fetchImpl, now });
    return { url, ok: r.ok, error: r.error, uploaded: r.uploaded, downloaded: r.downloaded, rttMs: r.rttMs };
  }
  function recordFederation(results) {
    if (!results.length) return results;
    dirty = true;
    federation.last = { at: now(), results };
    federation.runs++;
    const downloaded = results.reduce((a, r) => a + (r.downloaded ?? 0), 0);
    if (downloaded > 0) broadcastActivity({ type: 'activity', at: now(), source: 'federation', downloaded });
    return results;
  }
  /** Federación HTTP en paralelo, sin Nostr: la usa el push-on-ingest para no esperar el intervalo. */
  function federateHttpOnce() {
    return runFederation(async () => {
      const results = await Promise.all(peers.map(syncPeerHttp));
      return recordFederation(results);
    });
  }
  /** Federación completa (HTTP en paralelo + buzones Nostr), manual o periódica. */
  function federateOnce() {
    return runFederation(async () => {
      const http = await Promise.all(peers.map(syncPeerHttp));
      const results = [];
      for (let i = 0; i < peers.length; i++) {
        const url = peers[i], r = http[i];
        // Buzones Nostr: 1) le digo qué tengo y pido sus ids; 2) le mando lo que le falta.
        let nostrIn = 0, nostrOut = 0, nostrError = null;
        try {
          const post = async (b) => { const x = await fetchImpl(url + '/nostr-sync', { method: 'POST', headers: { 'content-type': 'application/json', ...peerAuth }, body: JSON.stringify(b) }); if (!x.ok) throw new Error(`nostr-sync ${x.status}`); return x.json(); };
          const r1 = await post({ have: nostr.ids(), wantIds: true });
          nostrIn = await nostr.acceptMany(r1.events);
          const toSend = nostr.missingFor(r1.have ?? []);
          if (toSend.length) { nostrOut = (await post({ have: nostr.ids(), events: toSend })).added ?? 0; }
        } catch (e) { nostrError = String(e?.message ?? e); }
        results.push({ ...r, nostrIn, nostrOut, nostrError });
      }
      return recordFederation(results);
    });
  }
  function schedulePush() {
    if (!pushOnIngest || !peers.length) return;
    if (pushTimer) return;
    pushTimer = setTimeout(() => { pushTimer = null; federateHttpOnce().catch(() => {}); }, pushDebounceMs);
    pushTimer.unref?.();
  }
  const fedTimer = peers.length ? setInterval(() => { federateOnce().catch(() => {}); }, peerIntervalMs) : null;
  fedTimer?.unref?.();
  server.on('upgrade', (req, socket) => { if (req.url === '/nostr' || req.url === '/') nostr.handleUpgrade(req, socket); else socket.destroy(); });
  return {
    server, store, nostr, flush, federateOnce, federateHttpOnce, federation,
    close: () => new Promise((r) => {
      clearInterval(timer); if (fedTimer) clearInterval(fedTimer); if (pushTimer) clearTimeout(pushTimer);
      for (const c of sseClients) { try { c.res.end(); } catch { /* cliente ido */ } }
      sseClients.clear();
      nostr.closeAll(); flush(); server.closeAllConnections?.(); server.close(r);
    }),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { server } = createRelay();
  server.listen(+(process.env.PORT ?? 8787), () => console.log(`Relé SENDA escuchando en :${server.address().port}`));
}
