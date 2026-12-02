#!/usr/bin/env node
// @ts-check
/**
 * SENDA · Garantía condicional de entrega sin cobertura + custodia firmada.
 *
 * Escenario declarado: un móvil limpio (sin SIM, sin Wi-Fi de infraestructura) entrega a un vecino
 * por BLE/Wi-Fi Direct; el vecino a una mula; la mula al destino. El flujo máximo del grafo temporal
 * dice si hay capacidad suficiente antes del plazo; el corte mínimo muestra el cuello de botella.
 * La cadena de custodia se firma con ECDSA P-256 y se verifica con las tarjetas de contacto.
 *
 * No es una medición de campo: las capacidades son del escenario. Lo que está demostrado es la
 * condición de entrega bajo el plan y la verificación criptográfica de la custodia.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { temporalMaxFlow } from '../packages/senda/src/temporal-flow.mjs';
import { generateIdentity } from '../packages/senda/src/envelope.mjs';
import { issueCustodyReceipt, verifyCustodyReceipt, verifyCustodyChain } from '../packages/senda/src/custody-receipt.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DAY = 86_400_000;

function gitInfo() {
  try {
    const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
    const worktreeDirty = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).trim().length > 0;
    return { commit, worktreeDirty };
  } catch {
    return { commit: null, worktreeDirty: null };
  }
}

const NODES = ['PHONE', 'NEIGHBOR_BLE', 'MULE_BLE', 'NEIGHBOR_WIFI', 'MULE_WIFI', 'DEST'];
const CONTACTS = [
  { id: 'ble-phone-neighbor', from: 'PHONE', to: 'NEIGHBOR_BLE', tStart: 0, tEnd: 600_000, capacity: 32 * 1024 },
  { id: 'ble-neighbor-mule', from: 'NEIGHBOR_BLE', to: 'MULE_BLE', tStart: 3_600_000, tEnd: 3_700_000, capacity: 1024 * 1024 },
  { id: 'ble-mule-dest', from: 'MULE_BLE', to: 'DEST', tStart: 21_600_000, tEnd: 21_700_000, capacity: 1024 * 1024 },
  { id: 'wifi-phone-neighbor', from: 'PHONE', to: 'NEIGHBOR_WIFI', tStart: 0, tEnd: 600_000, capacity: 256 * 1024 },
  { id: 'wifi-neighbor-mule', from: 'NEIGHBOR_WIFI', to: 'MULE_WIFI', tStart: 7_200_000, tEnd: 7_300_000, capacity: 1024 * 1024 },
  { id: 'wifi-mule-dest', from: 'MULE_WIFI', to: 'DEST', tStart: 25_200_000, tEnd: 25_300_000, capacity: 1024 * 1024 },
];
const BASE = { nodes: NODES, contacts: CONTACTS, source: 'PHONE', sink: 'DEST', startTime: 0, deadline: DAY };

function contactResult(messageBytes) {
  const r = temporalMaxFlow({ ...BASE, messageBytes, withSchedule: true });
  return {
    messageBytes,
    feasible: r.feasible,
    flow: r.flow,
    minCutCapacity: r.minCutCapacity,
    minCut: r.minCut,
    contactsEvaluated: r.contactsEvaluated,
    paths: r.paths,
    guarantee: r.guarantee,
    model: r.model,
    note: r.note,
  };
}

async function custodyDemo() {
  const [sender, recipient, neighbor, mule] = await Promise.all([generateIdentity(), generateIdentity(), generateIdentity(), generateIdentity()]);
  const messageId = 'OFFLINE-CLEAN-PHONE-01';
  const acceptedAt = Date.now();
  const expiresAt = acceptedAt + 7 * DAY;
  const common = {
    messageId,
    senderFingerprint: sender.publicIdentity.fingerprint,
    recipientFingerprint: recipient.publicIdentity.fingerprint,
    expiresAt,
    planId: 'CLEAN-PHONE-SE-NL-01',
  };
  const r1 = await issueCustodyReceipt({ carrier: neighbor, ...common, acceptedAt, hop: 1 });
  const r2 = await issueCustodyReceipt({ carrier: mule, ...common, acceptedAt: acceptedAt + 3_600_000, hop: 2 });
  const contactsById = new Map([
    [neighbor.publicIdentity.fingerprint, neighbor.publicIdentity],
    [mule.publicIdentity.fingerprint, mule.publicIdentity],
  ]);
  const chain = await verifyCustodyChain({
    receipts: [r1, r2], contactsById,
    senderFingerprint: common.senderFingerprint,
    recipientFingerprint: common.recipientFingerprint,
    now: acceptedAt + 7_200_000,
  });
  const tampered = structuredClone(r2);
  tampered.payload.hop = 3;
  const tamperedResult = await verifyCustodyReceipt({
    receipt: tampered, now: acceptedAt + 7_200_000,
    expectedCarrier: mule.publicIdentity, requirePinned: true,
  });
  return {
    messageId,
    hops: 2,
    chainOk: chain.ok,
    chainReason: chain.reason,
    chainHops: chain.hops,
    tamperedRejected: tamperedResult.ok === false,
    tamperedReason: tamperedResult.reason,
    binding: 'PINNED_ECDSA_P256',
    note: 'La custodia prueba que el portador aceptó el sobre; la entrega final exige el acuse cifrado del destinatario.',
  };
}

async function main() {
  const small = contactResult(8 * 1024);
  const large = contactResult(300 * 1024);
  const custody = await custodyDemo();
  const evidence = {
    schema: 'senda-research-offline-guarantee/1',
    generatedAt: new Date().toISOString(),
    status: 'THEOREM_AND_SIMULATION',
    physicalValidation: 'SIMULATED_CONTACT_PLAN_REAL_CRYPTO',
    source: { script: 'scripts/research-offline-guarantee.mjs', ...gitInfo() },
    theorem: {
      name: 'Garantía condicional por flujo máximo en grafo temporal y custodia firmada',
      statement: 'Dado un plan de contactos declarado, existe una ruta de almacenar-y-reenviar que entrega M bytes antes del plazo si y solo si el flujo máximo del grafo temporal es ≥ M. La cadena de custodia ECDSA P-256 prueba qué portador aceptó el sobre en cada salto, no la entrega final.',
      proofSketch: [
        'El grafo temporal tiene un vértice por (nodo, instante), aristas de espera infinitas y aristas de contacto con la capacidad del contacto.',
        'El flujo máximo integral es la cantidad máxima de bytes que puede atravesar el plan; el corte mínimo es un certificado de imposibilidad.',
        'La custodia se firma sobre una serialización canónica que liga mensaje, emisor, destinatario, portador, salto y caducidad; la verificación fija la tarjeta de contacto esperada.',
      ],
      assumptions: [
        'Los contactos del plan ocurren; las capacidades son del escenario, no medidas.',
        'Almacenamiento ilimitado y sin fallos durante la custodia.',
        'El móvil limpio tiene radios locales (BLE/Wi-Fi Direct) o un portador físico (QR, sonido, USB/mula); no tiene SIM ni Wi-Fi de infraestructura.',
      ],
      notClaimed: 'No se garantiza que los contactos ocurran, ni entrega sin ningún contacto, ni cobertura, ni 112, ni satélite directo sin hardware/SIM.',
    },
    contactPlan: {
      nodes: NODES,
      contacts: CONTACTS,
      startTime: 0,
      deadline: DAY,
      source: 'PHONE',
      sink: 'DEST',
      smallMessage: small,
      largeMessage: large,
    },
    custody,
    cleanPhone: {
      availableWithoutNetwork: ['BLE (GATT/anuncios)', 'Wi-Fi Direct / Wi-Fi Aware si el dispositivo lo soporta', 'QR/cámara', 'sonido (altavoz/micrófono)', 'USB OTG / almacenamiento físico / mula'],
      notAvailableWithoutNetworkOrHardware: ['LTE/5G sin SIM ni cobertura', 'Wi-Fi de infraestructura', 'satélite directo al móvil sin hardware/SIM/servicio', 'llamada al 112 sin red ni SIM', 'Internet'],
      note: 'Son capacidades de escenario/estándar; no se han medido en este entorno. Sin ningún contacto físico, el flujo es 0 y no hay entrega.',
    },
    limitations: [
      'El plan de contactos y las capacidades son un escenario declarado; no son mediciones de campo.',
      'El flujo máximo garantiza entrega condicionada al plan; no crea contactos.',
      'La custodia no sustituye al acuse final del destinatario; un portador podría perder el sobre después de firmar.',
      'No se modela adversario activo, jamming, colusión, correlación de fallos ni agotamiento de batería.',
      'ECDSA P-256 no es post-cuántica; no hay revisión formal ni certificación.',
      'No se ha probado en Android real ni con radios reales.',
    ],
  };
  const day = new Date().toISOString().slice(0, 10);
  const dir = join(ROOT, 'evidence', 'research', day);
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = join(dir, `offline-guarantee-${stamp}.json`);
  writeFileSync(file, `${JSON.stringify(evidence, null, 2)}\n`);
  writeFileSync(join(ROOT, 'evidence', 'research', 'latest-offline.json'), `${JSON.stringify({ ...evidence, evidenceFile: relative(ROOT, file) }, null, 2)}\n`);
  console.log('SENDA · garantía condicional sin cobertura');
  console.log(`Plan: ${NODES.length} nodos, ${CONTACTS.length} contactos, plazo ${DAY / 3_600_000} h`);
  console.log(`8 KB: ${small.feasible ? 'FACTIBLE' : 'NO'} · flujo ${small.flow} B · corte ${small.minCutCapacity} B`);
  console.log(`300 KB: ${large.feasible ? 'FACTIBLE' : 'NO'} · flujo ${large.flow} B · corte ${large.minCutCapacity} B · cuello ${large.minCut.map((c) => c.id).join(', ')}`);
  console.log(`Rutas de capacidad máxima: ${small.paths.map((p) => p.contacts.map((c) => c.id).join('→')).join(' ; ')}`);
  console.log(`Custodia: cadena ${custody.chainOk ? 'verificada' : 'RECHAZADA'} (${custody.chainReason ?? 'ok'}), saltos ${custody.chainHops}, manipulado ${custody.tamperedRejected ? 'rechazado' : 'ACEPTADO'}`);
  console.log(`evidencia: ${relative(ROOT, file)}`);
}

main();
