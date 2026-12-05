// @ts-check
/**
 * SENDA · Invariantes de resiliencia y auditoría de garantías (UF-05).
 *
 * Este módulo NO afirma una prueba formal de todo el sistema. Comprueba invariantes ejecutables
 * sobre el estado real persistido (journal, cola, recibos), sobres federados y planes temporales.
 * Es la base de un laboratorio de propiedades y de detección de manipulación/ruptura.
 *
 * Invariantes núcleo:
 *  1. Integridad del journal (secuencia + cadena SHA-256).
 *  2. Entrega solo con recibo DELIVERED del objeto correcto.
 *  3. DELIVERED es terminal: no se revive ni se degrada.
 *  4. EXPIRED no revive.
 *  5. TTL aplicado: no hay objetos activos caducados.
 *  6. Recibos coherentes (estado ↔ delivered ↔ objectId).
 *  7. Sobres federados frescos, tipados y sin auto-origen.
 *  8. Plan temporal coherente con sus ventanas y llegada declarada.
 */

import { FEDERATION_TYPES, validateFederationEnvelope, federationEnvelopeFresh } from './cross-domain-federation.mjs';
import { DELIVERY_STATUS_SET } from './delivery-receipt.mjs';

export const RESILIENCE_SCHEMA = 'senda.resilience-report/v1';

export const RESILIENCE_INVARIANTS = Object.freeze([
  { id: 'JOURNAL_INTEGRITY', description: 'Secuencia y cadena SHA-256 del journal intactas.' },
  { id: 'DELIVERY_REQUIRES_RECEIPT', description: 'DELIVERED exige un recibo delivered=true del mismo objeto.' },
  { id: 'DELIVERED_TERMINAL', description: 'Tras DELIVERED no hay segmentos, checkpoints, retrocesos ni expiraciones.' },
  { id: 'NO_EXPIRED_REVIVAL', description: 'Un objeto EXPIRED no vuelve a estado activo ni se entrega.' },
  { id: 'TTL_ENFORCED', description: 'Ningún objeto activo está fuera de su TTL.' },
  { id: 'RECEIPT_COHERENCE', description: 'Recibos con estado/objeto/delivered coherentes.' },
  { id: 'FEDERATION_FRESHNESS', description: 'Sobres federados vigentes, tipados y sin auto-origen.' },
  { id: 'CONTACT_PLAN_COHERENCE', description: 'Plan temporal con ventanas, continuidad y llegada coherentes.' },
]);

const ACTIVE = new Set(['QUEUED', 'IN_TRANSIT', 'DEFERRED']);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isInt = (v) => Number.isSafeInteger(v);

function violation(invariant, detail) {
  return Object.freeze({ invariant, ...detail });
}

/** Auditoría del journal + cola + recibos reales del runtime durable. */
export function auditDurableSystem({ store, queue, now = Date.now() } = /** @type {any} */ ({})) {
  const violations = [];
  let records = [];
  try {
    if (!store || typeof store.replay !== 'function') throw new Error('store requerido');
    records = store.replay();
    const integrity = typeof store.verifyIntegrity === 'function' ? store.verifyIntegrity() : { ok: true };
    if (!integrity.ok) violations.push(violation('JOURNAL_INTEGRITY', { reason: integrity.reason, error: integrity.error ?? null }));
  } catch (error) {
    violations.push(violation('JOURNAL_INTEGRITY', { reason: 'REPLAY_FAILED', error: String(error?.message ?? error) }));
  }
  if (!queue || typeof queue.list !== 'function') {
    violations.push(violation('DELIVERY_REQUIRES_RECEIPT', { reason: 'QUEUE_REQUIRED' }));
    return { schema: RESILIENCE_SCHEMA, ok: false, checkedAt: now, records: records.length, violations };
  }
  const items = queue.list();
  const receipts = typeof queue.receipts === 'function' ? queue.receipts() : [];
  const receiptsById = new Map(receipts.map((r) => [r.id, r]));

  for (const item of items) {
    if (ACTIVE.has(item.status) && Number.isSafeInteger(item.expiresAtMs) && now >= item.expiresAtMs) {
      violations.push(violation('TTL_ENFORCED', { key: item.key, status: item.status, expiresAtMs: item.expiresAtMs }));
    }
    if (item.status === 'DELIVERED') {
      const receipt = item.receiptId ? receiptsById.get(item.receiptId) : null;
      if (!receipt || receipt.delivered !== true) {
        violations.push(violation('DELIVERY_REQUIRES_RECEIPT', { key: item.key, receiptId: item.receiptId ?? null }));
      } else if (receipt.objectId !== undefined && receipt.objectId !== null && receipt.objectId !== item.objectId) {
        violations.push(violation('RECEIPT_COHERENCE', { key: item.key, reason: 'RECEIPT_OBJECT_MISMATCH', receiptId: receipt.id }));
      }
    }
    for (const receiptId of item.receiptIds ?? []) {
      const receipt = receiptsById.get(receiptId);
      if (!receipt) { violations.push(violation('RECEIPT_COHERENCE', { key: item.key, reason: 'MISSING_RECEIPT', receiptId })); continue; }
      if (receipt.objectId !== undefined && receipt.objectId !== null && receipt.objectId !== item.objectId) {
        violations.push(violation('RECEIPT_COHERENCE', { key: item.key, reason: 'RECEIPT_OBJECT_MISMATCH', receiptId }));
      }
      if (receipt.status !== undefined && !DELIVERY_STATUS_SET.has(receipt.status)) {
        violations.push(violation('RECEIPT_COHERENCE', { key: item.key, reason: 'RECEIPT_STATUS_INVALID', receiptId }));
      }
      if (receipt.status === 'DELIVERED' && receipt.delivered !== true) {
        violations.push(violation('RECEIPT_COHERENCE', { key: item.key, reason: 'DELIVERED_REQUIRES_FLAG', receiptId }));
      }
      if (receipt.status !== undefined && receipt.status !== 'DELIVERED' && receipt.delivered === true) {
        violations.push(violation('RECEIPT_COHERENCE', { key: item.key, reason: 'NON_DELIVERED_STATUS_WITH_DELIVERED_FLAG', receiptId }));
      }
    }
  }

  // Reconstrucción de transiciones para detectar reviviscencias y mutaciones tras DELIVERED.
  const seenObject = new Map();
  const terminal = new Map();
  for (const r of records) {
    const key = r.key;
    if (!isStr(key)) continue;
    if (r.type === 'ENQUEUE') {
      if (isObj(r.data) && isStr(r.data.objectId)) seenObject.set(key, r.data.objectId);
      if (terminal.get(key) === 'DELIVERED' || terminal.get(key) === 'EXPIRED') {
        violations.push(violation('NO_EXPIRED_REVIVAL', { seq: r.seq, key, reason: 'ENQUEUE_AFTER_TERMINAL', terminal: terminal.get(key) }));
      }
      continue;
    }
    if (r.type === 'EXPIRED') { terminal.set(key, 'EXPIRED'); continue; }
    if (r.type === 'DROPPED') { terminal.set(key, 'DROPPED'); continue; }
    if (r.type === 'DELIVERED') {
      if (terminal.get(key) === 'EXPIRED' || terminal.get(key) === 'DROPPED') {
        violations.push(violation('NO_EXPIRED_REVIVAL', { seq: r.seq, key, reason: 'DELIVERED_AFTER_TERMINAL', terminal: terminal.get(key) }));
      }
      terminal.set(key, 'DELIVERED');
      continue;
    }
    if (r.type === 'RECEIPT') {
      const receipt = r.data?.receipt;
      const expectedObjectId = seenObject.get(key);
      if (isObj(receipt) && receipt.objectId !== undefined && receipt.objectId !== null && expectedObjectId && receipt.objectId !== expectedObjectId) {
        violations.push(violation('RECEIPT_COHERENCE', { seq: r.seq, key, reason: 'JOURNAL_RECEIPT_OBJECT_MISMATCH' }));
      }
      continue;
    }
    if (terminal.get(key) === 'DELIVERED') {
      violations.push(violation('DELIVERED_TERMINAL', { seq: r.seq, key, type: r.type }));
    } else if (terminal.get(key) === 'EXPIRED' && ['CHECKPOINT', 'SEGMENT', 'RETRY'].includes(r.type)) {
      violations.push(violation('NO_EXPIRED_REVIVAL', { seq: r.seq, key, type: r.type }));
    }
  }

  return Object.freeze({
    schema: RESILIENCE_SCHEMA,
    ok: violations.length === 0,
    checkedAt: now,
    records: records.length,
    items: items.length,
    receipts: receipts.length,
    invariants: RESILIENCE_INVARIANTS.map((i) => i.id),
    violations,
  });
}

/** Auditoría de sobres federados ya importados. */
export function auditFederationEnvelopes(envelopes, { now = Date.now(), expectedDomainId = null } = {}) {
  if (!Array.isArray(envelopes)) throw new TypeError('auditFederationEnvelopes: lista requerida');
  const violations = [];
  for (const envelope of envelopes) {
    const check = validateFederationEnvelope(envelope);
    if (!check.ok) { violations.push(violation('FEDERATION_FRESHNESS', { envelopeId: envelope?.envelopeId ?? null, reason: 'INVALID_ENVELOPE', errors: check.errors })); continue; }
    if (!FEDERATION_TYPES.includes(envelope.type)) violations.push(violation('FEDERATION_FRESHNESS', { envelopeId: envelope.envelopeId, reason: 'INVALID_TYPE' }));
    if (!federationEnvelopeFresh(envelope, now)) violations.push(violation('FEDERATION_FRESHNESS', { envelopeId: envelope.envelopeId, reason: 'EXPIRED' }));
    if (expectedDomainId !== null && envelope.fromDomainId === expectedDomainId) {
      violations.push(violation('FEDERATION_FRESHNESS', { envelopeId: envelope.envelopeId, reason: 'SELF_ORIGIN_INGESTED' }));
    }
  }
  return Object.freeze({ schema: RESILIENCE_SCHEMA, ok: violations.length === 0, checkedAt: now, envelopes: envelopes.length, violations });
}

/** Auditoría de un plan temporal de contactos. */
export function auditContactPlan(plan, { now = Date.now() } = {}) {
  const violations = [];
  if (!isObj(plan)) return Object.freeze({ schema: RESILIENCE_SCHEMA, ok: false, checkedAt: now, violations: [violation('CONTACT_PLAN_COHERENCE', { reason: 'PLAN_REQUIRED' })] });
  if (plan.feasible !== true) {
    return Object.freeze({ schema: RESILIENCE_SCHEMA, ok: true, checkedAt: now, feasible: false, violations });
  }
  if (!isInt(plan.departAtMs) || !isInt(plan.arrivalMs)) {
    violations.push(violation('CONTACT_PLAN_COHERENCE', { reason: 'MISSING_TIMESTAMPS' }));
  }
  let current = plan.departAtMs;
  let previousNode = plan.originId;
  let totalLatency = 0;
  for (const contact of plan.contacts ?? []) {
    if (!isObj(contact)) { violations.push(violation('CONTACT_PLAN_COHERENCE', { reason: 'INVALID_CONTACT' })); continue; }
    if (contact.fromNodeId !== previousNode) violations.push(violation('CONTACT_PLAN_COHERENCE', { reason: 'PATH_DISCONTINUITY', contactId: contact.id }));
    const depart = Math.max(current, contact.startMs);
    if (depart > contact.endMs) violations.push(violation('CONTACT_PLAN_COHERENCE', { reason: 'CONTACT_WINDOW_MISSED', contactId: contact.id }));
    if (!isInt(contact.latencyMs) || contact.latencyMs < 0) violations.push(violation('CONTACT_PLAN_COHERENCE', { reason: 'INVALID_LATENCY', contactId: contact.id }));
    else { current = depart + contact.latencyMs; totalLatency += contact.latencyMs; }
    previousNode = contact.toNodeId;
  }
  if (previousNode !== plan.targetId) violations.push(violation('CONTACT_PLAN_COHERENCE', { reason: 'TARGET_MISMATCH' }));
  if (isInt(plan.arrivalMs) && current !== plan.arrivalMs) violations.push(violation('CONTACT_PLAN_COHERENCE', { reason: 'ARRIVAL_MISMATCH', expected: current, actual: plan.arrivalMs }));
  if (isInt(plan.arrivalMs) && isInt(plan.departAtMs) && plan.arrivalMs < plan.departAtMs) violations.push(violation('CONTACT_PLAN_COHERENCE', { reason: 'ARRIVAL_BEFORE_DEPART' }));
  if (Number.isInteger(plan.waitingMs) && plan.waitingMs < 0) violations.push(violation('CONTACT_PLAN_COHERENCE', { reason: 'NEGATIVE_WAITING' }));
  return Object.freeze({ schema: RESILIENCE_SCHEMA, ok: violations.length === 0, checkedAt: now, feasible: true, contacts: (plan.contacts ?? []).length, violations });
}
