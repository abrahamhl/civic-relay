#!/usr/bin/env node
// @ts-check
/**
 * SENDA · Incertidumbre de contactos: de «hay camino» a «probabilidad de entrega».
 *
 * El flujo temporal dice si un plan permite entregar. Este experimento asigna probabilidad a cada
 * contacto (pasarela disponible, Internet, federación, mula) y calcula la probabilidad de entrega
 * exacta por enumeración de grupos de fallo, o por Monte Carlo con intervalo de confianza.
 *
 * Las p son parámetros de escenario, no mediciones de campo. El resultado es tan bueno como la
 * calibración de esas p; el script lo declara.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contactDeliveryProbability } from '../packages/senda/src/contact-uncertainty.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const KB = 1024;

function gitInfo() {
  try {
    const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
    const worktreeDirty = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).trim().length > 0;
    return { commit, worktreeDirty };
  } catch { return { commit: null, worktreeDirty: null }; }
}

const c = (id, from, to, tStart, tEnd, capacity, probability, failureGroup) => ({ id, from, to, tStart, tEnd, capacity, probability, ...(failureGroup ? { failureGroup } : {}) });
const H = 3_600_000;

const gatewayContacts = [
  c('nl-ble-gw', 'NL', 'GW_NL', 0, 10 * 60_000, 64 * KB, 0.80),
  c('nl-gw-relay', 'GW_NL', 'RELAY_NL', 10 * 60_000, 11 * 60_000, 1024 * KB, 0.95),
  c('relay-federation', 'RELAY_NL', 'RELAY_SE', 11 * 60_000, 12 * 60_000, 1024 * KB, 0.99),
  c('se-relay-gw', 'RELAY_SE', 'GW_SE', 12 * 60_000, 13 * 60_000, 1024 * KB, 0.95),
  c('se-gw-ble', 'GW_SE', 'SE', 13 * 60_000, 23 * 60_000, 64 * KB, 0.80),
];
const gatewayBase = { nodes: ['NL', 'GW_NL', 'RELAY_NL', 'RELAY_SE', 'GW_SE', 'SE'], contacts: gatewayContacts, source: 'NL', sink: 'SE', startTime: 0, deadline: 24 * H, messageBytes: 8 * KB };
const independent = contactDeliveryProbability(gatewayBase);

const correlatedContacts = [
  c('nl-ble-gw', 'NL', 'GW_NL', 0, 10 * 60_000, 64 * KB, 0.70, 'NL-INTERNET'),
  c('nl-gw-relay', 'GW_NL', 'RELAY_NL', 10 * 60_000, 11 * 60_000, 1024 * KB, 0.70, 'NL-INTERNET'),
  c('relay-federation', 'RELAY_NL', 'RELAY_SE', 11 * 60_000, 12 * 60_000, 1024 * KB, 0.99),
  c('se-relay-gw', 'RELAY_SE', 'GW_SE', 12 * 60_000, 13 * 60_000, 1024 * KB, 0.95),
  c('se-gw-ble', 'GW_SE', 'SE', 13 * 60_000, 23 * 60_000, 64 * KB, 0.80),
];
const correlated = contactDeliveryProbability({ ...gatewayBase, contacts: correlatedContacts });

const highContacts = [
  c('nl-ble-gw', 'NL', 'GW_NL', 0, 10 * 60_000, 64 * KB, 0.95),
  c('nl-gw-relay', 'GW_NL', 'RELAY_NL', 10 * 60_000, 11 * 60_000, 1024 * KB, 0.99),
  c('relay-federation', 'RELAY_NL', 'RELAY_SE', 11 * 60_000, 12 * 60_000, 1024 * KB, 0.99),
  c('se-relay-gw', 'RELAY_SE', 'GW_SE', 12 * 60_000, 13 * 60_000, 1024 * KB, 0.99),
  c('se-gw-ble', 'GW_SE', 'SE', 13 * 60_000, 23 * 60_000, 64 * KB, 0.95),
];
const lowContacts = [
  c('nl-ble-gw', 'NL', 'GW_NL', 0, 10 * 60_000, 64 * KB, 0.50),
  c('nl-gw-relay', 'GW_NL', 'RELAY_NL', 10 * 60_000, 11 * 60_000, 1024 * KB, 0.80),
  c('relay-federation', 'RELAY_NL', 'RELAY_SE', 11 * 60_000, 12 * 60_000, 1024 * KB, 0.90),
  c('se-relay-gw', 'RELAY_SE', 'GW_SE', 12 * 60_000, 13 * 60_000, 1024 * KB, 0.80),
  c('se-gw-ble', 'GW_SE', 'SE', 13 * 60_000, 23 * 60_000, 64 * KB, 0.50),
];
const high = contactDeliveryProbability({ ...gatewayBase, contacts: highContacts });
const low = contactDeliveryProbability({ ...gatewayBase, contacts: lowContacts });

const mule = contactDeliveryProbability({
  nodes: ['NL', 'MULE', 'SE'],
  contacts: [c('nl-mule', 'NL', 'MULE', 0, H, 1024 * KB, 0.70), c('mule-se', 'MULE', 'SE', 24 * H, 25 * H, 1024 * KB, 0.80)],
  source: 'NL', sink: 'SE', startTime: 0, deadline: 48 * H, messageBytes: 8 * KB,
});

const noContacts = contactDeliveryProbability({ ...gatewayBase, contacts: [] });
const mc = contactDeliveryProbability({ ...gatewayBase, maxExactGroups: 0, samples: 20_000, seed: 20261130 });

const evidence = {
  schema: 'senda-contact-uncertainty/1',
  generatedAt: new Date().toISOString(),
  status: 'THEOREM_AND_SIMULATION',
  physicalValidation: 'NOT_FIELD_TESTED',
  source: { script: 'scripts/research-contact-uncertainty.mjs', ...gitInfo() },
  theorem: {
    name: 'Probabilidad de entrega bajo contactos inciertos y grupos de fallo',
    statement: 'Para un plan con grupos de fallo independientes, la enumeración de todos los grupos exitosos/fallidos calcula exactamente P(flujo máximo ≥ M) bajo el modelo. Con demasiados grupos, el estimador Monte Carlo es insesgado y su intervalo de Wilson cubre la probabilidad bajo el modelo.',
    assumptions: [
      'Cada grupo de fallo ocurre o no con probabilidad p declarada; dentro del grupo, los contactos caen juntos.',
      'Sin failureGroup, cada contacto es independiente.',
      'Los contactos y capacidades son del escenario; p no está calibrada con campo.',
      'El flujo se evalúa con temporal-flow (y opcionalmente temporalEnergyFlow si hay energyBudget).',
    ],
    notClaimed: 'No se afirma que p sea la probabilidad real; no hay medición de campo, adversario ni certificación.',
  },
  scenarios: {
    gatewayIndependent: independent,
    gatewayHigh: high,
    gatewayLow: low,
    gatewayCorrelated: correlated,
    mule,
    noContacts,
    monteCarloCheck: { exact: independent.deliveryProbability, monteCarlo: mc.deliveryProbability, ci95: mc.ci95, samples: mc.samples, seed: mc.seed, withinCi: mc.ci95.low <= independent.deliveryProbability && independent.deliveryProbability <= mc.ci95.high },
  },
  limitations: [
    'Las p son parámetros de escenario, no mediciones de campo; falta calibrarlas con pasarelas y mulas reales.',
    'El modelo de grupos correlacionados es una simplificación; la realidad puede tener correlación parcial.',
    'No se modela adversario, jamming, colusión ni agotamiento de batería (energía disponible en el motor, no calibrada).',
    'No hay validación de campo ni revisión independiente.',
  ],
};

const day = new Date().toISOString().slice(0, 10);
const dir = join(ROOT, 'evidence', 'research', day);
mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const file = join(dir, `contact-uncertainty-${stamp}.json`);
writeFileSync(file, `${JSON.stringify(evidence, null, 2)}\n`);
writeFileSync(join(ROOT, 'evidence', 'research', 'latest-uncertainty.json'), `${JSON.stringify({ ...evidence, evidenceFile: relative(ROOT, file) }, null, 2)}\n`);

const pct = (x) => `${(100 * x).toFixed(2)} %`;
console.log('SENDA · incertidumbre de contactos');
console.log(`pasarela independiente: P(entrega 8 KB) = ${pct(independent.deliveryProbability)} · flujo medio ${independent.meanFlow.toFixed(0)} B · p05/p50/p95 ${independent.p05}/${independent.p50}/${independent.p95}`);
console.log(`pasarela alta disponibilidad (p escenario): ${pct(high.deliveryProbability)} · baja disponibilidad: ${pct(low.deliveryProbability)}`);
console.log(`pasarela correlacionada: P = ${pct(correlated.deliveryProbability)} (grupo NL-INTERNET)`);
console.log(`mula: P = ${pct(mule.deliveryProbability)} · sin contactos: ${pct(noContacts.deliveryProbability)}`);
console.log(`Monte Carlo vs exacto: ${pct(mc.deliveryProbability)} vs ${pct(independent.deliveryProbability)} · CI ${pct(mc.ci95.low)}–${pct(mc.ci95.high)} · dentro=${mc.ci95.low <= independent.deliveryProbability && independent.deliveryProbability <= mc.ci95.high}`);
console.log(`evidencia: ${relative(ROOT, file)}`);
