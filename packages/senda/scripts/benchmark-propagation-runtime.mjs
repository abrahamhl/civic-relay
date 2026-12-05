#!/usr/bin/env node
/**
 * SENDA · Banco del runtime de propagación (SIMULATION + SOFTWARE_EXECUTION).
 *
 * Compara estrategias sobre grafos sintéticos reproducibles:
 *   - un solo transporte (0 intermediarios),
 *   - una pasarela (≤ 2 saltos),
 *   - multi-segmento con planificación,
 *   - multi-segmento estricto (solo enlaces PROBED/CONNECTED),
 *   - simulación optimista (incluye SIMULATED/DECLARED),
 *   - store-and-forward (difiere y reintenta cuando los enlaces pasan a OBSERVED),
 *   - ejecución real en proceso con adaptador memory para los planes estrictos.
 *
 * REGLA: la planificación es SIMULATION. La ejecución con adaptador memory es SOFTWARE_EXECUTION
 * (handoff en proceso), no una medición de radio, red, NAT ni campo.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createCapabilityRegistry } from '../src/gateway-fabric.mjs';
import { LINK_POLICIES, createConnectivityGraph, createLink } from '../src/connectivity-graph.mjs';
import {
  declaredEvidence,
  observedEvidence,
  probeEvidence,
  simulationEvidence,
  transferEvidence,
} from '../src/evidence-model.mjs';
import { createInformationObject } from '../src/information-object.mjs';
import { planPropagationOnConnectivity } from '../src/propagation-planner.mjs';
import {
  createPropagationAdapterRegistry,
  createMemoryAdapter,
  createPropagationRuntime,
} from '../src/propagation-runtime.mjs';

const NOW = 1_764_750_000_000;
const PROTOCOLS = ['HTTP', 'MQTT', 'LORA', 'SMS', 'QUIC', 'AMQP', 'WEBSOCKET'];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const between = (rng, lo, hi) => lo + rng() * (hi - lo);
const int = (rng, lo, hi) => Math.floor(between(rng, lo, hi + 1));
const uniq = (arr) => [...new Set(arr)];
function shuffle(rng, arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function evidenceFor(state, rng) {
  const at = NOW - int(rng, 0, 8 * 60_000);
  const producer = { id: 'sim-adapter', kind: 'ADAPTER' };
  if (state === 'SIMULATED') return simulationEvidence({ observedAt: at, source: 'scenario', method: 'SCENARIO' });
  if (state === 'DECLARED') return declaredEvidence({ observedAt: at, producer: { id: 'catalog', kind: 'OPERATOR' }, source: 'catalog' });
  if (state === 'OBSERVED') return observedEvidence({ observedAt: at, producer, source: 'sim-adapter', method: 'PASSIVE_SCAN', confidence: 0.8 });
  if (state === 'PROBED') return probeEvidence({ observedAt: at, producer, source: 'sim-adapter', method: 'ACTIVE_PROBE', peerIdentityVerified: rng() < 0.8, linkConnected: true, result: { ok: true }, confidence: 0.9 });
  return transferEvidence({ observedAt: at, producer, source: 'sim-adapter', method: 'HTTP_POST', result: { ok: true }, confidence: 0.95 });
}

function iface(o) {
  return { id: 'i', protocol: 'HTTP', direction: 'BIDIRECTIONAL', maxPayloadBytes: 65_536, latencyMs: 1, energyJ: 0, costEUR: 0, availability: 'AVAILABLE', encryptionAllowed: true, ...o };
}
function node(nodeId, interfaces, over = {}) {
  return { nodeId, nodeClass: 'EXTERNAL_GATEWAY', platform: { os: 'Linux', runtime: 'Node.js' }, interfaces, availability: 'AVAILABLE', trustTier: 2, ...over };
}
function makeLink(rng, id, fromNodeId, toNodeId, protocol, state) {
  const evidence = evidenceFor(state, rng);
  return createLink({
    id, fromNodeId, toNodeId, protocol, transportType: 'IN_PROCESS', direction: 'UNIDIRECTIONAL',
    latencyMs: Math.round(between(rng, 5, 500)), energyJ: +between(rng, 0, 1).toFixed(3), costEUR: +between(rng, 0, 0.2).toFixed(4),
    reliability: +between(rng, 0.4, 0.99).toFixed(3), domainAvailability: +between(rng, 0.5, 0.99).toFixed(3),
    failureDomain: pick(rng, ['CELL', 'SAT', 'LORA', 'IP']), reliabilityBasis: 'SIMULATION',
    evidence,
  });
}
function stateFor(rng) {
  const r = rng();
  if (r < 0.35) return 'OBSERVED';
  if (r < 0.70) return 'PROBED';
  if (r < 0.85) return 'CONNECTED';
  if (r < 0.95) return 'SIMULATED';
  return 'DECLARED';
}
function stateForBackbone(rng) {
  const r = rng();
  if (r < 0.55) return 'PROBED';
  if (r < 0.80) return 'CONNECTED';
  if (r < 0.93) return 'OBSERVED';
  return 'SIMULATED';
}
function transformFor(rng, id, from, to) {
  const lossless = rng() < 0.65;
  return {
    id, from, to, lossless,
    maxPayloadBytes: 65_536,
    fieldsPreserved: lossless ? ['id', 'payload', 'classification'] : ['id', 'payload'],
    fieldsLost: lossless ? [] : ['attachments'],
    latencyMs: Math.round(between(rng, 1, 40)), energyJ: +between(rng, 0, 0.2).toFixed(3), costEUR: 0,
    evidence: observedEvidence({ observedAt: NOW - 1000, producer: { id: 'sim-adapter', kind: 'ADAPTER' }, source: 'sim-adapter', method: 'PASSIVE_SCAN', confidence: 0.8 }),
  };
}

function makeChainScenario(rng) {
  const pool = shuffle(rng, PROTOCOLS).slice(0, 5);
  const hops = int(rng, 3, 5);
  const protocols = [pick(rng, pool)];
  for (let i = 1; i <= hops; i++) protocols.push(pick(rng, pool.filter((p) => p !== protocols[i - 1])));
  const origin = node('origin', [iface({ id: 'out', protocol: protocols[0], direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
  const target = node('target', [iface({ id: 'in', protocol: protocols[hops], direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
  const gateways = Array.from({ length: hops }, (_, i) => node(`chain-${i}`, [
    iface({ id: `in-${i}`, protocol: protocols[i], direction: 'IN' }),
    iface({ id: `out-${i}`, protocol: protocols[i + 1], direction: 'OUT' }),
  ], { transformations: [transformFor(rng, `t-${i}`, protocols[i], protocols[i + 1])] }));
  const links = [makeLink(rng, 'l-origin', 'origin', 'chain-0', protocols[0], stateForBackbone(rng))];
  for (let i = 0; i < hops - 1; i++) links.push(makeLink(rng, `l-${i}`, `chain-${i}`, `chain-${i + 1}`, protocols[i + 1], stateForBackbone(rng)));
  links.push(makeLink(rng, 'l-target', `chain-${hops - 1}`, 'target', protocols[hops], stateForBackbone(rng)));
  return { kind: 'CHAIN', nodes: [origin, target, ...gateways], links, originId: 'origin', targetId: 'target', targetProtocol: protocols[hops], payloadBytes: pick(rng, [64, 160, 256, 512]), deadlineMs: pick(rng, [30_000, 120_000, Infinity]) };
}

function makeRandomScenario(rng) {
  const pool = shuffle(rng, PROTOCOLS).slice(0, 4);
  const originProtocol = pick(rng, pool);
  const targetProtocol = pick(rng, pool);
  const origin = node('origin', [iface({ id: 'out', protocol: originProtocol, direction: 'OUT' })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 });
  const target = node('target', [iface({ id: 'in', protocol: targetProtocol, direction: 'IN' })], { nodeClass: 'SENDA_NATIVE' });
  const gateways = Array.from({ length: int(rng, 6, 12) }, (_, i) => {
    const protocols = uniq([pick(rng, pool), pick(rng, pool), pick(rng, pool)]);
    const interfaces = protocols.map((p, j) => iface({ id: `i-${i}-${j}`, protocol: p, direction: pick(rng, ['IN', 'OUT', 'BIDIRECTIONAL']) }));
    if (!interfaces.some((x) => x.direction !== 'IN')) interfaces[0].direction = 'BIDIRECTIONAL';
    if (!interfaces.some((x) => x.direction !== 'OUT')) interfaces[interfaces.length - 1].direction = 'BIDIRECTIONAL';
    const transformations = protocols.length >= 2 ? [transformFor(rng, `t-${i}`, protocols[0], protocols[1])] : [];
    return node(`gw-${i}`, interfaces, { transformations });
  });
  const nodes = [origin, target, ...gateways];
  const links = [];
  // Columna vertebral garantizada de 3 pasarelas; los enlaces aleatorios añaden ruido y alternativas.
  const backbone = gateways.slice(0, 3);
  const b1 = pick(rng, pool.filter((p) => p !== originProtocol)) ?? originProtocol;
  const b2 = pick(rng, pool.filter((p) => p !== b1)) ?? b1;
  const ensure = (gw, protocol, direction, idx) => {
    if (!gw.interfaces.some((i) => i.protocol === protocol && (i.direction === direction || i.direction === 'BIDIRECTIONAL'))) {
      gw.interfaces.push(iface({ id: `${gw.nodeId}-bb-${idx}`, protocol, direction }));
    }
  };
  ensure(backbone[0], originProtocol, 'IN', 'in0'); ensure(backbone[0], b1, 'OUT', 'out0');
  ensure(backbone[1], b1, 'IN', 'in1'); ensure(backbone[1], b2, 'OUT', 'out1');
  ensure(backbone[2], b2, 'IN', 'in2'); ensure(backbone[2], targetProtocol, 'OUT', 'out2');
  backbone[0].transformations.push(transformFor(rng, 'bb-t0', originProtocol, b1));
  backbone[1].transformations.push(transformFor(rng, 'bb-t1', b1, b2));
  backbone[2].transformations.push(transformFor(rng, 'bb-t2', b2, targetProtocol));
  links.push(
    makeLink(rng, 'bb-0', 'origin', backbone[0].nodeId, originProtocol, stateForBackbone(rng)),
    makeLink(rng, 'bb-1', backbone[0].nodeId, backbone[1].nodeId, b1, stateForBackbone(rng)),
    makeLink(rng, 'bb-2', backbone[1].nodeId, backbone[2].nodeId, b2, stateForBackbone(rng)),
    makeLink(rng, 'bb-3', backbone[2].nodeId, 'target', targetProtocol, stateForBackbone(rng)),
  );
  const pairs = [];
  for (let i = 0; i < nodes.length; i++) for (let j = 0; j < nodes.length; j++) if (i !== j) pairs.push([nodes[i], nodes[j]]);
  for (const [a, b] of shuffle(rng, pairs).slice(0, int(rng, 14, 24))) {
    const fromProtocols = a.interfaces.filter((x) => x.direction !== 'IN').map((x) => x.protocol);
    const toProtocols = b.interfaces.filter((x) => x.direction !== 'OUT').map((x) => x.protocol);
    const common = uniq(fromProtocols.filter((p) => toProtocols.includes(p)));
    if (common.length === 0) continue;
    links.push(makeLink(rng, `l-${links.length}`, a.nodeId, b.nodeId, pick(rng, common), stateFor(rng)));
  }
  return { kind: 'RANDOM', nodes, links, originId: 'origin', targetId: 'target', targetProtocol, payloadBytes: pick(rng, [64, 160, 256, 512]), deadlineMs: pick(rng, [5_000, 30_000, 120_000, Infinity]) };
}

function plan(scenario, { maxHops, linkPolicy }) {
  const registry = createCapabilityRegistry(scenario.nodes);
  const graph = createConnectivityGraph(scenario.links);
  const res = planPropagationOnConnectivity({
    registry, connectivity: graph, originId: scenario.originId, targetId: scenario.targetId,
    targetProtocol: scenario.targetProtocol, payloadBytes: scenario.payloadBytes,
    deadlineMs: scenario.deadlineMs, now: NOW, maxHops, linkPolicy,
  });
  return { registry, graph, res };
}

async function executeStrict(scenario) {
  const { registry, graph, res } = plan(scenario, { maxHops: 6, linkPolicy: LINK_POLICIES.EXECUTABLE });
  if (!res.feasible) return { attempted: false, delivered: false, receipts: 0, status: res.reason };
  const object = createInformationObject({
    semanticType: 'BENCHMARK_MESSAGE', source: { id: scenario.originId }, destination: { id: scenario.targetId },
    createdAtMs: NOW, expiresAtMs: NOW + 3_600_000, priority: 'NORMAL', classification: 'PUBLIC',
    payload: { type: 'json', value: { bytes: scenario.payloadBytes } }, routing: { targetProtocol: scenario.targetProtocol, maxHops: 6 },
  });
  const runtime = createPropagationRuntime({
    registry, connectivity: graph,
    adapters: createPropagationAdapterRegistry([createMemoryAdapter()]), now: () => NOW,
  });
  const run = await runtime.execute({ object, plan: res, targetId: scenario.targetId });
  return { attempted: true, delivered: run.status === 'DELIVERED', receipts: run.receipts.length, status: run.status, basis: run.basis };
}

function avg(xs) { return xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(4) : null; }
function summarize(runs) {
  const feasible = runs.filter((r) => r.feasible);
  return {
    scenarios: runs.length,
    feasible: feasible.length,
    reachability: +(feasible.length / Math.max(1, runs.length)).toFixed(4),
    avgHops: avg(feasible.map((r) => r.hops)),
    avgLatencyMs: avg(feasible.map((r) => r.latencyMs)),
    avgPaths: avg(runs.map((r) => r.paths)),
    basis: feasible.reduce((acc, r) => { acc[r.basis] = (acc[r.basis] ?? 0) + 1; return acc; }, {}),
  };
}

async function main() {
  const args = process.argv.slice(2);
  const get = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  const seed = Number(get('--seed', '20261204'));
  const count = Number(get('--scenarios', '120'));
  const out = get('--out', null);
  if (!Number.isSafeInteger(seed) || seed < 0) throw new Error('--seed inválido');
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('--scenarios inválido');

  const rng = mulberry32(seed);
  const scenarios = Array.from({ length: count }, (_, i) => (i % 2 === 0 ? makeChainScenario(rng) : makeRandomScenario(rng)));
  const methods = {
    singleTransport: scenarios.map((s) => plan(s, { maxHops: 1, linkPolicy: LINK_POLICIES.PLANNING }).res).map((r) => ({ feasible: r.feasible, hops: r.best?.hops ?? null, latencyMs: r.best?.latencyMs ?? null, basis: r.best?.basis ?? r.basis, paths: r.paths.length })),
    singleGateway: scenarios.map((s) => plan(s, { maxHops: 2, linkPolicy: LINK_POLICIES.PLANNING }).res).map((r) => ({ feasible: r.feasible, hops: r.best?.hops ?? null, latencyMs: r.best?.latencyMs ?? null, basis: r.best?.basis ?? r.basis, paths: r.paths.length })),
    multiSegment: scenarios.map((s) => plan(s, { maxHops: 6, linkPolicy: LINK_POLICIES.PLANNING }).res).map((r) => ({ feasible: r.feasible, hops: r.best?.hops ?? null, latencyMs: r.best?.latencyMs ?? null, basis: r.best?.basis ?? r.basis, paths: r.paths.length })),
    strictExecutable: scenarios.map((s) => plan(s, { maxHops: 6, linkPolicy: LINK_POLICIES.EXECUTABLE }).res).map((r) => ({ feasible: r.feasible, hops: r.best?.hops ?? null, latencyMs: r.best?.latencyMs ?? null, basis: r.best?.basis ?? r.basis, paths: r.paths.length })),
    optimisticSimulation: scenarios.map((s) => plan(s, { maxHops: 6, linkPolicy: LINK_POLICIES.SIMULATION }).res).map((r) => ({ feasible: r.feasible, hops: r.best?.hops ?? null, latencyMs: r.best?.latencyMs ?? null, basis: r.best?.basis ?? r.basis, paths: r.paths.length })),
  };

  // Store-and-forward: si no hay plan estricto, simula que los enlaces pasan a OBSERVED y reintenta.
  const storeForward = scenarios.map((s) => {
    const strict = plan(s, { maxHops: 6, linkPolicy: LINK_POLICIES.EXECUTABLE }).res;
    if (strict.feasible) return { feasible: true, deferred: false, hops: strict.best.hops, latencyMs: strict.best.latencyMs };
    const future = {
      ...s,
      links: s.links.map((l) => {
        const evidence = observedEvidence({ observedAt: NOW, producer: { id: 'future-adapter', kind: 'ADAPTER' }, source: 'future-adapter', method: 'PASSIVE_SCAN', confidence: 0.7 });
        return createLink({ ...l, state: 'OBSERVED', evidence, observedAt: NOW });
      }),
    };
    const retry = plan(future, { maxHops: 6, linkPolicy: LINK_POLICIES.PLANNING }).res;
    return { feasible: retry.feasible, deferred: true, hops: retry.best?.hops ?? null, latencyMs: retry.best?.latencyMs ?? null };
  });
  const execution = [];
  for (const s of scenarios) execution.push(await executeStrict(s));

  const result = {
    schema: 'senda.runtime-benchmark/v1',
    basis: 'SIMULATION',
    executionBasis: 'SOFTWARE_EXECUTION_IN_PROCESS',
    generatedAt: new Date().toISOString(),
    seed,
    scenarioCount: count,
    methods: Object.fromEntries(Object.entries(methods).map(([k, v]) => [k, summarize(v)])),
    storeForward: {
      scenarios: storeForward.length,
      eventualReachability: +(storeForward.filter((r) => r.feasible).length / Math.max(1, storeForward.length)).toFixed(4),
      deferred: storeForward.filter((r) => r.deferred).length,
    },
    inProcessExecution: {
      scenarios: execution.length,
      attempted: execution.filter((r) => r.attempted).length,
      delivered: execution.filter((r) => r.delivered).length,
      deliveryRatio: +(execution.filter((r) => r.delivered).length / Math.max(1, execution.filter((r) => r.attempted).length || 1)).toFixed(4),
      avgReceipts: avg(execution.filter((r) => r.attempted).map((r) => r.receipts)),
      statuses: execution.reduce((acc, r) => { acc[r.status] = (acc[r.status] ?? 0) + 1; return acc; }, {}),
    },
    comparison: {
      multiVsSingleGateway: +(summarize(methods.multiSegment).reachability - summarize(methods.singleGateway).reachability).toFixed(4),
      strictVsPlanning: +(summarize(methods.strictExecutable).reachability - summarize(methods.multiSegment).reachability).toFixed(4),
      optimisticVsStrict: +(summarize(methods.optimisticSimulation).reachability - summarize(methods.strictExecutable).reachability).toFixed(4),
    },
    byKind: Object.fromEntries(uniq(scenarios.map((s) => s.kind)).map((kind) => {
      const idx = scenarios.map((s, i) => (s.kind === kind ? i : -1)).filter((i) => i >= 0);
      const at = (runs) => idx.map((i) => runs[i]);
      return [kind, {
        multiSegment: summarize(at(methods.multiSegment)),
        strictExecutable: summarize(at(methods.strictExecutable)),
        execution: {
          scenarios: idx.length,
          delivered: at(execution).filter((r) => r.delivered).length,
          attempted: at(execution).filter((r) => r.attempted).length,
        },
      }];
    })),
    limits: [
      'La planificación es SIMULATION sobre grafos sintéticos; no mide radio, NAT, operadores ni satélites.',
      'La ejecución usa un adaptador memory en proceso: SOFTWARE_EXECUTION, no una red física.',
      'Store-and-forward simula una ventana futura convirtiendo enlaces a OBSERVED; no es un contacto real.',
      'No se afirma que una estrategia sea superior en campo; solo se comparan modelos internos con las mismas entradas.',
      'No hay validación física ni interoperabilidad certificada.',
    ],
    commands: {
      reproduce: `node packages/senda/scripts/benchmark-propagation-runtime.mjs --seed ${seed} --scenarios ${count}`,
    },
  };
  const text = JSON.stringify(result, null, 2);
  if (out) {
    const path = resolve(out);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text + '\n');
    console.log(`SIMULACIÓN escrita en ${path}`);
  } else {
    console.log(text);
  }
}

main().catch((error) => { console.error(error); process.exit(1); });
