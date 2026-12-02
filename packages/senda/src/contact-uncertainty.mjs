// @ts-check
/**
 * SENDA · Incertidumbre de contactos sobre el grafo temporal.
 *
 * `temporal-flow.mjs` responde: «si ocurren estos contactos, ¿hay capacidad para entregar M bytes?».
 * Este módulo responde la pregunta anterior: «¿con qué probabilidad ocurren los contactos que hacen
 * falta?». Modelo declarado:
 *  - cada contacto tiene `probability` (0..1);
 *  - contactos con el mismo `failureGroup` caen juntos (una torre, un operador, una ruta);
 *  - sin `failureGroup`, cada contacto es independiente;
 *  - con `energyBudget`, cada escenario usa `temporalEnergyFlow` (energía lineal por byte).
 *
 * Exacto si hay pocos grupos (enumeración de 2^g); Monte Carlo con semilla y CI si hay muchos.
 * No es una probabilidad de campo: las p son parámetros del escenario y hay que calibrarlas.
 */
import { temporalMaxFlow, temporalEnergyFlow } from './temporal-flow.mjs';

const EPS = 1e-12;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function assertPlan({ nodes, contacts, source, sink, startTime, deadline, messageBytes }) {
  if (!Array.isArray(nodes) || nodes.length === 0) throw new TypeError('nodes requerido');
  if (!Array.isArray(contacts)) throw new TypeError('contacts debe ser un array');
  if (!nodes.includes(source) || !nodes.includes(sink)) throw new Error('source/sink fuera de nodes');
  if (!Number.isFinite(startTime) || !Number.isFinite(deadline) || deadline <= startTime) throw new RangeError('plazo inválido');
  if (!Number.isFinite(messageBytes) || messageBytes <= 0) throw new RangeError('messageBytes debe ser > 0');
}

function normalizeGroups(contacts) {
  const groups = new Map();
  for (const [i, c] of contacts.entries()) {
    const p = c.probability === undefined ? 1 : c.probability;
    if (!Number.isFinite(p) || p < 0 || p > 1) throw new RangeError(`contacts[${i}].probability debe estar en [0,1]`);
    const id = c.failureGroup ?? `__contact_${i}`;
    const g = groups.get(id);
    if (g) {
      if (Math.abs(g.p - p) > 1e-9) throw new Error(`failureGroup ${id} con probabilidades distintas`);
      g.contacts.push(c);
    } else groups.set(id, { id, p, contacts: [c] });
  }
  return [...groups.values()];
}

function flowFor(plan, activeContacts, energyBudget) {
  const p = { nodes: plan.nodes, contacts: activeContacts, source: plan.source, sink: plan.sink, startTime: plan.startTime, deadline: plan.deadline };
  return energyBudget === undefined
    ? temporalMaxFlow(p).flow
    : temporalEnergyFlow({ ...p, energyBudget }).flow;
}

function quantile(sorted, q) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[idx];
}

function percentileFromDistribution(dist, q) {
  const entries = [...dist.entries()].sort((a, b) => a[0] - b[0]);
  let cum = 0;
  for (const [flow, mass] of entries) { cum += mass; if (cum + EPS >= q) return flow; }
  return entries.length ? entries[entries.length - 1][0] : 0;
}

function wilson(k, n, z = 1.96) {
  if (n <= 0) return { low: 0, high: 1 };
  const phat = k / n, denom = 1 + (z * z) / n;
  const centre = (phat + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((phat * (1 - phat)) / n + (z * z) / (4 * n * n))) / denom;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

/**
 * Probabilidad de entregar `messageBytes` antes del plazo bajo contactos inciertos.
 * @param {{nodes:string[],contacts:Array<object>,source:string,sink:string,startTime:number,deadline:number,messageBytes:number,energyBudget?:number,maxExactGroups?:number,samples?:number,seed?:number}} plan
 */
export function contactDeliveryProbability({
  nodes, contacts, source, sink, startTime, deadline, messageBytes,
  energyBudget, maxExactGroups = 14, samples = 5000, seed = 20261130,
}) {
  assertPlan({ nodes, contacts, source, sink, startTime, deadline, messageBytes });
  if (energyBudget !== undefined && (!(energyBudget === Infinity || (Number.isFinite(energyBudget) && energyBudget >= 0)))) throw new RangeError('energyBudget inválido');
  if (!Number.isSafeInteger(maxExactGroups) || maxExactGroups < 0 || maxExactGroups > 24) throw new RangeError('maxExactGroups debe estar en [0,24]');
  if (!Number.isSafeInteger(samples) || samples < 100) throw new RangeError('samples debe ser ≥ 100');
  const groups = normalizeGroups(contacts);
  const g = groups.length;

  if (g <= maxExactGroups) {
    const dist = new Map();
    let delivered = 0;
    const total = 2 ** g;
    for (let mask = 0; mask < total; mask++) {
      let mass = 1;
      const active = [];
      for (let i = 0; i < g; i++) {
        const grp = groups[i];
        const ok = (mask >> i) & 1;
        mass *= ok ? grp.p : 1 - grp.p;
        if (ok) active.push(...grp.contacts);
      }
      if (mass <= 0) continue;
      const flow = flowFor({ nodes, source, sink, startTime, deadline }, active, energyBudget);
      dist.set(flow, (dist.get(flow) ?? 0) + mass);
      if (flow + EPS >= messageBytes) delivered += mass;
    }
    let mean = 0; for (const [flow, mass] of dist) mean += flow * mass;
    return {
      method: 'EXACT_ENUMERATION', groups: g, scenarios: total, samples: 0, seed: null,
      deliveryProbability: Math.min(1, Math.max(0, delivered)), messageBytes, energyBudget: energyBudget ?? null,
      meanFlow: mean, p05: percentileFromDistribution(dist, 0.05), p50: percentileFromDistribution(dist, 0.5), p95: percentileFromDistribution(dist, 0.95),
      ci95: null, distribution: [...dist.entries()].sort((a, b) => a[0] - b[0]).map(([flow, probability]) => ({ flow, probability })),
      model: 'INDEPENDENT_OR_CORRELATED_CONTACT_GROUPS',
      note: 'Exacto bajo el modelo declarado; las p son del escenario, no medidas de campo.',
    };
  }

  const rand = mulberry32(seed);
  const flows = [];
  let delivered = 0;
  for (let s = 0; s < samples; s++) {
    const active = [];
    for (const grp of groups) if (rand() < grp.p) active.push(...grp.contacts);
    const flow = flowFor({ nodes, source, sink, startTime, deadline }, active, energyBudget);
    flows.push(flow);
    if (flow + EPS >= messageBytes) delivered++;
  }
  flows.sort((a, b) => a - b);
  const phat = delivered / samples;
  return {
    method: 'MONTE_CARLO', groups: g, scenarios: null, samples, seed,
    deliveryProbability: phat, messageBytes, energyBudget: energyBudget ?? null,
    meanFlow: flows.reduce((a, b) => a + b, 0) / samples,
    p05: quantile(flows, 0.05), p50: quantile(flows, 0.5), p95: quantile(flows, 0.95),
    ci95: wilson(delivered, samples),
    distribution: null,
    model: 'INDEPENDENT_OR_CORRELATED_CONTACT_GROUPS',
    note: 'Monte Carlo con semilla y CI; no es una medición de campo. Aumenta muestras o calibra p con trazas reales.',
  };
}

export function probabilityDelivery(plan) {
  return contactDeliveryProbability(plan).deliveryProbability;
}
