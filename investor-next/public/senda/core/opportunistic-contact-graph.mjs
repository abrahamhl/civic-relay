// @ts-check
/**
 * SENDA · Grafo temporal de contactos y propagación oportunista (UF-04).
 *
 * Modela contactos con ventana temporal (vehículo, mula física, pasada satelital, ventana de
 * Wi-Fi) y calcula la llegada más temprana con espera permitida en nodos (store-carry-forward).
 *
 * Honestidad:
 *  - Las ventanas, latencias y fiabilidades son DECLARADAS o medidas; no se inventan.
 *  - El algoritmo es un Dijkstra temporal determinista, no una predicción física.
 *  - No promete entrega: produce un plan de contactos con su base epistémica.
 */

import { classifyRoute, classifyPath } from './route-class.mjs';
import { evidenceToRouteClass } from './evidence-model.mjs';

export const CONTACT_SCHEMA = 'senda.contact/v1';
export const CONTACT_PLAN_SCHEMA = 'senda.contact-plan/v1';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isInt = (v) => Number.isSafeInteger(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isNonNeg = (v) => isNum(v) && v >= 0;

export function validateContact(input) {
  const errors = [];
  if (!isObj(input)) return { ok: false, errors: ['contacto debe ser objeto'] };
  if (input.schema !== undefined && input.schema !== CONTACT_SCHEMA) errors.push(`schema debe ser ${CONTACT_SCHEMA}`);
  if (!isStr(input.id)) errors.push('id requerido');
  if (!isStr(input.fromNodeId)) errors.push('fromNodeId requerido');
  if (!isStr(input.toNodeId)) errors.push('toNodeId requerido');
  if (!isInt(input.startMs) || input.startMs <= 0) errors.push('startMs inválido');
  if (!isInt(input.endMs) || input.endMs <= input.startMs) errors.push('endMs debe ser posterior a startMs');
  if (!isNonNeg(input.latencyMs)) errors.push('latencyMs >= 0 requerido');
  if (input.capacityBytes !== undefined && input.capacityBytes !== null && (!isInt(input.capacityBytes) || input.capacityBytes <= 0)) errors.push('capacityBytes > 0');
  if (!isNonNeg(input.energyJ)) errors.push('energyJ >= 0 requerido');
  if (!isNonNeg(input.costEUR)) errors.push('costEUR >= 0 requerido');
  if (input.reliability !== undefined && input.reliability !== null && (!isNum(input.reliability) || input.reliability < 0 || input.reliability > 1)) errors.push('reliability en [0,1]');
  if (input.failureDomain !== undefined && input.failureDomain !== null && !isStr(input.failureDomain)) errors.push('failureDomain inválido');
  if (input.evidence !== undefined && input.evidence !== null && !isObj(input.evidence)) errors.push('evidence debe ser objeto');
  return { ok: errors.length === 0, errors };
}

export function createContact(input) {
  const check = validateContact(input);
  if (!check.ok) throw new Error(`createContact: ${check.errors.join('; ')}`);
  return Object.freeze({
    schema: CONTACT_SCHEMA,
    id: input.id,
    fromNodeId: input.fromNodeId,
    toNodeId: input.toNodeId,
    startMs: input.startMs,
    endMs: input.endMs,
    latencyMs: input.latencyMs,
    capacityBytes: input.capacityBytes ?? null,
    energyJ: input.energyJ,
    costEUR: input.costEUR,
    reliability: input.reliability ?? null,
    failureDomain: input.failureDomain ?? null,
    transport: isStr(input.transport) ? input.transport : null,
    evidence: input.evidence ? Object.freeze({ ...input.evidence }) : null,
    note: isStr(input.note) ? input.note : null,
  });
}

function classOf(contact, now) {
  const e = contact.evidence;
  if (!e) return classifyRoute(null, now);
  if (e.schema === 'senda.evidence/v1') return evidenceToRouteClass(e, now);
  return classifyRoute(e, now);
}

export function createContactGraph(initial = [], { now = () => Date.now() } = {}) {
  if (!Array.isArray(initial)) throw new TypeError('createContactGraph: initial debe ser lista');
  const nowFn = typeof now === 'function' ? now : () => now;
  const map = new Map();
  const upsert = (input) => {
    const c = input?.schema === CONTACT_SCHEMA ? input : createContact(input);
    map.set(c.id, c);
    return c;
  };
  for (const c of initial) upsert(c);
  return {
    add: upsert,
    upsert,
    remove(id) { return map.delete(id); },
    get(id) { return map.get(id) ?? null; },
    list() { return [...map.values()]; },
    size() { return map.size; },
    outgoing(nodeId) { return [...map.values()].filter((c) => c.fromNodeId === nodeId); },
    incoming(nodeId) { return [...map.values()].filter((c) => c.toNodeId === nodeId); },
    contactsAt(atMs) { return [...map.values()].filter((c) => c.startMs <= atMs && atMs <= c.endMs); },
    snapshot(atMs = nowFn()) {
      return Object.freeze({
        schema: 'senda.contact-graph-snapshot/v1',
        generatedAt: atMs,
        contacts: [...map.values()].map((c) => ({
          id: c.id, fromNodeId: c.fromNodeId, toNodeId: c.toNodeId,
          startMs: c.startMs, endMs: c.endMs, latencyMs: c.latencyMs,
          capacityBytes: c.capacityBytes, transport: c.transport,
          evidenceClass: classOf(c, atMs).id,
          activeNow: c.startMs <= atMs && atMs <= c.endMs,
        })),
      });
    },
  };
}

/** Cola de prioridad mínima simple (suficiente para grafos de contactos acotados). */
function createQueue() {
  const items = [];
  return {
    push(item) {
      items.push(item);
      items.sort((a, b) => (a.arrivalMs - b.arrivalMs) || (a.nodeId < b.nodeId ? -1 : a.nodeId > b.nodeId ? 1 : 0));
    },
    pop() { return items.shift() ?? null; },
    get size() { return items.length; },
  };
}

/**
 * Llegada más temprana con espera en nodos (store-carry-forward).
 * @param {{graph:any, originId:string, targetId:string, departAtMs?:number, deadlineMs?:number,
 *          capacityBytes?:number, minEvidenceRank?:number, now?:number}} params
 */
export function earliestContactArrival({
  graph, originId, targetId, departAtMs = Date.now(), deadlineMs = Infinity,
  capacityBytes = null, minEvidenceRank = 0, now = Date.now(),
} = /** @type {any} */ ({})) {
  if (!graph || typeof graph.outgoing !== 'function') throw new TypeError('earliestContactArrival: graph requerido');
  if (!isStr(originId) || !isStr(targetId)) throw new TypeError('earliestContactArrival: originId y targetId requeridos');
  if (!isInt(departAtMs)) throw new TypeError('earliestContactArrival: departAtMs requerido');
  const empty = (reason) => ({
    schema: CONTACT_PLAN_SCHEMA, feasible: false, reason, originId, targetId,
    departAtMs, arrivalMs: null, waitingMs: null, totalLatencyMs: null,
    costEUR: null, energyJ: null, contacts: [], path: [], basis: 'SIMULATION',
  });
  if (originId === targetId) {
    return { schema: CONTACT_PLAN_SCHEMA, feasible: true, reason: null, originId, targetId, departAtMs, arrivalMs: departAtMs, waitingMs: 0, totalLatencyMs: 0, costEUR: 0, energyJ: 0, contacts: [], path: [{ nodeId: originId, atMs: departAtMs }], basis: 'TRIVIAL' };
  }
  const best = new Map([[originId, departAtMs]]);
  const prev = new Map();
  const queue = createQueue();
  queue.push({ nodeId: originId, arrivalMs: departAtMs });
  while (queue.size > 0) {
    const current = queue.pop();
    if (!current) break;
    if (current.arrivalMs > (best.get(current.nodeId) ?? Infinity)) continue;
    if (current.nodeId === targetId) break;
    const outgoing = [...graph.outgoing(current.nodeId)].sort((a, b) => (a.startMs - b.startMs) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const contact of outgoing) {
      if (capacityBytes !== null && contact.capacityBytes !== null && contact.capacityBytes < capacityBytes) continue;
      const cls = classOf(contact, now);
      if ((cls.rank ?? 0) < minEvidenceRank) continue;
      // Se puede esperar en el nodo hasta que abra la ventana; no se puede tomar después de cerrar.
      const depart = Math.max(current.arrivalMs, contact.startMs);
      if (depart > contact.endMs) continue;
      const arrival = depart + contact.latencyMs;
      if (arrival > deadlineMs) continue;
      if (arrival >= (best.get(contact.toNodeId) ?? Infinity)) continue;
      best.set(contact.toNodeId, arrival);
      prev.set(contact.toNodeId, { from: current.nodeId, contact, depart, arrival });
      queue.push({ nodeId: contact.toNodeId, arrivalMs: arrival });
    }
  }
  if (!best.has(targetId)) return empty('NO_TEMPORAL_PATH');
  const contacts = [];
  const path = [];
  let node = targetId;
  while (node !== originId) {
    const step = prev.get(node);
    if (!step) return empty('PATH_RECONSTRUCTION_FAILED');
    contacts.unshift(step.contact);
    path.unshift({ nodeId: step.from, atMs: step.depart });
    node = step.from;
  }
  path.push({ nodeId: targetId, atMs: best.get(targetId) });
  const classes = contacts.map((c) => classOf(c, now));
  const pathClass = classes.length ? classifyPath(contacts.map((c) => c.evidence ?? null), now) : classifyRoute(null, now);
  const weakestRank = classes.reduce((m, c) => Math.min(m, c.rank ?? 0), Infinity);
  const totalLatencyMs = contacts.reduce((a, c) => a + c.latencyMs, 0);
  const arrivalMs = best.get(targetId);
  return {
    schema: CONTACT_PLAN_SCHEMA,
    feasible: true,
    reason: null,
    originId,
    targetId,
    departAtMs,
    arrivalMs,
    waitingMs: arrivalMs - departAtMs - totalLatencyMs,
    totalLatencyMs,
    costEUR: +contacts.reduce((a, c) => a + c.costEUR, 0).toFixed(4),
    energyJ: +contacts.reduce((a, c) => a + c.energyJ, 0).toFixed(4),
    contacts: contacts.map((c) => ({ id: c.id, fromNodeId: c.fromNodeId, toNodeId: c.toNodeId, startMs: c.startMs, endMs: c.endMs, latencyMs: c.latencyMs, transport: c.transport })),
    path,
    basis: pathClass.id === 'VERIFIED_LIVE' ? 'MEASURED' : pathClass.id === 'OBSERVED_RECENT' ? 'OBSERVED' : 'PLANNED',
    evidenceClass: pathClass.id,
    weakestEvidenceRank: weakestRank,
    note: 'Plan temporal determinista; no es una entrega ni una predicción física.',
  };
}
