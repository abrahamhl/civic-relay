#!/usr/bin/env node
// @ts-check
/**
 * SENDA · Laboratorio tri-país SE ⇄ NL ⇄ ES (geografía simulada en localhost).
 *
 * Qué SÍ prueba este laboratorio:
 *  - Criptografía real (P-256 ECDH + ECDSA + AES-256-GCM) y sobres reales del núcleo.
 *  - Tres relés HTTP reales federados (SE ⇄ NL ⇄ ES) y el cliente de relé real.
 *  - Cuatro topologías:
 *      1. gatewayEcho   Jorge (SE, sin red) → pasarela SE → relé SE → federación → pasarela NL → Abraham (NL, sin red).
 *      2. delayedPickup  la pasarela de Abraham no está al principio: el sobre espera cifrado en el relé NL
 *                        y lo recoge después OTRA pasarela cualquiera (biblioteca, vecino, Punto SENDA).
 *      3. receiptLost    el mensaje llega, pero el acuse no vuelve: Jorge conserva la copia y NO puede
 *                        afirmar entrega confirmada (DELIVERED_UNCONFIRMED).
 *      4. relayFailover  el relé del país emisor está caído; la pasarela usa directamente el relé NL. Basta uno.
 *      5. mule          sin red en ningún extremo: una persona lleva el sobre físicamente (mula).
 *      6. noPath        sin pasarela y sin mula: el sobre NO se entrega y caduca. Límite físico honesto.
 *      7. pushLatency   push-on-ingest: el relé empuja al recibir y se mide en localhost la federación
 *                        y el acuse sin llamar a federateOnce (latencia real del mecanismo, no WAN).
 *  - Recibo ida y vuelta que borra las copias en tránsito.
 *  - Señalización de llamada WebRTC compacta dentro del sobre (NO es una llamada en vivo).
 *
 * Qué NO prueba (y por eso el estado es SIMULATED_VALIDATED, no FIELD_MEASURED):
 *  - Latencia/pérdida WAN reales entre Suecia, Países Bajos y España (todo es localhost).
 *  - BLE/GATT, QR, Wi-Fi Direct, módem acústico ni radios reales (se simulan en la frontera de la API).
 *  - Una llamada de voz en vivo (solo la señalización SDP compacta).
 *  - Evidencia física con dispositivos reales: eso exige docs/field/SE_NL_REAL_TEST_KIT.md.
 *
 * Uso:
 *   node packages/senda/scripts/tri-country-lab.mjs
 *   → escribe evidence/field/<fecha>/tri-country-lab-<sello>.json y evidence/field/latest.json
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRelay } from '../../senda-relay/server.mjs';
import { generateIdentity, sealMessage, openMessage } from '../src/envelope.mjs';
import { createBundleStore } from '../src/bundle.mjs';
import { syncWithRelay, syncAllRelays } from '../src/relay-client.mjs';
import { packRich, unpackRich } from '../src/message-media.mjs';
import { packCall, callToText, callFromText, unpackCall } from '../src/sdp-compact.mjs';

/** Auditoría P2-6: el rol de pasarela exige token; en el laboratorio es una credencial sintética declarada. */
const LAB_INFRA_TOKEN = 'lab-gateway-token-SIMULATION';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/** @param {ReturnType<typeof createRelay>} relay */
const listen = (relay) => new Promise((r) => relay.server.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${relay.server.address().port}`)));
const until = async (fn, ms = 3000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 10)); } return false; };

function gitInfo() {
  try {
    const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
    const worktreeDirty = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).trim().length > 0;
    return { commit, worktreeDirty };
  } catch {
    return { commit: null, worktreeDirty: null };
  }
}

async function startTopology({ pushOnIngest = false, peerIntervalMs = 60_000 } = {}) {
  const se = createRelay({ dataDir: mkdtempSync(join(tmpdir(), 'senda-lab-se-')), pushOnIngest, peerIntervalMs, infraTokens: [LAB_INFRA_TOKEN] });
  const nl = createRelay({ dataDir: mkdtempSync(join(tmpdir(), 'senda-lab-nl-')), pushOnIngest, peerIntervalMs, infraTokens: [LAB_INFRA_TOKEN] });
  const es = createRelay({ dataDir: mkdtempSync(join(tmpdir(), 'senda-lab-es-')), pushOnIngest, peerIntervalMs, infraTokens: [LAB_INFRA_TOKEN] });
  const [uSE, uNL, uES] = await Promise.all([listen(se), listen(nl), listen(es)]);
  // Cadena SE ⇄ NL ⇄ ES: el relé SE no conoce al de ES; el sobre cruza dos federaciones.
  se.federation.peers.push(uNL);
  nl.federation.peers.push(uSE, uES);
  es.federation.peers.push(uNL);
  return { se, nl, es, uSE, uNL, uES, close: () => Promise.all([se.close(), nl.close(), es.close()]) };
}

function createLog() {
  /** @type {Array<Record<string, unknown>>} */
  const hops = [];
  return {
    hops,
    /** @param {Record<string, unknown>} h */
    add(h) { hops.push({ seq: hops.length + 1, at: new Date().toISOString(), ...h }); },
  };
}

/**
 * Igual que `syncPair`, pero devuelve los sobres `forMe` que el núcleo entrega al destinatario.
 * `syncPair` los descarta a propósito (no los guarda), así que el laboratorio necesita verlos.
 */
async function syncPairCapture(a, b, { now = Date.now() } = {}) {
  const sa = a.summary(), sb = b.summary();
  const toB = a.reserveFor(sb, { now }), toA = b.reserveFor(sa, { now });
  try {
    const rb = await b.ingest(toB, { now }), ra = await a.ingest(toA, { now });
    toB.commit(); toA.commit();
    return { aForMe: ra.forMe, bForMe: rb.forMe, transferred: toB.envelopes.length + toA.envelopes.length };
  } catch (err) {
    toB.rollback(); toA.rollback();
    throw err;
  }
}

async function makeRichMessage({ sender, recipient, text, now, imageBytes = 0, ttlS = 7 * 86_400, priority = 2 }) {
  const image = imageBytes ? { mime: 'image/webp', bytes: new Uint8Array(imageBytes).map((_, i) => (i * 31 + 7) & 255) } : null;
  const body = packRich({ text, createdAt: now, image });
  const env = await sealMessage({ sender, recipient: recipient.publicIdentity, body, priority, ttlS, now, kind: 'PERSONAL' });
  return { body, env, image, text };
}

async function makeCallSignalingMessage({ sender, recipient, now }) {
  const callBytes = packCall({
    type: 'offer',
    ufrag: 'jorge-se',
    pwd: 'secreto-de-laboratorio-2026',
    fingerprint: new Uint8Array(32).map((_, i) => (i * 13 + 5) & 255),
    setup: 'actpass',
    candidates: [{ address: '192.168.1.44', port: 51000 }],
  });
  const code = callToText(callBytes);
  const body = packRich({ text: code, createdAt: now, image: null });
  const env = await sealMessage({ sender, recipient: recipient.publicIdentity, body, priority: 2, ttlS: 7 * 86_400, now, kind: 'PERSONAL' });
  return { code, callBytes, body, env, text: code };
}

async function openRich({ recipient, envelope, now }) {
  const opened = await openMessage({ recipient, envelope, now });
  return { opened, rich: unpackRich(opened.body) };
}

/**
 * @param {object} p
 * @param {Awaited<ReturnType<typeof startTopology>>} p.topology
 * @param {ReturnType<typeof createLog>} p.log
 * @param {string} p.scenario
 * @param {boolean} p.immediatePickup
 * @param {boolean} [p.returnReceipt]
 * @param {string} [p.text]
 */
async function gatewayFlow({ topology, now, log, scenario, immediatePickup, returnReceipt = true, text: customText = null }) {
  const [jorge, abraham] = await Promise.all([generateIdentity(), generateIdentity()]);
  const sJorge = createBundleStore({ owner: jorge.publicIdentity.fingerprint });
  const sAbr = createBundleStore({ owner: abraham.publicIdentity.fingerprint });
  const sGwSe = createBundleStore({ owner: `gateway-se-${scenario}` });
  const text = customText ?? (immediatePickup
    ? 'Jorge (SE) → Abraham (NL): mensaje + foto sintética, sin datos propios.'
    : 'Jorge (SE) → Abraham (NL): el sobre espera cifrado en el relé NL hasta que Abraham pasa por una pasarela.');
  const rich = await makeRichMessage({ sender: jorge, recipient: abraham, text, now, imageBytes: 8 * 1024 });
  const call = await makeCallSignalingMessage({ sender: jorge, recipient: abraham, now });
  for (const m of [rich, call]) sJorge.put(m.env, { now, copies: 8 });
  const ids = [rich.env.header.id, call.env.header.id];
  log.add({
    scenario, phase: 'SEAL', from: 'jorge@SE', to: 'abraham@NL', bearer: 'NONE', ring: 'RING_0_LOCAL',
    endpointNetwork: 'NONE', encrypted: true, payloadBytes: rich.body.length + call.body.length,
    imageBytes: rich.image?.bytes.length ?? 0, callSignalingBytes: call.callBytes.length,
    note: 'dos sobres cifrados y firmados (texto+foto y señalización de llamada); Jorge sin red',
  });

  // 1) Jorge → pasarela SE (BLE/QR simulado, sin red en el extremo).
  const h1 = await syncPairCapture(sJorge, sGwSe, { now });
  log.add({
    scenario, phase: 'LOCAL_HANDOFF', from: 'jorge@SE', to: 'gateway-se', bearer: 'BLE_GATT_SIMULATED',
    ring: 'RING_1_BLE_MESH', endpointNetwork: 'NONE', gatewayUplink: 'NONE', transferred: h1.transferred,
    jorgeCopies: ids.map((id) => sJorge.copiesOf(id)), gatewayCopies: ids.map((id) => sGwSe.copiesOf(id)),
    note: 'BLE/QR simulado en la frontera de la API; no validado en radios reales',
  });

  // 2) Pasarela SE → relé SE (la pasarela sí tiene enlace troncal).
  const up1 = await syncWithRelay({ store: sGwSe, url: topology.uSE, role: 'gateway', token: LAB_INFRA_TOKEN });
  assert(up1.ok, `pasarela SE no pudo subir: ${up1.error}`);
  log.add({
    scenario, phase: 'GATEWAY_UPLINK', from: 'gateway-se', to: 'relay-se', bearer: 'HTTP_LOCALHOST',
    ring: 'RING_3_BLIND_TRUNK', endpointNetwork: 'NONE', gatewayUplink: 'HTTP_LOCALHOST',
    uploaded: up1.uploaded, bytesUp: up1.bytesUp, rttMs: up1.rttMs,
    relayHas: ids.map((id) => topology.se.store.has(id)),
    note: 'rol gateway: el relé solo ve cabeceras y ciphertext',
  });

  // 3) Federación real SE → NL.
  const fed1 = await topology.se.federateOnce();
  log.add({
    scenario, phase: 'FEDERATION', from: 'relay-se', to: 'relay-nl', bearer: 'HTTP_LOCALHOST',
    ring: 'RING_3_BLIND_TRUNK', ok: fed1[0]?.ok ?? false, uploaded: fed1[0]?.uploaded ?? 0,
    downloaded: fed1[0]?.downloaded ?? 0, relayHas: ids.map((id) => topology.nl.store.has(id)),
    note: 'federación entre relés; sin intervención humana',
  });
  assert(ids.every((id) => topology.nl.store.has(id)), 'el relé NL debe tener ambos sobres');

  // 3b) Réplica en el tercer país: NL → ES (los tres relés participan en la federación).
  const fedEs = await topology.nl.federateOnce();
  const esResult = fedEs.find((x) => x.url === topology.uES);
  log.add({
    scenario, phase: 'FEDERATION', from: 'relay-nl', to: 'relay-es', bearer: 'HTTP_LOCALHOST',
    ring: 'RING_3_BLIND_TRUNK', ok: esResult?.ok ?? false, uploaded: esResult?.uploaded ?? 0,
    downloaded: esResult?.downloaded ?? 0, relayHas: ids.map((id) => topology.es.store.has(id)),
    note: 'réplica en el tercer país; el sobre sigue cifrado',
  });
  assert(ids.every((id) => topology.es.store.has(id)), 'el relé ES debe tener la réplica');

  let waitAtRelay = false;
  if (!immediatePickup) {
    waitAtRelay = true;
    assert.equal(sAbr.count(), 0, 'Abraham no debe tener nada antes de pasar por una pasarela');
    log.add({
      scenario, phase: 'WAIT_AT_RELAY', from: 'relay-nl', to: 'relay-nl', bearer: 'STORE_AND_FORWARD',
      ring: 'RING_3_BLIND_TRUNK', endpointNetwork: 'NONE',
      relayHas: ids.map((id) => topology.nl.store.has(id)),
      note: 'el sobre espera cifrado; Abraham todavía no tiene red',
    });
  }

  // 4) Pasarela NL (la misma o una distinta, da igual) → Abraham.
  const sGwNl = createBundleStore({ owner: `gateway-nl-${scenario}` });
  const down = await syncWithRelay({ store: sGwNl, url: topology.uNL, role: 'gateway', token: LAB_INFRA_TOKEN });
  assert(down.ok, `pasarela NL no pudo bajar: ${down.error}`);
  assert.equal(down.downloaded, 2, 'la pasarela debe bajar los dos sobres');
  log.add({
    scenario, phase: 'GATEWAY_DOWNLINK', from: 'relay-nl', to: `gateway-nl-${scenario}`, bearer: 'HTTP_LOCALHOST',
    ring: 'RING_3_BLIND_TRUNK', endpointNetwork: 'NONE', gatewayUplink: 'HTTP_LOCALHOST',
    downloaded: down.downloaded, bytesDown: down.bytesDown, rttMs: down.rttMs, waitAtRelay,
    relayKeepsLastCopy: ids.every((id) => topology.nl.store.has(id)),
    note: 'rol gateway: el relé entrega la última copia y conserva la suya (no se vacía)',
  });

  const h2 = await syncPairCapture(sGwNl, sAbr, { now });
  const envs = h2.bForMe.filter((e) => ids.includes(e.header.id));
  assert.equal(envs.length, 2, 'Abraham debe recibir los dos sobres');
  let openedText = '', imageBytes = 0, callSignalingVerified = false;
  for (const env of envs) {
    const { opened, rich: content } = await openRich({ recipient: abraham, envelope: env, now: now + 1000 });
    await sAbr.acceptReceipt(opened.receipt, { now: now + 1000 });
    if (env.header.id === rich.env.header.id) { openedText = content.text; imageBytes = content.image?.bytes.length ?? 0; }
    if (env.header.id === call.env.header.id) {
      const parsed = unpackCall(callFromText(content.text));
      callSignalingVerified = content.text === call.code && parsed.type === 'offer' && parsed.ufrag === 'jorge-se' && parsed.candidates[0]?.port === 51000;
    }
  }
  log.add({
    scenario, phase: 'OPEN', from: 'abraham@NL', to: 'local', bearer: 'NONE', ring: 'RING_0_LOCAL',
    endpointNetwork: 'NONE', encrypted: true, openedText, imageBytes,
    callSignalingVerified, liveCall: 'NOT_VALIDATED_STORE_AND_FORWARD',
    note: 'Abraham abre, verifica firma/huella/compromiso y acepta los recibos; la llamada solo es señalización',
  });
  assert.equal(openedText, text);
  assert.equal(imageBytes, rich.image?.bytes.length ?? 0);
  assert.equal(callSignalingVerified, true);

  if (!returnReceipt) {
    const senderStillCarrying = ids.every((id) => sJorge.has(id));
    const recipientPendingReceipt = ids.every((id) => sAbr.summary().pendingReceipts.includes(id));
    const relaysSawPlaintext = [topology.se, topology.nl, topology.es].some((r) => {
      const snap = JSON.stringify(r.store.snapshot());
      return snap.includes(text) || snap.includes(call.code);
    });
    log.add({
      scenario, phase: 'RECEIPT_LOST', from: 'abraham@NL', to: 'jorge@SE', bearer: 'LOST',
      ring: 'RING_3_BLIND_TRUNK', endpointNetwork: 'NONE', receiptVerified: false,
      senderStillCarrying, recipientPendingReceipt,
      note: 'el mensaje llegó, pero el acuse no vuelve: Jorge NO puede afirmar entrega confirmada',
    });
    return {
      deliveredToRecipient: true, receiptVerified: false, senderStillCarrying, recipientPendingReceipt,
      claim: 'DELIVERED_UNCONFIRMED', openedText, imageBytes, callSignalingVerified,
      liveCall: 'NOT_VALIDATED_STORE_AND_FORWARD', relaysSawPlaintext,
      endpointNetwork: 'NONE', gateways: 2, relays: 3, waitAtRelay,
      geographyBasis: 'SIMULATED_GEOGRAPHY_ON_LOCALHOST',
    };
  }

  // 5) Recibo ida y vuelta: Abraham → pasarela NL → relé NL → federación → pasarela SE → Jorge.
  await syncPairCapture(sAbr, sGwNl, { now: now + 2000 });
  const up2 = await syncWithRelay({ store: sGwNl, url: topology.uNL, role: 'gateway', token: LAB_INFRA_TOKEN });
  assert(up2.ok, `recibo no pudo subir: ${up2.error}`);
  await topology.nl.federateOnce();
  const down2 = await syncWithRelay({ store: sGwSe, url: topology.uSE, role: 'gateway', token: LAB_INFRA_TOKEN });
  assert(down2.ok, `recibo no pudo bajar: ${down2.error}`);
  await syncPairCapture(sGwSe, sJorge, { now: now + 3000 });
  const receiptVerified = ids.every((id) => sJorge.summary().receipts.includes(id)) && ids.every((id) => !sJorge.has(id));
  log.add({
    scenario, phase: 'RECEIPT_VERIFIED', from: 'jorge@SE', to: 'local', bearer: 'NONE', ring: 'RING_0_LOCAL',
    endpointNetwork: 'NONE', receiptVerified,
    note: 'acuse ida y vuelta; las copias en tránsito se borran',
  });
  assert.equal(receiptVerified, true);

  const relaysSawPlaintext = [topology.se, topology.nl, topology.es].some((r) => {
    const snap = JSON.stringify(r.store.snapshot());
    return snap.includes(text) || snap.includes(call.code);
  });
  return {
    delivered: true, receiptVerified, openedText, imageBytes, callSignalingVerified,
    liveCall: 'NOT_VALIDATED_STORE_AND_FORWARD', relaysSawPlaintext,
    endpointNetwork: 'NONE', gateways: 2, relays: 3, waitAtRelay,
    geographyBasis: 'SIMULATED_GEOGRAPHY_ON_LOCALHOST',
  };
}

async function relayFailoverFlow({ topology, now, log }) {
  const [jorge, abraham] = await Promise.all([generateIdentity(), generateIdentity()]);
  const sJorge = createBundleStore({ owner: jorge.publicIdentity.fingerprint });
  const sAbr = createBundleStore({ owner: abraham.publicIdentity.fingerprint });
  const sGwSe = createBundleStore({ owner: 'gateway-se-failover' });
  const sGwNl = createBundleStore({ owner: 'gateway-nl-failover' });
  const text = 'Jorge (SE) → Abraham (NL) con el relé SE caído: la pasarela usa el relé NL directamente.';
  const msg = await makeRichMessage({ sender: jorge, recipient: abraham, text, now, imageBytes: 4 * 1024 });
  const id = msg.env.header.id;
  sJorge.put(msg.env, { now, copies: 8 });
  log.add({
    scenario: 'relayFailover', phase: 'SEAL', from: 'jorge@SE', to: 'abraham@NL', bearer: 'NONE',
    ring: 'RING_0_LOCAL', endpointNetwork: 'NONE', encrypted: true, imageBytes: msg.image?.bytes.length ?? 0,
    note: 'sobre cifrado; el relé del país emisor está caído',
  });
  await syncPairCapture(sJorge, sGwSe, { now });
  log.add({
    scenario: 'relayFailover', phase: 'LOCAL_HANDOFF', from: 'jorge@SE', to: 'gateway-se-failover',
    bearer: 'BLE_GATT_SIMULATED', ring: 'RING_1_BLE_MESH', endpointNetwork: 'NONE',
    note: 'BLE/QR simulado; Jorge sigue sin red',
  });
  const dead = 'http://127.0.0.1:1';
  const up = await syncAllRelays({ store: sGwSe, urls: [dead, topology.uNL], role: 'gateway', token: LAB_INFRA_TOKEN });
  assert.equal(up.okCount, 1, 'debe bastar el relé NL');
  assert.equal(up.results[0].ok, false, 'el relé SE debe estar caído');
  assert.equal(up.results[1].ok, true, 'el relé NL debe responder');
  assert.equal(topology.nl.store.has(id), true);
  log.add({
    scenario: 'relayFailover', phase: 'GATEWAY_FAILOVER', from: 'gateway-se-failover', to: 'relay-nl',
    bearer: 'HTTP_LOCALHOST', ring: 'RING_3_BLIND_TRUNK', endpointNetwork: 'NONE',
    gatewayUplink: 'HTTP_LOCALHOST', relaysTried: 2, okCount: up.okCount, deadRelay: dead,
    uploaded: up.results[1].uploaded,
    note: 'el relé SE no responde; la pasarela usa el relé NL directamente (basta uno)',
  });
  const down = await syncWithRelay({ store: sGwNl, url: topology.uNL, role: 'gateway', token: LAB_INFRA_TOKEN });
  assert.equal(down.ok, true, down.error);
  assert.ok(sGwNl.has(id), 'la pasarela debe bajar el sobre de esta prueba');
  log.add({
    scenario: 'relayFailover', phase: 'GATEWAY_DOWNLINK', from: 'relay-nl', to: 'gateway-nl-failover',
    bearer: 'HTTP_LOCALHOST', ring: 'RING_3_BLIND_TRUNK', endpointNetwork: 'NONE',
    gatewayUplink: 'HTTP_LOCALHOST', downloaded: down.downloaded, rttMs: down.rttMs,
    note: 'la pasarela holandesa baja el sobre de esta prueba; puede llevar también otros del relé',
  });
  const h2 = await syncPairCapture(sGwNl, sAbr, { now });
  const env = h2.bForMe.find((e) => e.header.id === id);
  assert(env, 'Abraham debe recibir el sobre');
  const { opened, rich } = await openRich({ recipient: abraham, envelope: env, now: now + 1000 });
  await sAbr.acceptReceipt(opened.receipt, { now: now + 1000 });
  await syncPairCapture(sAbr, sGwNl, { now: now + 2000 });
  await syncWithRelay({ store: sGwNl, url: topology.uNL, role: 'gateway', token: LAB_INFRA_TOKEN });
  const back = await syncWithRelay({ store: sGwSe, url: topology.uNL, role: 'gateway', token: LAB_INFRA_TOKEN });
  assert.equal(back.ok, true, back.error);
  await syncPairCapture(sGwSe, sJorge, { now: now + 3000 });
  const receiptVerified = sJorge.summary().receipts.includes(id) && !sJorge.has(id);
  log.add({
    scenario: 'relayFailover', phase: 'RECEIPT_VERIFIED', from: 'jorge@SE', to: 'local', bearer: 'NONE',
    ring: 'RING_0_LOCAL', endpointNetwork: 'NONE', receiptVerified,
    note: 'el acuse también vuelve por el relé NL; no hizo falta el relé SE',
  });
  assert.equal(receiptVerified, true);
  assert.equal(rich.text, text);
  return {
    delivered: true, receiptVerified, deadRelayBypassed: true, okCount: up.okCount,
    endpointNetwork: 'NONE', gateways: 2, relaysReachable: 1,
    note: 'el relé del país emisor estaba caído; otro relé de la federación bastó',
  };
}

async function pushLatencyFlow({ now, log }) {
  const R = await startTopology({ pushOnIngest: true, peerIntervalMs: 60_000 });
  try {
    const [jorge, abraham] = await Promise.all([generateIdentity(), generateIdentity()]);
    const sJorge = createBundleStore({ owner: jorge.publicIdentity.fingerprint });
    const sAbr = createBundleStore({ owner: abraham.publicIdentity.fingerprint });
    const sGwSe = createBundleStore({ owner: 'gateway-se-push' });
    const sGwNl = createBundleStore({ owner: 'gateway-nl-push' });
    const text = 'Jorge (SE) → Abraham (NL) con push-on-ingest: sin esperar los 60 s.';
    const msg = await makeRichMessage({ sender: jorge, recipient: abraham, text, now, imageBytes: 4 * 1024 });
    const id = msg.env.header.id;
    sJorge.put(msg.env, { now, copies: 8 });
    log.add({
      scenario: 'pushLatency', phase: 'SEAL', from: 'jorge@SE', to: 'abraham@NL', bearer: 'NONE',
      ring: 'RING_0_LOCAL', endpointNetwork: 'NONE', encrypted: true,
      imageBytes: msg.image?.bytes.length ?? 0,
      note: 'sobre cifrado; se medirá el push del relé, no un federateOnce manual',
    });
    await syncPairCapture(sJorge, sGwSe, { now });
    log.add({
      scenario: 'pushLatency', phase: 'LOCAL_HANDOFF', from: 'jorge@SE', to: 'gateway-se-push',
      bearer: 'BLE_GATT_SIMULATED', ring: 'RING_1_BLE_MESH', endpointNetwork: 'NONE',
      note: 'BLE/QR simulado; Jorge sin red',
    });

    const t0 = Date.now();
    const up = await syncWithRelay({ store: sGwSe, url: R.uSE, role: 'gateway', token: LAB_INFRA_TOKEN, clientId: 'push-gw-se' });
    assert.equal(up.ok, true, up.error);
    const atNL = await until(() => R.nl.store.has(id), 3000);
    const federationLatencyMs = Date.now() - t0;
    assert.equal(atNL, true, 'el relé NL debe recibir por push');
    assert.ok(federationLatencyMs < 1000, `push SE→NL demasiado lento: ${federationLatencyMs} ms`);
    log.add({
      scenario: 'pushLatency', phase: 'PUSH_FEDERATION', from: 'relay-se', to: 'relay-nl',
      bearer: 'HTTP_LOCALHOST', ring: 'RING_3_BLIND_TRUNK', endpointNetwork: 'NONE',
      gatewayUplink: 'HTTP_LOCALHOST', pushOnIngest: true, manualFederate: false,
      federationLatencyMs, relayHas: R.nl.store.has(id),
      note: 'el relé empuja al ingerir; no se llamó a federateOnce',
    });

    const down = await syncWithRelay({ store: sGwNl, url: R.uNL, role: 'gateway', token: LAB_INFRA_TOKEN, clientId: 'push-gw-nl' });
    assert.equal(down.ok, true, down.error);
    const h2 = await syncPairCapture(sGwNl, sAbr, { now });
    const env = h2.bForMe.find((e) => e.header.id === id);
    assert(env, 'Abraham debe recibir el sobre');
    const { opened, rich } = await openRich({ recipient: abraham, envelope: env, now: now + 1000 });
    const deliveryLatencyMs = Date.now() - t0;
    await sAbr.acceptReceipt(opened.receipt, { now: now + 1000 });
    await syncPairCapture(sAbr, sGwNl, { now: now + 2000 });
    log.add({
      scenario: 'pushLatency', phase: 'PUSH_DELIVERY', from: 'jorge@SE', to: 'abraham@NL',
      bearer: 'HTTP_LOCALHOST', ring: 'RING_3_BLIND_TRUNK', endpointNetwork: 'NONE',
      pushOnIngest: true, manualFederate: false, deliveryLatencyMs,
      note: 'desde que la pasarela SE sube hasta que Abraham abre; incluye push, bajada y cifrado',
    });

    const t1 = Date.now();
    const upReceipt = await syncWithRelay({ store: sGwNl, url: R.uNL, role: 'gateway', token: LAB_INFRA_TOKEN, clientId: 'push-gw-nl' });
    assert.equal(upReceipt.ok, true, upReceipt.error);
    const cleared = await until(() => !R.se.store.has(id), 3000);
    const receiptLatencyMs = Date.now() - t1;
    assert.equal(cleared, true, 'el acuse debe cruzar por push y borrar la copia en SE');
    assert.ok(receiptLatencyMs < 1000, `push de recibo demasiado lento: ${receiptLatencyMs} ms`);

    await syncWithRelay({ store: sGwSe, url: R.uSE, role: 'gateway', token: LAB_INFRA_TOKEN, clientId: 'push-gw-se' });
    await syncPairCapture(sGwSe, sJorge, { now: now + 3000 });
    const receiptVerified = sJorge.summary().receipts.includes(id) && !sJorge.has(id);
    assert.equal(receiptVerified, true);
    log.add({
      scenario: 'pushLatency', phase: 'PUSH_RECEIPT', from: 'relay-nl', to: 'relay-se',
      bearer: 'HTTP_LOCALHOST', ring: 'RING_3_BLIND_TRUNK', endpointNetwork: 'NONE',
      pushOnIngest: true, manualFederate: false, receiptLatencyMs, receiptVerified,
      note: 'el acuse también viaja por push; no se llamó a federateOnce',
    });

    const relaysSawPlaintext = [R.se, R.nl, R.es].some((r) => JSON.stringify(r.store.snapshot()).includes(text));
    assert.equal(relaysSawPlaintext, false);
    assert.equal(rich.text, text);
    return {
      delivered: true, receiptVerified, federationLatencyMs, deliveryLatencyMs, receiptLatencyMs,
      manualFederate: false, pushOnIngest: true, relaysSawPlaintext,
      endpointNetwork: 'NONE', gateways: 2, relays: 3, latencyBasis: 'LOCALHOST_MEASURED',
      note: 'push-on-ingest: sin esperar el intervalo de 60 s',
    };
  } finally {
    await R.close();
  }
}

async function muleFlow({ now, log }) {
  const [jorge, abraham] = await Promise.all([generateIdentity(), generateIdentity()]);
  const sJorge = createBundleStore({ owner: jorge.publicIdentity.fingerprint });
  const sMule = createBundleStore({ owner: 'mula-fisica' });
  const sAbr = createBundleStore({ owner: abraham.publicIdentity.fingerprint });
  const text = 'Jorge (SE) → Abraham (NL) por mula física: sin red en ningún extremo.';
  const msg = await makeRichMessage({ sender: jorge, recipient: abraham, text, now, imageBytes: 6 * 1024 });
  sJorge.put(msg.env, { now, copies: 8 });
  log.add({
    scenario: 'mule', phase: 'SEAL', from: 'jorge@SE', to: 'abraham@NL', bearer: 'NONE', ring: 'RING_0_LOCAL',
    endpointNetwork: 'NONE', encrypted: true, imageBytes: msg.image?.bytes.length ?? 0,
    note: 'sobre cifrado; ni Jorge ni Abraham tienen red',
  });
  await syncPairCapture(sJorge, sMule, { now });
  log.add({
    scenario: 'mule', phase: 'LOCAL_HANDOFF', from: 'jorge@SE', to: 'mula', bearer: 'BLE_GATT_SIMULATED',
    ring: 'RING_1_BLE_MESH', endpointNetwork: 'NONE', gateways: 0, relays: 0,
    note: 'la mula recibe el sobre por BLE/QR simulado',
  });
  log.add({
    scenario: 'mule', phase: 'PHYSICAL_TRAVEL', from: 'mula@SE', to: 'mula@NL', bearer: 'HUMAN_MULE',
    ring: 'RING_0_PROXIMITY', endpointNetwork: 'NONE', gateways: 0, relays: 0, elapsedHours: 6,
    note: 'la persona viaja físicamente; no hay red en ningún punto del trayecto',
  });
  const atNL = now + 6 * 3600_000;
  const h2 = await syncPairCapture(sMule, sAbr, { now: atNL });
  const env = h2.bForMe.find((e) => e.header.id === msg.env.header.id);
  assert(env, 'Abraham debe recibir el sobre de la mula');
  const { opened, rich } = await openRich({ recipient: abraham, envelope: env, now: atNL + 1000 });
  await sAbr.acceptReceipt(opened.receipt, { now: atNL + 1000 });
  log.add({
    scenario: 'mule', phase: 'OPEN', from: 'abraham@NL', to: 'local', bearer: 'NONE', ring: 'RING_0_LOCAL',
    endpointNetwork: 'NONE', encrypted: true, openedText: rich.text, imageBytes: rich.image?.bytes.length ?? 0,
    note: 'Abraham abre el sobre que llegó por la mula',
  });
  await syncPairCapture(sAbr, sMule, { now: atNL + 2000 });
  await syncPairCapture(sMule, sJorge, { now: now + 12 * 3600_000 });
  const receiptVerified = sJorge.summary().receipts.includes(msg.env.header.id) && !sJorge.has(msg.env.header.id);
  log.add({
    scenario: 'mule', phase: 'RECEIPT_VERIFIED', from: 'jorge@SE', to: 'local', bearer: 'HUMAN_MULE',
    ring: 'RING_0_PROXIMITY', endpointNetwork: 'NONE', receiptVerified,
    note: 'el acuse vuelve por la misma mula; la copia en tránsito se borra',
  });
  assert.equal(receiptVerified, true);
  assert.equal(rich.text, text);
  return {
    delivered: true, receiptVerified, openedText: rich.text, imageBytes: rich.image?.bytes.length ?? 0,
    endpointNetwork: 'NONE', gateways: 0, relays: 0, bearer: 'HUMAN_MULE',
    note: 'la mula física es el único transporte; no hay red en ningún extremo',
  };
}

async function noPathFlow({ now, log }) {
  const [jorge, abraham] = await Promise.all([generateIdentity(), generateIdentity()]);
  const sJorge = createBundleStore({ owner: jorge.publicIdentity.fingerprint });
  const sAbr = createBundleStore({ owner: abraham.publicIdentity.fingerprint });
  const text = 'Jorge (SE) → Abraham (NL) sin pasarela ni mula: no debe entregarse.';
  const msg = await makeRichMessage({ sender: jorge, recipient: abraham, text, now, imageBytes: 2 * 1024, ttlS: 60 });
  sJorge.put(msg.env, { now, copies: 8 });
  const queuedBeforeExpiry = sJorge.has(msg.env.header.id);
  log.add({
    scenario: 'noPath', phase: 'QUEUED_NO_PATH', from: 'jorge@SE', to: 'abraham@NL', bearer: 'NONE',
    ring: 'RING_0_LOCAL', endpointNetwork: 'NONE', gateways: 0, relays: 0,
    note: 'sin pasarela ni mula no hay camino físico; el sobre se queda en el móvil de Jorge',
  });
  sJorge.purgeExpired(now + 61_000);
  const expired = !sJorge.has(msg.env.header.id) && sAbr.count() === 0 && sAbr.summary().receipts.length === 0;
  log.add({
    scenario: 'noPath', phase: 'EXPIRED_NOT_DELIVERED', from: 'jorge@SE', to: 'abraham@NL', bearer: 'NONE',
    ring: 'RING_0_LOCAL', endpointNetwork: 'NONE', expired,
    note: 'TTL de 60 s agotado: no se inventa una entrega que no existió',
  });
  assert.equal(queuedBeforeExpiry, true);
  assert.equal(expired, true);
  return {
    delivered: false, queuedBeforeExpiry, expired, endpointNetwork: 'NONE',
    gateways: 0, relays: 0, reason: 'NO_GATEWAY_NO_MULE',
  };
}

const LIMITATIONS = [
  'Geografía simulada en localhost: no hay latencia WAN real ni pérdida de paquetes entre Suecia, Países Bajos y España.',
  'BLE/GATT, QR y Wi-Fi Direct están simulados en la frontera de la API; no se han probado en radios reales.',
  'La llamada solo se valida como señalización SDP compacta dentro de un sobre; una llamada en vivo necesita un camino en tiempo real (WebRTC) y no se prueba aquí.',
  'Sin al menos una pasarela con enlace troncal o una mula física, dos móviles sin cobertura en países distintos no pueden comunicarse; el escenario noPath lo demuestra.',
  'Los relés solo ven cabeceras y ciphertext en esta prueba; no es una auditoría formal de seguridad ni una revisión independiente.',
  'No hay evidencia física SE/NL: physicalValidation=PENDING_REAL_DEVICES hasta ejecutar docs/field/SE_NL_REAL_TEST_KIT.md con dispositivos reales.',
];

export async function runTriCountryLab({ writeEvidence = false, outDir = resolve(ROOT, 'evidence/field') } = {}) {
  const now = Date.now();
  const log = createLog();
  const topology = await startTopology();
  try {
    const gatewayEcho = await gatewayFlow({ topology, now, log, scenario: 'gatewayEcho', immediatePickup: true });
    const delayedPickup = await gatewayFlow({ topology, now, log, scenario: 'delayedPickup', immediatePickup: false });
    const receiptLost = await gatewayFlow({
      topology, now, log, scenario: 'receiptLost', immediatePickup: true, returnReceipt: false,
      text: 'Jorge (SE) → Abraham (NL): el mensaje llega, pero el acuse se pierde.',
    });
    const relayFailover = await relayFailoverFlow({ topology, now, log });
    const pushLatency = await pushLatencyFlow({ now, log });
    const mule = await muleFlow({ now, log });
    const noPath = await noPathFlow({ now, log });
    const evidence = {
      schema: 'senda-tri-country-lab/1',
      generatedAt: new Date().toISOString(),
      status: 'SIMULATED_VALIDATED',
      geographyBasis: 'SIMULATED_GEOGRAPHY_ON_LOCALHOST',
      physicalValidation: 'PENDING_REAL_DEVICES',
      source: { script: 'packages/senda/scripts/tri-country-lab.mjs', ...gitInfo() },
      topology: {
        endpoints: { jorge: 'SE', abraham: 'NL' },
        relays: ['SE', 'NL', 'ES'],
        relayTransport: 'HTTP_LOCALHOST',
        gatewayUplink: 'HTTP_LOCALHOST',
        endpointTransport: 'BLE_GATT_SIMULATED + QR_SIMULATED',
        crypto: 'P-256 ECDH + ECDSA + AES-256-GCM',
        image: 'SYNTHETIC_TEST_BYTES_NOT_A_REAL_PHOTO',
        call: 'SDP_COMPACT_SIGNALING_ONLY_NOT_A_LIVE_CALL',
      },
      results: { gatewayEcho, delayedPickup, receiptLost, relayFailover, pushLatency, mule, noPath },
      hops: log.hops,
      limitations: LIMITATIONS,
    };
    if (writeEvidence) {
      const day = new Date().toISOString().slice(0, 10);
      const dir = join(outDir, day);
      mkdirSync(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const file = join(dir, `tri-country-lab-${stamp}.json`);
      writeFileSync(file, `${JSON.stringify(evidence, null, 2)}\n`);
      writeFileSync(join(outDir, 'latest.json'), `${JSON.stringify({ ...evidence, evidenceFile: relative(ROOT, file) }, null, 2)}\n`);
      return { ...evidence, evidenceFile: relative(ROOT, file) };
    }
    return evidence;
  } finally {
    await topology.close();
  }
}

export function formatSummary(e) {
  const g = e.results.gatewayEcho, d = e.results.delayedPickup, rl = e.results.receiptLost, f = e.results.relayFailover, pl = e.results.pushLatency, m = e.results.mule, n = e.results.noPath;
  return [
    `SENDA · laboratorio tri-país ${e.generatedAt}`,
    `estado: ${e.status} · geografía: ${e.geographyBasis} · campo: ${e.physicalValidation}`,
    `gatewayEcho: entregado=${g.delivered} recibo=${g.receiptVerified} foto=${g.imageBytes}B llamada=${g.callSignalingVerified ? 'señalización OK (no llamada en vivo)' : 'NO'} relésVenTexto=${g.relaysSawPlaintext}`,
    `delayedPickup: entregado=${d.delivered} esperóEnRelé=${d.waitAtRelay} recibo=${d.receiptVerified}`,
    `receiptLost: llegó=${rl.deliveredToRecipient} recibo=${rl.receiptVerified} copiaEnJorge=${rl.senderStillCarrying}`,
    `relayFailover: entregado=${f.delivered} reléSEcaído=${f.deadRelayBypassed} recibo=${f.receiptVerified}`,
    `pushLatency: federación=${pl.federationLatencyMs}ms entrega=${pl.deliveryLatencyMs}ms acuse=${pl.receiptLatencyMs}ms manual=${pl.manualFederate}`,
    `mula: entregado=${m.delivered} recibo=${m.receiptVerified} pasarelas=${m.gateways} relés=${m.relays}`,
    `sinCamino: entregado=${n.delivered} caducó=${n.expired} motivo=${n.reason}`,
    `hops: ${e.hops.length} · limitaciones: ${e.limitations.length}`,
  ].join('\n');
}

const isCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const evidence = await runTriCountryLab({ writeEvidence: true });
  console.log(formatSummary(evidence));
  if (evidence.evidenceFile) console.log(`evidencia: ${evidence.evidenceFile}`);
}
