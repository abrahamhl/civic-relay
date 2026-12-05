// @ts-check
/**
 * SENDA · Adaptadores de interoperabilidad reales (UF-03).
 *
 * Un adaptador está implementado cuando ejecuta su operación anunciada, no cuando se registra:
 *   - HTTP/JSON y webhook: POST real con timeout, reintento y backpressure.
 *   - MQTT: cliente MQTT 3.1.1 mínimo sobre TCP contra un broker real (CONNECT/CONNACK,
 *     SUBSCRIBE/SUBACK, PUBLISH/PUBACK). No confunde PUBACK del broker con entrega al endpoint;
 *     solo un mensaje de acuse recibido del broker puede declarar `delivered`.
 *   - CAP 1.2: construye y envía XML CAP; la respuesta solo cuenta si trae recibo.
 *   - Gateway: interfaz independiente del transporte que selecciona adaptadores.
 *
 * Ámbito declarado en cada evidencia: IN_PROCESS · LOOPBACK_NETWORK · EXTERNAL_NETWORK.
 * Nunca se declara identidad de par sin una atestación explícita del extremo.
 */

import { canonicalJson } from './event-fabric.mjs';
import { informationObjectSummary } from './information-object.mjs';
import { buildCapAlert, buildCapXml } from './cap-message.mjs';
import { ADAPTER_NETWORK_SCOPE, networkScopeForUrl } from './propagation-runtime.mjs';
import { receiptFromRemote } from './delivery-receipt.mjs';
import { resolveIdentity } from './identity-claim.mjs';

export const ADAPTER_SCHEMA = 'senda.propagation-adapter/v1';

const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const enc = new TextEncoder();
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0']);

function scopeForHost(host) {
  if (!isStr(host)) return ADAPTER_NETWORK_SCOPE.IN_PROCESS;
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  return LOOPBACK_HOSTS.has(h) || h.endsWith('.localhost')
    ? ADAPTER_NETWORK_SCOPE.LOOPBACK_NETWORK
    : ADAPTER_NETWORK_SCOPE.EXTERNAL_NETWORK;
}

async function fetchWithTimeout(fetchImpl, url, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { ...init, signal: controller.signal });
    const text = await response.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = null; }
    return { response, body, text };
  } finally {
    clearTimeout(timer);
  }
}

function createBackpressure(limit) {
  let inFlight = 0;
  return {
    tryEnter() { if (inFlight >= limit) return false; inFlight++; return true; },
    leave() { inFlight = Math.max(0, inFlight - 1); },
    get current() { return inFlight; },
  };
}

/**
 * Traduce un cuerpo remoto a un recibo canónico. Un cuerpo crudo con `delivered:true` pero sin
 * recibo válido se RECHAZA. La identidad del endpoint solo se eleva con un verificador configurado.
 */
async function resolveRemoteDelivery({
  body, object, link, adapterId, transportType, executionScope, networkScope, url, now, bytesSent, verifyIdentity = null,
}) {
  const identity = await resolveIdentity(body, { verifier: verifyIdentity, context: { link, object, transportType } });
  const remote = receiptFromRemote(body, {
    objectId: object.id,
    adapterId,
    transportType,
    executionScope,
    networkScope,
    endpointFallback: { id: link?.toNodeId, kind: 'REMOTE_ENDPOINT', address: url },
    now,
    bytesSent,
  });
  const claimedDelivery = body?.delivered === true;
  if (claimedDelivery && !remote.ok) return { rejected: true, reason: remote.reason, identity, receipt: null };
  if (!remote.ok) return { rejected: false, accepted: true, reason: remote.reason, identity, receipt: null };
  return { rejected: false, accepted: false, reason: null, identity, receipt: remote.receipt };
}

function deliveryResultFields(delivery, base = {}) {
  if (delivery.rejected) {
    return {
      ...base,
      ok: false, status: 'REJECTED', delivered: false,
      error: `RECEIPT_INVALID:${delivery.reason}`,
      transferVerified: false, peerIdentityVerified: false,
      identityStatus: delivery.identity.status, identity: delivery.identity,
      receipt: null, receiptId: null,
    };
  }
  if (delivery.accepted) {
    return {
      ...base,
      ok: true, status: 'ACCEPTED', delivered: false,
      transferVerified: false, peerIdentityVerified: false,
      identityStatus: delivery.identity.status, identity: delivery.identity,
      receipt: null, receiptId: null, receiptError: delivery.reason,
    };
  }
  const receipt = delivery.receipt;
  return {
    ...base,
    ok: true, status: receipt.status, delivered: receipt.delivered,
    transferVerified: receipt.transfer.verified,
    peerIdentityVerified: delivery.identity.status === 'IDENTITY_VERIFIED',
    identityStatus: delivery.identity.status, identity: delivery.identity,
    receiptId: receipt.receiptId, receipt,
  };
}

/**
 * Webhook genérico: POST JSON a una URL configurada, con firma HMAC opcional.
 * @param {{id?:string, fetchImpl?:Function, timeoutMs?:number, retries?:number,
 *          backpressureLimit?:number, secret?:string, headers?:Record<string,string>, verifyIdentity?:Function|null}} [options]
 */
export function createWebhookAdapter({
  id = 'webhook', fetchImpl = globalThis.fetch, timeoutMs = 5000, retries = 1,
  backpressureLimit = 8, secret = null, headers = {}, verifyIdentity = null,
} = /** @type {any} */ ({})) {
  if (typeof fetchImpl !== 'function') throw new Error('createWebhookAdapter: fetchImpl requerido');
  const gate = createBackpressure(backpressureLimit);
  const cryptoMod = () => /** @type {any} */ (globalThis.process)?.getBuiltinModule?.('node:crypto');

  const signatureFor = (bodyText) => {
    if (!isStr(secret)) return null;
    const crypto = cryptoMod();
    if (!crypto?.createHmac) throw new Error('NODE_CRYPTO_UNAVAILABLE');
    return `sha256=${crypto.createHmac('sha256', secret).update(bodyText).digest('hex')}`;
  };

  const execute = async ({ link, object, representation, now }) => {
    const url = link.conditions?.webhookUrl ?? link.conditions?.url;
    const networkScope = networkScopeForUrl(url);
    if (!isStr(url) || !/^https?:\/\//i.test(url)) {
      return { ok: false, status: 'FAILED', delivered: false, error: 'MISSING_WEBHOOK_URL', linkConnected: false, networkScope, executionScope: 'WEBHOOK' };
    }
    if (object.classification !== 'PUBLIC' && representation?.encrypted !== true) {
      return { ok: false, status: 'FAILED', delivered: false, error: 'PLAINTEXT_NOT_ALLOWED', linkConnected: false, networkScope, executionScope: 'WEBHOOK' };
    }
    if (!gate.tryEnter()) {
      return { ok: false, status: 'BACKPRESSURE', delivered: false, error: 'BACKPRESSURE_LIMIT', linkConnected: false, networkScope, executionScope: 'WEBHOOK' };
    }
    const t0 = Date.now();
    const bodyText = canonicalJson({
      schema: 'senda.webhook-envelope/v1',
      sentAtMs: now,
      object: informationObjectSummary(object),
      representation,
      payload: object.payload,
    });
    const extraHeaders = { 'content-type': 'application/json', ...headers };
    const signature = signatureFor(bodyText);
    if (signature) extraHeaders['x-senda-signature'] = signature;
    try {
      for (let attempt = 0; attempt <= retries; attempt++) {
        try {
          const { response, body } = await fetchWithTimeout(fetchImpl, url, { method: 'POST', headers: extraHeaders, body: bodyText }, timeoutMs);
          if (!response.ok) {
            if (response.status >= 500 && attempt < retries) continue;
            return { ok: false, status: 'FAILED', delivered: false, error: `HTTP_${response.status}`, linkConnected: false, latencyMs: Date.now() - t0, networkScope, executionScope: 'WEBHOOK' };
          }
          if (!isObj(body) || body.ok !== true) {
            return { ok: false, status: 'FAILED', delivered: false, error: 'BAD_RESPONSE', linkConnected: false, latencyMs: Date.now() - t0, networkScope, executionScope: 'WEBHOOK' };
          }
          const delivery = await resolveRemoteDelivery({
            body, object, link, adapterId: id, transportType: 'WEBHOOK',
            executionScope: 'WEBHOOK', networkScope, url, now, bytesSent: enc.encode(bodyText).length, verifyIdentity,
          });
          return deliveryResultFields(delivery, {
            linkConnected: true,
            latencyMs: Date.now() - t0,
            bytesSent: enc.encode(bodyText).length,
            remoteReceipt: body,
            networkScope, executionScope: 'WEBHOOK',
          });
        } catch (error) {
          if (attempt < retries) continue;
          return { ok: false, status: 'FAILED', delivered: false, error: error?.name === 'AbortError' ? 'TIMEOUT' : String(error?.message ?? error), linkConnected: false, latencyMs: Date.now() - t0, networkScope, executionScope: 'WEBHOOK' };
        }
      }
      return { ok: false, status: 'FAILED', delivered: false, error: 'UNREACHABLE', linkConnected: false, networkScope, executionScope: 'WEBHOOK' };
    } finally {
      gate.leave();
    }
  };

  /** @param {{link?:any, now?:number}} [args] */
  const probe = async ({ link, now: at = Date.now() } = {}) => {
    const url = link?.conditions?.webhookUrl ?? link?.conditions?.probeUrl ?? link?.conditions?.url;
    const networkScope = networkScopeForUrl(url);
    if (!isStr(url) || !/^https?:\/\//i.test(url)) {
      return { ok: false, status: 'FAILED', error: 'MISSING_WEBHOOK_URL', linkConnected: false, peerIdentityVerified: false, at, method: 'WEBHOOK_PROBE', networkScope, executionScope: 'WEBHOOK' };
    }
    const t0 = Date.now();
    try {
      const { response, body } = await fetchWithTimeout(fetchImpl, url, { method: 'GET', headers: { accept: 'application/json', ...headers } }, timeoutMs);
      const identity = await resolveIdentity(body, { verifier: verifyIdentity, context: { link, transportType: 'WEBHOOK' } });
      return {
        ok: response.status < 500, status: response.status < 500 ? 'PROBED' : 'FAILED',
        peerIdentityVerified: identity.status === 'IDENTITY_VERIFIED', identityStatus: identity.status, identity,
        linkConnected: response.status < 500, latencyMs: Date.now() - t0, at,
        method: 'WEBHOOK_PROBE', networkScope, executionScope: 'WEBHOOK', httpStatus: response.status,
      };
    } catch (error) {
      return { ok: false, status: 'FAILED', error: error?.name === 'AbortError' ? 'TIMEOUT' : String(error?.message ?? error), linkConnected: false, peerIdentityVerified: false, latencyMs: Date.now() - t0, at, method: 'WEBHOOK_PROBE', networkScope, executionScope: 'WEBHOOK' };
    }
  };

  return Object.freeze({
    id, protocol: '*', transportType: 'WEBHOOK', direction: 'OUT',
    executionScope: 'WEBHOOK', networkScope: ADAPTER_NETWORK_SCOPE.LOOPBACK_NETWORK,
    capabilities: Object.freeze(['WEBHOOK_POST', 'HMAC_SIGNATURE', 'RETRY', 'BACKPRESSURE', 'ACTIVE_HTTP_PROBE']),
    description: 'Webhook JSON con firma HMAC opcional', execute, probe,
  });
}

/**
 * CAP 1.2 sobre HTTP. Envía XML CAP real; solo cuenta entrega si la respuesta trae recibo.
 * @param {{id?:string, fetchImpl?:Function, timeoutMs?:number, backpressureLimit?:number, verifyIdentity?:Function|null}} [options]
 */
export function createCapAdapter({ id = 'cap', fetchImpl = globalThis.fetch, timeoutMs = 5000, backpressureLimit = 4, verifyIdentity = null } = /** @type {any} */ ({})) {
  if (typeof fetchImpl !== 'function') throw new Error('createCapAdapter: fetchImpl requerido');
  const gate = createBackpressure(backpressureLimit);

  const execute = async ({ link, object, now }) => {
    const url = link.conditions?.capUrl ?? link.conditions?.url;
    const networkScope = networkScopeForUrl(url);
    if (!isStr(url) || !/^https?:\/\//i.test(url)) {
      return { ok: false, status: 'FAILED', delivered: false, error: 'MISSING_CAP_URL', linkConnected: false, networkScope, executionScope: 'CAP_MESSAGE' };
    }
    let xml;
    try {
      xml = buildCapXml(buildCapAlert(object, link.conditions?.cap ?? {}));
    } catch (error) {
      return { ok: false, status: 'FAILED', delivered: false, error: `CAP_BUILD_FAILED: ${error?.message ?? error}`, linkConnected: false, networkScope, executionScope: 'CAP_MESSAGE' };
    }
    if (!gate.tryEnter()) {
      return { ok: false, status: 'BACKPRESSURE', delivered: false, error: 'BACKPRESSURE_LIMIT', linkConnected: false, networkScope, executionScope: 'CAP_MESSAGE' };
    }
    const t0 = Date.now();
    try {
      const { response, body, text } = await fetchWithTimeout(fetchImpl, url, {
        method: 'POST', headers: { 'content-type': 'application/cap+xml' }, body: xml,
      }, timeoutMs);
      if (!response.ok) {
        return { ok: false, status: 'FAILED', delivered: false, error: `HTTP_${response.status}`, linkConnected: false, latencyMs: Date.now() - t0, networkScope, executionScope: 'CAP_MESSAGE' };
      }
      const parsed = isObj(body) ? body : null;
      const delivery = parsed
        ? await resolveRemoteDelivery({
          body: parsed, object, link, adapterId: id, transportType: 'CAP_HTTP',
          executionScope: 'CAP_MESSAGE', networkScope, url, now: Date.now(),
          bytesSent: enc.encode(xml).length, verifyIdentity,
        })
        : { rejected: false, accepted: true, reason: 'RECEIPT_REQUIRED', identity: await resolveIdentity(null), receipt: null };
      return deliveryResultFields(delivery, {
        linkConnected: true, latencyMs: Date.now() - t0, bytesSent: enc.encode(xml).length,
        remoteReceipt: parsed ?? { httpStatus: response.status, length: text.length },
        networkScope, executionScope: 'CAP_MESSAGE', cap: { identifier: object.id, xmlBytes: enc.encode(xml).length },
      });
    } catch (error) {
      return { ok: false, status: 'FAILED', delivered: false, error: error?.name === 'AbortError' ? 'TIMEOUT' : String(error?.message ?? error), linkConnected: false, latencyMs: Date.now() - t0, networkScope, executionScope: 'CAP_MESSAGE' };
    } finally {
      gate.leave();
    }
  };

  /** @param {{link?:any, now?:number}} [args] */
  const probe = async ({ link, now: at = Date.now() } = {}) => {
    const url = link?.conditions?.capProbeUrl ?? link?.conditions?.capUrl ?? link?.conditions?.url;
    const networkScope = networkScopeForUrl(url);
    if (!isStr(url) || !/^https?:\/\//i.test(url)) {
      return { ok: false, status: 'FAILED', error: 'MISSING_CAP_URL', linkConnected: false, peerIdentityVerified: false, at, method: 'CAP_PROBE', networkScope, executionScope: 'CAP_MESSAGE' };
    }
    const t0 = Date.now();
    try {
      const { response, body } = await fetchWithTimeout(fetchImpl, url, { method: 'GET', headers: { accept: 'application/cap+xml, application/json' } }, timeoutMs);
      const identity = await resolveIdentity(body, { verifier: verifyIdentity, context: { link, transportType: 'CAP_HTTP' } });
      return {
        ok: response.status < 500, status: response.status < 500 ? 'PROBED' : 'FAILED',
        peerIdentityVerified: identity.status === 'IDENTITY_VERIFIED', identityStatus: identity.status, identity,
        linkConnected: response.status < 500, latencyMs: Date.now() - t0, at,
        method: 'CAP_PROBE', networkScope, executionScope: 'CAP_MESSAGE', httpStatus: response.status,
      };
    } catch (error) {
      return { ok: false, status: 'FAILED', error: error?.name === 'AbortError' ? 'TIMEOUT' : String(error?.message ?? error), linkConnected: false, peerIdentityVerified: false, latencyMs: Date.now() - t0, at, method: 'CAP_PROBE', networkScope, executionScope: 'CAP_MESSAGE' };
    }
  };

  return Object.freeze({
    id, protocol: '*', transportType: 'CAP_HTTP', direction: 'OUT',
    executionScope: 'CAP_MESSAGE', networkScope: ADAPTER_NETWORK_SCOPE.LOOPBACK_NETWORK,
    capabilities: Object.freeze(['CAP_1_2_XML', 'HTTP_POST', 'ACTIVE_HTTP_PROBE', 'BACKPRESSURE']),
    description: 'CAP 1.2 sobre HTTP', execute, probe,
  });
}

// ---------------------------------------------------------------------------
// MQTT 3.1.1 mínimo sobre TCP (sin dependencias). Solo ejecuta operaciones reales.
// ---------------------------------------------------------------------------

function u16(n) { const b = Buffer.alloc(2); b.writeUInt16BE(n & 0xffff); return b; }
function mqttStr(s) { const b = Buffer.from(String(s), 'utf8'); return Buffer.concat([u16(b.length), b]); }
function remainingLength(n) {
  const out = [];
  let v = n;
  do { let b = v % 128; v = Math.floor(v / 128); if (v > 0) b |= 0x80; out.push(b); } while (v > 0);
  return Buffer.from(out);
}
function packet(type, flags, body) {
  return Buffer.concat([Buffer.from([((type << 4) | flags) & 0xff]), remainingLength(body.length), body]);
}
function connectPacket({ clientId, username, password, keepalive = 60, clean = true }) {
  let flags = clean ? 0x02 : 0x00;
  if (isStr(username)) flags |= 0x80;
  if (isStr(password)) flags |= 0x40;
  const parts = [mqttStr('MQTT'), Buffer.from([4, flags]), u16(keepalive), mqttStr(clientId)];
  if (isStr(username)) parts.push(mqttStr(username));
  if (isStr(password)) parts.push(mqttStr(password));
  return packet(1, 0, Buffer.concat(parts));
}
function subscribePacket(packetId, topic, qos = 1) {
  return packet(8, 0x02, Buffer.concat([u16(packetId), mqttStr(topic), Buffer.from([qos & 3])]));
}
function publishPacket({ topic, payload, qos = 1, retain = false, packetId = 2 }) {
  const parts = [mqttStr(topic)];
  if (qos > 0) parts.push(u16(packetId));
  parts.push(Buffer.from(payload));
  return packet(3, (qos << 1) | (retain ? 1 : 0), Buffer.concat(parts.map((p) => Buffer.from(p))));
}
function parseFrames(buffer) {
  const frames = [];
  let off = 0;
  while (off + 2 <= buffer.length) {
    const header = buffer[off];
    let mul = 1;
    let value = 0;
    let i = off + 1;
    let bytes = 0;
    let more = true;
    while (more) {
      if (i >= buffer.length) return { frames, rest: buffer.slice(off) };
      const b = buffer[i++];
      value += (b & 0x7f) * mul;
      mul *= 128;
      bytes++;
      more = (b & 0x80) !== 0;
      if (bytes > 4) throw new Error('MALFORMED_REMAINING_LENGTH');
    }
    const end = i + value;
    if (end > buffer.length) return { frames, rest: buffer.slice(off) };
    frames.push({ type: header >> 4, flags: header & 0x0f, body: buffer.slice(i, end) });
    off = end;
  }
  return { frames, rest: buffer.slice(off) };
}
function parsePublish(body) {
  const topicLen = body.readUInt16BE(0);
  const topic = body.slice(2, 2 + topicLen).toString('utf8');
  let offset = 2 + topicLen;
  let packetId = null;
  let qos = 0;
  // El QoS no viene en el cuerpo; quien llama lo pasa por la cabecera. Devuelve el resto como payload.
  return {
    topic,
    packetId,
    payload: body.slice(offset),
  };
}
function parsePublishWithQos(body, qos) {
  const topicLen = body.readUInt16BE(0);
  const topic = body.slice(2, 2 + topicLen).toString('utf8');
  let offset = 2 + topicLen;
  let packetId = null;
  if (qos > 0) { packetId = body.readUInt16BE(offset); offset += 2; }
  return { topic, packetId, payload: body.slice(offset) };
}

function mqttTargetFromLink(link, defaults = {}) {
  const c = link?.conditions?.mqtt ?? {};
  if (isStr(c.host)) {
    return { host: c.host, port: Number(c.port ?? 1883), topic: c.topic, ackTopic: c.ackTopic ?? null, qos: c.qos ?? 1, retain: c.retain === true, username: c.username ?? null, password: c.password ?? null, clientId: c.clientId ?? `senda-${Math.random().toString(16).slice(2, 10)}`, ...defaults };
  }
  const raw = link?.conditions?.mqttUrl ?? link?.conditions?.url;
  if (isStr(raw) && /^mqtts?:\/\//i.test(raw)) {
    const u = new URL(raw);
    return {
      host: u.hostname, port: Number(u.port || (u.protocol === 'mqtts:' ? 8883 : 1883)),
      topic: decodeURIComponent(u.pathname.replace(/^\//, '')) || defaults.topic,
      ackTopic: c.ackTopic ?? null, qos: c.qos ?? 1, retain: c.retain === true,
      username: u.username ? decodeURIComponent(u.username) : null,
      password: u.password ? decodeURIComponent(u.password) : null,
      clientId: c.clientId ?? `senda-${Math.random().toString(16).slice(2, 10)}`,
      ...defaults,
    };
  }
  return null;
}

async function mqttOperation({ host, port, clientId, username, password, topic = null, payload = null, qos = 1, retain = false, subscribeTopic = null, ackTopic = null, timeoutMs = 5000, keepalive = 60 }) {
  const net = /** @type {any} */ (globalThis.process)?.getBuiltinModule?.('node:net');
  if (!net?.connect) throw new Error('NODE_NET_UNAVAILABLE');
  return await new Promise((resolve) => {
    const socket = net.connect({ host, port });
    socket.setNoDelay(true);
    let buffer = Buffer.alloc(0);
    let settled = false;
    let stage = 'CONNACK';
    let connack = null;
    let pubackPacketId = null;
    const started = Date.now();
    let timer = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { socket.write(packet(14, 0, Buffer.alloc(0))); } catch { /* disconnect best-effort */ }
      try { socket.end(); } catch { /* noop */ }
      resolve({ ...result, latencyMs: Date.now() - started, networkScope: scopeForHost(host) });
    };
    const fail = (error) => finish({ ok: false, status: 'FAILED', error, linkConnected: false, peerIdentityVerified: false });
    timer = setTimeout(() => {
      if (stage === 'ACK') finish({ ok: true, status: 'ACCEPTED', delivered: false, error: 'ACK_TIMEOUT', connack, pubackPacketId, linkConnected: true, peerIdentityVerified: false });
      else fail(`TIMEOUT_${stage}`);
    }, timeoutMs);

    socket.on('connect', () => {
      socket.write(connectPacket({ clientId, username, password, keepalive }));
    });
    socket.on('error', (error) => fail(String(error?.message ?? error)));
    socket.on('close', () => { if (!settled) fail(stage === 'CONNACK' ? 'CONNECTION_CLOSED_BEFORE_CONNACK' : 'CONNECTION_CLOSED'); });
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      let parsed;
      try { parsed = parseFrames(buffer); } catch (error) { return fail(String(error?.message ?? error)); }
      buffer = parsed.rest;
      for (const frame of parsed.frames) {
        if (settled) return;
        if (frame.type === 2) {
          connack = { returnCode: frame.body[1], sessionPresent: Boolean(frame.body[0] & 0x01) };
          if (connack.returnCode !== 0) return fail(`CONNACK_${connack.returnCode}`);
          if (!topic) return finish({ ok: true, status: 'PROBED', connack, linkConnected: true, peerIdentityVerified: false });
          const sub = subscribeTopic ?? ackTopic ?? topic;
          socket.write(subscribePacket(1, sub, Math.min(1, qos)));
          stage = 'SUBACK';
        } else if (frame.type === 9) {
          socket.write(publishPacket({ topic, payload, qos, retain, packetId: 2 }));
          stage = qos > 0 ? 'PUBACK' : (ackTopic ? 'ACK' : 'DONE');
          if (qos === 0 && !ackTopic) finish({ ok: true, status: 'ACCEPTED', delivered: false, connack, linkConnected: true, peerIdentityVerified: false });
        } else if (frame.type === 4) {
          pubackPacketId = frame.body.readUInt16BE(0);
          if (!ackTopic) finish({ ok: true, status: 'ACCEPTED', delivered: false, connack, pubackPacketId, linkConnected: true, peerIdentityVerified: false, brokerAcknowledged: true });
          else stage = 'ACK';
        } else if (frame.type === 3) {
          const qosIn = (frame.flags >> 1) & 3;
          const message = parsePublishWithQos(frame.body, qosIn);
          if (ackTopic && message.topic === ackTopic) {
            let ack = null;
            try { ack = JSON.parse(message.payload.toString('utf8')); } catch { ack = { raw: message.payload.toString('utf8') }; }
            const delivered = ack?.delivered === true;
            finish({
              ok: true, status: delivered ? 'DELIVERED' : 'ACCEPTED', delivered,
              connack, pubackPacketId,
              receiptId: isStr(ack?.receiptId) ? ack.receiptId : null,
              remoteReceipt: ack,
              linkConnected: true, receivedTopic: message.topic,
            });
          }
        }
      }
    });
  });
}

/**
 * Adaptador MQTT real contra un broker. `probe` verifica CONNECT/CONNACK; `execute` publica y
 * solo declara entrega si recibe un acuse JSON en `ackTopic` (del broker/extremo), no con el
 * PUBACK del broker.
 * @param {{id?:string, timeoutMs?:number, backpressureLimit?:number, verifyIdentity?:Function|null}} [options]
 */
export function createMqttAdapter({ id = 'mqtt', timeoutMs = 5000, backpressureLimit = 4, verifyIdentity = null } = /** @type {any} */ ({})) {
  const gate = createBackpressure(backpressureLimit);
  const targetFor = (link) => mqttTargetFromLink(link);

  const execute = async ({ link, object, representation, now }) => {
    const target = targetFor(link);
    if (!target?.topic) {
      return { ok: false, status: 'FAILED', delivered: false, error: 'MISSING_MQTT_ENDPOINT', linkConnected: false, networkScope: ADAPTER_NETWORK_SCOPE.IN_PROCESS, executionScope: 'MQTT_BROKER' };
    }
    if (object.classification !== 'PUBLIC' && representation?.encrypted !== true) {
      return { ok: false, status: 'FAILED', delivered: false, error: 'PLAINTEXT_NOT_ALLOWED', linkConnected: false, networkScope: scopeForHost(target.host), executionScope: 'MQTT_BROKER' };
    }
    if (!gate.tryEnter()) {
      return { ok: false, status: 'BACKPRESSURE', delivered: false, error: 'BACKPRESSURE_LIMIT', linkConnected: false, networkScope: scopeForHost(target.host), executionScope: 'MQTT_BROKER' };
    }
    try {
      const payload = canonicalJson({
        schema: 'senda.mqtt-envelope/v1',
        sentAtMs: now,
        object: informationObjectSummary(object),
        representation,
        payload: object.payload,
      });
      const result = await mqttOperation({ ...target, payload, timeoutMs });
      const networkScope = scopeForHost(target.host);
      const bytesSent = Buffer.byteLength(payload, 'utf8');
      const url = `mqtt://${target.host}:${target.port}/${target.topic}`;
      if (result.delivered === true) {
        const delivery = await resolveRemoteDelivery({
          body: result.remoteReceipt ?? {}, object, link, adapterId: id, transportType: 'MQTT',
          executionScope: 'MQTT_BROKER', networkScope, url, now, bytesSent, verifyIdentity,
        });
        return deliveryResultFields(delivery, {
          ...result, executionScope: 'MQTT_BROKER', networkScope, bytesSent, brokerAcknowledged: result.brokerAcknowledged === true,
        });
      }
      return {
        ...result,
        executionScope: 'MQTT_BROKER',
        networkScope,
        bytesSent,
        identityStatus: 'IDENTITY_UNKNOWN',
        receipt: null,
      };
    } finally {
      gate.leave();
    }
  };

  /** @param {{link?:any, now?:number}} [args] */
  const probe = async ({ link, now: at = Date.now() } = {}) => {
    const target = targetFor(link);
    if (!target?.host) {
      return { ok: false, status: 'FAILED', error: 'MISSING_MQTT_ENDPOINT', linkConnected: false, peerIdentityVerified: false, at, method: 'MQTT_CONNECT_PROBE', networkScope: ADAPTER_NETWORK_SCOPE.IN_PROCESS, executionScope: 'MQTT_BROKER' };
    }
    const result = await mqttOperation({ ...target, topic: null, timeoutMs });
    return {
      ...result,
      at, method: 'MQTT_CONNECT_PROBE', executionScope: 'MQTT_BROKER',
      networkScope: scopeForHost(target.host),
      // El CONNACK prueba un broker, no la identidad del extremo final.
      peerIdentityVerified: false,
      identityStatus: 'IDENTITY_UNKNOWN',
      receipt: null,
    };
  };

  return Object.freeze({
    id, protocol: '*', transportType: 'MQTT', direction: 'OUT',
    executionScope: 'MQTT_BROKER', networkScope: ADAPTER_NETWORK_SCOPE.LOOPBACK_NETWORK,
    capabilities: Object.freeze(['MQTT_3_1_1', 'PUBLISH_QOS0_QOS1', 'SUBSCRIBE_ACK', 'TCP_PROBE', 'BACKPRESSURE']),
    description: 'MQTT 3.1.1 sobre TCP', execute, probe,
  });
}

/**
 * Gateway independiente del transporte: selecciona un adaptador registrado y ejecuta la
 * operación. El `inbound` opcional normaliza mensajes entrantes a InformationObject.
 * @param {{id:string, adapters:any, inbound?:any}} params
 */
export function createTransportGateway({ id, adapters, inbound = null }) {
  if (!isStr(id)) throw new Error('createTransportGateway: id requerido');
  if (!adapters || typeof adapters.find !== 'function') throw new Error('createTransportGateway: adapters requerido');
  async function send({ link, object, representation = null, now = Date.now(), options = {} }) {
    const adapter = adapters.find({ protocol: link.protocol, transportType: link.transportType, direction: 'OUT' })
      ?? adapters.find({ protocol: link.protocol, direction: 'OUT' });
    if (!adapter) return { ok: false, status: 'FAILED', error: 'NO_ADAPTER', protocol: link.protocol, transportType: link.transportType };
    return await adapter.execute({ link, object, representation: representation ?? object.representation, now, options });
  }
  async function receive(payload, context = {}) {
    if (!inbound?.normalize) return { ok: false, error: 'NO_INBOUND_NORMALIZER' };
    return await inbound.normalize(payload, context);
  }
  return Object.freeze({
    schema: ADAPTER_SCHEMA,
    id,
    send,
    receive,
    describe: () => adapters.describe(),
    capabilities: Object.freeze(['SEND', ...(inbound?.normalize ? ['RECEIVE'] : [])]),
  });
}
