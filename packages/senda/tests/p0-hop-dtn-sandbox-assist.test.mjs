import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  generateTransportNodeIdentity,
  createAuthenticatedShardPackets,
  verifyAuthenticatedShardPacket,
  appendHopAttestation,
  reconstructVerifiedPayload,
  createSignedDeliveryReceipt,
  verifySignedDeliveryReceipt,
} from '../src/hop-authenticated-bundle.mjs';
import { createSqliteDtnStore, openIndexedDbDtnStore } from '../src/dtn-durable-store.mjs';
import {
  OSINT_BASIS_TAG,
  runIsolatedOsintWorkerIngest,
} from '../src/osint-worker-sandbox.mjs';
import {
  PUBLIC_DEVICE_ASSIST_ENABLED,
  signOwnerAssistPolicy,
  signAuthorityAssistRequest,
  createDeviceAssistGuard,
} from '../src/device-assist-guard.mjs';
import { unb64, b64 } from '../src/b64.mjs';

const enc = new TextEncoder();
const dec = new TextDecoder();

describe('P0-01 · Transporte autenticado por salto, Merkle por fragmento y anti-auto-ACK', () => {
  it('verifica fragmentos k-de-n, aísla declarativeMeta sin firma, encadena saltos con TTL monotónico y exige ACK del destinatario', async () => {
    const sender = await generateTransportNodeIdentity({ role: 'ORIGIN', trustTier: 1 });
    const relay1 = await generateTransportNodeIdentity({ role: 'RELAY', trustTier: 1 });
    const relay2 = await generateTransportNodeIdentity({ role: 'RELAY', trustTier: 2 });
    const recipient = await generateTransportNodeIdentity({ role: 'RECIPIENT', trustTier: 2 });

    const senderKeyring = new Map([[sender.kid, { publicJwk: sender.publicJwk, trustTier: 1 }]]);
    const relayKeyring = new Map([
      [relay1.kid, { publicJwk: relay1.publicJwk }],
      [relay2.kid, { publicJwk: relay2.publicJwk }],
    ]);

    const t0 = 1_765_000_000;
    const alertBytes = enc.encode(
      JSON.stringify({ kind: 'SOS_MEDICAL', corridor: 'A-3 PK 272', persons: 3 }),
    );

    const { header, packets } = await createAuthenticatedShardPackets({
      payloadBytes: alertBytes,
      sender,
      recipientKid: recipient.kid,
      issuedAtSec: t0,
      originMaxTtlSec: 600,
      originMaxHops: 3,
      seq: 1,
      k: 3,
      n: 5,
    });
    assert.equal(packets.length, 5);

    // 1. Corromper 1 byte de un fragmento invalida su prueba de Merkle ANTES de reconstruir
    const corruptedRaw = unb64(packets[0].shardDataB64);
    corruptedRaw[0] ^= 0xff;
    const tamperedShardPkt = { ...packets[0], shardDataB64: b64(corruptedRaw) };
    const badCheck = await verifyAuthenticatedShardPacket(tamperedShardPkt, {
      senderKeyring,
      relayKeyring,
      nowSec: t0 + 5,
      maxFutureSkewSec: 30,
    });
    assert.equal(badCheck.ok, false);
    assert.equal(badCheck.reason, 'BAD_SHARD_MERKLE_PROOF');

    // 2. Relé 1 y Relé 2 añaden recibos criptográficos de salto con reloj/TTL monotónico
    const forwardedShards = [];
    for (const idx of [0, 2, 4]) {
      const h1 = await appendHopAttestation(packets[idx], {
        relay: relay1,
        observedAtSec: t0 + 40,
        relayKeyring,
      });
      assert.equal(h1.forwarded, true);
      const h2 = await appendHopAttestation(h1.packet, {
        relay: relay2,
        observedAtSec: t0 + 110,
        relayKeyring,
      });
      assert.equal(h2.forwarded, true);
      forwardedShards.push(h2.packet);
    }

    // 3. Atacante manipula metadatos declarativos no firmados (hopHint=0, ttlHintSec=999999):
    //    NO altera verifiedHopCount ni effectiveExpiresAtSec y queda marcado como mismatch declarativo.
    const metaTampered = {
      ...forwardedShards[0],
      declarativeMeta: { hopHint: 0, ttlHintSec: 999_999 },
    };
    const v0 = await verifyAuthenticatedShardPacket(metaTampered, {
      senderKeyring,
      relayKeyring,
      nowSec: t0 + 120,
      maxFutureSkewSec: 30,
      requireAuthenticatedHops: true,
    });
    assert.equal(v0.ok, true);
    assert.equal(v0.verifiedHopCount, 2);
    assert.equal(v0.effectiveExpiresAtSec, t0 + 600);
    assert.equal(v0.declarativeMetaTrust, 'UNAUTHENTICATED_DECLARATIVE');
    assert.equal(v0.declarativeMetaMismatchDetected, true);

    // 4. Atacante intenta inflar remainingTtlSec o resetear hopIndex dentro de hopChain -> rechazado
    const hopInflated = structuredClone(forwardedShards[1]);
    hopInflated.hopChain[1].remainingTtlSec = 599;
    const badHop = await verifyAuthenticatedShardPacket(hopInflated, {
      senderKeyring,
      relayKeyring,
      nowSec: t0 + 120,
      maxFutureSkewSec: 30,
    });
    assert.equal(badHop.ok, false);
    assert.equal(badHop.reason, 'HOP_TTL_INFLATION_OR_EXHAUSTED');

    // 5. Superar originMaxHops=3 detiene la retransmisión
    const h3 = await appendHopAttestation(forwardedShards[0], {
      relay: relay1,
      observedAtSec: t0 + 130,
      relayKeyring,
    });
    assert.equal(h3.forwarded, true);
    const h4 = await appendHopAttestation(h3.packet, {
      relay: relay2,
      observedAtSec: t0 + 140,
      relayKeyring,
    });
    assert.equal(h4.forwarded, false);
    assert.equal(h4.reason, 'HOP_LIMIT_REACHED');

    // 6. Reconstrucción verificada con 3 de 5 fragmentos (40 % de pérdida en tránsito)
    const verifiedList = [];
    for (const pkt of forwardedShards) {
      const vr = await verifyAuthenticatedShardPacket(pkt, {
        senderKeyring,
        relayKeyring,
        nowSec: t0 + 150,
        maxFutureSkewSec: 30,
        requireAuthenticatedHops: true,
      });
      assert.equal(vr.ok, true);
      verifiedList.push({
        shardIndex: pkt.shardIndex,
        shardBytes: vr.shardBytes,
        header: vr.header,
        verifiedHopCount: vr.verifiedHopCount,
      });
    }
    const recon = await reconstructVerifiedPayload(verifiedList);
    assert.equal(recon.ok, true);
    assert.equal(recon.verifiedHopCount, 2);
    assert.deepEqual(JSON.parse(dec.decode(recon.payloadBytes)), {
      kind: 'SOS_MEDICAL',
      corridor: 'A-3 PK 272',
      persons: 3,
    });

    // 7. Prohibición de auto-ACK y ACK falsificado por un relé
    await assert.rejects(
      () =>
        createSignedDeliveryReceipt({
          reconstructed: recon,
          recipient: relay1,
          receivedAtSec: t0 + 155,
        }),
      /SIGNER_NOT_INTENDED_RECIPIENT/,
    );
    await assert.rejects(
      () =>
        createSignedDeliveryReceipt({
          reconstructed: { ...recon, recipientKid: sender.kid },
          recipient: sender,
          receivedAtSec: t0 + 155,
        }),
      /SELF_ACK_PROHIBITED/,
    );

    // 8. Recibo legítimo firmado por el destinatario B verificado en el emisor A
    const receipt = await createSignedDeliveryReceipt({
      reconstructed: recon,
      recipient,
      receivedAtSec: t0 + 155,
    });
    const ackVerify = await verifySignedDeliveryReceipt(receipt, {
      expectedHeader: header,
      recipientPublicJwk: recipient.publicJwk,
    });
    assert.equal(ackVerify.ok, true);
    assert.equal(ackVerify.verifiedHopCount, 2);

    // Un recibo firmado con la clave del relé pero fingiendo recipientKid falla firma
    const fakeReceipt = { ...receipt, sigB64: packets[0].headerSigB64 };
    const fakeCheck = await verifySignedDeliveryReceipt(fakeReceipt, {
      expectedHeader: header,
      recipientPublicJwk: recipient.publicJwk,
    });
    assert.equal(fakeCheck.ok, false);
    assert.equal(fakeCheck.reason, 'BAD_RECEIPT_SIGNATURE');
  });
});

describe('P0-02 · Persistencia DTN real en SQLite WAL frente a reinicio de proceso, rollback y corrupción', () => {
  it('sobrevive terminación real de subproceso SO, impide retroceso de reloj, revierte escrituras truncadas y detecta corrupción en disco', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'senda-dtn-wal-'));
    const dbPath = join(dir, 'relay-node.sqlite');
    const storeModuleUrl = new URL('../src/dtn-durable-store.mjs', import.meta.url).href;
    const storeModulePath = fileURLToPath(storeModuleUrl);

    try {
      const sender = await generateTransportNodeIdentity({ role: 'ORIGIN', trustTier: 1 });
      const recipient = await generateTransportNodeIdentity({ role: 'RECIPIENT', trustTier: 2 });
      const t0 = 1_765_100_000;
      const { header, packets } = await createAuthenticatedShardPackets({
        payloadBytes: enc.encode('ALERTA PERSISTENTE TRAS CAIDA DE PROCESO'),
        sender,
        recipientKid: recipient.kid,
        issuedAtSec: t0,
        originMaxTtlSec: 900,
        seq: 7,
        k: 2,
        n: 3,
      });

      // Proceso hijo independiente escribe estado en SQLite WAL y termina abruptamente
      const childScript = `
        import { createSqliteDtnStore } from ${JSON.stringify(storeModulePath)};
        const store = createSqliteDtnStore(${JSON.stringify(dbPath)});
        store.stageBundle({
          msgId: ${JSON.stringify(header.msgId)},
          senderKid: ${JSON.stringify(sender.kid)},
          recipientKid: ${JSON.stringify(recipient.kid)},
          seq: 7,
          expiresAtSec: ${header.expiresAtSec},
          envelope: { alert: 'CUSTODY_BUNDLE' },
          nowSec: ${t0 + 200},
          initialState: 'CUSTODY',
        });
        store.stageShardPacket({
          msgId: ${JSON.stringify(header.msgId)},
          shardIndex: 0,
          expiresAtSec: ${header.expiresAtSec},
          packet: ${JSON.stringify(packets[0])},
          nowSec: ${t0 + 210},
        });
        store.recordRevocation({
          kid: 'revoked-node-01',
          revokedFromSec: ${t0 + 100},
          reason: 'COMPROMISED_FIELD_UNIT',
          nowSec: ${t0 + 250},
        });
        store.close();
        process.exit(0);
      `;
      const res = spawnSync(process.execPath, ['--input-type=module', '-e', childScript], {
        encoding: 'utf8',
      });
      assert.equal(res.status, 0, res.stderr);

      // Proceso padre reabre el mismo fichero SQLite en disco
      const reopened = createSqliteDtnStore(dbPath, { maxStorageBytes: 8192 });
      const integrity = reopened.verifyIntegrity();
      assert.equal(integrity.ok, true);
      assert.equal(integrity.journalMode, 'wal');
      assert.equal(reopened.getMonotonicClock(), t0 + 250);
      assert.equal(reopened.getRevocationsMap().get('revoked-node-01'), t0 + 100);

      // Ataque de retroceso de reloj del sistema tras reinicio (nowSec = t0 - 5000):
      // tMono persistido (t0 + 250) impide aceptar un paquete caducado en t0 + 240.
      const rollbackAttempt = reopened.stageBundle({
        msgId: 'msg-expired-under-tmono-0001',
        senderKid: sender.kid,
        recipientKid: recipient.kid,
        seq: 8,
        expiresAtSec: t0 + 240,
        envelope: { tryRollback: true },
        nowSec: t0 - 5000,
      });
      assert.equal(rollbackAttempt.status, 'EXPIRED_REJECTED');
      assert.equal(reopened.getMonotonicClock(), t0 + 250);

      // Idempotencia y bloqueo de equivocación en (senderKid, seq=7)
      const dup = reopened.stageBundle({
        msgId: header.msgId,
        senderKid: sender.kid,
        recipientKid: recipient.kid,
        seq: 7,
        expiresAtSec: header.expiresAtSec,
        envelope: { alert: 'CUSTODY_BUNDLE' },
        nowSec: t0 + 260,
      });
      assert.equal(dup.status, 'DUPLICATE_IDEMPOTENT');

      const equiv = reopened.stageBundle({
        msgId: 'different-id-same-seq-0002',
        senderKid: sender.kid,
        recipientKid: recipient.kid,
        seq: 7,
        expiresAtSec: header.expiresAtSec,
        envelope: { alert: 'DIFFERENT_CONFLICTING_PAYLOAD' },
        nowSec: t0 + 260,
      });
      assert.equal(equiv.status, 'EQUIVOCATION_REJECTED');

      // El fragmento 0 sobrevivió al reinicio; al llegar el fragmento 2 se reconstruye íntegramente
      assert.equal(reopened.listShardPackets(header.msgId).length, 1);
      const st2 = reopened.stageShardPacket({
        msgId: header.msgId,
        shardIndex: 2,
        expiresAtSec: header.expiresAtSec,
        packet: packets[2],
        nowSec: t0 + 265,
      });
      assert.equal(st2.status, 'SHARD_STORED');
      assert.equal(st2.count, 2);

      const senderKeyring = new Map([[sender.kid, { publicJwk: sender.publicJwk, trustTier: 1 }]]);
      const persistedShards = reopened.listShardPackets(header.msgId);
      const verified = [];
      for (const p of persistedShards) {
        const v = await verifyAuthenticatedShardPacket(p, {
          senderKeyring,
          relayKeyring: new Map(),
          nowSec: t0 + 270,
          maxFutureSkewSec: 30,
        });
        assert.equal(v.ok, true);
        verified.push({ shardIndex: p.shardIndex, shardBytes: v.shardBytes, header: v.header });
      }
      const recon = await reconstructVerifiedPayload(verified);
      assert.equal(recon.ok, true);
      assert.equal(dec.decode(recon.payloadBytes), 'ALERTA PERSISTENTE TRAS CAIDA DE PROCESO');

      // Escritura interrumpida antes de COMMIT hace ROLLBACK limpio sin corromper la BD
      reopened.armSimulatedCrashBeforeNextCommit();
      assert.throws(() => {
        reopened.stageBundle({
          msgId: 'aborted-tx-msg-00000003',
          senderKid: sender.kid,
          recipientKid: recipient.kid,
          seq: 99,
          expiresAtSec: t0 + 800,
          envelope: { shouldRollback: true },
          nowSec: t0 + 280,
        });
      }, /SIMULATED_INTERRUPTED_WRITE_BEFORE_COMMIT/);
      assert.equal(reopened.getMessageRecord('aborted-tx-msg-00000003'), null);
      assert.equal(reopened.verifyIntegrity().ok, true);

      // Confirmación terminal DELIVERED con recibo firmado del destinatario
      const receipt = await createSignedDeliveryReceipt({
        reconstructed: recon,
        recipient,
        receivedAtSec: t0 + 285,
      });
      const deliv = reopened.markDeliveredWithReceipt(header.msgId, receipt, t0 + 290);
      assert.equal(deliv.ok, true);
      assert.equal(reopened.getMessageRecord(header.msgId).state, 'DELIVERED');
      // DELIVERED es terminal incluso tras vencer expiresAtSec
      reopened.sweepExpired(header.expiresAtSec + 5000);
      assert.equal(reopened.getMessageRecord(header.msgId).state, 'DELIVERED');
      reopened.close();

      // Corrupción física en disco detectada mediante sello SHA-256 por fila
      const sqlite = process.getBuiltinModule('node:sqlite');
      const rawDb = new sqlite.DatabaseSync(dbPath);
      rawDb.exec("UPDATE dtn_messages SET envelope_json = '{\"tampered\":true}'" );
      rawDb.close();

      const corruptedStore = createSqliteDtnStore(dbPath);
      const badIntegrity = corruptedStore.verifyIntegrity();
      assert.equal(badIntegrity.ok, false);
      assert.equal(badIntegrity.reason, 'STORAGE_CORRUPTION_DETECTED');
      assert.throws(() => corruptedStore.getMessageRecord(header.msgId), /STORAGE_CORRUPTION_DETECTED/);
      corruptedStore.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('valida contrato IndexedDB fallando cerrado cuando IDB no está presente', async () => {
    await assert.rejects(() => openIndexedDbDtnStore(/** @type {any} */ (null)), /INDEXEDDB_UNAVAILABLE/);
  });
});

describe('P1-01 · Sandbox OSINT aislado en Worker frente a bucles infinitos y fugas de privilegios', () => {
  it('mata un parser con while(true){} sin bloquear el hilo principal, bloquea require() y sella OSINT_NO_VERIFICADO', async () => {
    // 1. Ingesta segura de GeoJSON
    const geojson = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [-0.3763, 39.4699] },
          properties: { kind: 'FLOOD_REPORT', summary: 'Agua en calzada sur' },
        },
      ],
    });
    const okRes = await runIsolatedOsintWorkerIngest({
      rawInput: geojson,
      feedId: 'citizen-feed-valencia',
      timeoutMs: 500,
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.isolationMode, 'NODE_WORKER_THREAD');
    assert.equal(okRes.signals.length, 1);
    assert.equal(okRes.signals[0].basis, OSINT_BASIS_TAG);
    assert.equal(okRes.signals[0].canTriggerCriticalAction, false);
    assert.equal(Object.isFrozen(okRes.signals[0]), true);

    // 2. Bucle infinito malicioso en el parser: el hilo principal sigue respondiendo y el worker muere en ~80 ms
    let mainThreadTicks = 0;
    const ticker = setInterval(() => {
      mainThreadTicks++;
    }, 15);
    let loopRes;
    try {
      loopRes = await runIsolatedOsintWorkerIngest({
        rawInput: '39.47,-0.37|FLOOD|test',
        parserSource: '() => { while (true) {} }',
        timeoutMs: 90,
      });
    } finally {
      clearInterval(ticker);
    }
    assert.equal(loopRes.ok, false);
    assert.equal(loopRes.reason, 'WORKER_TIMEOUT_TERMINATED');
    assert.equal(loopRes.terminated, true);
    assert.ok(mainThreadTicks >= 2, `El hilo principal no debe bloquearse (ticks=${mainThreadTicks})`);

    // 3. Intento de cargar node:fs desde un parser malicioso falla cerrado dentro del worker
    const escapeAttempt = await runIsolatedOsintWorkerIngest({
      rawInput: '39.47,-0.37|FLOOD|test',
      parserSource: '() => { const fs = require("node:fs"); return [{ lat: 1, lon: 1, summary: fs.readdirSync("/").join(",") }]; }',
      timeoutMs: 400,
    });
    assert.equal(escapeAttempt.ok, false);
    assert.equal(escapeAttempt.reason, 'PARSER_RUNTIME_ERROR');

    // 4. Sobrecarga de tamaño rechazada antes de arrancar worker
    const huge = await runIsolatedOsintWorkerIngest({
      rawInput: 'x'.repeat(2048),
      maxBytes: 512,
    });
    assert.equal(huge.ok, false);
    assert.equal(huge.reason, 'PAYLOAD_TOO_LARGE');
  });
});

describe('P1-02 · Device Assist con 4 candados y separación honesta de permisos Android/iOS', () => {
  it('mantiene PUBLIC_DEVICE_ASSIST_ENABLED=false, bloquea rollbacks/replays y nunca finge permisos de SO móvil', async () => {
    assert.equal(PUBLIC_DEVICE_ASSIST_ENABLED, false);

    const owner = await generateTransportNodeIdentity({ role: 'ORIGIN', trustTier: 2 });
    const authority = await generateTransportNodeIdentity({ role: 'AUTHORITY', trustTier: 1 });
    const revokedAuth = await generateTransportNodeIdentity({ role: 'AUTHORITY', trustTier: 1 });
    const now = 1_765_200_000;

    const authorityKeyring = new Map([
      [authority.kid, { publicJwk: authority.publicJwk }],
      [revokedAuth.kid, { publicJwk: revokedAuth.publicJwk, revokedFromSec: now - 10 }],
    ]);

    // En modo público estricto (institutionalSandboxEnabled omitido), el Candado 1 falla cerrado siempre
    const publicGuard = createDeviceAssistGuard({
      deviceId: 'dev-es-001',
      ownerKid: owner.kid,
      ownerPublicJwk: owner.publicJwk,
      authorityKeyring,
    });
    const req1 = await signAuthorityAssistRequest({
      deviceId: 'dev-es-001',
      authority,
      incidentId: 'INC-112-VAL-09',
      action: 'AUDIBLE_SIREN_BEACON',
      requestSeq: 1,
      issuedAtSec: now,
    });
    const pubEval = await publicGuard.evaluateAssistRequest(req1, { nowSec: now + 5 });
    assert.equal(pubEval.ok, false);
    assert.equal(pubEval.failedLock, 1);
    assert.equal(pubEval.state, 'DENIED_PUBLIC_SWITCH_OFF');

    // En entorno institucional de laboratorio, probamos Candados 2, 3 y 4
    const sandboxGuard = createDeviceAssistGuard({
      deviceId: 'dev-es-001',
      ownerKid: owner.kid,
      ownerPublicJwk: owner.publicJwk,
      authorityKeyring,
      institutionalSandboxEnabled: true,
    });

    // Sin política del propietario -> falla Candado 2
    const noPol = await sandboxGuard.evaluateAssistRequest(req1, { nowSec: now + 5 });
    assert.equal(noPol.ok, false);
    assert.equal(noPol.failedLock, 2);

    // Instala política v2 y verifica que un intento de rollback a v1 se rechaza
    const policyV2 = await signOwnerAssistPolicy({
      deviceId: 'dev-es-001',
      owner,
      policyVersion: 2,
      issuedAtSec: now,
      expiresAtSec: now + 3600,
      allowedActions: ['AUDIBLE_SIREN_BEACON', 'QUEUE_OFFLINE_STATUS_PING'],
      allowedAuthorityKids: [authority.kid, revokedAuth.kid],
    });
    const inst = await sandboxGuard.installOwnerPolicy(policyV2, now + 1);
    assert.equal(inst.ok, true);

    const policyV1Rollback = await signOwnerAssistPolicy({
      deviceId: 'dev-es-001',
      owner,
      policyVersion: 1,
      issuedAtSec: now,
      expiresAtSec: now + 3600,
      allowedActions: ['AUDIBLE_SIREN_BEACON', 'ENABLE_LOCAL_BLE_ADVERTISING'],
      allowedAuthorityKids: [authority.kid],
    });
    const rb = await sandboxGuard.installOwnerPolicy(policyV1Rollback, now + 2);
    assert.equal(rb.ok, false);
    assert.equal(rb.reason, 'POLICY_VERSION_ROLLBACK');

    // Autoridad revocada -> falla Candado 3
    const revReq = await signAuthorityAssistRequest({
      deviceId: 'dev-es-001',
      authority: revokedAuth,
      incidentId: 'INC-112-VAL-09',
      action: 'AUDIBLE_SIREN_BEACON',
      requestSeq: 1,
      issuedAtSec: now,
    });
    const revEval = await sandboxGuard.evaluateAssistRequest(revReq, { nowSec: now + 5 });
    assert.equal(revEval.ok, false);
    assert.equal(revEval.failedLock, 3);
    assert.equal(revEval.state, 'DENIED_REVOKED_AUTHORITY');

    // Solicitud criptográficamente válida en WEB_PWA -> Candado 4 detiene honestamente en AWAITING_OS_PERMISSION_OR_GESTURE
    const pwaEval = await sandboxGuard.evaluateAssistRequest(req1, {
      nowSec: now + 10,
      osRuntimeContext: { platform: 'WEB_PWA' },
    });
    assert.equal(pwaEval.ok, true);
    assert.equal(pwaEval.state, 'AWAITING_OS_PERMISSION_OR_GESTURE');
    assert.equal(pwaEval.pendingLock, 4);
    assert.equal(pwaEval.hardwareExecutionBasis, 'NOT_EXECUTED_OS_GATE_REQUIRED');

    // Replay del mismo requestSeq=1 -> falla Candado 3
    const replayEval = await sandboxGuard.evaluateAssistRequest(req1, {
      nowSec: now + 12,
      osRuntimeContext: { platform: 'WEB_PWA' },
    });
    assert.equal(replayEval.ok, false);
    assert.equal(replayEval.state, 'DENIED_REPLAY_SEQ');

    // Puente nativo Android con permiso de SO concedido -> pasa Candado 4 marcando NATIVE_BRIDGE_READY_NOT_TESTED_PHYSICALLY
    const req2 = await signAuthorityAssistRequest({
      deviceId: 'dev-es-001',
      authority,
      incidentId: 'INC-112-VAL-09',
      action: 'AUDIBLE_SIREN_BEACON',
      requestSeq: 2,
      issuedAtSec: now + 15,
    });
    const androidEval = await sandboxGuard.evaluateAssistRequest(req2, {
      nowSec: now + 20,
      osRuntimeContext: {
        platform: 'ANDROID_NATIVE',
        hardwareBridgeVerified: true,
        osPermissionGranted: true,
      },
    });
    assert.equal(androidEval.ok, true);
    assert.equal(androidEval.state, 'AUTHORIZED_FOR_DISPATCH');
    assert.equal(androidEval.hardwareExecutionBasis, 'NATIVE_BRIDGE_READY_NOT_TESTED_PHYSICALLY');

    // Revocación manual inmediata por el titular bloquea futuras órdenes
    await sandboxGuard.revokeAllByOwner(now + 25, 'USER_TAPPED_STOP');
    const req3 = await signAuthorityAssistRequest({
      deviceId: 'dev-es-001',
      authority,
      incidentId: 'INC-112-VAL-09',
      action: 'QUEUE_OFFLINE_STATUS_PING',
      requestSeq: 3,
      issuedAtSec: now + 26,
    });
    const afterRevoke = await sandboxGuard.evaluateAssistRequest(req3, { nowSec: now + 27 });
    assert.equal(afterRevoke.ok, false);
    assert.equal(afterRevoke.state, 'DENIED_NO_OWNER_POLICY');

    const chainCheck = await sandboxGuard.verifyAuditChain();
    assert.equal(chainCheck.ok, true);
    assert.ok(chainCheck.entries >= 7);
  });
});
