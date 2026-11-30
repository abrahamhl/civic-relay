#!/usr/bin/env node
// @ts-check
/**
 * Demostración condicional NL↔SE: cuándo es posible y cuándo no.
 *
 * No es una medición de campo. Es la prueba de que:
 *  - sin ningún contacto (ni pasarela ni mula), el flujo es 0 y NO hay entrega;
 *  - con una pasarela con Internet en cada extremo (aunque los móviles no tengan SIM/Wi-Fi propia),
 *    hay una ruta BLE → pasarela → relé NL ⇄ relé SE → pasarela → BLE;
 *  - con una mula física, hay una ruta sin red en ningún punto;
 *  - 8 KB es posible; 300 KB necesita más capacidad (Wi-Fi Direct/mula), no se finge.
 *
 * La custodia de cada eslabón se firma con ECDSA P-256 y se verifica con las tarjetas.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { temporalMaxFlow } from '../packages/senda/src/temporal-flow.mjs';
import { generateIdentity } from '../packages/senda/src/envelope.mjs';
import { issueCustodyReceipt, verifyCustodyChain } from '../packages/senda/src/custody-receipt.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DAY = 86_400_000;
const KB = 1024;

function gitInfo() {
  try {
    const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
    const worktreeDirty = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).trim().length > 0;
    return { commit, worktreeDirty };
  } catch { return { commit: null, worktreeDirty: null }; }
}

function planSummary(name, plan, messageBytes) {
  const r = temporalMaxFlow({ ...plan, messageBytes, withSchedule: true });
  return {
    name,
    messageBytes,
    feasible: r.feasible,
    flow: r.flow,
    minCutCapacity: r.minCutCapacity,
    minCut: r.minCut,
    paths: (r.paths ?? []).map((p) => ({ amount: p.amount, contacts: p.contacts.map((c) => c.id) })),
    contacts: plan.contacts,
    nodes: plan.nodes,
    guarantee: r.guarantee,
    model: r.model,
    note: r.note,
  };
}

async function custodyDemo() {
  const [sender, recipient, nlGateway, seGateway, mule] = await Promise.all([
    generateIdentity(), generateIdentity(), generateIdentity(), generateIdentity(), generateIdentity(),
  ]);
  const common = {
    messageId: 'NL-SE-DEMO-01',
    senderFingerprint: sender.publicIdentity.fingerprint,
    recipientFingerprint: recipient.publicIdentity.fingerprint,
    expiresAt: Date.now() + 7 * DAY,
    planId: 'NL-SE-2026-11-30',
  };
  const t0 = Date.now();
  const r1 = await issueCustodyReceipt({ carrier: nlGateway, ...common, acceptedAt: t0, hop: 1 });
  const r2 = await issueCustodyReceipt({ carrier: seGateway, ...common, acceptedAt: t0 + 20 * 60_000, hop: 2 });
  const contactsById = new Map([
    [nlGateway.publicIdentity.fingerprint, nlGateway.publicIdentity],
    [seGateway.publicIdentity.fingerprint, seGateway.publicIdentity],
  ]);
  const chain = await verifyCustodyChain({
    receipts: [r1, r2], contactsById,
    senderFingerprint: common.senderFingerprint,
    recipientFingerprint: common.recipientFingerprint,
    now: t0 + 21 * 60_000,
  });
  const muleReceipt = await issueCustodyReceipt({ carrier: mule, ...common, acceptedAt: t0, hop: 1 });
  const muleChain = await verifyCustodyChain({
    receipts: [muleReceipt],
    contactsById: new Map([[mule.publicIdentity.fingerprint, mule.publicIdentity]]),
    senderFingerprint: common.senderFingerprint,
    recipientFingerprint: common.recipientFingerprint,
    now: t0 + 60_000,
  });
  return {
    messageId: common.messageId,
    gatewayChainOk: chain.ok,
    gatewayChainReason: chain.reason,
    gatewayHops: chain.hops,
    muleChainOk: muleChain.ok,
    muleChainReason: muleChain.reason,
    binding: 'PINNED_ECDSA_P256',
    note: 'La custodia prueba la aceptación por cada pasarela/mula; la entrega final exige el acuse cifrado del destinatario.',
  };
}

async function main() {
  const NL='ABRAHAM_NL', SE='JORGE_SE';
  const noPath = {
    nodes: [NL, SE], contacts: [],
    source: NL, sink: SE, startTime: 0, deadline: DAY,
  };
  const gateway = {
    nodes: [NL, 'GATEWAY_NL', 'RELAY_NL', 'RELAY_SE', 'GATEWAY_SE', SE],
    contacts: [
      { id: 'nl-ble-gateway', from: NL, to: 'GATEWAY_NL', tStart: 0, tEnd: 10*60_000, capacity: 64*KB },
      { id: 'nl-gateway-internet', from: 'GATEWAY_NL', to: 'RELAY_NL', tStart: 10*60_000, tEnd: 11*60_000, capacity: 1024*KB },
      { id: 'relay-nl-se', from: 'RELAY_NL', to: 'RELAY_SE', tStart: 11*60_000, tEnd: 12*60_000, capacity: 1024*KB },
      { id: 'se-relay-gateway', from: 'RELAY_SE', to: 'GATEWAY_SE', tStart: 12*60_000, tEnd: 13*60_000, capacity: 1024*KB },
      { id: 'se-gateway-ble', from: 'GATEWAY_SE', to: SE, tStart: 13*60_000, tEnd: 23*60_000, capacity: 64*KB },
    ],
    source: NL, sink: SE, startTime: 0, deadline: DAY,
  };
  const mule = {
    nodes: [NL, 'MULE', SE],
    contacts: [
      { id: 'nl-ble-mule', from: NL, to: 'MULE', tStart: 0, tEnd: 3600_000, capacity: 1024*KB },
      { id: 'mule-se', from: 'MULE', to: SE, tStart: 24*3600_000, tEnd: 25*3600_000, capacity: 1024*KB },
    ],
    source: NL, sink: SE, startTime: 0, deadline: 48*3600_000,
  };

  const results = {
    noPath8k: planSummary('SIN_CONTACTO_8KB', noPath, 8*KB),
    gateway8k: planSummary('PASARELA_8KB', gateway, 8*KB),
    gateway300k: planSummary('PASARELA_300KB', gateway, 300*KB),
    mule8k: planSummary('MULA_8KB', mule, 8*KB),
    mule300k: planSummary('MULA_300KB', mule, 300*KB),
  };
  const custody = await custodyDemo();
  const evidence = {
    schema: 'senda-nl-se-feasibility/1',
    generatedAt: new Date().toISOString(),
    status: 'CONDITIONAL_FEASIBILITY_DEMO',
    physicalValidation: 'NOT_FIELD_TESTED',
    source: { script: 'scripts/demo-nl-se-feasibility.mjs', ...gitInfo() },
    conclusion: 'Sin ningún contacto físico ni pasarela no hay entrega: flujo 0. Con una pasarela con Internet en cada extremo, o con una mula, hay una ruta condicionada al plan. 8 KB es posible; 300 KB necesita más capacidad. La custodia se firma por eslabón y no sustituye al acuse final.',
    results,
    custody,
    limits: [
      'No es una medición de campo; las capacidades y ventanas son del escenario.',
      'Las pasarelas requieren Internet y SENDA; la mula requiere una persona que viaje.',
      'Sin ningún contacto, no hay entrega posible; no se promete cobertura.',
      'La latencia WAN real no se ha medido; el laboratorio localhost no es una prueba internacional.',
      '300 KB no cabe por los enlaces BLE del escenario; haría falta Wi-Fi Direct/mula o más contactos.',
      'La custodia prueba aceptación, no entrega final; el acuse cifrado del destinatario sigue siendo necesario.',
    ],
  };
  const day = new Date().toISOString().slice(0, 10);
  const dir = join(ROOT, 'evidence', 'research', day);
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = join(dir, `nl-se-feasibility-${stamp}.json`);
  writeFileSync(file, `${JSON.stringify(evidence, null, 2)}\n`);
  writeFileSync(join(ROOT, 'evidence', 'research', 'latest-nl-se.json'), `${JSON.stringify({ ...evidence, evidenceFile: relative(ROOT, file) }, null, 2)}\n`);

  console.log('SENDA · NL↔SE · demostración condicional');
  console.log(`sin contacto, 8 KB: ${results.noPath8k.feasible ? 'POSIBLE' : 'IMPOSIBLE'} · flujo ${results.noPath8k.flow} B`);
  console.log(`pasarela, 8 KB: ${results.gateway8k.feasible ? 'POSIBLE' : 'NO'} · flujo ${results.gateway8k.flow} B · corte ${results.gateway8k.minCutCapacity} B`);
  console.log(`pasarela, 300 KB: ${results.gateway300k.feasible ? 'POSIBLE' : 'NO'} · flujo ${results.gateway300k.flow} B · cuello ${results.gateway300k.minCut.map((c) => c.id).join(', ')}`);
  console.log(`mula, 8 KB: ${results.mule8k.feasible ? 'POSIBLE' : 'NO'} · flujo ${results.mule8k.flow} B`);
  console.log(`mula, 300 KB: ${results.mule300k.feasible ? 'POSIBLE' : 'NO'} · flujo ${results.mule300k.flow} B`);
  console.log(`custodia pasarela: ${custody.gatewayChainOk ? 'verificada' : 'RECHAZADA'} (${custody.gatewayChainReason ?? 'ok'}) · mula: ${custody.muleChainOk ? 'verificada' : 'RECHAZADA'}`);
  console.log(`evidencia: ${relative(ROOT, file)}`);
}

main();
