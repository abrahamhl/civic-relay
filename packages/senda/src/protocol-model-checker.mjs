// @ts-check
/**
 * SENDA · Model checker acotado del protocolo cola durable + recibos (UF-07).
 *
 * QUÉ ES: un explorador explícito de estados sobre un MODELO ABSTRACTO del protocolo
 * (estados, operaciones, invariantes). Recorre todas las interleavings hasta una cota
 * declarada (`maxSteps`, `maxObjects`) y devuelve un contraejemplo reproducible si una
 * transición viola un invariante.
 *
 * QUÉ NO ES: no es una prueba formal completa de `propagation-durable-queue.mjs` ni de
 * ningún código real. Es `BOUNDED_MODEL_CHECK`: un modelo finito, determinista y acotado.
 * Un resultado sin violaciones significa «no hay violación dentro de la cota y el modelo»,
 * no «el sistema es correcto para siempre». La correspondencia modelo↔implementación está
 * documentada en `docs/architecture/universal-runtime/UF07_BOUNDED_MODEL_CHECK.md`.
 *
 * Las mutaciones (`mutations`) son transiciones deliberadamente inseguras usadas para
 * demostrar que el checker detecta fallos. Nunca deben usarse para afirmar corrección.
 */

export const PROTOCOL_CHECK_SCHEMA = 'senda.protocol-model-check/v1';

export const PROTOCOL_STATES = Object.freeze([
  'ABSENT', 'QUEUED', 'IN_TRANSIT', 'DEFERRED', 'DELIVERED', 'EXPIRED', 'DROPPED', 'FAILED',
]);

export const PROTOCOL_OPERATIONS = Object.freeze([
  'enqueue', 'checkpoint', 'segment', 'receipt', 'deliver', 'defer', 'fail', 'expire',
  'drop', 'crash', 'recover', 'duplicate_deliver', 'wrong_object_receipt',
]);

export const PROTOCOL_INVARIANTS = Object.freeze([
  { id: 'DELIVERY_REQUIRES_RECEIPT', description: 'DELIVERED exige un recibo delivered=true del objeto correcto.' },
  { id: 'DELIVERED_TERMINAL', description: 'Tras DELIVERED no hay cambios de estado (solo recibos adicionales).' },
  { id: 'NO_EXPIRED_REVIVAL', description: 'Un EXPIRED no vuelve a estado activo ni se entrega.' },
  { id: 'TTL_ENFORCED', description: 'Ningún objeto se entrega ni permanece activo fuera de su vida declarada.' },
  { id: 'RECEIPT_COHERENCE', description: 'Todo recibo enlazado pertenece al objeto y es coherente estado/delivered.' },
  { id: 'NO_DOUBLE_DELIVERED', description: 'No hay dos transiciones de estado a DELIVERED del mismo objeto.' },
  { id: 'RECOVERY_PRESERVES_STATE', description: 'Recuperar tras caída no inventa ni revive estado.' },
]);

export const PROTOCOL_MUTATIONS = Object.freeze([
  'ALLOW_FOREIGN_RECEIPT',
  'ALLOW_EXPIRED_REVIVAL',
  'ALLOW_DOUBLE_DELIVERED',
  'ALLOW_TERMINAL_MUTATION',
  'SKIP_RECEIPT',
  'RECOVER_INVENTS_STATE',
  'DISABLE_TTL',
  'ALLOW_REENQUEUE_TERMINAL',
]);

const ACTIVE = new Set(['QUEUED', 'IN_TRANSIT', 'DEFERRED']);
const MUTABLE = new Set(['QUEUED', 'IN_TRANSIT', 'DEFERRED', 'FAILED']);
const TERMINAL_IMMUTABLE = new Set(['DELIVERED', 'EXPIRED', 'DROPPED']);
const DELIVERABLE = new Set(['QUEUED', 'IN_TRANSIT', 'DEFERRED', 'FAILED']);

const isInt = (v) => Number.isSafeInteger(v) && v >= 0;
const clone = (v) => JSON.parse(JSON.stringify(v));

function assertBounds({ maxSteps, maxObjects }) {
  if (!isInt(maxSteps) || maxSteps < 1 || maxSteps > 12) throw new RangeError('maxSteps debe ser entero en [1,12]');
  if (!isInt(maxObjects) || maxObjects < 1 || maxObjects > 3) throw new RangeError('maxObjects debe ser entero en [1,3]');
}

function mutationSet(mutations) {
  if (mutations === undefined) return new Set();
  if (!Array.isArray(mutations)) throw new TypeError('mutations debe ser una lista');
  const set = new Set();
  for (const m of mutations) {
    if (!PROTOCOL_MUTATIONS.includes(m)) throw new Error(`mutación desconocida: ${m}`);
    set.add(m);
  }
  return set;
}

function initialState({ maxObjects, objectLifetimes }) {
  return {
    step: 0,
    crashed: false,
    receiptSeq: 0,
    objects: Array.from({ length: maxObjects }, (_, i) => ({
      id: `o${i}`,
      status: 'ABSENT',
      lifetime: isInt(objectLifetimes[i]) ? objectLifetimes[i] : null,
      enqueuedAtStep: null,
      deliveredTransitions: 0,
      statusChangesAfterDelivered: 0,
      revivalsAfterExpired: 0,
      recoveryMutations: 0,
      deliveredAtStep: null,
      deliveredReceiptId: null,
      receiptIds: [],
    })),
    receipts: [],
  };
}

function canonicalKey(state) {
  return JSON.stringify({
    step: state.step,
    crashed: state.crashed,
    receiptSeq: state.receiptSeq,
    objects: state.objects
      .map((o) => ({
        id: o.id,
        status: o.status,
        lifetime: o.lifetime,
        enqueuedAtStep: o.enqueuedAtStep,
        deliveredTransitions: o.deliveredTransitions,
        statusChangesAfterDelivered: o.statusChangesAfterDelivered,
        revivalsAfterExpired: o.revivalsAfterExpired,
        recoveryMutations: o.recoveryMutations,
        deliveredAtStep: o.deliveredAtStep,
        deliveredReceiptId: o.deliveredReceiptId,
        receiptIds: [...o.receiptIds].sort(),
      }))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    receipts: state.receipts
      .slice()
      .sort((a, b) => a.seq - b.seq)
      .map((r) => ({ id: r.id, seq: r.seq, objectId: r.objectId, delivered: r.delivered, status: r.status })),
  });
}

function applyStatusChange(obj, nextStatus, step) {
  if (obj.status === 'DELIVERED' && nextStatus !== 'DELIVERED') obj.statusChangesAfterDelivered += 1;
  if (obj.status === 'EXPIRED' && nextStatus !== 'EXPIRED') obj.revivalsAfterExpired += 1;
  obj.status = nextStatus;
  obj.lastStatusChangeStep = step;
}

function addReceipt(state, objectId, { delivered = true, status = 'DELIVERED' } = {}) {
  const seq = state.receiptSeq + 1;
  state.receiptSeq = seq;
  const receipt = { id: `r${seq}`, seq, objectId, delivered, status };
  state.receipts.push(receipt);
  return receipt;
}

function linkReceipt(obj, receipt) {
  if (!obj.receiptIds.includes(receipt.id)) obj.receiptIds.push(receipt.id);
}

function normalizeTtl(state, flags) {
  if (flags.has('DISABLE_TTL')) return;
  for (const obj of state.objects) {
    if (obj.lifetime !== null && ACTIVE.has(obj.status) && state.step >= obj.lifetime) {
      applyStatusChange(obj, 'EXPIRED', state.step);
    }
  }
}

function canMutate(obj, flags) {
  if (obj.status === 'ABSENT') return false;
  if (MUTABLE.has(obj.status)) return true;
  if (flags.has('ALLOW_TERMINAL_MUTATION') && (obj.status === 'DELIVERED' || obj.status === 'DROPPED')) return true;
  if (flags.has('ALLOW_EXPIRED_REVIVAL') && obj.status === 'EXPIRED') return true;
  return false;
}

function foreignObjectId(state, obj) {
  const other = state.objects.find((o) => o.id !== obj.id);
  return other ? other.id : 'foreign-object';
}

/**
 * Genera los sucesores de un estado aplicando cada operación a cada objeto.
 * Devuelve `{ state, op }` donde `op` es la arista (traza) usada en el contraejemplo.
 */
function successors(state, flags) {
  const out = [];
  const step = state.step + 1;

  const push = (mutator, op) => {
    const next = clone(state);
    next.step = step;
    normalizeTtl(next, flags);
    const result = mutator(next);
    if (result === false) return;
    // Una operación no puede reactivar un objeto más allá de su vida declarada:
    // si lo intenta, el objeto queda EXPIRED (no se genera una violación en el modelo sano).
    normalizeTtl(next, flags);
    out.push({ state: next, op });
  };

  // Operaciones globales.
  push((next) => {
    if (next.crashed) return false;
    next.crashed = true;
  }, { type: 'crash', objectId: null, step });

  push((next) => {
    if (!next.crashed) return false;
    next.crashed = false;
    if (flags.has('RECOVER_INVENTS_STATE')) {
      const target = next.objects.find((o) => o.status === 'DELIVERED' || o.status === 'EXPIRED')
        ?? next.objects.find((o) => o.status !== 'ABSENT');
      if (!target) return false;
      applyStatusChange(target, 'QUEUED', step);
      target.recoveryMutations += 1;
    }
  }, { type: 'recover', objectId: null, step });

  for (let i = 0; i < state.objects.length; i++) {
    const objectId = state.objects[i].id;
    const op = (type, extra = {}) => ({ type, objectId, step, ...extra });

    push((next) => {
      const obj = next.objects[i];
      const safe = obj.status === 'ABSENT';
      const mutate = flags.has('ALLOW_REENQUEUE_TERMINAL') && TERMINAL_IMMUTABLE.has(obj.status);
      if (!safe && !mutate) return false;
      // Encolar en/después de la vida declarada equivale a nacer caducado: se rechaza.
      if (obj.lifetime !== null && step >= obj.lifetime) return false;
      if (safe) { obj.enqueuedAtStep = step; obj.status = 'QUEUED'; }
      else applyStatusChange(obj, 'QUEUED', step);
    }, op('enqueue'));

    push((next) => {
      const obj = next.objects[i];
      if (!canMutate(obj, flags)) return false;
      obj.checkpoints = (obj.checkpoints ?? 0) + 1;
    }, op('checkpoint'));

    push((next) => {
      const obj = next.objects[i];
      if (!canMutate(obj, flags)) return false;
      applyStatusChange(obj, 'IN_TRANSIT', step);
    }, op('segment'));

    push((next) => {
      const obj = next.objects[i];
      if (!canMutate(obj, flags)) return false;
      const receipt = addReceipt(next, obj.id, { delivered: true, status: 'DELIVERED' });
      linkReceipt(obj, receipt);
    }, op('receipt'));

    push((next) => {
      const obj = next.objects[i];
      if (obj.lifetime !== null && step >= obj.lifetime) return false;
      const skip = flags.has('SKIP_RECEIPT');
      const expiredOk = flags.has('ALLOW_EXPIRED_REVIVAL') && obj.status === 'EXPIRED';
      const terminalOk = flags.has('ALLOW_TERMINAL_MUTATION') && (obj.status === 'DELIVERED' || obj.status === 'DROPPED');
      if (!(DELIVERABLE.has(obj.status) || expiredOk || terminalOk)) return false;
      const correct = next.receipts.find((r) => r.objectId === obj.id && r.delivered === true && r.status === 'DELIVERED');
      const foreign = next.receipts.find((r) => r.objectId !== obj.id);
      let receipt = null;
      if (!skip) {
        if (correct) receipt = correct;
        else if (flags.has('ALLOW_FOREIGN_RECEIPT')) receipt = foreign ?? addReceipt(next, foreignObjectId(next, obj));
        else return false;
      }
      if (obj.status === 'DELIVERED') {
        if (flags.has('ALLOW_DOUBLE_DELIVERED')) {
          obj.deliveredTransitions += 1;
          obj.deliveredAtStep = step;
        }
        return;
      }
      applyStatusChange(obj, 'DELIVERED', step);
      obj.deliveredTransitions += 1;
      obj.deliveredAtStep = step;
      obj.deliveredReceiptId = receipt ? receipt.id : null;
      if (receipt) linkReceipt(obj, receipt);
    }, op('deliver'));

    push((next) => {
      const obj = next.objects[i];
      if (!canMutate(obj, flags)) return false;
      applyStatusChange(obj, 'DEFERRED', step);
    }, op('defer'));

    push((next) => {
      const obj = next.objects[i];
      if (!canMutate(obj, flags)) return false;
      applyStatusChange(obj, 'FAILED', step);
    }, op('fail'));

    push((next) => {
      const obj = next.objects[i];
      if (!ACTIVE.has(obj.status)) return false;
      applyStatusChange(obj, 'EXPIRED', step);
    }, op('expire'));

    push((next) => {
      const obj = next.objects[i];
      if (!canMutate(obj, flags)) return false;
      applyStatusChange(obj, 'DROPPED', step);
    }, op('drop'));

    push((next) => {
      const obj = next.objects[i];
      if (obj.status !== 'DELIVERED') return false;
      if (flags.has('ALLOW_DOUBLE_DELIVERED')) {
        obj.deliveredTransitions += 1;
        obj.deliveredAtStep = step;
        return;
      }
      const receipt = addReceipt(next, obj.id, { delivered: true, status: 'DELIVERED' });
      linkReceipt(obj, receipt);
    }, op('duplicate_deliver'));

    push((next) => {
      const obj = next.objects[i];
      if (!canMutate(obj, flags)) return false;
      if (!flags.has('ALLOW_FOREIGN_RECEIPT')) return false;
      const receipt = addReceipt(next, foreignObjectId(next, obj), { delivered: true, status: 'DELIVERED' });
      linkReceipt(obj, receipt);
    }, op('wrong_object_receipt'));
  }

  return out;
}

function checkInvariants(state) {
  const violations = [];
  const receiptById = new Map(state.receipts.map((r) => [r.id, r]));
  for (const obj of state.objects) {
    if (obj.status === 'DELIVERED') {
      const receipt = obj.deliveredReceiptId ? receiptById.get(obj.deliveredReceiptId) : null;
      if (!receipt || receipt.delivered !== true || receipt.objectId !== obj.id) {
        violations.push({ invariant: 'DELIVERY_REQUIRES_RECEIPT', objectId: obj.id, step: state.step });
      }
    }
    if (obj.statusChangesAfterDelivered > 0) violations.push({ invariant: 'DELIVERED_TERMINAL', objectId: obj.id, step: state.step });
    if (obj.revivalsAfterExpired > 0) violations.push({ invariant: 'NO_EXPIRED_REVIVAL', objectId: obj.id, step: state.step });
    if (obj.deliveredTransitions > 1) violations.push({ invariant: 'NO_DOUBLE_DELIVERED', objectId: obj.id, step: state.step });
    if (obj.deliveredAtStep !== null && obj.lifetime !== null && obj.deliveredAtStep > obj.lifetime) {
      violations.push({ invariant: 'TTL_ENFORCED', objectId: obj.id, step: state.step, reason: 'DELIVERED_AFTER_LIFETIME' });
    }
    if (obj.lifetime !== null && ACTIVE.has(obj.status) && state.step >= obj.lifetime) {
      violations.push({ invariant: 'TTL_ENFORCED', objectId: obj.id, step: state.step, reason: 'ACTIVE_AFTER_LIFETIME' });
    }
    if (obj.recoveryMutations > 0) violations.push({ invariant: 'RECOVERY_PRESERVES_STATE', objectId: obj.id, step: state.step });
    if (obj.status === 'DELIVERED' && obj.deliveredReceiptId && !obj.receiptIds.includes(obj.deliveredReceiptId)) {
      violations.push({ invariant: 'RECEIPT_COHERENCE', objectId: obj.id, step: state.step, reason: 'DELIVERY_RECEIPT_NOT_LINKED' });
    }
    for (const receiptId of obj.receiptIds) {
      const receipt = receiptById.get(receiptId);
      if (!receipt) { violations.push({ invariant: 'RECEIPT_COHERENCE', objectId: obj.id, step: state.step, reason: 'MISSING_RECEIPT', receiptId }); continue; }
      if (receipt.objectId !== obj.id) violations.push({ invariant: 'RECEIPT_COHERENCE', objectId: obj.id, step: state.step, reason: 'FOREIGN_RECEIPT', receiptId });
      if (receipt.delivered === true && receipt.status !== 'DELIVERED') {
        violations.push({ invariant: 'RECEIPT_COHERENCE', objectId: obj.id, step: state.step, reason: 'DELIVERED_FLAG_WITHOUT_STATUS', receiptId });
      }
      if (receipt.status === 'DELIVERED' && receipt.delivered !== true) {
        violations.push({ invariant: 'RECEIPT_COHERENCE', objectId: obj.id, step: state.step, reason: 'STATUS_WITHOUT_DELIVERED_FLAG', receiptId });
      }
    }
  }
  // Deduplica violaciones idénticas del mismo estado (varias aristas pueden llegar al mismo estado).
  const seen = new Set();
  return violations.filter((v) => {
    const key = `${v.invariant}|${v.objectId}|${v.reason ?? ''}|${v.receiptId ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function describeState(state) {
  return Object.freeze({
    step: state.step,
    crashed: state.crashed,
    objects: state.objects.map((o) => ({
      id: o.id, status: o.status, deliveredTransitions: o.deliveredTransitions,
      deliveredAtStep: o.deliveredAtStep, receiptIds: [...o.receiptIds],
    })),
    receipts: state.receipts.map((r) => ({ id: r.id, objectId: r.objectId, delivered: r.delivered, status: r.status })),
  });
}

/**
 * Explora el modelo abstracto del protocolo hasta una cota explícita.
 *
 * @param {{maxSteps?:number, maxObjects?:number, objectLifetimes?:number[],
 *          mutations?:string[]}} [params]
 * @returns {{schema:string, basis:string, bounds:object, statesExplored:number,
 *   transitions:number, violations:object[], counterexample:object|null,
 *   invariantsChecked:string[], note:string}}
 */
export function exploreProtocol({
  maxSteps = 6,
  maxObjects = 2,
  objectLifetimes = [],
  mutations = [],
} = {}) {
  assertBounds({ maxSteps, maxObjects });
  const flags = mutationSet(mutations);
  if (!Array.isArray(objectLifetimes)) throw new TypeError('objectLifetimes debe ser una lista');
  for (const life of objectLifetimes) {
    if (life !== null && life !== undefined && (!Number.isSafeInteger(life) || life < 1)) {
      throw new RangeError('objectLifetimes debe contener enteros >= 1 o null');
    }
  }

  const start = initialState({ maxObjects, objectLifetimes });
  const startKey = canonicalKey(start);
  const visited = new Set([startKey]);
  const parents = new Map([[startKey, null]]);
  const queue = [{ state: start, key: startKey }];
  let statesExplored = 0;
  let transitions = 0;
  let counterexample = null;

  const traceTo = (key) => {
    const ops = [];
    let current = key;
    while (parents.get(current) !== null) {
      const { prev, op } = parents.get(current);
      ops.unshift(op);
      current = prev;
    }
    return ops;
  };

  for (let head = 0; head < queue.length && counterexample === null; head++) {
    const { state, key } = queue[head];
    statesExplored += 1;
    if (state.step >= maxSteps) continue;
    const edges = successors(state, flags);
    for (const edge of edges) {
      transitions += 1;
      const nextKey = canonicalKey(edge.state);
      const violations = checkInvariants(edge.state);
      if (violations.length > 0) {
        parents.set(nextKey, { prev: key, op: edge.op });
        counterexample = {
          violation: violations[0],
          trace: traceTo(nextKey),
          finalState: describeState(edge.state),
        };
        break;
      }
      if (visited.has(nextKey)) continue;
      visited.add(nextKey);
      parents.set(nextKey, { prev: key, op: edge.op });
      queue.push({ state: edge.state, key: nextKey });
    }
  }

  return Object.freeze({
    schema: PROTOCOL_CHECK_SCHEMA,
    basis: 'BOUNDED_MODEL_CHECK',
    bounds: Object.freeze({ maxSteps, maxObjects, objectLifetimes: [...objectLifetimes], mutations: [...flags].sort() }),
    statesExplored,
    transitions,
    violations: counterexample ? [counterexample.violation] : [],
    counterexample,
    invariantsChecked: PROTOCOL_INVARIANTS.map((i) => i.id),
    note: 'Modelo abstracto acotado; sin violaciones no es una prueba formal completa del código real.',
  });
}
