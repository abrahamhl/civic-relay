// Broker MQTT 3.1.1 mínimo para el laboratorio local (TCP loopback, sin dependencias).
// No es un broker de producción: implementa CONNECT/CONNACK, SUBSCRIBE/SUBACK, PUBLISH/PUBACK,
// PINGREQ/PINGRESP y DISCONNECT, suficiente para probar el adaptador contra una red real de
// loopback. Se etiqueta siempre como LOOPBACK_NETWORK.
import net from 'node:net';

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
    while (more) {
      if (i >= buf.length) return { frames, rest: buf.slice(off) };
      const b = buf[i++]; value += (b & 0x7f) * mul; mul *= 128; more = (b & 0x80) !== 0; bytes++;
      if (bytes > 4) throw new Error('MALFORMED_REMAINING_LENGTH');
    }
    const end = i + value; if (end > buf.length) return { frames, rest: buf.slice(off) };
    frames.push({ type: header >> 4, flags: header & 15, body: buf.slice(i, end) }); off = end;
  }
  return { frames, rest: buf.slice(off) };
}

export async function startMqttBroker({ host = '127.0.0.1', port = 0, respondToIn = false } = {}) {
  const subscribers = new Map();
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
          const topic = f.body.slice(off, off + topicLen).toString('utf8');
          if (!subscribers.has(topic)) subscribers.set(topic, new Set());
          subscribers.get(topic).add(socket);
          socket.write(mqttPacket(9, 0, Buffer.from([pid >> 8, pid & 0xff, 0x01])));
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
              objectId: parsedPayload?.object?.id ?? null,
              delivered: true,
              receiptId: 'gateway-ack-1',
              identity: { verified: true, method: 'ED25519_ATST', subject: 'gateway-1' },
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
    socket.on('error', () => { /* cliente de laboratorio */ });
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
  return {
    host,
    port: server.address().port,
    close: async () => { for (const s of sockets) s.destroy(); await new Promise((resolve) => server.close(resolve)); },
  };
}
