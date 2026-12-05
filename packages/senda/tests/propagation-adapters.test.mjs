import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';

import { createInformationObject } from '../src/information-object.mjs';
import { createPropagationAdapterRegistry } from '../src/propagation-runtime.mjs';
import { buildCapAlert, buildCapXml, parseCapXml, capToInformationObject } from '../src/cap-message.mjs';
import {
  createCapAdapter,
  createMqttAdapter,
  createTransportGateway,
  createWebhookAdapter,
} from '../src/propagation-adapters.mjs';

const NOW = 1_764_750_000_000;

function objectFor(over = {}) {
  return createInformationObject({
    semanticType: 'FLOOD_WARNING',
    source: { id: 'hydro-sensor-4', kind: 'SENSOR' },
    destination: { id: 'civil-protection' },
    createdAtMs: NOW,
    expiresAtMs: NOW + 3_600_000,
    priority: 'URGENT',
    classification: 'PUBLIC',
    payload: {
      type: 'json',
      value: {
        headline: 'Riada en el barranco',
        severity: 'Severe',
        certainty: 'Likely',
        geography: { lat: 39.47, lon: -0.376 },
      },
    },
    routing: { targetProtocol: 'HTTP' },
    ...over,
  });
}

function linkWith(conditions) {
  return {
    id: 'l1', fromNodeId: 'a', toNodeId: 'b', protocol: 'HTTP', transportType: 'WEBHOOK',
    direction: 'UNIDIRECTIONAL', latencyMs: 5, energyJ: 0, costEUR: 0, conditions,
  };
}

test('webhook: POST real por loopback, firma HMAC y recibo', async () => {
  const received = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      received.push({ headers: req.headers, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
      res.writeHead(200, { 'content-type': 'application/json' });
      const envelope = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      res.end(JSON.stringify({
        ok: true,
        delivered: true,
        identity: { verified: true, method: 'HMAC_SHA256', subject: 'gateway-1', credential: 'sig:test' },
        receipt: {
          schema: 'senda.delivery-receipt/v2',
          receiptId: 'wh-1',
          objectId: envelope.object.id,
          endpoint: { id: 'gateway-1', kind: 'WEBHOOK' },
          status: 'DELIVERED',
          deliveredAtMs: NOW,
          transfer: { ok: true, verified: true },
        },
      }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const adapter = createWebhookAdapter({ secret: 'shared-secret', verifyIdentity: async (claim) => claim.method === 'HMAC_SHA256' && claim.credential === 'sig:test' });
    const link = linkWith({ webhookUrl: `http://127.0.0.1:${port}/hook` });
    const result = await adapter.execute({ link, object: objectFor(), representation: null, now: NOW });
    assert.equal(result.ok, true);
    assert.equal(result.delivered, true);
    assert.equal(result.receiptId, 'wh-1');
    assert.equal(result.networkScope, 'LOOPBACK_NETWORK');
    assert.equal(result.peerIdentityVerified, true);
    assert.match(received[0].headers['x-senda-signature'], /^sha256=[a-f0-9]{64}$/);
    assert.equal(received[0].body.schema, 'senda.webhook-envelope/v1');
    assert.ok(result.bytesSent > 0);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('webhook: contenido privado sin cifrar se rechaza antes de la red', async () => {
  const adapter = createWebhookAdapter();
  const result = await adapter.execute({
    link: linkWith({ webhookUrl: 'http://127.0.0.1:9/hook' }),
    object: objectFor({ classification: 'RESTRICTED' }),
    representation: null,
    now: NOW,
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, 'PLAINTEXT_NOT_ALLOWED');
});

test('webhook: timeout real no se convierte en entrega', async () => {
  const server = http.createServer(() => { /* nunca responde */ });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const adapter = createWebhookAdapter({ timeoutMs: 50, retries: 0 });
    const result = await adapter.execute({ link: linkWith({ webhookUrl: `http://127.0.0.1:${port}/hook` }), object: objectFor(), representation: null, now: NOW });
    assert.equal(result.ok, false);
    assert.equal(result.error, 'TIMEOUT');
    assert.equal(result.delivered, false);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('CAP: construye XML 1.2, lo envía por HTTP y lo vuelve a interpretar', async () => {
  const object = objectFor();
  const alert = buildCapAlert(object);
  assert.equal(alert.identifier, object.id);
  assert.equal(alert.certainty, 'Likely');
  assert.equal(alert.urgency, 'Expected');
  const xml = buildCapXml(alert);
  assert.match(xml, /urn:oasis:names:tc:emergency:cap:1\.2/);
  const parsed = parseCapXml(xml);
  assert.equal(parsed.identifier, object.id);
  assert.equal(parsed.event, 'FLOOD_WARNING');
  const back = capToInformationObject(parsed);
  assert.equal(back.semanticType, 'FLOOD_WARNING');
  assert.equal(back.priority, 'URGENT');

  const bodies = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const xml = Buffer.concat(chunks).toString('utf8');
      bodies.push({ type: req.headers['content-type'], xml });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        ok: true,
        delivered: true,
        receipt: {
          schema: 'senda.delivery-receipt/v2',
          receiptId: 'cap-ack-1',
          objectId: object.id,
          endpoint: { id: 'cap-aggregator', kind: 'CAP' },
          status: 'DELIVERED',
          deliveredAtMs: NOW,
          transfer: { ok: true, verified: true },
        },
      }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const adapter = createCapAdapter();
    const result = await adapter.execute({ link: linkWith({ capUrl: `http://127.0.0.1:${port}/cap` }), object, now: NOW });
    assert.equal(result.ok, true);
    assert.equal(result.delivered, true);
    assert.equal(result.executionScope, 'CAP_MESSAGE');
    assert.equal(bodies[0].type, 'application/cap+xml');
    assert.match(bodies[0].xml, /<identifier>/);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('CAP: un 200 sin recibo es aceptado, no entregado', async () => {
  const server = http.createServer((req, res) => { req.resume(); res.writeHead(200); res.end(); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const adapter = createCapAdapter();
    const result = await adapter.execute({ link: linkWith({ capUrl: `http://127.0.0.1:${port}/cap` }), object: objectFor(), now: NOW });
    assert.equal(result.ok, true);
    assert.equal(result.delivered, false);
    assert.equal(result.status, 'ACCEPTED');
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});

// ---------------------------------------------------------------------------
// Broker MQTT local mínimo para pruebas reproducibles (TCP loopback real).
// ---------------------------------------------------------------------------

function encodeRemaining(n) {
  const out = [];
  let v = n;
  do { let b = v % 128; v = Math.floor(v / 128); if (v > 0) b |= 0x80; out.push(b); } while (v > 0);
  return Buffer.from(out);
}
function mqttString(s) { const b = Buffer.from(s, 'utf8'); const l = Buffer.alloc(2); l.writeUInt16BE(b.length); return Buffer.concat([l, b]); }
function mqttPacket(type, flags, body) { return Buffer.concat([Buffer.from([((type << 4) | flags) & 0xff]), encodeRemaining(body.length), body]); }
function parseFrames(buf) {
  const frames = []; let off = 0;
  while (off + 2 <= buf.length) {
    const header = buf[off]; let mul = 1; let value = 0; let i = off + 1; let more = true; let bytes = 0;
    while (more) { if (i >= buf.length) return { frames, rest: buf.slice(off) }; const b = buf[i++]; value += (b & 0x7f) * mul; mul *= 128; more = (b & 0x80) !== 0; bytes++; if (bytes > 4) throw new Error('bad'); }
    const end = i + value; if (end > buf.length) return { frames, rest: buf.slice(off) };
    frames.push({ type: header >> 4, flags: header & 15, body: buf.slice(i, end) }); off = end;
  }
  return { frames, rest: buf.slice(off) };
}

async function startMqttBroker({ respondToIn = false } = {}) {
  const subscribers = new Map(); // topic -> Set(socket)
  const sockets = new Set();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    let buf = Buffer.alloc(0);
    const deliver = (topic, payload) => {
      for (const client of subscribers.get(topic) ?? []) {
        if (!client.destroyed) client.write(mqttPacket(3, 0, Buffer.concat([mqttString(topic), payload])));
      }
    };
    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      const parsed = parseFrames(buf);
      buf = parsed.rest;
      for (const f of parsed.frames) {
        if (f.type === 1) {
          socket.write(mqttPacket(2, 0, Buffer.from([0x00, 0x00])));
        } else if (f.type === 8) {
          const pid = f.body.readUInt16BE(0);
          let off = 2;
          const topicLen = f.body.readUInt16BE(off); off += 2;
          const topic = f.body.slice(off, off + topicLen).toString('utf8'); off += topicLen;
          if (!subscribers.has(topic)) subscribers.set(topic, new Set());
          subscribers.get(topic).add(socket);
          socket.write(mqttPacket(9, 0, Buffer.concat([Buffer.from([pid >> 8, pid & 0xff, 0x01])])));
        } else if (f.type === 3) {
          const qos = (f.flags >> 1) & 3;
          const topicLen = f.body.readUInt16BE(0);
          const topic = f.body.slice(2, 2 + topicLen).toString('utf8');
          let off = 2 + topicLen;
          let pid = null;
          if (qos > 0) { pid = f.body.readUInt16BE(off); off += 2; }
          const payload = f.body.slice(off);
          if (qos === 1 && pid !== null) socket.write(mqttPacket(4, 0, Buffer.from([pid >> 8, pid & 0xff])));
          deliver(topic, payload);
          if (respondToIn && topic.endsWith('/in')) {
            const ackTopic = topic.replace(/\/in$/, '/ack');
            let parsedPayload = {};
            try { parsedPayload = JSON.parse(payload.toString('utf8')); } catch { /* raw */ }
            deliver(ackTopic, Buffer.from(JSON.stringify({
              ok: true,
              delivered: true,
              identity: { verified: true, method: 'ED25519_ATST', subject: 'gateway-1', attestation: 'atst:test' },
              receipt: {
                schema: 'senda.delivery-receipt/v2',
                receiptId: 'gateway-ack-1',
                objectId: parsedPayload?.object?.id ?? null,
                endpoint: { id: 'gateway-1', kind: 'MQTT' },
                status: 'DELIVERED',
                deliveredAtMs: parsedPayload?.sentAtMs ?? Date.now(),
                transfer: { ok: true, verified: true },
              },
            })));
          }
        } else if (f.type === 12) {
          socket.write(mqttPacket(13, 0, Buffer.alloc(0)));
        } else if (f.type === 14) {
          socket.end();
        }
      }
    });
    socket.on('close', () => { sockets.delete(socket); for (const set of subscribers.values()) set.delete(socket); });
    socket.on('error', () => { /* cliente de prueba */ });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: server.address().port,
    close: async () => { for (const s of sockets) s.destroy(); await new Promise((resolve) => server.close(resolve)); },
  };
}

test('MQTT: probe CONNECT/CONNACK real y publicación con acuse del gateway', async () => {
  const broker = await startMqttBroker({ respondToIn: true });
  try {
    const adapter = createMqttAdapter({ timeoutMs: 2000, verifyIdentity: async (claim) => claim.method === 'ED25519_ATST' && claim.attestation === 'atst:test' });
    const link = linkWith({ mqtt: { host: '127.0.0.1', port: broker.port, topic: 'senda/incident/in', ackTopic: 'senda/incident/ack', qos: 1, clientId: 'client-1' } });
    const probe = await adapter.probe({ link, now: NOW });
    assert.equal(probe.ok, true);
    assert.equal(probe.status, 'PROBED');
    assert.equal(probe.peerIdentityVerified, false);
    assert.equal(probe.networkScope, 'LOOPBACK_NETWORK');

    const object = objectFor();
    const result = await adapter.execute({ link, object, representation: null, now: NOW });
    assert.equal(result.ok, true);
    assert.equal(result.delivered, true);
    assert.equal(result.receiptId, 'gateway-ack-1');
    assert.equal(result.peerIdentityVerified, true);
    assert.equal(result.executionScope, 'MQTT_BROKER');
    assert.ok(result.pubackPacketId !== null);
  } finally {
    await broker.close();
  }
});

test('MQTT: sin acuse del extremo solo hay aceptación del broker, nunca entrega', async () => {
  const broker = await startMqttBroker();
  try {
    const adapter = createMqttAdapter({ timeoutMs: 2000 });
    const link = linkWith({ mqtt: { host: '127.0.0.1', port: broker.port, topic: 'senda/incident/in', qos: 1, clientId: 'client-2' } });
    const result = await adapter.execute({ link, object: objectFor(), representation: null, now: NOW });
    assert.equal(result.ok, true);
    assert.equal(result.delivered, false);
    assert.equal(result.status, 'ACCEPTED');
    assert.equal(result.brokerAcknowledged, true);
  } finally {
    await broker.close();
  }
});

test('MQTT: broker caído falla la sonda sin inventar conectividad', async () => {
  const broker = await startMqttBroker();
  const port = broker.port;
  await broker.close();
  const adapter = createMqttAdapter({ timeoutMs: 500 });
  const link = linkWith({ mqtt: { host: '127.0.0.1', port, topic: 'senda/incident/in', qos: 1, clientId: 'client-3' } });
  const probe = await adapter.probe({ link, now: NOW });
  assert.equal(probe.ok, false);
  assert.equal(probe.linkConnected, false);
});

test('gateway: selecciona el adaptador real y ejecuta send/receive', async () => {
  const adapter = createWebhookAdapter({
    fetchImpl: async (url, init) => {
      const envelope = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          ok: true,
          delivered: true,
          receipt: {
            schema: 'senda.delivery-receipt/v2',
            receiptId: 'gw-1',
            objectId: envelope.object.id,
            endpoint: { id: 'gateway-test', kind: 'WEBHOOK' },
            status: 'DELIVERED',
            deliveredAtMs: NOW,
            transfer: { ok: true, verified: true },
          },
        }),
      };
    },
  });
  const registry = createPropagationAdapterRegistry([adapter]);
  const gateway = createTransportGateway({
    id: 'gw-test',
    adapters: registry,
    inbound: { normalize: async (payload) => ({ ok: true, object: objectFor({ payload: { type: 'json', value: { summary: payload.summary } } }) }) },
  });
  const sent = await gateway.send({ link: linkWith({ webhookUrl: 'http://127.0.0.1:1/hook' }), object: objectFor(), now: NOW });
  assert.equal(sent.delivered, true);
  const received = await gateway.receive({ summary: 'recibido' });
  assert.equal(received.ok, true);
  assert.equal(received.object.semanticType, 'FLOOD_WARNING');
});
