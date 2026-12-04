#!/usr/bin/env node
/**
 * SENDA · E2E de transporte autenticado por salto + persistencia DTN durable
 *
 * Este arnés demuestra, sobre sockets HTTP reales en 127.0.0.1 y un fichero SQLite real
 * (`node:sqlite`, WAL), el ciclo completo:
 *
 *   A (origen) -> relé 1 -> [interrupción / reinicio] -> relé 2 -> B (destinatario)
 *   -> reconstrucción verificada -> recibo firmado por B -> verificación en A.
 *
 * Incluye inyecciones de fallo: fragmento corrupto, duplicado, fuera de orden, TTL inflado,
 * relé no autorizado, replay/equivocación, caducidad durante desconexión y terminación abrupta
 * de un proceso hijo que escribe en SQLite.
 *
 * BASE HONESTA: es un test de software E2E sobre loopback. NO es una prueba de campo, ni de
 * hardware, ni de una red de radio real. No se afirma nada más allá de lo que miden sus aserciones.
 *
 * Uso:
 *   node scripts/e2e/senda-transport-dtn-e2e.mjs [--out evidence/e2e] [--no-write]
 */

import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  generateTransportNodeIdentity,
  createAuthenticatedShardPackets,
  verifyAuthenticatedShardPacket,
  appendHopAttestation,
  reconstructVerifiedPayload,
  createSignedDeliveryReceipt,
  verifySignedDeliveryReceipt,
} from '../../packages/senda/src/hop-authenticated-bundle.mjs';
import { createSqliteDtnStore } from '../../packages/senda/src/dtn-durable-store.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const enc = new TextEncoder();
const dec = new TextDecoder();

function reasonOf(error) {
  const text = String(error?.message ?? error);
  return text.includes(':') ? text.slice(text.indexOf(':') + 1) : text;
}

function readJson(req) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 2 * 1024 * 1024) {
        rejectBody(new Error('BODY_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolveBody(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch {
        rejectBody(new Error('INVALID_JSON'));
      }
    });
    req.on('error', rejectBody);
  });
}

function sendJson(res, status, body) {
  const data = Buffer.from(JSON.stringify(body));
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': data.length });
  res.end(data);
}

function listen(server) {
  return new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', rejectListen);
      resolveListen(server.address().port);
    });
  });
}

function closeServer(server) {
  return new Promise((resolveClose) => server.close(() => resolveClose()));
}

function postJson(url, body) {
  return new Promise((resolvePost, rejectPost) => {
    const data = Buffer.from(JSON.stringify(body));
    const target = new URL(url);
    const req = http.request(
      {
        hostname: target.hostname,
        port: target.port,
        path: target.pathname,
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': data.length },
        timeout: 10_000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          } catch {
            json = null;
          }
          resolvePost({ status: res.statusCode, json });
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error('HTTP_TIMEOUT')));
    req.on('error', rejectPost);
    req.end(data);
  });
}

async function startRelayNode({ relay, relayKeyring, dbPath, nowBase }) {
  const store = createSqliteDtnStore(dbPath);
  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === 'POST' && req.url === '/ingest') {
        const body = await readJson(req);
        let forwarded;
        try {
          forwarded = await appendHopAttestation(body.packet, {
            relay,
            observedAtSec: body.nowSec ?? nowBase,
            relayKeyring,
          });
        } catch (error) {
          return sendJson(res, 409, { ok: false, reason: reasonOf(error) });
        }
        if (!forwarded.forwarded) return sendJson(res, 409, { ok: false, reason: forwarded.reason });
        const header = forwarded.packet.header;
        const staged = store.stageShardPacket({
          msgId: header.msgId,
          shardIndex: forwarded.packet.shardIndex,
          expiresAtSec: header.expiresAtSec,
          packet: forwarded.packet,
          nowSec: body.nowSec ?? nowBase,
        });
        return sendJson(res, 202, {
          ok: true,
          status: staged.status,
          count: staged.count ?? null,
          hopCount: forwarded.packet.hopChain.length,
        });
      }
      if (req.method === 'POST' && req.url === '/forward') {
        const body = await readJson(req);
        const packets = store.listShardPackets(body.msgId);
        const results = [];
        for (const packet of packets) {
          results.push(await postJson(`${body.target}/ingest`, { packet, nowSec: body.nowSec }));
        }
        return sendJson(res, 200, { ok: true, forwarded: results.length, results });
      }
      if (req.method === 'GET' && req.url?.startsWith('/pending')) {
        const target = new URL(req.url, 'http://127.0.0.1');
        const packets = store.listShardPackets(target.searchParams.get('msgId'));
        return sendJson(res, 200, { ok: true, count: packets.length, packets });
      }
      return sendJson(res, 404, { ok: false, reason: 'NOT_FOUND' });
    } catch (error) {
      return sendJson(res, 500, { ok: false, reason: reasonOf(error) });
    }
  });
  const port = await listen(server);
  return {
    url: `http://127.0.0.1:${port}`,
    store,
    stopTransport: () => closeServer(server),
    reopenStore: () => createSqliteDtnStore(dbPath),
    close: async () => {
      await closeServer(server);
      store.close();
    },
  };
}

function startRecipientNode({ senderKeyring, relayKeyring, recipientIdentity, k, nowBase }) {
  const verified = new Map();
  let receipt = null;
  let reconstruction = null;
  const server = http.createServer(async (req, res) => {
    try {
      if (req.method !== 'POST' || req.url !== '/receive') {
        return sendJson(res, 404, { ok: false, reason: 'NOT_FOUND' });
      }
      const body = await readJson(req);
      const result = await verifyAuthenticatedShardPacket(body.packet, {
        senderKeyring,
        relayKeyring,
        nowSec: body.nowSec ?? nowBase,
        maxFutureSkewSec: 60,
        requireAuthenticatedHops: true,
      });
      if (!result.ok) return sendJson(res, 422, { ok: false, reason: result.reason });
      const packet = body.packet;
      const previous = verified.get(packet.shardIndex);
      if (previous && (previous.length !== result.shardBytes.length ||
          previous.some((b, i) => b !== result.shardBytes[i]))) {
        return sendJson(res, 409, { ok: false, reason: 'DIVERGENT_DUPLICATE_SHARD' });
      }
      const idempotent = Boolean(previous);
      verified.set(packet.shardIndex, result.shardBytes);
      if (!receipt && verified.size >= k) {
        const list = [...verified.entries()].map(([shardIndex, shardBytes]) => ({
          shardIndex,
          shardBytes,
          header: result.header,
          verifiedHopCount: result.verifiedHopCount,
        }));
        const recon = await reconstructVerifiedPayload(list);
        if (!recon.ok) return sendJson(res, 422, { ok: false, reason: recon.reason });
        reconstruction = recon;
        receipt = await createSignedDeliveryReceipt({
          reconstructed: recon,
          recipient: recipientIdentity,
          receivedAtSec: body.nowSec ?? nowBase,
        });
      }
      return sendJson(res, 200, {
        ok: true,
        accepted: true,
        idempotent,
        count: verified.size,
        receipt,
        payload: reconstruction ? dec.decode(reconstruction.payloadBytes) : null,
        verifiedHopCount: reconstruction?.verifiedHopCount ?? null,
      });
    } catch (error) {
      return sendJson(res, 500, { ok: false, reason: reasonOf(error) });
    }
  });
  return listen(server).then((port) => ({
    url: `http://127.0.0.1:${port}`,
    getState: () => ({ count: verified.size, receipt, reconstruction }),
    close: () => closeServer(server),
  }));
}

/**
 * Ejecuta el arnés completo. Devuelve un informe serializable y, salvo `writeEvidence === false`,
 * escribe `evidence/e2e/transport-dtn-<fecha>.json`.
 */
export async function runTransportDtnE2E(opts = {}) {
  const nowBase = opts.nowSec ?? 1_765_200_000;
  const workDir = mkdtempSync(join(tmpdir(), 'senda-e2e-transport-'));
  const stages = [];
  const startedAt = new Date().toISOString();

  const stage = (name, ok, detail = {}) => {
    stages.push({ name, ok: Boolean(ok), ...detail });
    if (!ok) throw new Error(`E2E_STAGE_FAILED:${name}:${JSON.stringify(detail)}`);
  };
  const expectFailure = (name, ok, detail = {}) => {
    stages.push({ name, ok: Boolean(ok), expectedFailure: true, ...detail });
    if (!ok) throw new Error(`E2E_EXPECTED_FAILURE_STAGE_FAILED:${name}:${JSON.stringify(detail)}`);
  };

  let relay1;
  let relay2;
  let recipient;
  try {
    const sender = await generateTransportNodeIdentity({ role: 'ORIGIN', trustTier: 1 });
    const relay1Id = await generateTransportNodeIdentity({ role: 'RELAY', trustTier: 1 });
    const relay2Id = await generateTransportNodeIdentity({ role: 'RELAY', trustTier: 2 });
    const rogueId = await generateTransportNodeIdentity({ role: 'RELAY', trustTier: 2 });
    const recipientId = await generateTransportNodeIdentity({ role: 'RECIPIENT', trustTier: 2 });

    const senderKeyring = new Map([[sender.kid, { publicJwk: sender.publicJwk, trustTier: 1 }]]);
    const knownRelays = new Map([
      [relay1Id.kid, { publicJwk: relay1Id.publicJwk }],
      [relay2Id.kid, { publicJwk: relay2Id.publicJwk }],
    ]);

    const alert = {
      kind: 'SOS_ROAD',
      corridor: 'A-3 PK 272',
      direction: 'VALENCIA',
      persons: 3,
      note: 'E2E loopback: no es una prueba de campo',
    };
    const { header, packets } = await createAuthenticatedShardPackets({
      payloadBytes: enc.encode(JSON.stringify(alert)),
      sender,
      recipientKid: recipientId.kid,
      issuedAtSec: nowBase,
      originMaxTtlSec: 900,
      originMaxHops: 3,
      seq: 12,
      k: 3,
      n: 5,
    });
    stage('origen: paquetes k-de-n firmados y Merkle', packets.length === 5 && header.k === 3 && header.n === 5, {
      msgId: header.msgId,
      shards: packets.length,
    });

    const relay1Db = join(workDir, 'relay1.sqlite');
    const relay2Db = join(workDir, 'relay2.sqlite');
    relay1 = await startRelayNode({ relay: relay1Id, relayKeyring: knownRelays, dbPath: relay1Db, nowBase });
    relay2 = await startRelayNode({ relay: relay2Id, relayKeyring: knownRelays, dbPath: relay2Db, nowBase });
    recipient = await startRecipientNode({ senderKeyring, relayKeyring: knownRelays, recipientIdentity: recipientId, k: 3, nowBase });

    const custody = relay1.store.stageBundle({
      msgId: header.msgId,
      senderKid: sender.kid,
      recipientKid: recipientId.kid,
      seq: header.seq,
      expiresAtSec: header.expiresAtSec,
      envelope: { alert: 'CUSTODY_BUNDLE', msgId: header.msgId },
      nowSec: nowBase + 10,
      initialState: 'CUSTODY',
    });
    stage('DTN: bundle en custodia persistido', custody.status === 'STAGED', { state: custody.state });

    const firstHop = [];
    for (const index of [0, 1, 2]) {
      const response = await postJson(`${relay1.url}/ingest`, { packet: packets[index], nowSec: nowBase + 30 + index });
      firstHop.push(response);
      stage(`relé 1: fragmento ${index} autenticado y persistido`, response.status === 202 && response.json?.ok === true, {
        status: response.status,
        stored: response.json?.status,
        hopCount: response.json?.hopCount,
      });
    }

    const duplicate = await postJson(`${relay1.url}/ingest`, { packet: packets[0], nowSec: nowBase + 40 });
    expectFailure('duplicado: idempotente, no duplica almacenamiento', duplicate.json?.status === 'DUPLICATE_SHARD_IDEMPOTENT', {
      status: duplicate.status,
      storeStatus: duplicate.json?.status,
    });

    const tampered = structuredClone(packets[3]);
    const tamperedBytes = Buffer.from(tampered.shardDataB64, 'base64');
    tamperedBytes[0] ^= 0xff;
    tampered.shardDataB64 = tamperedBytes.toString('base64');
    const tamperRelay = await startRelayNode({
      relay: relay1Id,
      relayKeyring: knownRelays,
      dbPath: join(workDir, 'tamper-relay.sqlite'),
      nowBase,
    });
    const tamperedAtRelay = await postJson(`${tamperRelay.url}/ingest`, { packet: tampered, nowSec: nowBase + 50 });
    await tamperRelay.close();
    const tamperedAtRecipient = await postJson(`${recipient.url}/receive`, { packet: tampered, nowSec: nowBase + 55 });
    expectFailure('fragmento corrupto: el relé es ciego al contenido y el destinatario rechaza la prueba Merkle', tamperedAtRecipient.json?.reason === 'BAD_SHARD_MERKLE_PROOF', {
      relayStatus: tamperedAtRelay.status,
      relayAccepted: tamperedAtRelay.json?.ok === true,
      recipientStatus: tamperedAtRecipient.status,
      reason: tamperedAtRecipient.json?.reason,
    });

    const inflatedPacket = structuredClone(packets[4]);
    const hop0 = await appendHopAttestation(inflatedPacket, {
      relay: relay1Id,
      observedAtSec: nowBase + 61,
      relayKeyring: knownRelays,
    });
    hop0.packet.hopChain[0].remainingTtlSec = 10_000;
    const ttlAttempt = await postJson(`${relay1.url}/ingest`, { packet: hop0.packet, nowSec: nowBase + 62 });
    expectFailure('TTL inflado: la cadena de custodia lo rechaza', ttlAttempt.status === 409 && /HOP_TTL_INFLATION/.test(ttlAttempt.json?.reason ?? ''), {
      status: ttlAttempt.status,
      reason: ttlAttempt.json?.reason,
    });

    const rogue = await generateTransportNodeIdentity({ role: 'RELAY', trustTier: 2 });
    const rogueHop = await appendHopAttestation(packets[4], {
      relay: rogue,
      observedAtSec: nowBase + 70,
      relayKeyring: knownRelays,
    });
    const rogueAtRecipient = await postJson(`${recipient.url}/receive`, { packet: rogueHop.packet, nowSec: nowBase + 75 });
    expectFailure('relé no autorizado: rechazado por el destinatario', rogueAtRecipient.json?.reason === 'UNKNOWN_RELAY_KID', {
      status: rogueAtRecipient.status,
      reason: rogueAtRecipient.json?.reason,
    });

    const beforeRestart = relay1.store.listShardPackets(header.msgId).length;
    await relay1.stopTransport();
    relay1.store.close();
    relay1 = await startRelayNode({ relay: relay1Id, relayKeyring: knownRelays, dbPath: relay1Db, nowBase });
    const integrity = relay1.store.verifyIntegrity();
    const afterRestart = relay1.store.listShardPackets(header.msgId).length;
    stage('interrupción: SQLite WAL recupera fragmentos tras reinicio', integrity.ok && beforeRestart === 3 && afterRestart === 3, {
      journalMode: integrity.journalMode,
      beforeRestart,
      afterRestart,
    });

    const forwarded1 = await postJson(`${relay1.url}/forward`, {
      msgId: header.msgId,
      target: relay2.url,
      nowSec: nowBase + 120,
    });
    stage('relé 1 -> relé 2 por HTTP real: fragmentos reenviados', forwarded1.json?.forwarded === 3, {
      forwarded: forwarded1.json?.forwarded,
    });
    const pending2 = await relay2.store.listShardPackets(header.msgId);
    stage('relé 2: custodia persistida del segundo salto', pending2.length === 3 && pending2.every((p) => p.hopChain.length === 2), {
      stored: pending2.length,
    });

    let receipt = null;
    let payloadText = null;
    let verifiedHopCount = null;
    for (const packet of pending2) {
      const response = await postJson(`${recipient.url}/receive`, {
        packet,
        nowSec: nowBase + 140,
        recipient: { kid: recipientId.kid },
      });
      stage(`destinatario: verifica fragmento ${packet.shardIndex}`, response.json?.ok === true, { status: response.status });
      if (response.json?.receipt) {
        receipt = response.json.receipt;
        payloadText = response.json.payload;
        verifiedHopCount = response.json.verifiedHopCount;
      }
    }
    stage('destinatario: reconstrucción y recibo firmado', Boolean(receipt) && payloadText === JSON.stringify(alert) && verifiedHopCount === 2, {
      payloadMatches: payloadText === JSON.stringify(alert),
      verifiedHopCount,
    });

    const receiptCheck = await verifySignedDeliveryReceipt(receipt, {
      expectedHeader: header,
      recipientPublicJwk: recipientId.publicJwk,
    });
    stage('origen: verifica el recibo del destinatario (anti-auto-ACK)', receiptCheck.ok === true, {
      verifiedHopCount: receiptCheck.verifiedHopCount,
    });

    const delivered = relay1.store.markDeliveredWithReceipt(header.msgId, receipt, nowBase + 150);
    stage('DTN: estado terminal DELIVERED con recibo verificado', delivered.ok === true, { idempotent: delivered.idempotent });

    const equivocation = relay1.store.stageBundle({
      msgId: 'e2e-equivocation-different-id',
      senderKid: sender.kid,
      recipientKid: recipientId.kid,
      seq: header.seq,
      expiresAtSec: header.expiresAtSec,
      envelope: { alert: 'CONFLICTING_PAYLOAD' },
      nowSec: nowBase + 160,
    });
    expectFailure('replay/equivocación: mismo (sender, seq) con otro contenido rechazado', equivocation.status === 'EQUIVOCATION_REJECTED', {
      status: equivocation.status,
    });

    const short = await createAuthenticatedShardPackets({
      payloadBytes: enc.encode('ALERTA QUE CADUCA SIN COBERTURA'),
      sender,
      recipientKid: recipientId.kid,
      issuedAtSec: nowBase + 200,
      originMaxTtlSec: 60,
      seq: 13,
      k: 2,
      n: 3,
    });
    relay1.store.stageBundle({
      msgId: short.header.msgId,
      senderKid: sender.kid,
      recipientKid: recipientId.kid,
      seq: short.header.seq,
      expiresAtSec: short.header.expiresAtSec,
      envelope: { alert: 'EXPIRA_DURANTE_AUSENCIA' },
      nowSec: nowBase + 210,
    });
    relay1.store.stageShardPacket({
      msgId: short.header.msgId,
      shardIndex: 0,
      expiresAtSec: short.header.expiresAtSec,
      packet: short.packets[0],
      nowSec: nowBase + 220,
    });
    const swept = relay1.store.sweepExpired(nowBase + 400);
    const expiredRecord = relay1.store.getMessageRecord(short.header.msgId);
    expectFailure('caducidad durante desconexión: expira y libera fragmentos', expiredRecord.state === 'EXPIRED' && swept.expiredShards >= 1, {
      state: expiredRecord.state,
      expiredShards: swept.expiredShards,
    });

    const crashDb = join(workDir, 'crash.sqlite');
    const storeModuleUrl = new URL('../../packages/senda/src/dtn-durable-store.mjs', import.meta.url).href;
    const crashScript = `
      import { createSqliteDtnStore } from ${JSON.stringify(storeModuleUrl)};
      const store = createSqliteDtnStore(${JSON.stringify(crashDb)});
      store.stageBundle({
        msgId: ${JSON.stringify(header.msgId)},
        senderKid: ${JSON.stringify(sender.kid)},
        recipientKid: ${JSON.stringify(recipientId.kid)},
        seq: 99,
        expiresAtSec: ${nowBase + 900},
        envelope: { alert: 'CRASH_BEFORE_CLOSE' },
        nowSec: ${nowBase + 300},
        initialState: 'CUSTODY',
      });
      store.stageShardPacket({
        msgId: ${JSON.stringify(header.msgId)},
        shardIndex: 0,
        expiresAtSec: ${nowBase + 900},
        packet: ${JSON.stringify(packets[0])},
        nowSec: ${nowBase + 301},
      });
      process.exit(1);
    `;
    const crashed = spawnSync(process.execPath, ['--input-type=module', '-e', crashScript], { encoding: 'utf8' });
    const crashStore = createSqliteDtnStore(crashDb);
    const crashIntegrity = crashStore.verifyIntegrity();
    const crashCount = crashStore.listShardPackets(header.msgId).length;
    crashStore.close();
    stage('proceso hijo terminado de forma abrupta: WAL conserva estado íntegro', crashed.status === 1 && crashIntegrity.ok === true && crashCount === 1, {
      childExit: crashed.status,
      integrity: crashIntegrity.ok,
      shardsAfterCrash: crashCount,
    });

    const report = {
      schema: 'senda-e2e-transport-dtn/v1',
      basis: 'SOFTWARE_E2E_LOOPBACK_HTTP_AND_SQLITE_WAL',
      notFieldTest: true,
      notHardwareValidated: true,
      startedAt,
      finishedAt: new Date().toISOString(),
      nowSec: nowBase,
      msgId: header.msgId,
      stages,
      summary: {
        total: stages.length,
        passed: stages.filter((s) => s.ok).length,
        expectedFailures: stages.filter((s) => s.expectedFailure).length,
        allPassed: stages.every((s) => s.ok),
      },
    };
    if (opts.writeEvidence !== false) {
      const outDir = resolve(ROOT, opts.outDir ?? 'evidence/e2e');
      mkdirSync(outDir, { recursive: true });
      const file = join(outDir, `transport-dtn-${startedAt.slice(0, 10)}.json`);
      writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
      report.evidenceFile = file.slice(ROOT.length + 1);
    }
    return report;
  } finally {
    await relay1?.close?.().catch(() => {});
    await relay2?.close?.().catch(() => {});
    await recipient?.close?.().catch(() => {});
    rmSync(workDir, { recursive: true, force: true });
  }
}

async function main() {
  const args = process.argv.slice(2);
  const outIndex = args.indexOf('--out');
  const outDir = outIndex >= 0 ? args[outIndex + 1] : undefined;
  const writeEvidence = !args.includes('--no-write');
  const report = await runTransportDtnE2E({ outDir, writeEvidence });
  for (const stage of report.stages) {
    const label = stage.expectedFailure ? 'EXPECTED-FAIL' : stage.ok ? 'PASS' : 'FAIL';
    process.stdout.write(`${label.padEnd(13)} ${stage.name}\n`);
  }
  process.stdout.write(`\n${report.summary.passed}/${report.summary.total} stages passed (${report.summary.expectedFailures} inyecciones de fallo).\n`);
  if (report.evidenceFile) process.stdout.write(`Evidencia: ${report.evidenceFile}\n`);
  if (!report.summary.allPassed) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
