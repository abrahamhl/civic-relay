import { test } from 'node:test';
import assert from 'node:assert';
import { MeshtasticWebBluetoothTransport } from '@civic-relay/transports';
import { Dispatcher, Router, MessageStore } from '@civic-relay/core';

test('Meshtastic Integration: fail-closed when disconnected and GATT write when connected (Manus P2-1)', async () => {
  const transport = new MeshtasticWebBluetoothTransport();

  assert.strictEqual(transport.isSupported(), false, 'Node.js without WebBluetooth reports unsupported');
  assert.strictEqual(await transport.isAvailable(), false, 'Disconnected transport is unavailable');

  const message = {
    id: '123',
    senderId: 'alice',
    recipientId: 'bob',
    payloadType: 'SAFE',
    payload: { latitude: 0, longitude: 0 },
    priority: 'LOW',
    timestamp: 1700000000000,
    ttl: 3600,
    deliveryHistory: [],
  };

  // Disconnected send MUST fail closed (never fake acceptance into a non-existent buffer)
  const disconnectedRes = await transport.send(message);
  assert.strictEqual(disconnectedRes.accepted, false);
  assert.strictEqual(disconnectedRes.error, 'NOT_CONNECTED_TO_MESHTASTIC_GATT');

  // Even when WebBluetooth API exists in browser, isAvailable() MUST remain false until GATT connects
  const written = [];
  let gattConnected = false;
  const mockBt = {
    async requestDevice() {
      return {
        name: 'Meshtastic-EU868',
        gatt: {
          get connected() { return gattConnected; },
          async connect() {
            gattConnected = true;
            return {
              async getPrimaryService() {
                return {
                  async getCharacteristic() {
                    return { async writeValue(bytes) { written.push(bytes); } };
                  },
                };
              },
            };
          },
          disconnect() { gattConnected = false; },
        },
      };
    },
  };

  const btTransport = new MeshtasticWebBluetoothTransport({ bluetoothApi: mockBt, declaredConnectedReliability: 0.75 });
  assert.strictEqual(btTransport.isSupported(), true);
  assert.strictEqual(await btTransport.isAvailable(), false, 'API support alone is NOT availability');
  assert.strictEqual((await btTransport.getCapabilities()).estimatedReliability, 0);

  assert.strictEqual(await btTransport.connect(), true);
  assert.strictEqual(await btTransport.isAvailable(), true);

  const okRes = await btTransport.send(message);
  assert.strictEqual(okRes.accepted, true);
  assert.strictEqual(written.length, 1);

  // Oversized payload (> 237 B) rejected even when connected
  const hugeRes = await btTransport.send({ ...message, payload: { note: 'x'.repeat(260) } });
  assert.strictEqual(hugeRes.accepted, false);

  await btTransport.disconnect();
  assert.strictEqual(await btTransport.isAvailable(), false);
});
