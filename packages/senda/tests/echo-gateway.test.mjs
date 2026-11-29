import test from 'node:test';
import assert from 'node:assert/strict';
import { b64, unb64 } from '../src/b64.mjs';
import { generateIdentity, packContact, unpackContact, sealMessage, openMessage } from '../src/envelope.mjs';
import { createBundleStore } from '../src/bundle.mjs';
import { prewrap, prewrapReceipt, verifyEvent } from '../src/nostr-mailbox.mjs';
import { createNostrPool, createNostrTransport } from '../src/nostr-client.mjs';
import {
  ECHO_BEACON_BYTES,
  ECHO_SLOT_MS,
  computeStoreDigest32,
  computeWantTag32,
  matchesWantTag,
  encodeEchoBeacon,
  decodeEchoBeacon,
  encodeEchoBeaconB64,
  filterLawfulOpenWifi,
  evaluateTelemetryRings,
  createEchoController,
} from '../src/echo-gateway.mjs';

const T0 = Date.UTC(2026, 10, 29, 12, 0, 0);

/** Relé Nostr NIP-01 en memoria (WebSocket simulado sin red externa ni dependencias npm). */
function createInMemoryNostrNetwork() {
  const events = new Map(); // id → ev
  const sockets = new Set();

  function matchesFilter(ev, f) {
    if (!f || typeof f !== 'object') return false;
    if (Array.isArray(f.kinds) && !f.kinds.includes(ev.kind)) return false;
    if (typeof f.since === 'number' && ev.created_at < f.since) return false;
    if (Array.isArray(f['#p'])) {
      const pTags = (ev.tags ?? []).filter((t) => t[0] === 'p').map((t) => t[1]);
      if (!pTags.some((p) => f['#p'].includes(p))) return false;
    }
    return true;
  }

  class MockWebSocket {
    constructor(url) {
      this.url = url;
      this.subs = new Map();
      this.open = false;
      queueMicrotask(() => {
        this.open = true;
        sockets.add(this);
        this.onopen?.();
      });
    }
    send(raw) {
      const msg = JSON.parse(raw);
      if (msg[0] === 'REQ') {
        const [, subId, filter] = msg;
        this.subs.set(subId, filter);
        queueMicrotask(() => {
          for (const ev of events.values()) {
            if (matchesFilter(ev, filter)) this.onmessage?.({ data: JSON.stringify(['EVENT', subId, ev]) });
          }
          this.onmessage?.({ data: JSON.stringify(['EOSE', subId]) });
        });
      } else if (msg[0] === 'CLOSE') {
        this.subs.delete(msg[1]);
      } else if (msg[0] === 'EVENT') {
        const ev = msg[1];
        verifyEvent(ev).then((ok) => {
          if (ok && ev.kind === 1059) {
            events.set(ev.id, ev);
            for (const s of sockets) {
              for (const [subId, filter] of s.subs) {
                if (matchesFilter(ev, filter)) s.onmessage?.({ data: JSON.stringify(['EVENT', subId, ev]) });
              }
            }
          }
          this.onmessage?.({ data: JSON.stringify(['OK', ev.id, ok && ev.kind === 1059, ok ? '' : 'invalid']) });
        });
      }
    }
    close() {
      this.open = false;
      sockets.delete(this);
      this.onclose?.();
    }
  }

  return { WebSocketImpl: MockWebSocket, events };
}

/** Bus BroadcastChannel en memoria con topología configurable (permite conectar pares por adyacencia). */
function createScopedBusHub(canReach = () => true) {
  const endpoints = new Set();
  return function ScopedChannel(channelName) {
    const self = {
      channelName,
      peerLabel: null,
      onmessage: null,
      postMessage(data) {
        const cloned = structuredClone(data);
        for (const other of endpoints) {
          if (other === self || other.channelName !== channelName) continue;
          if (!canReach(self.peerLabel, other.peerLabel)) continue;
          queueMicrotask(() => other.onmessage?.({ data: structuredClone(cloned) }));
        }
      },
      close() { endpoints.delete(self); },
    };
    endpoints.add(self);
    return self;
  };
}

const settle = (ms = 35) => new Promise((r) => setTimeout(r, ms));
async function waitUntil(pred, timeoutMs = 3000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await pred()) return true;
    await settle(15);
  }
  return false;
}

test('baliza de eco de 12 B: cabe en scanResponse BLE 4.x (30 B <= 31 B), rota cada 10 min y resume el almacén sin orden', async () => {
  const [ana, bruno] = await Promise.all([generateIdentity(), generateIdentity()]);
  const slot = Math.floor(T0 / ECHO_SLOT_MS);
  const tag = computeWantTag32(bruno.publicIdentity.fingerprint, slot);
  assert.notEqual(tag, 0);
  assert.equal(matchesWantTag(bruno.publicIdentity.fingerprint, tag, T0), true);
  assert.equal(matchesWantTag(bruno.publicIdentity.fingerprint, tag, T0 + 9 * 60_000), true, 'tolera ±10 min de desfase');
  assert.equal(matchesWantTag(bruno.publicIdentity.fingerprint, tag, T0 + 25 * 60_000), false, 'rota y evita rastreo');
  assert.equal(matchesWantTag(ana.publicIdentity.fingerprint, tag, T0), false);

  const d1 = computeStoreDigest32({ ids: ['idA', 'idB'], receipts: ['r1'] });
  const d2 = computeStoreDigest32({ ids: ['idB', 'idA'], receipts: ['r1'] });
  assert.equal(d1, d2, 'independiente del orden');
  assert.notEqual(d1, computeStoreDigest32({ ids: ['idA'], receipts: ['r1'] }));

  const bytes = encodeEchoBeacon({
    flags: { hasUplink: true, openWifiNear: true, carryingSos: true, relayReady: true },
    uplink: 'NOSTR_TRUNK',
    batteryPct: 80,
    wantTag32: tag,
    storeDigest32: d1,
    peerNonce16: 0xbeef,
  });
  assert.equal(bytes.length, ECHO_BEACON_BYTES);
  assert.equal(2 + 16 + bytes.length, 30, '2 B AD header + 16 B UUID SENDA + 12 B datos = 30 B <= 31 B legacy BLE');

  const dec = decodeEchoBeacon(bytes);
  assert.deepEqual(dec.flags, { hasUplink: true, openWifiNear: true, carryingSos: true, relayReady: true });
  assert.equal(dec.uplink, 'NOSTR_TRUNK');
  assert.equal(dec.wantTag32, tag);
  assert.equal(dec.storeDigest32, d1);
  assert.equal(dec.peerNonce16, 0xbeef);
  assert.ok(Math.abs(dec.batteryPctApprox - 80) <= 5);
});

test('perímetro legal y 4 circunferencias: solo Wi-Fi abierto/OWE, jamás redes privadas; bus local rotulado honestamente', () => {
  const filtered = filterLawfulOpenWifi([
    { rssi: -58, open: true, capabilities: '[ESS]' },
    { rssi: -64, open: true, capabilities: '[OWE][ESS]' },
    { rssi: -45, open: false, capabilities: '[WPA2-PSK-CCMP][ESS]' },
    { rssi: -50, open: true, capabilities: '[WPA3-SAE][ESS]' },
    { rssi: -52, capabilities: '[WEP][ESS]' },
  ]);
  assert.equal(filtered.length, 2, 'descarta WPA2/WPA3/WEP aunque vengan mal marcados');

  const rings = evaluateTelemetryRings({
    audioListening: false,
    bleOpen: false,
    bleSupported: false,
    blePeers: [],
    localPeers: [{ nodeId: 'n1', beacon: { flags: { hasUplink: true } } }],
    openWifiAps: filtered,
    online: false,
    pendingEnvelopes: 2,
  });
  assert.equal(rings.length, 4);
  assert.equal(rings[1].telemetryBasis, 'BUS_LOCAL_MISMO_ORIGEN', 'nunca vende BroadcastChannel como radio P2P');
  assert.equal(rings[2].state, 'ACTIVO');
  assert.equal(rings[2].openWifiCount, 2);
  assert.equal(rings[3].state, 'ACTIVO');
  assert.equal(rings[3].bridgedViaPeer, true, 'detecta salida troncal indirecta a través de pasarela cercana');
});

test('cero inanición BLE: barridos sin pares no queman copias y copies=1 llega al destinatario por wantTag32', async () => {
  const [ana, mula, bruno, tercero] = await Promise.all([generateIdentity(), generateIdentity(), generateIdentity(), generateIdentity()]);
  const sAna = createBundleStore({ owner: ana.publicIdentity.fingerprint, initialCopies: 8 });
  const env = await sealMessage({ sender: ana, recipient: bruno.publicIdentity, body: 'Sin quemar copias', priority: 0, ttlS: 3600, now: T0 });
  sAna.put(env, { now: T0 });

  const payloads = [];
  const bleBridge = {
    isSupported: () => true,
    isOpen: () => true,
    setBeacon: () => true,
    send: (b64str) => { payloads.push(b64str); return true; },
  };
  let now = T0;
  const ctrl = createEchoController({
    getIdentity: () => ana,
    getContacts: () => [bruno.publicIdentity],
    getStore: () => sAna,
    bleBridge,
    BroadcastChannelImpl: null,
    clock: () => now,
    setTimer: () => 1,
    clearTimer: () => {},
  });
  ctrl.start();

  // 5 intentos BLE donde no había nadie cerca (`ok: 0`) → las 8 copias siguen intactas.
  for (let i = 0; i < 5; i++) {
    now += 60_000;
    await ctrl.pulse('retry');
    await ctrl.onBleEvent({ event: 'sent', ok: 0, total: 0 });
  }
  assert.equal(sAna.copiesOf(env.header.id), 8, 'ningún intento fallido quemó copias');
  ctrl.stop();

  // Una mula con 1 última copia (`copies: 1, hops: 2`) NO la gasta en un desconocido, pero SÍ la entrega a Bruno por wantTag32.
  const sMula = createBundleStore({ owner: mula.publicIdentity.fingerprint });
  sMula.put(env, { copies: 1, hops: 2, now: T0 });
  const slot = Math.floor(T0 / ECHO_SLOT_MS);
  const terceroTag = computeWantTag32(tercero.publicIdentity.fingerprint, slot);
  const brunoTag = computeWantTag32(bruno.publicIdentity.fingerprint, slot);

  const toStranger = sMula.reserveFor({ owner: null, ids: [], receipts: [] }, {
    now: T0,
    recipientMatch: (to) => matchesWantTag(to, terceroTag, T0),
  });
  assert.equal(toStranger.envelopes.length, 0, 'copies=1 no se regala a un tercero cualquiera');
  toStranger.rollback();

  const toBruno = sMula.reserveFor({ owner: null, ids: [], receipts: [] }, {
    now: T0,
    recipientMatch: (to) => matchesWantTag(to, brunoTag, T0),
  });
  assert.equal(toBruno.envelopes.length, 1, 'copies=1 SÍ se entrega al destinatario identificado por su baliza efímera');
  toBruno.commit();
});

test('malla pura sin Internet en ningún nodo: Ana → Mula1 → Mula2 → Bruno y recibo de vuelta purga mulas y marca ✓✓', async () => {
  const [ana, m1, m2, bruno] = await Promise.all([generateIdentity(), generateIdentity(), generateIdentity(), generateIdentity()]);
  // Intercambio real de códigos de usuario SENDA:... entre Ana y Bruno.
  const cardAna = await unpackContact(unb64(b64(packContact(ana.publicIdentity, 'Ana'))));
  const cardBruno = await unpackContact(unb64(b64(packContact(bruno.publicIdentity, 'Bruno'))));

  // Topología lineal estricta: Ana <-> M1 <-> M2 <-> Bruno (Ana y Bruno a 3 saltos, sin contacto directo ni Internet).
  const adj = new Set(['Ana:M1', 'M1:Ana', 'M1:M2', 'M2:M1', 'M2:Bruno', 'Bruno:M2']);
  const HubChannel = createScopedBusHub((a, b) => adj.has(`${a}:${b}`));

  function makeOfflineNode(label, id, contacts) {
    const store = createBundleStore({ owner: id.publicIdentity.fingerprint, initialCopies: 8 });
    const inbox = [];
    function TaggedChannel(name) { const ch = HubChannel(name); ch.peerLabel = label; return ch; }
    const echo = createEchoController({
      getIdentity: () => id,
      getContacts: () => contacts,
      getStore: () => store,
      BroadcastChannelImpl: TaggedChannel,
      isOnline: () => false,
      cooldownMs: 500,
      heartbeatMs: 60_000,
      onEnvelope: async (env, via) => {
        if (env.header.to !== id.publicIdentity.fingerprint) return;
        const m = await openMessage({ recipient: id, envelope: env, now: Date.now() });
        inbox.push({ body: m.body, via, id: env.header.id });
        const sender = contacts.find((c) => c.signPub.x === m.from.x && c.signPub.y === m.from.y);
        const wrap = sender ? await prewrapReceipt({ identity: id, contact: sender, receipt: m.receipt, nowMs: Date.now() }) : null;
        await store.acceptReceipt({ ...m.receipt, wrap, own: true }, { now: Date.now() });
        echo.pulse('receipt');
      },
    });
    echo.start();
    return { label, id, store, inbox, echo };
  }

  const N = [
    makeOfflineNode('Ana', ana, [cardBruno]),
    makeOfflineNode('M1', m1, []),
    makeOfflineNode('M2', m2, []),
    makeOfflineNode('Bruno', bruno, [cardAna]),
  ];
  try {
    await settle(40);
    const now = Date.now();
    const env = await sealMessage({ sender: ana, recipient: cardBruno, body: 'Llegamos al collado sin cobertura', priority: 0, ttlS: 3600, now });
    const wrap = await prewrap({ identity: ana, contact: cardBruno, envelope: env, nowMs: now });
    N[0].store.put(env, { now, copies: 8, wrap });
    await N[0].echo.pulse('send');

    assert.ok(await waitUntil(() => N[3].inbox.length === 1), 'Bruno recibe el mensaje tras 3 saltos sin Internet');
    assert.equal(N[3].inbox[0].body, 'Llegamos al collado sin cobertura');

    // El recibo se abre camino de vuelta Bruno -> M2 -> M1 -> Ana y borra las copias en tránsito.
    assert.ok(await waitUntil(() => N[0].store.summary().receipts.includes(env.header.id)), 'Ana recibe ✓✓ entregado sin Internet');
    assert.equal(N[0].store.has(env.header.id), false, 'Ana purga su copia pendiente');
    assert.equal(N[1].store.has(env.header.id), false, 'Mula 1 purga su copia en tránsito');
    assert.equal(N[2].store.has(env.header.id), false, 'Mula 2 purga su copia en tránsito');
  } finally {
    for (const n of N) n.echo.stop();
  }
});

test('extremo a extremo con 0 % de red en Ana y Bruno a través de pasarelas desconocidas y troncal cegada Nostr (ida + recibo ✓✓)', async () => {
  const nostrNet = createInMemoryNostrNetwork();
  const [ana, gw1, gw2, bruno] = await Promise.all([generateIdentity(), generateIdentity(), generateIdentity(), generateIdentity()]);
  const cardAna = await unpackContact(unb64(b64(packContact(ana.publicIdentity, 'Ana'))));
  const cardBruno = await unpackContact(unb64(b64(packContact(bruno.publicIdentity, 'Bruno'))));

  // Valle A: Ana (SIN RED) <-> Pasarela desconocida GW1 (CON NOSTR, 0 contactos).
  // Valle B (a 500 km): Pasarela desconocida GW2 (CON NOSTR, 0 contactos) <-> Bruno (SIN RED).
  // ¡No existe ningún enlace local entre Valle A y Valle B! Solo el relé Nostr cegado entre GW1 y GW2.
  const adj = new Set(['Ana:GW1', 'GW1:Ana', 'GW2:Bruno', 'Bruno:GW2']);
  const HubChannel = createScopedBusHub((a, b) => adj.has(`${a}:${b}`));

  async function makeNode(label, id, contacts, online) {
    const store = createBundleStore({ owner: id.publicIdentity.fingerprint, initialCopies: 8 });
    const inbox = [];
    let pool = null, tr = null;
    if (online) {
      pool = createNostrPool({
        relays: ['ws://127.0.0.1:7777/nostr'],
        WebSocketImpl: nostrNet.WebSocketImpl,
        onEvent: (ev, url) => tr?.handle(ev, url),
      });
      tr = createNostrTransport({
        pool,
        identity: id,
        contacts: () => contacts,
        store,
        onEnvelope: async () => {},
      });
      await tr.refresh();
      await waitUntil(() => pool.status().some((s) => s.open));
    }
    const nostrFacade = online ? {
      active: () => true,
      status: () => pool.status(),
      flush: () => tr.flush(),
      pullForPeers: (pubs) => tr.pullForPeers(pubs, { timeoutMs: 250 }),
    } : null;

    function TaggedChannel(name) { const ch = HubChannel(name); ch.peerLabel = label; return ch; }
    const echo = createEchoController({
      getIdentity: () => id,
      getContacts: () => contacts,
      getStore: () => store,
      getNostr: () => nostrFacade,
      isOnline: () => online,
      BroadcastChannelImpl: TaggedChannel,
      cooldownMs: 300,
      heartbeatMs: 60_000,
      onEnvelope: async (env, via) => {
        if (env.header.to !== id.publicIdentity.fingerprint) return;
        if (inbox.some((m) => m.id === env.header.id)) return;
        const m = await openMessage({ recipient: id, envelope: env, now: Date.now() });
        inbox.push({ id: env.header.id, body: m.body, via });
        const sender = contacts.find((c) => c.signPub.x === m.from.x && c.signPub.y === m.from.y);
        const rWrap = sender ? await prewrapReceipt({ identity: id, contact: sender, receipt: m.receipt, nowMs: Date.now() }) : null;
        await store.acceptReceipt({ ...m.receipt, wrap: rWrap, own: true }, { now: Date.now() });
        await echo.pulse('offline-receipt');
      },
    });
    echo.start();
    return { label, id, store, inbox, echo, pool };
  }

  const Ana = await makeNode('Ana', ana, [cardBruno], false);
  const GW1 = await makeNode('GW1', gw1, [], true);
  const GW2 = await makeNode('GW2', gw2, [], true);
  const Bruno = await makeNode('Bruno', bruno, [cardAna], false);

  try {
    await settle(50);
    const now = Date.now();
    const secretText = 'Estamos a salvo en la ermita alta, sin cobertura móvil';
    const env = await sealMessage({ sender: ana, recipient: cardBruno, body: secretText, priority: 0, ttlS: 86400, now });
    const wrap = await prewrap({ identity: ana, contact: cardBruno, envelope: env, nowMs: now });
    Ana.store.put(env, { now, copies: 8, wrap });

    // 1) Ana emite eco local -> GW1 sube sobre ciego a Nostr.
    await Ana.echo.pulse('ana-send');
    assert.ok(await waitUntil(() => nostrNet.events.size >= 1), 'GW1 publica el sobre kind:1059 en la troncal Nostr sin conocer a nadie');

    // Comprobación de ceguera total en el relé Nostr: ni texto, ni huellas, ni id del sobre.
    const relayDump = JSON.stringify([...nostrNet.events.values()]);
    for (const secret of ['ermita', ana.publicIdentity.fingerprint, bruno.publicIdentity.fingerprint, env.header.id]) {
      assert.equal(relayDump.includes(secret), false, `el relé Nostr jamás ve ${secret}`);
    }

    // 2) A 500 km, Bruno (sin red) anuncia sus etiquetas cegadas + señuelos -> GW2 descarga el drop de Nostr y se lo pasa a Bruno.
    await settle(350);
    await Bruno.echo.pulse('bruno-poll');
    assert.ok(await waitUntil(() => Bruno.inbox.length === 1), 'Bruno (0 % Internet) recibe y descifra el mensaje a través de GW2');
    assert.equal(Bruno.inbox[0].body, secretText);

    // 3) Bruno generó `prewrapReceipt` sin red -> GW2 lo publica a Nostr -> Ana consulta a través de GW1 y recibe `✓✓ entregado` sin red.
    assert.ok(await waitUntil(() => nostrNet.events.size >= 2), 'GW2 publica el recibo cegado kind:1059 de Bruno en Nostr');
    await settle(350);
    await Ana.echo.pulse('ana-poll-receipt');
    assert.ok(await waitUntil(() => Ana.store.summary().receipts.includes(env.header.id)), 'Ana (0 % Internet) verifica criptográficamente ✓✓ entregado');
    assert.equal(Ana.store.has(env.header.id), false, 'Ana borra el sobre pendiente tras verificar el acuse');
  } finally {
    for (const n of [Ana, GW1, GW2, Bruno]) {
      n.echo.stop();
      n.pool?.close();
    }
  }
});
