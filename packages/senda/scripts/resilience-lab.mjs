#!/usr/bin/env node
/**
 * SENDA · Laboratorio de invariantes de resiliencia (UF-05).
 *
 * Ejecuta secuencias deterministas de operaciones reales sobre la cola durable (journal fsync),
 * inyecta caídas, manipula el journal y comprueba invariantes. NO es una prueba formal completa:
 * es una exploración acotada y reproducible sobre el código real.
 *
 * Evidencia: evidence/universal-runtime/resilience-invariants-2026-12-05.json.
 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createInformationObject } from '../src/information-object.mjs';
import { createDurablePropagationQueue, createFileJournalStore } from '../src/propagation-durable-queue.mjs';
import { auditDurableSystem, RESILIENCE_INVARIANTS } from '../src/resilience-invariants.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const outDir = join(root, 'evidence/universal-runtime');
mkdirSync(outDir, { recursive: true });
const NOW = 1_764_750_000_000;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function objectFor(i, over = {}) {
  return createInformationObject({
    semanticType: 'EMERGENCY_STATUS',
    source: { id: 'phone', kind: 'SENDA_NATIVE' },
    destination: { id: 'target' },
    createdAtMs: NOW + i,
    expiresAtMs: NOW + 3_600_000,
    priority: 'URGENT',
    classification: 'PUBLIC',
    payload: { type: 'json', value: { seq: i } },
    routing: {},
    ...over,
  });
}

function openSystem(dir, clock) {
  const file = join(dir, 'queue.ndjson');
  let store = createFileJournalStore(file);
  let queue = createDurablePropagationQueue({ store, now: () => clock.now });
  return {
    file,
    get store() { return store; },
    get queue() { return queue; },
    reopen() { store.close(); store = createFileJournalStore(file); queue = createDurablePropagationQueue({ store, now: () => clock.now }); },
    close() { try { store.close(); } catch { /* noop */ } },
  };
}

function deliverReceipt(object, id) {
  return { id, objectId: object.id, status: 'DELIVERED', delivered: true, at: NOW };
}
function segmentReceipt(object, id) {
  return { id, objectId: object.id, status: 'ACCEPTED', delivered: false, at: NOW };
}

function runSeed(seed) {
  const rng = mulberry32(seed);
  const clock = { now: NOW };
  const dir = mkdtempSync(join(tmpdir(), `senda-uf05-seed-${seed}-`));
  const system = openSystem(dir, clock);
  const items = [];
  let operations = 0;
  let expectedRejections = 0;
  let crashes = 0;
  let violations = [];
  try {
    for (let step = 0; step < 60; step++) {
      const r = rng();
      try {
        if (r < 0.3 && items.length < 6) {
          const object = objectFor(seed * 100 + step);
          const queued = system.queue.enqueue(object, { targetId: 'target', originId: 'phone' });
          items.push({ key: queued.key, object, delivered: false });
          operations++;
        } else if (r < 0.48 && items.length > 0) {
          const item = items[Math.floor(rng() * items.length)];
          system.queue.checkpoint(item.key, { currentNodeId: 'gw', protocol: 'HTTP' });
          operations++;
        } else if (r < 0.63 && items.length > 0) {
          const item = items[Math.floor(rng() * items.length)];
          system.queue.markSegment(item.key, { linkId: `l-${step}`, toNodeId: 'gw', protocol: 'HTTP' }, segmentReceipt(item.object, `seg-${seed}-${step}`));
          operations++;
        } else if (r < 0.73 && items.length > 0) {
          const item = items[Math.floor(rng() * items.length)];
          system.queue.defer(item.key, { reason: 'LAB_DEFER', retryAtMs: clock.now + 100, currentNodeId: 'gw', protocol: 'HTTP' });
          operations++;
        } else if (r < 0.9 && items.length > 0) {
          const item = items[Math.floor(rng() * items.length)];
          system.queue.markDelivered(item.key, deliverReceipt(item.object, `rcpt-${seed}-${step}`));
          item.delivered = true;
          operations++;
        } else {
          clock.now += 1000;
          system.queue.expire(clock.now);
          operations++;
        }
      } catch (error) {
        // Rechazos esperados de invariantes: DELIVERED terminal, EXPIRED, recepción duplicada.
        if (/ITEM_DELIVERED|ITEM_EXPIRED|ITEM_DROPPED/.test(String(error?.message))) expectedRejections++;
        else throw error;
      }
      if (step % 11 === 0 && items.length > 0) {
        const item = items[Math.floor(rng() * items.length)];
        system.store.armSimulatedCrashBeforeNextAppend();
        try { system.queue.checkpoint(item.key, { currentNodeId: 'crash', protocol: 'HTTP' }); } catch { crashes++; }
        system.reopen();
      }
      system.queue.expire(clock.now);
      const audit = auditDurableSystem({ store: system.store, queue: system.queue, now: clock.now });
      if (!audit.ok) { violations = audit.violations; break; }
    }
    const finalAudit = auditDurableSystem({ store: system.store, queue: system.queue, now: clock.now });
    if (!finalAudit.ok) violations = finalAudit.violations;
    return {
      seed, operations, crashes, expectedRejections,
      items: system.queue.itemCount(), receipts: system.queue.receipts().length,
      ok: violations.length === 0,
      violations,
    };
  } finally {
    system.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

function tamperCases() {
  const dir = mkdtempSync(join(tmpdir(), 'senda-uf05-tamper-'));
  const results = [];
  try {
    const clock = { now: NOW };
    const system = openSystem(dir, clock);
    const object = objectFor(1);
    const other = objectFor(2);
    const { key } = system.queue.enqueue(object, { targetId: 'target', originId: 'phone' });

    // 1. Recibo de otro objeto appendido con hash válido.
    system.store.append({ type: 'RECEIPT', key, data: { receipt: deliverReceipt(other, 'forged') }, atMs: NOW });
    system.reopen();
    const auditWrongReceipt = auditDurableSystem({ store: system.store, queue: system.queue, now: NOW });
    results.push({ case: 'RECEIPT_OBJECT_MISMATCH', detected: !auditWrongReceipt.ok, violations: auditWrongReceipt.violations.map((v) => v.invariant) });

    // 2. Corrupción física del journal.
    system.close();
    const original = readFileSync(system.file, 'utf8');
    writeFileSync(system.file, original.replace('"ENQUEUE"', '"DELIVERED"'));
    const broken = createFileJournalStore(system.file);
    const auditCorruption = auditDurableSystem({ store: broken, queue: system.queue, now: NOW });
    results.push({ case: 'JOURNAL_CORRUPTION', detected: !auditCorruption.ok, violations: auditCorruption.violations.map((v) => v.invariant) });
    broken.close();

    // 3. Revivir un EXPIRED.
    const dir2 = mkdtempSync(join(tmpdir(), 'senda-uf05-expire-'));
    try {
      const clock2 = { now: NOW };
      const sys2 = openSystem(dir2, clock2);
      const shortObject = objectFor(3, { expiresAtMs: NOW + 100 });
      const q = sys2.queue.enqueue(shortObject, { targetId: 'target', originId: 'phone' });
      clock2.now = NOW + 5000;
      sys2.queue.expire(clock2.now);
      let rejected = false;
      try { sys2.queue.markDelivered(q.key, deliverReceipt(shortObject, 'late')); } catch (error) { rejected = /ITEM_EXPIRED/.test(String(error?.message)); }
      results.push({ case: 'EXPIRED_REVIVAL_BLOCKED', detected: rejected });
      sys2.close();
    } finally { rmSync(dir2, { recursive: true, force: true }); }

    // 4. Mutar un DELIVERED.
    const dir3 = mkdtempSync(join(tmpdir(), 'senda-uf05-terminal-'));
    try {
      const clock3 = { now: NOW };
      const sys3 = openSystem(dir3, clock3);
      const obj = objectFor(4);
      const q = sys3.queue.enqueue(obj, { targetId: 'target', originId: 'phone' });
      sys3.queue.markDelivered(q.key, deliverReceipt(obj, 'r-final'));
      let rejected = false;
      try { sys3.queue.checkpoint(q.key, { currentNodeId: 'x' }); } catch (error) { rejected = /ITEM_DELIVERED/.test(String(error?.message)); }
      results.push({ case: 'DELIVERED_TERMINAL_BLOCKED', detected: rejected });
      sys3.close();
    } finally { rmSync(dir3, { recursive: true, force: true }); }
    return results;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const runs = SEEDS.map(runSeed);
const tampering = tamperCases();
const evidence = {
  schema: 'senda.resilience-invariants-evidence/v1',
  generatedAt: new Date().toISOString(),
  basis: 'FORMAL_PROPERTY_LAB_SOFTWARE_EXECUTION',
  environment: { node: process.version, platform: process.platform },
  method: 'Secuencias deterministas de operaciones reales sobre journal fsync, caídas inyectadas, poda TTL y auditoría de invariantes en cada paso.',
  invariants: RESILIENCE_INVARIANTS,
  seeds: runs.length,
  stepsPerSeed: 60,
  totals: {
    operations: runs.reduce((a, r) => a + r.operations, 0),
    crashes: runs.reduce((a, r) => a + r.crashes, 0),
    expectedRejections: runs.reduce((a, r) => a + r.expectedRejections, 0),
    failedSeeds: runs.filter((r) => !r.ok).length,
  },
  runs,
  tampering,
  tamperingDetected: tampering.every((t) => t.detected),
  limitations: [
    'Exploración acotada y determinista, no una prueba formal de todo el sistema.',
    'No cubre fallos de hardware, corrupción de memoria, ataques de red ni PKI.',
    'El journal backend es fichero fsync en Node 20; SQLite WAL real requiere Node ≥ 22.5.',
    'La auditoría comprueba invariantes declarados; no demuestra propiedades no declaradas.',
  ],
};
const outPath = join(outDir, 'resilience-invariants-2026-12-05.json');
writeFileSync(outPath, `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({ outPath, seeds: evidence.seeds, totals: evidence.totals, tamperingDetected: evidence.tamperingDetected }, null, 2));
if (evidence.totals.failedSeeds > 0 || !evidence.tamperingDetected) process.exitCode = 1;
