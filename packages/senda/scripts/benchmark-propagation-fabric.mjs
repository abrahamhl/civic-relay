#!/usr/bin/env node
/**
 * SENDA · Benchmark reproducible del tejido de propagación (SIMULACIÓN).
 *
 * Genera grafos heterogéneos sintéticos (protocolos, participantes, transformaciones,
 * evidencia, probabilidades, confianza y costes) y compara:
 *   1. planificador multi-segmento con puerta epistémica,
 *   2. el mismo planificador sin evidencia verificable,
 *   3. una pasarela única directa (baseline de «un solo puente»).
 *
 * REGLA DE VERACIDAD: los números son SIMULACIÓN sobre grafos sintéticos. No son
 * mediciones de radio, operadores, satélites ni dispositivos. Se etiqueta `basis`.
 *
 * Uso:
 *   node packages/senda/scripts/benchmark-propagation-fabric.mjs
 *   node packages/senda/scripts/benchmark-propagation-fabric.mjs --seed 7 --scenarios 200
 *   node packages/senda/scripts/benchmark-propagation-fabric.mjs --out evidence/universal-fabric/benchmark.json
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { planPropagation, createCapabilityRegistry } from '../src/gateway-fabric.mjs';

const NOW = 1_764_750_000_000;
const PROTOCOLS = ['HTTP', 'MQTT', 'LORA', 'SMS', 'WEBRTC', 'QUIC', 'BLE', 'SATELLITE', 'IP', 'AMQP'];
const DOMAINS = ['CELL', 'SAT', 'LORA', 'IP', 'MESH'];
const TRUST = [1, 2, 2, 2, 2, 2, 2, 3, 3];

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
function shuffle(rng, arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const between = (rng, lo, hi) => lo + rng() * (hi - lo);
const int = (rng, lo, hi) => Math.floor(between(rng, lo, hi + 1));
const uniq = (arr) => [...new Set(arr)];

function live(rng) {
  return {
    kind: 'LIVE_PROBE',
    observedAt: NOW - int(rng, 0, 90_000),
    probeVerified: true,
    verification: { peerIdentityVerified: true, linkConnected: true },
  };
}
function observed(rng) {
  return { kind: 'OBSERVED', observedAt: NOW - int(rng, 0, 10 * 60_000) };
}
function simulated(rng) {
  return { kind: 'SIMULATION', basis: 'SIMULATION', observedAt: NOW - int(rng, 0, 30_000) };
}
function evidence(rng) {
  const r = rng();
  if (r < 0.68) return live(rng);
  if (r < 0.88) return observed(rng);
  return simulated(rng);
}

function makeInterface(rng, id, protocol, direction) {
  const out = {
    id,
    protocol,
    direction,
    maxPayloadBytes: pick(rng, [64, 160, 256, 512, 2048, 65536]),
    latencyMs: Math.round(between(rng, 5, 800)),
    energyJ: +between(rng, 0.1, 5).toFixed(3),
    costEUR: +between(rng, 0, 0.5).toFixed(4),
    availability: 'AVAILABLE',
    encryptionAllowed: rng() < 0.9,
    evidence: evidence(rng),
  };
  if ((direction === 'OUT' || direction === 'BIDIRECTIONAL') && rng() < 0.6) {
    out.successProbability = +between(rng, 0.4, 0.99).toFixed(3);
    out.domainAvailability = +between(rng, 0.3, 0.99).toFixed(3);
    out.failureDomain = pick(rng, DOMAINS);
    out.successProbabilityBasis = 'SIMULATION';
  }
  return out;
}

function makeNode(rng, nodeId, interfaceCount, { inboundBias = 0.5, pool = PROTOCOLS } = {}) {
  const interfaces = [];
  for (let i = 0; i < interfaceCount; i++) {
    const protocol = pick(rng, pool);
    const r = rng();
    const direction = r < inboundBias ? 'IN' : r < inboundBias + 0.3 ? 'OUT' : 'BIDIRECTIONAL';
    interfaces.push(makeInterface(rng, `${nodeId}-i${i}`, protocol, direction));
  }
  // Garantiza al menos una entrada y una salida para que el nodo pueda actuar de pasarela.
  if (!interfaces.some((i) => i.direction === 'IN' || i.direction === 'BIDIRECTIONAL')) interfaces[0].direction = 'IN';
  if (!interfaces.some((i) => i.direction === 'OUT' || i.direction === 'BIDIRECTIONAL')) interfaces[interfaces.length - 1].direction = 'OUT';
  const present = uniq(interfaces.map((i) => i.protocol));
  const transformations = [];
  const tCount = int(rng, 1, 4);
  for (let i = 0; i < tCount; i++) {
    const from = rng() < 0.7 ? pick(rng, present) : pick(rng, pool);
    const to = pick(rng, pool.filter((p) => p !== from));
    transformations.push({
      id: `${nodeId}-t${i}`,
      from,
      to,
      lossless: rng() < 0.6,
      maxPayloadBytes: pick(rng, [64, 256, 2048, 65536]),
      requiresPlaintext: rng() < 0.15,
      latencyMs: Math.round(between(rng, 1, 120)),
      energyJ: +between(rng, 0, 1).toFixed(3),
      costEUR: +between(rng, 0, 0.1).toFixed(4),
      evidence: evidence(rng),
    });
  }
  return {
    nodeId,
    nodeClass: pick(rng, ['SENDA_NATIVE', 'EXTERNAL_GATEWAY', 'INFRASTRUCTURE', 'COMPUTATIONAL']),
    platform: { os: pick(rng, ['Android', 'Linux', 'RTOS', 'iOS']), runtime: pick(rng, ['Node.js', 'Java', 'C++', 'Web']) },
    interfaces,
    transformations,
    availability: rng() < 0.95 ? 'AVAILABLE' : 'UNAVAILABLE',
    trustTier: pick(rng, TRUST),
    storage: rng() < 0.3 ? { availableBytes: int(rng, 0, 1_000_000) } : null,
    compute: rng() < 0.2 ? { cpuCores: int(rng, 1, 16) } : null,
    evidence: evidence(rng),
  };
}

function chainInterface(rng, id, protocol, direction) {
  return {
    ...makeInterface(rng, id, protocol, direction),
    maxPayloadBytes: 65536,
    latencyMs: Math.round(between(rng, 2, 40)),
    energyJ: +between(rng, 0, 0.3).toFixed(3),
    costEUR: 0,
    availability: 'AVAILABLE',
    encryptionAllowed: true,
    evidence: live(rng),
  };
}
function makeChainScenario(rng) {
  // Cadena sintética: cada pasarela solo entiende el protocolo de entrada y el de salida.
  // Obliga a componer varios segmentos; una sola pasarela no puede cubrir la ruta.
  const pool = shuffle(rng, PROTOCOLS).slice(0, 6);
  const hops = int(rng, 2, 5);
  const protocols = [];
  for (let i = 0; i <= hops; i++) {
    let p = pick(rng, pool);
    while (i > 0 && p === protocols[i - 1]) p = pick(rng, pool);
    protocols.push(p);
  }
  const origin = {
    nodeId: 'origin', nodeClass: 'SENDA_NATIVE', platform: { os: 'Android', runtime: 'Web' },
    interfaces: [chainInterface(rng, 'origin-i0', protocols[0], 'OUT')],
    transformations: [], availability: 'AVAILABLE', trustTier: 1, evidence: live(rng),
  };
  const gateways = Array.from({ length: hops }, (_, i) => {
    const id = `chain-${i}`;
    return {
      nodeId: id, nodeClass: 'EXTERNAL_GATEWAY',
      platform: { os: 'Linux', runtime: 'Node.js' },
      interfaces: [
        chainInterface(rng, `${id}-in`, protocols[i], 'IN'),
        chainInterface(rng, `${id}-out`, protocols[i + 1], 'OUT'),
      ],
      transformations: [{
        id: `${id}-t`, from: protocols[i], to: protocols[i + 1],
        lossless: rng() < 0.7,
        maxPayloadBytes: 65536,
        requiresPlaintext: rng() < 0.05,
        latencyMs: Math.round(between(rng, 2, 60)),
        energyJ: +between(rng, 0, 0.5).toFixed(3),
        costEUR: +between(rng, 0, 0.02).toFixed(4),
        evidence: rng() < 0.88 ? live(rng) : simulated(rng),
      }],
      availability: 'AVAILABLE',
      trustTier: 2, evidence: live(rng),
    };
  });
  const target = {
    nodeId: 'target', nodeClass: 'SENDA_NATIVE', platform: { os: 'Linux', runtime: 'Node.js' },
    interfaces: [chainInterface(rng, 'target-i0', protocols[hops], 'IN')],
    transformations: [], availability: 'AVAILABLE', trustTier: 1, evidence: live(rng),
  };
  return {
    scenarioKind: 'CHAIN',
    nodes: [origin, target, ...gateways],
    originId: 'origin', targetId: 'target',
    initialProtocol: protocols[0], targetProtocol: protocols[hops],
    payloadBytes: pick(rng, [64, 160, 256, 512, 1024, 2048]),
    privatePayload: rng() < 0.8,
    deadlineMs: pick(rng, [30_000, 120_000, 900_000, Infinity]),
  };
}

function makeScenario(rng) {
  const gatewayCount = int(rng, 12, 22);
  const pool = shuffle(rng, PROTOCOLS).slice(0, 4);
  const originProtocols = uniq([pick(rng, pool), pick(rng, pool)]);
  const targetProtocols = uniq([pick(rng, pool), pick(rng, pool)]);
  const origin = {
    nodeId: 'origin', nodeClass: 'SENDA_NATIVE',
    platform: { os: 'Android', runtime: 'Web' },
    interfaces: originProtocols.map((p, i) => makeInterface(rng, `origin-i${i}`, p, 'OUT')),
    transformations: [], availability: 'AVAILABLE', trustTier: 1, evidence: live(rng),
  };
  const target = {
    nodeId: 'target', nodeClass: 'SENDA_NATIVE',
    platform: { os: 'Linux', runtime: 'Node.js' },
    interfaces: targetProtocols.map((p, i) => makeInterface(rng, `target-i${i}`, p, 'IN')),
    transformations: [], availability: 'AVAILABLE', trustTier: 1, evidence: live(rng),
  };
  const gateways = Array.from({ length: gatewayCount }, (_, i) => makeNode(rng, `gw-${i}`, int(rng, 2, 4), { pool }));
  const nodes = [origin, target, ...gateways];
  return {
    scenarioKind: 'RANDOM',
    nodes,
    originId: 'origin',
    targetId: 'target',
    initialProtocol: pick(rng, originProtocols),
    targetProtocol: pick(rng, targetProtocols),
    payloadBytes: pick(rng, [64, 160, 256, 512, 1024, 2048]),
    privatePayload: rng() < 0.8,
    deadlineMs: pick(rng, [30_000, 120_000, 900_000, Infinity]),
  };
}

function average(xs) {
  return xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(4) : null;
}

function summarize(runs) {
  const feasible = runs.filter((r) => r.feasible);
  return {
    scenarios: runs.length,
    feasible: feasible.length,
    reachability: +(feasible.length / Math.max(1, runs.length)).toFixed(4),
    avgLatencyMs: average(feasible.map((r) => r.latencyMs)),
    avgHops: average(feasible.map((r) => r.hops)),
    avgPathCount: average(runs.map((r) => r.pathCount)),
    avgDeliveryProbability: average(feasible.filter((r) => r.deliveryProbability !== null).map((r) => r.deliveryProbability)),
    probabilityDeclared: feasible.filter((r) => r.deliveryProbability !== null).length,
  };
}

function runScenario(descriptor, { requireVerifiedEvidence, maxPaths }) {
  const registry = createCapabilityRegistry(descriptor.nodes);
  const plan = planPropagation({
    registry,
    originId: descriptor.originId,
    targetId: descriptor.targetId,
    initialProtocol: null,
    targetProtocol: descriptor.targetProtocol,
    payloadBytes: descriptor.payloadBytes,
    privatePayload: descriptor.privatePayload,
    deadlineMs: descriptor.deadlineMs,
    now: NOW,
    requireVerifiedEvidence,
    maxPaths,
    maxTrustTier: 2,
  });
  return {
    feasible: plan.feasible,
    reason: plan.reason,
    latencyMs: plan.best?.latencyMs ?? null,
    hops: plan.best?.hops ?? null,
    deliveryProbability: plan.best?.deliveryProbability ?? null,
    pathCount: plan.paths.length,
    exploredStates: plan.exploredStates ?? null,
  };
}

function runSingleGateway(descriptor, { requireVerifiedEvidence }) {
  // Baseline justo: como máximo UNA pasarela intermedia (2 reenvíos), misma evidencia y límites.
  const registry = createCapabilityRegistry(descriptor.nodes);
  const plan = planPropagation({
    registry,
    originId: descriptor.originId,
    targetId: descriptor.targetId,
    initialProtocol: null,
    targetProtocol: descriptor.targetProtocol,
    payloadBytes: descriptor.payloadBytes,
    privatePayload: descriptor.privatePayload,
    deadlineMs: descriptor.deadlineMs,
    now: NOW,
    requireVerifiedEvidence,
    maxHops: 2,
    maxPaths: 1,
    maxTrustTier: 2,
  });
  return {
    feasible: plan.feasible,
    reason: plan.reason,
    latencyMs: plan.best?.latencyMs ?? null,
    hops: plan.best?.hops ?? null,
    deliveryProbability: plan.best?.deliveryProbability ?? null,
    pathCount: plan.paths.length,
    exploredStates: plan.exploredStates ?? null,
  };
}

function main() {
  const args = process.argv.slice(2);
  const getArg = (name, fallback) => {
    const i = args.indexOf(name);
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
  };
  const seed = Number(getArg('--seed', '20261204'));
  const scenarioCount = Number(getArg('--scenarios', '120'));
  const out = getArg('--out', null);
  if (!Number.isSafeInteger(seed) || seed < 0) throw new Error('--seed debe ser entero ≥ 0');
  if (!Number.isSafeInteger(scenarioCount) || scenarioCount < 1) throw new Error('--scenarios debe ser entero ≥ 1');

  const rng = mulberry32(seed);
  const scenarios = Array.from({ length: scenarioCount }, (_, i) => (i % 2 === 0 ? makeChainScenario(rng) : makeScenario(rng)));
  const multi = scenarios.map((s) => runScenario(s, { requireVerifiedEvidence: true, maxPaths: 3 }));
  const multiUnverified = scenarios.map((s) => runScenario(s, { requireVerifiedEvidence: false, maxPaths: 3 }));
  const single = scenarios.map((s) => runSingleGateway(s, { requireVerifiedEvidence: true }));
  const singleUnverified = scenarios.map((s) => runSingleGateway(s, { requireVerifiedEvidence: false }));

  const result = {
    schema: 'senda.propagation-benchmark/v1',
    basis: 'SIMULATION',
    generatedAt: new Date().toISOString(),
    seed,
    scenarioCount,
    graph: {
      protocols: PROTOCOLS,
      failureDomains: DOMAINS,
      gatewaysPerScenario: [12, 22],
      note: 'Grafos sintéticos con evidencia, probabilidades, costes y confianza aleatorios reproducibles.',
    },
    methods: {
      multiSegmentVerified: summarize(multi),
      multiSegmentUnverified: summarize(multiUnverified),
      singleGatewayVerified: summarize(single),
      singleGatewayUnverified: summarize(singleUnverified),
    },
    byKind: Object.fromEntries(uniq(scenarios.map((s) => s.scenarioKind)).map((kind) => {
      const idx = scenarios.map((s, i) => (s.scenarioKind === kind ? i : -1)).filter((i) => i >= 0);
      const at = (runs) => idx.map((i) => runs[i]);
      return [kind, {
        multiSegmentVerified: summarize(at(multi)),
        multiSegmentUnverified: summarize(at(multiUnverified)),
        singleGatewayVerified: summarize(at(single)),
        singleGatewayUnverified: summarize(at(singleUnverified)),
      }];
    })),
    comparison: {
      reachabilityGainVsSingleGateway: +(summarize(multi).reachability - summarize(single).reachability).toFixed(4),
      reachabilityCostOfEvidenceGate: +(summarize(multiUnverified).reachability - summarize(multi).reachability).toFixed(4),
      avgHopsGainVsSingleGateway: (() => {
        const a = summarize(multi).avgHops, b = summarize(single).avgHops;
        return a === null || b === null ? null : +(a - b).toFixed(4);
      })(),
    },
    limits: [
      'Los números son SIMULACIÓN; no miden radio, NAT, operadores ni satélites reales.',
      'Las probabilidades por enlace son declaradas por el generador; no son medidas de campo.',
      'El planificador es exacto solo dentro de maxHops/maxTransforms/maxStates; no es un óptimo global sin límites.',
      'La pasarela única es un baseline de un solo puente, no un algoritmo de producción.',
      'No se afirma superioridad frente a sistemas externos; solo se compara el planificador con baselines internos.',
    ],
    commands: {
      reproduce: `node packages/senda/scripts/benchmark-propagation-fabric.mjs --seed ${seed} --scenarios ${scenarioCount}`,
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

main();
