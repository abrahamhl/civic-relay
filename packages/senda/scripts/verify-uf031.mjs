#!/usr/bin/env node
/**
 * Verificación reproducible UF-03.1:
 *  1. Recuperación real de una cola de journal con JSON incompleto (subproceso + truncado + fsync).
 *  2. Casos del contrato de recibo de entrega (aceptados y rechazados).
 * Escribe evidencia JSON etiquetada SOFTWARE_EXECUTION / LOOPBACK_NETWORK. No es campo.
 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

import { createFileJournalStore } from '../src/propagation-durable-queue.mjs';
import {
  DELIVERY_RECEIPT_SCHEMA,
  isDeliveredReceipt,
  receiptFromRemote,
} from '../src/delivery-receipt.mjs';
import { confirmedDelivery } from '../src/propagation-runtime.mjs';
import { resolveIdentity } from '../src/identity-claim.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const outDir = join(root, 'evidence/universal-runtime');
mkdirSync(outDir, { recursive: true });
const NOW = 1_764_750_000_000;
const OBJECT_ID = 'a'.repeat(64);

const dir = mkdtempSync(join(tmpdir(), 'senda-uf031-verify-'));
try {
  const file = join(dir, 'journal.ndjson');
  const journalModule = fileURLToPath(new URL('../src/propagation-durable-queue.mjs', import.meta.url));
  const child = `
    import { createFileJournalStore } from ${JSON.stringify(journalModule)};
    import { appendFileSync } from 'node:fs';
    const store = createFileJournalStore(${JSON.stringify(file)});
    store.append({ type: 'ENQUEUE', key: 'k1', data: { objectId: '${OBJECT_ID}' }, atMs: 1 });
    appendFileSync(${JSON.stringify(file)}, '{"seq":2,"atMs":2,"type":"SEGMENT","key":"k1","data":{"par');
    process.exit(0);
  `;
  const childResult = spawnSync(process.execPath, ['--input-type=module', '-e', child], { encoding: 'utf8' });
  const bytesBefore = readFileSync(file);
  const store = createFileJournalStore(file);
  const recovery = store.recover();
  const recordsAfterRecovery = store.replay();
  store.append({ type: 'STATUS', key: 'k1', data: { status: 'QUEUED' }, atMs: 3 });
  store.close();
  const reopened = createFileJournalStore(file);
  const recordsAfterReopen = reopened.replay();
  const integrity = reopened.verifyIntegrity();
  const bytesAfter = readFileSync(file);
  reopened.close();

  const journalEvidence = {
    schema: 'senda.journal-crash-consistency-evidence/v1',
    generatedAt: new Date().toISOString(),
    basis: 'SOFTWARE_EXECUTION',
    environment: { node: process.version, platform: process.platform },
    childExitStatus: childResult.status,
    tornTailPresentBeforeRecovery: bytesBefore.toString('utf8').endsWith('{"seq":2,"atMs":2,"type":"SEGMENT","key":"k1","data":{"par'),
    recovery,
    recordsAfterRecovery: recordsAfterRecovery.map((r) => r.seq),
    recordsAfterAppendAndReopen: recordsAfterReopen.map((r) => r.seq),
    allValidRecordsSurvived: recordsAfterReopen.length === 2 && recordsAfterReopen[0].seq === 1 && recordsAfterReopen[1].seq === 2,
    integrity,
    noTrailingPartialBytes: bytesAfter.toString('utf8').endsWith('\n'),
    note: 'El hijo deja bytes JSON incompletos reales; el padre trunca, fsync y vuelve a anexar.',
  };

  const objectId = OBJECT_ID;
  const canonical = {
    schema: DELIVERY_RECEIPT_SCHEMA,
    receiptId: 'rcpt-1',
    objectId,
    endpoint: { id: 'target', kind: 'HTTP_ENDPOINT' },
    status: 'DELIVERED',
    deliveredAtMs: NOW,
    transfer: { ok: true, verified: true },
  };
  const ctx = { adapterId: 'http-json', transportType: 'HTTP_JSON', executionScope: 'HTTP_JSON', networkScope: 'LOOPBACK_NETWORK', now: NOW, objectId };
  const accepted = receiptFromRemote(canonical, ctx);
  const cases = [
    { name: 'canonical_receipt', accepted: accepted.ok, reason: accepted.reason ?? 'OK' },
    { name: 'delivered_without_receipt', accepted: confirmedDelivery({ ok: true, status: 'DELIVERED', delivered: true }, { id: 'x' }, { objectId, now: NOW }), reason: 'RECEIPT_REQUIRED' },
    { name: 'receipt_other_object', accepted: receiptFromRemote({ ...canonical, objectId: 'b'.repeat(64) }, ctx).ok, reason: receiptFromRemote({ ...canonical, objectId: 'b'.repeat(64) }, ctx).reason },
    { name: 'invalid_status', accepted: receiptFromRemote({ ...canonical, status: 'MAYBE' }, ctx).ok, reason: receiptFromRemote({ ...canonical, status: 'MAYBE' }, ctx).reason },
    { name: 'empty_json', accepted: receiptFromRemote({}, ctx).ok, reason: receiptFromRemote({}, ctx).reason },
    { name: 'broker_puback', accepted: confirmedDelivery({ ok: true, status: 'ACCEPTED', delivered: false, brokerAcknowledged: true }, { id: 'mqtt' }, { objectId, now: NOW }), reason: 'PUBACK_NOT_ENDPOINT_DELIVERY' },
  ];
  const claim = { identity: { verified: true, method: 'MTLS', subject: 'relay', credential: 'cert:1' } };
  const identityCases = [
    { name: 'claim_without_verifier', status: (await resolveIdentity(claim)).status },
    { name: 'claim_with_verifier', status: (await resolveIdentity(claim, { verifier: async () => true })).status },
    { name: 'claim_rejected', status: (await resolveIdentity(claim, { verifier: async () => false })).status },
    { name: 'no_claim', status: (await resolveIdentity({ ok: true })).status },
  ];
  const receiptEvidence = {
    schema: 'senda.receipt-contract-evidence/v1',
    generatedAt: new Date().toISOString(),
    basis: 'SOFTWARE_EXECUTION',
    receiptSchema: DELIVERY_RECEIPT_SCHEMA,
    acceptedReceiptValid: isDeliveredReceipt(accepted.receipt, { objectId, now: NOW }),
    cases,
    identityCases,
    note: 'Un cuerpo crudo o un PUBACK no confirman entrega; solo un recibo canónico DELIVERED verificado.',
  };

  const journalPath = join(outDir, 'journal-crash-consistency-2026-12-05.json');
  const receiptPath = join(outDir, 'receipt-contract-2026-12-05.json');
  writeFileSync(journalPath, `${JSON.stringify(journalEvidence, null, 2)}\n`);
  writeFileSync(receiptPath, `${JSON.stringify(receiptEvidence, null, 2)}\n`);
  console.log(JSON.stringify({ journalPath, receiptPath, recovery: recovery.kind, records: recordsAfterReopen.length, cases }, null, 2));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
