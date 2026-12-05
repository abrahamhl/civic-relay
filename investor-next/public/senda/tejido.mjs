// Pieza viva de /senda/tejido: runtime de propagación real en el navegador.
// La planificación es un cálculo; la sonda y la ejecución usan un adaptador memory en proceso.
// No se presenta como red física: cada recibo conserva su procedencia y su ámbito.
import { createCapabilityRegistry } from '/senda/core/gateway-fabric.mjs';
import { LINK_POLICIES, createConnectivityGraph, createLink, describeLink } from '/senda/core/connectivity-graph.mjs';
import { declaredEvidence, describeEvidence, simulationEvidence } from '/senda/core/evidence-model.mjs';
import { createInformationObject } from '/senda/core/information-object.mjs';
import { planPropagationOnConnectivity } from '/senda/core/propagation-planner.mjs';
import { rankRouteCandidates } from '/senda/core/propagation-intelligence.mjs';
import {
  createMemoryAdapter,
  createPropagationAdapterRegistry,
  createPropagationRuntime,
} from '/senda/core/propagation-runtime.mjs';

const NOW = Date.now();
const $ = (id) => document.getElementById(id);
const el = (tag, text) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; return n; };
const clear = (node) => { while (node.firstChild) node.removeChild(node.firstChild); };

function iface(o) {
  return {
    id: 'i', protocol: 'HTTP', direction: 'BIDIRECTIONAL', maxPayloadBytes: 65_536,
    latencyMs: 1, energyJ: 0, costEUR: 0, availability: 'AVAILABLE', encryptionAllowed: true,
    ...o,
  };
}
function node(nodeId, interfaces, over = {}) {
  return {
    nodeId, nodeClass: 'EXTERNAL_GATEWAY',
    platform: { os: 'Linux', runtime: 'Node.js' },
    interfaces, availability: 'AVAILABLE', trustTier: 2, ...over,
  };
}

const registry = createCapabilityRegistry([
  node('phone', [iface({ id: 'phone-http', protocol: 'HTTP', direction: 'OUT', latencyMs: 1 })], { nodeClass: 'SENDA_NATIVE', trustTier: 1 }),
  node('broker', [
    iface({ id: 'broker-http', protocol: 'HTTP', direction: 'IN' }),
    iface({ id: 'broker-mqtt', protocol: 'MQTT', direction: 'OUT' }),
  ], {
    transformations: [{ id: 'http-mqtt', from: 'HTTP', to: 'MQTT', lossless: true, latencyMs: 5, energyJ: 0.1, costEUR: 0 }],
  }),
  node('lora', [
    iface({ id: 'lora-mqtt', protocol: 'MQTT', direction: 'IN' }),
    iface({ id: 'lora-out', protocol: 'LORA', direction: 'OUT', maxPayloadBytes: 200, latencyMs: 1 }),
  ], {
    transformations: [{
      id: 'mqtt-lora', from: 'MQTT', to: 'LORA', lossless: false, maxPayloadBytes: 200,
      latencyMs: 10, energyJ: 0.2, costEUR: 0, fieldsLost: ['attachments'],
    }],
  }),
  node('field', [iface({ id: 'field-lora', protocol: 'LORA', direction: 'IN', maxPayloadBytes: 200 })], { nodeClass: 'SENDA_NATIVE' }),
]);

const linkDefs = [
  { id: 'phone-broker', from: 'phone', to: 'broker', protocol: 'HTTP', latencyMs: 40 },
  { id: 'broker-lora', from: 'broker', to: 'lora', protocol: 'MQTT', latencyMs: 30 },
  { id: 'lora-field', from: 'lora', to: 'field', protocol: 'LORA', latencyMs: 200 },
];

function declaredLink(def) {
  const evidence = declaredEvidence({
    observedAt: Date.now() - 1000,
    producer: { id: 'catalog', kind: 'OPERATOR' },
    source: 'catalog',
    method: 'CATALOG',
    scope: { linkId: def.id, fromNodeId: def.from, toNodeId: def.to, protocol: def.protocol },
    confidence: 0.8,
  });
  return createLink({
    id: def.id, fromNodeId: def.from, toNodeId: def.to, protocol: def.protocol,
    transportType: 'IN_PROCESS', direction: 'UNIDIRECTIONAL',
    latencyMs: def.latencyMs, energyJ: 0.1, costEUR: 0, evidence,
  });
}

let graph = null;
let runtime = null;
let probed = false;
let lastPlan = null;
let lastRun = null;
let lastSimPlan = null;
let lastProbeResults = [];

function buildRuntime() {
  graph = createConnectivityGraph(linkDefs.map(declaredLink));
  runtime = createPropagationRuntime({
    registry,
    connectivity: graph,
    adapters: createPropagationAdapterRegistry([createMemoryAdapter({ id: 'memory-in-process', description: 'Handoff en proceso' })]),
    now: () => Date.now(),
  });
}

function reset() {
  probed = false;
  lastPlan = null;
  lastRun = null;
  lastSimPlan = null;
  lastProbeResults = [];
  const simulate = $('simulate');
  if (simulate) simulate.checked = false;
  buildRuntime();
  render();
}

async function probeAll() {
  if (!graph) buildRuntime();
  const results = [];
  for (const def of linkDefs) {
    if (!graph.has(def.id)) continue;
    if ($('simulate')?.checked && def.id === 'lora-field') continue;
    results.push(await runtime.probeLink(def.id));
  }
  lastProbeResults = results;
  probed = results.length > 0 && results.every((r) => r.ok);
  lastPlan = null;
  lastRun = null;
  lastSimPlan = null;
  render();
}

function applySimulation() {
  const on = $('simulate').checked;
  if (!graph) buildRuntime();
  const existing = graph.get('lora-field');
  if (on) {
    if (existing) {
      const evidence = simulationEvidence({
        observedAt: Date.now() - 1000, source: 'scenario', method: 'SCENARIO',
        scope: { linkId: existing.id, fromNodeId: existing.fromNodeId, toNodeId: existing.toNodeId, protocol: existing.protocol },
        confidence: 1,
      });
      graph.upsert(createLink({ ...existing, state: 'SIMULATED', evidence, observedAt: evidence.observedAt }));
    }
    lastPlan = null;
    lastRun = null;
    lastSimPlan = null;
    render();
    return;
  }
  const wasProbed = probed;
  reset();
  if (wasProbed) void probeAll();
}

function removeLora() {
  if (!graph) return;
  graph.remove('lora-field');
  lastPlan = null;
  lastRun = null;
  lastSimPlan = null;
  render();
}

function makeObject() {
  const now = Date.now();
  return createInformationObject({
    semanticType: 'EMERGENCY_STATUS',
    source: { id: 'phone', kind: 'SENDA_NATIVE' },
    destination: { id: 'field' },
    createdAtMs: now,
    expiresAtMs: now + 3_600_000,
    priority: 'URGENT',
    classification: 'RESTRICTED',
    payload: { type: 'json', value: { status: 'TRAPPED', persons: 3 } },
    routing: { targetProtocol: 'LORA', maxHops: 6 },
  });
}

function planNow(policy) {
  return planPropagationOnConnectivity({
    registry,
    connectivity: graph,
    originId: 'phone',
    targetId: 'field',
    targetProtocol: 'LORA',
    payloadBytes: 160,
    now: Date.now(),
    linkPolicy: policy,
    maxHops: 6,
  });
}

async function runPropagation() {
  if (!probed && !lastPlan) {
    lastPlan = null;
    lastRun = null;
    render({ note: 'Primero prueba los enlaces: una capacidad declarada no habilita la ejecución.' });
    return;
  }
  const plan = planNow(LINK_POLICIES.EXECUTABLE);
  lastPlan = plan;
  lastRun = null;
  lastSimPlan = null;
  if (!plan.feasible) {
    const sim = planNow(LINK_POLICIES.SIMULATION);
    lastSimPlan = sim.feasible ? sim : null;
    render();
    return;
  }
  try {
    lastRun = await runtime.execute({ object: makeObject(), plan, targetId: 'field' });
  } catch (error) {
    lastRun = { status: 'FAILED', reason: String(error?.message ?? error), receipts: [], failures: [], explanation: ['Error del runtime.'] };
  }
  render();
}

function linkBadge(def) {
  const link = graph.get(def.id);
  const box = el('div');
  box.className = 'linkbadge';
  const title = el('b', `${def.from} → ${def.to}`);
  const meta = el('span', `${def.protocol} · ${def.latencyMs} ms`);
  box.append(title, meta);
  if (!link) {
    box.classList.add('no');
    box.append(el('span', 'Retirado del grafo local'));
    return box;
  }
  const d = describeLink(link, Date.now());
  const state = el('em', d.state);
  box.append(state);
  box.append(el('span', `${d.provenanceLabel}${d.real ? '' : ' · no real'}`));
  if (d.state === 'CONNECTED' || d.state === 'PROBED') box.classList.add('on');
  else if (d.state === 'SIMULATED') box.classList.add('sim');
  else if (d.state === 'UNAVAILABLE' || d.state === 'EXPIRED') box.classList.add('no');
  return box;
}

function render(extra = {}) {
  // Enlaces
  const linkWrap = $('links');
  clear(linkWrap);
  for (const def of linkDefs) linkWrap.appendChild(linkBadge(def));

  // Nodos resaltados
  document.querySelectorAll('.node').forEach((n) => n.classList.remove('on'));
  const activePath = lastRun?.finalNodeId === 'field' && lastPlan?.feasible
    ? lastPlan.best.nodes
    : (lastPlan?.feasible ? lastPlan.best.nodes : []);
  for (const id of activePath) document.querySelector(`.node[data-node="${id}"]`)?.classList.add('on');

  // Veredicto
  const verdict = $('verdict');
  clear(verdict);
  const setVerdict = (kind, title, lines) => {
    verdict.className = `verdict ${kind}`;
    verdict.appendChild(el('b', title));
    for (const line of lines) verdict.appendChild(el('div', line));
  };
  if (extra.note) {
    setVerdict('no', 'Todavía no hay una ruta ejecutable.', [extra.note]);
  } else if (lastRun) {
    if (lastRun.status === 'DELIVERED') {
      setVerdict('ok', 'Entrega confirmada por el adaptador en proceso.', [
        `Recibos: ${lastRun.receipts.length}. Nodo final: ${lastRun.finalNodeId}.`,
        'Es una ejecución de software en proceso; no es una medición de radio ni de campo.',
      ]);
    } else if (lastRun.status === 'DEFERRED') {
      setVerdict('no', 'Propagación diferida; no se presenta como entregada.', [
        `Motivo: ${lastRun.reason ?? 'sin ruta ejecutable'}. En cola: ${lastRun.queued ?? 0}.`,
        'El runtime conserva el objeto y espera una nueva oportunidad de conectividad.',
      ]);
    } else {
      setVerdict('no', `Ejecución ${lastRun.status}.`, [
        `Motivo: ${lastRun.reason ?? lastRun.failures?.[0]?.reason ?? 'sin detalle'}.`,
        'No se ha confirmado la entrega.',
      ]);
    }
  } else if (lastPlan) {
    if (lastPlan.feasible) {
      setVerdict('ok', 'Hay un plan ejecutable sobre el grafo actual.', [
        `Ruta: ${lastPlan.best.nodes.join(' → ')} · ${lastPlan.best.protocols.join(' → ')}.`,
        `Base de conectividad: ${lastPlan.best.reachabilityBasis}; transformaciones: ${lastPlan.best.transformationBasis}; base final: ${lastPlan.best.basis}.`,
      ]);
    } else {
      const lines = [`Motivo: ${lastPlan.reason ?? 'NO_ADMISSIBLE_PATH'}.`];
      if (lastSimPlan) lines.push('Existe un plan de simulación, pero no es ejecutable: se muestra separado y no se ejecuta.');
      setVerdict('no', 'No hay una ruta ejecutable con el estado actual.', lines);
    }
  } else if (lastProbeResults.length) {
    setVerdict('ok', 'Enlaces probados en proceso.', [
      `${lastProbeResults.filter((r) => r.ok).length}/${lastProbeResults.length} sondas correctas; el grafo ya tiene enlaces PROBED.`,
      'La sonda es de software en proceso: no es una medición de radio, NAT ni operadores.',
    ]);
  } else {
    setVerdict('no', 'Listo para empezar.', ['Pulsa «Probar enlaces» para pasar de capacidad declarada a enlace probado en proceso.']);
  }

  // Explicación
  const why = $('why');
  clear(why);
  if (lastProbeResults.length && !lastPlan && !lastRun) {
    for (const r of lastProbeResults) {
      why.appendChild(el('li', `Sonda ${r.linkId}: ${r.ok ? `PROBED (${r.scope ?? 'IN_PROCESS'})` : `fallida (${r.reason ?? r.result?.error ?? 'sin detalle'})`}.`));
    }
    why.appendChild(el('li', 'Un enlace PROBED puede planificarse para ejecución; un enlace DECLARED no.'));
  }
  if (lastRun) {
    for (const e of lastRun.executed ?? []) {
      if (e.kind === 'transform') why.appendChild(el('li', `Transformación en ${e.nodeId}: ${e.fromProtocol} → ${e.toProtocol}${e.lossless ? ' sin pérdida' : ` con pérdida declarada (${e.fieldsLost?.join(', ')})`}.`));
      else why.appendChild(el('li', `Salto ${e.fromNodeId} → ${e.toNodeId} por ${e.protocol}; ${e.status}; adaptador ${e.adapterId} (${e.adapterScope}).`));
    }
    for (const r of lastRun.receipts ?? []) {
      why.appendChild(el('li', `Recibo ${r.id.slice(0, 12)}…: ${r.fromNodeId} → ${r.toNodeId}, ${r.status}, evidencia ${r.evidence?.provenance}.`));
    }
    if (lastRun.failures?.length) why.appendChild(el('li', `Fallos: ${lastRun.failures.map((f) => f.reason).join(', ')}.`));
    if (lastRun.recoveryPlans?.length) why.appendChild(el('li', `Replanificaciones: ${lastRun.recoveryPlans.length}.`));
    if (lastRun.finalObject?.transformHistory?.length) {
      why.appendChild(el('li', `Historial de transformaciones: ${lastRun.finalObject.transformHistory.map((t) => `${t.fromProtocol}→${t.toProtocol}${t.lossless ? '' : ` (−${t.fieldsLost.join(', ')})`}`).join('; ')}.`));
    }
  } else if (lastPlan) {
    for (const s of lastPlan.best?.steps ?? []) {
      why.appendChild(el('li', s.kind === 'transform'
        ? `Transformar en ${s.nodeId}: ${s.fromProtocol} → ${s.toProtocol}${s.lossless ? ' sin pérdida' : ` con pérdida (${s.fieldsLost?.join(', ')})`}.`
        : `Reenviar ${s.fromNodeId} → ${s.toNodeId} por ${s.protocol} (enlace ${s.linkId}).`));
    }
    if (!lastPlan.feasible && lastSimPlan) {
      why.appendChild(el('li', `Plan de simulación disponible: ${lastSimPlan.best.nodes.join(' → ')} (${lastSimPlan.best.basis}); no se ejecuta.`));
    }
  }

  // Métricas
  const kv = $('kv');
  clear(kv);
  const box = (label, value) => { const d = el('div'); d.append(el('b', value), el('span', label)); kv.appendChild(d); };
  const counts = graph ? graph.stateCounts(Date.now()) : {};
  box('enlaces', String(graph ? graph.size() : 0));
  box('PROBED/CONNECTED', `${counts.PROBED ?? 0}/${counts.CONNECTED ?? 0}`);
  box('recibos', String(lastRun?.receipts?.length ?? 0));
  box('estado', lastRun?.status ?? lastPlan?.reason ?? (probed ? 'PROBED' : 'DECLARED'));

  renderEcosystem();

  // Detalle técnico
  const compactPlan = lastPlan ? {
    feasible: lastPlan.feasible,
    reason: lastPlan.reason,
    basis: lastPlan.basis,
    best: lastPlan.best ? {
      nodes: lastPlan.best.nodes, protocols: lastPlan.best.protocols,
      reachabilityBasis: lastPlan.best.reachabilityBasis, transformationBasis: lastPlan.best.transformationBasis,
      basis: lastPlan.best.basis, linkStates: lastPlan.best.linkStates, provenance: lastPlan.best.provenance,
      latencyMs: lastPlan.best.latencyMs, hops: lastPlan.best.hops,
    } : null,
  } : null;
  const compactRun = lastRun ? {
    status: lastRun.status, basis: lastRun.basis, objectId: lastRun.objectId,
    finalNodeId: lastRun.finalNodeId, finalProtocol: lastRun.finalProtocol,
    receipts: (lastRun.receipts ?? []).map((r) => ({ id: r.id, linkId: r.linkId, status: r.status, delivered: r.delivered, evidence: r.evidence?.provenance, at: r.at })),
    failures: lastRun.failures, recoveryPlans: (lastRun.recoveryPlans ?? []).map((p) => p.best?.nodes ?? null),
    transforms: (lastRun.finalObject?.transformHistory ?? []).map((t) => ({ from: t.fromProtocol, to: t.toProtocol, lossless: t.lossless, fieldsLost: t.fieldsLost })),
    summary: lastRun.summary,
  } : null;
  $('raw').textContent = JSON.stringify({
    linkPolicy: 'EXECUTABLE para ejecutar; SIMULATION solo se muestra, no se ejecuta',
    links: graph ? graph.snapshot(Date.now()).links.map((l) => ({ id: l.id, state: l.state, provenance: l.provenance, real: l.real, reachable: l.reachable })) : [],
    plan: compactPlan,
    simulationPlan: lastSimPlan ? { feasible: true, nodes: lastSimPlan.best?.nodes, basis: lastSimPlan.best?.basis } : null,
    execution: compactRun,
    receipts: lastRun?.receipts?.length ?? 0,
  }, null, 2);

  // Botones
  const runBtn = $('run');
  if (runBtn) runBtn.disabled = !probed && !lastPlan;
  const removeBtn = $('remove');
  if (removeBtn) removeBtn.disabled = !graph?.has('lora-field');
}

function renderEcosystem() {
  const eco = $('eco');
  if (!eco) return;
  clear(eco);
  const snapshot = runtime?.snapshot ? runtime.snapshot() : null;
  if (!snapshot) { eco.appendChild(el('p', 'Sin runtime activo.')); return; }

  const heading = (text) => { const h = el('h3', text); h.style.margin = '16px 0 8px'; eco.appendChild(h); };
  const table = (headers, rows) => {
    const wrap = el('div'); wrap.className = 'tablewrap';
    const t = el('table'); const thead = el('thead'); const tr = el('tr');
    for (const h of headers) tr.appendChild(el('th', h));
    thead.appendChild(tr); t.appendChild(thead);
    const body = el('tbody');
    for (const row of rows) {
      const r = el('tr');
      for (const cell of row) r.appendChild(el('td', String(cell)));
      body.appendChild(r);
    }
    t.appendChild(body); wrap.appendChild(t); eco.appendChild(wrap);
  };

  heading('Participantes y capacidades declaradas');
  const rolesById = new Map((snapshot.participants ?? []).map((p) => [p.nodeId, p.roles]));
  table(['Nodo', 'Clase', 'Roles', 'Protocolos', 'Disponibilidad', 'Confianza'], registry.list().map((d) => [
    d.nodeId, d.nodeClass, (rolesById.get(d.nodeId) ?? d.declaredRoles ?? []).join(', ') || '—',
    [...new Set(d.interfaces.map((i) => i.protocol))].join(', '),
    d.availability, `T${d.trustTier}`,
  ]));

  heading('Adaptadores disponibles (ámbito de ejecución)');
  table(['Adaptador', 'Transporte', 'Ámbito', 'Red', 'Capacidades'], (snapshot.adapters ?? []).map((a) => [
    a.id, a.transportType, a.executionScope, a.networkScope ?? '—', (a.capabilities ?? []).join(', ') || '—',
  ]));

  heading('Candidatos de ruta y frente de Pareto');
  if (lastPlan?.paths?.length) {
    const ranked = rankRouteCandidates(lastPlan.paths, { now: Date.now() });
    table(['#', 'Ruta', 'Evidencia', 'P(entrega)', 'Latencia', 'Coste', 'Saltos', 'Pareto'], ranked.ranked.map((r) => [
      r.rank, (r.path.nodes ?? []).join(' → '), r.objectives.evidenceClass,
      r.objectives.deliveryProbability ?? 'no declarada', `${r.objectives.latencyMs} ms`,
      r.objectives.costEUR, r.objectives.hops,
      ranked.pareto.some((p) => p.key === r.key) ? 'sí' : 'no',
    ]));
    if (ranked.rejected.length) eco.appendChild(el('p', `Rechazadas: ${ranked.rejected.map((r) => `${r.key}: ${r.reasons.join('/')}`).join('; ')}.`));
  } else {
    eco.appendChild(el('p', 'Sin candidatos: primero prueba los enlaces y ejecuta una planificación.'));
  }

  heading('Cola de sesión, recibos y recuperación');
  const queued = runtime.queue ? runtime.queue() : [];
  const receipts = runtime.receipts ? runtime.receipts() : [];
  table(['Cola', 'Recibos', 'Replanificaciones', 'Fallos', 'Estado'], [[
    queued.length, receipts.length, lastRun?.recoveryPlans?.length ?? 0, lastRun?.failures?.length ?? 0,
    lastRun?.status ?? 'sin ejecución',
  ]]);
  if (receipts.length) {
    table(['Recibo', 'Enlace', 'Estado', 'Entregado', 'Evidencia', 'Ámbito'], receipts.slice(-8).map((r) => [
      r.id.slice(0, 12) + '…', `${r.fromNodeId}→${r.toNodeId}`, r.status,
      r.delivered ? 'sí' : 'no', r.evidence?.provenance ?? '—', r.evidence?.scope?.networkScope ?? '—',
    ]));
  }
  if (lastRun?.failures?.length) {
    eco.appendChild(el('p', `Eventos de recuperación/fallo: ${lastRun.failures.map((f) => `${f.reason}${f.linkId ? ` (${f.linkId})` : ''}`).join('; ')}.`));
  }
  eco.appendChild(el('p', 'La cola durable SQLite/journal con recuperación tras reinicio se ejecuta en Node; esta vista de navegador mantiene solo la cola en memoria de la sesión. No se presenta como replicación distribuida.'));
}

$('probe')?.addEventListener('click', () => void probeAll());
$('run')?.addEventListener('click', () => void runPropagation());
$('remove')?.addEventListener('click', removeLora);
$('reset')?.addEventListener('click', reset);
$('simulate')?.addEventListener('change', applySimulation);

reset();
