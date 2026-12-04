// Pieza viva de /senda/tejido: ejecuta el planificador real del núcleo en el navegador.
// No inventa datos: las probabilidades son de escenario (SIMULATION) y la evidencia simulada
// se rechaza cuando la puerta epistémica está activa.
import { planPropagation } from '/senda/core/gateway-fabric.mjs';

const NOW = Date.now();
const live = (offset = 60_000) => ({
  kind: 'LIVE_PROBE',
  observedAt: NOW - offset,
  probeVerified: true,
  verification: { peerIdentityVerified: true, linkConnected: true },
});
const simulated = () => ({ kind: 'SIMULATION', basis: 'SIMULATION', observedAt: NOW - 5_000 });

const iface = (o) => ({
  id: 'i', protocol: 'HTTP', direction: 'BIDIRECTIONAL',
  maxPayloadBytes: 65_536, latencyMs: 0, energyJ: 0, costEUR: 0,
  availability: 'AVAILABLE', encryptionAllowed: true, evidence: live(),
  ...o,
});

function nodes({ simulateLora = false, noEncryption = false } = {}) {
  const loraEvidence = simulateLora ? simulated() : live();
  return [
    {
      nodeId: 'phone', nodeClass: 'SENDA_NATIVE', label: 'Teléfono',
      platform: { os: 'Android', runtime: 'Web' },
      interfaces: [iface({
        id: 'phone-http', protocol: 'HTTP', direction: 'OUT', latencyMs: 40, energyJ: 0.2,
        evidence: live(),
        successProbability: 0.9, domainAvailability: 0.8, failureDomain: 'CELL',
        successProbabilityBasis: 'SIMULATION',
      })],
      availability: 'AVAILABLE', trustTier: 1, evidence: live(),
    },
    {
      nodeId: 'broker', nodeClass: 'EXTERNAL_GATEWAY', label: 'Broker',
      platform: { os: 'Linux', runtime: 'Node.js' },
      interfaces: [
        iface({ id: 'broker-http-in', protocol: 'HTTP', direction: 'IN', evidence: live() }),
        iface({
          id: 'broker-mqtt-out', protocol: 'MQTT', direction: 'OUT', latencyMs: 30, energyJ: 0.3,
          encryptionAllowed: !noEncryption, evidence: live(),
          successProbability: 0.9, domainAvailability: 0.7, failureDomain: 'IP',
          successProbabilityBasis: 'SIMULATION',
        }),
      ],
      transformations: [{
        id: 'http-mqtt', from: 'HTTP', to: 'MQTT', lossless: true,
        latencyMs: 5, energyJ: 0.1, costEUR: 0, evidence: live(),
      }],
      availability: 'AVAILABLE', trustTier: 2, evidence: live(),
    },
    {
      nodeId: 'lora', nodeClass: 'EXTERNAL_GATEWAY', label: 'Pasarela LoRa',
      platform: { os: 'Linux', runtime: 'C++' },
      interfaces: [
        iface({ id: 'lora-mqtt-in', protocol: 'MQTT', direction: 'IN', evidence: loraEvidence }),
        iface({
          id: 'lora-lora-out', protocol: 'LORA', direction: 'OUT', maxPayloadBytes: 200,
          latencyMs: 200, energyJ: 0.5, evidence: live(),
          successProbability: 0.8, domainAvailability: 0.9, failureDomain: 'LORA',
          successProbabilityBasis: 'SIMULATION',
        }),
      ],
      transformations: [{
        id: 'mqtt-lora', from: 'MQTT', to: 'LORA', lossless: false, maxPayloadBytes: 200,
        latencyMs: 10, energyJ: 0.2, costEUR: 0, evidence: loraEvidence,
      }],
      availability: 'AVAILABLE', trustTier: 2, evidence: live(),
    },
    {
      nodeId: 'field', nodeClass: 'SENDA_NATIVE', label: 'Nodo de campo',
      platform: { os: 'RTOS', runtime: 'C++' },
      interfaces: [iface({ id: 'field-lora-in', protocol: 'LORA', direction: 'IN', maxPayloadBytes: 200, evidence: live() })],
      availability: 'AVAILABLE', trustTier: 2, evidence: live(),
    },
  ];
}

const $ = (id) => document.getElementById(id);
const el = (tag, text) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  return n;
};

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function render(plan, controls) {
  document.querySelectorAll('.node').forEach((n) => n.classList.remove('on'));
  if (plan.feasible && plan.best) {
    for (const id of plan.best.nodes) {
      const n = document.querySelector(`.node[data-node="${id}"]`);
      if (n) n.classList.add('on');
    }
  }

  const verdict = $('verdict');
  clear(verdict);
  if (plan.feasible && plan.best) {
    verdict.className = 'verdict ok';
    verdict.appendChild(el('b', 'Sí hay una ruta admisible con estas condiciones.'));
    verdict.appendChild(el('div', `Recorrido: ${plan.best.nodes.join(' → ')} · protocolos: ${plan.best.protocols.join(' → ')}.`));
    if (plan.best.evidenceClass === 'SIMULATED_MODEL' || plan.best.basis !== 'MEASURED') {
      verdict.appendChild(el('div', 'Atención: esta ruta es un modelo (SIMULATION). No es una conexión medida.'));
    }
  } else {
    verdict.className = 'verdict no';
    verdict.appendChild(el('b', 'No se puede afirmar una ruta con estas condiciones.'));
    verdict.appendChild(el('div', `Motivo del planificador: ${plan.reason ?? 'sin ruta'}.`));
  }

  const why = $('why');
  clear(why);
  if (plan.feasible && plan.best) {
    for (const f of plan.best.forwards) {
      const li = el('li', `Salto: ${f.fromNodeId} → ${f.toNodeId} por ${f.protocol}.`);
      why.appendChild(li);
    }
    for (const t of plan.best.transforms) {
      const li = el('li', `En ${t.nodeId}, traduce ${t.fromProtocol} → ${t.toProtocol}${t.lossless ? ' sin pérdida' : ' con pérdida'}.`);
      why.appendChild(li);
    }
    const prob = plan.best.deliveryProbability === null
      ? 'Probabilidad declarada: no declarada (null).'
      : `Probabilidad declarada: ${plan.best.deliveryProbability} (${plan.best.probabilityBasis}, SIMULATION).`;
    why.appendChild(el('li', prob));
    why.appendChild(el('li', 'El plan es un cálculo sobre capacidades declaradas; no una medición de campo.'));
  } else {
    const reason = infeasibleReason(controls);
    if (reason) why.appendChild(el('li', reason));
    for (const line of plan.explanation ?? []) why.appendChild(el('li', line));
    why.appendChild(el('li', 'Prueba a desactivar la condición que bloquea la ruta para ver el contraste.'));
  }

  const kv = $('kv');
  clear(kv);
  const box = (label, value) => {
    const d = el('div');
    d.appendChild(el('b', value));
    d.appendChild(el('span', label));
    kv.appendChild(d);
  };
  if (plan.feasible && plan.best) {
    box('saltos', String(plan.best.hops));
    box('latencia declarada', `${plan.best.latencyMs} ms`);
    box('coste declarado', `${plan.best.costEUR}`);
    box('base', plan.best.basis);
  } else {
    box('rutas', '0');
    box('motivo', plan.reason ?? '—');
    box('plazo', `${controls.deadline} ms`);
    box('evidencia', controls.evidence ? 'exigida' : 'no exigida');
  }

  const summary = plan.feasible && plan.best ? {
    feasible: true,
    nodes: plan.best.nodes,
    protocols: plan.best.protocols,
    hops: plan.best.hops,
    latencyMs: plan.best.latencyMs,
    energyJ: plan.best.energyJ,
    costEUR: plan.best.costEUR,
    lossless: plan.best.lossless,
    deliveryProbability: plan.best.deliveryProbability,
    probabilityBasis: plan.best.probabilityBasis,
    basis: plan.best.basis,
    evidenceClass: plan.best.evidenceClass,
    transformations: plan.best.transforms.map((t) => ({ nodeId: t.nodeId, from: t.fromProtocol, to: t.toProtocol, lossless: t.lossless })),
  } : { feasible: false, reason: plan.reason, explanation: plan.explanation };
  $('raw').textContent = JSON.stringify(summary, null, 2);
}

function infeasibleReason(c) {
  if (c.lossless) return 'La traducción MQTT → LoRa puede perder detalle; al exigir «sin pérdida», el planificador la rechaza.';
  if (c.simulate && c.evidence) return 'El tramo LoRa está marcado como simulado; con la puerta de evidencia activa, un modelo no cuenta como conexión real. Desactiva la puerta para ver la ruta etiquetada como SIMULATION.';
  if (c.noenc) return 'El tramo MQTT no permite cifrado y el aviso es privado.';
  if (c.deadline < 285) return `El plazo (${c.deadline} ms) es menor que la latencia declarada de la ruta (unos 285 ms).`;
  return null;
}

function readControls() {
  return {
    evidence: $('evidence').checked,
    lossless: $('lossless').checked,
    simulate: $('simulate').checked,
    noenc: $('noenc').checked,
    deadline: Number($('deadline').value),
  };
}

function run() {
  const c = readControls();
  $('deadline-val').textContent = `${c.deadline} ms`;
  let plan;
  try {
    plan = planPropagation({
      registry: nodes({ simulateLora: c.simulate, noEncryption: c.noenc }),
      originId: 'phone',
      targetId: 'field',
      targetProtocol: 'LORA',
      payloadBytes: 160,
      privatePayload: true,
      requireVerifiedEvidence: c.evidence,
      requireLossless: c.lossless,
      deadlineMs: c.deadline,
      maxTrustTier: 2,
      maxHops: 6,
      maxPaths: 3,
      now: NOW,
    });
  } catch (error) {
    plan = { feasible: false, reason: 'ERROR', explanation: [String(error?.message ?? error)], best: null, paths: [] };
  }
  render(plan, c);
}

for (const id of ['evidence', 'lossless', 'simulate', 'noenc']) {
  const n = $(id);
  if (n) n.addEventListener('change', run);
}
const deadline = $('deadline');
if (deadline) deadline.addEventListener('input', run);
run();
