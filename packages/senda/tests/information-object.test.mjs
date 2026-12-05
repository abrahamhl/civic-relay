import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  createInformationObject,
  informationIdentity,
  informationObjectSummary,
  transformInformationObject,
  withRepresentation,
} from '../src/information-object.mjs';

const NOW = 1_764_750_000_000;
const base = {
  semanticType: 'EMERGENCY_STATUS',
  source: { id: 'phone-A', kind: 'SENDA_NATIVE' },
  destination: { id: 'field-node' },
  createdAtMs: NOW,
  expiresAtMs: NOW + 3_600_000,
  priority: 'URGENT',
  classification: 'RESTRICTED',
  payload: { type: 'json', value: { status: 'TRAPPED', persons: 3 } },
  routing: { targetProtocol: 'LORA', maxHops: 6 },
};

test('information-object: identidad semántica determinista y estable', () => {
  const a = createInformationObject(base);
  const b = createInformationObject({ ...base, payload: { type: 'json', value: { persons: 3, status: 'TRAPPED' } } });
  const c = createInformationObject({ ...base, payload: { type: 'json', value: { status: 'SAFE' } } });
  assert.equal(a.id, informationIdentity(base));
  assert.equal(a.id, b.id, 'el orden de claves no cambia la identidad');
  assert.notEqual(a.id, c.id);
  assert.equal(Object.isFrozen(a), true);
});

test('information-object: no acepta una identidad inventada', () => {
  assert.throws(() => createInformationObject({ ...base, id: 'f'.repeat(64) }), /id no coincide/);
  const good = createInformationObject(base);
  assert.doesNotThrow(() => createInformationObject({ ...base, id: good.id }));
});

test('information-object: la representación de transporte no cambia la identidad', () => {
  const a = createInformationObject(base);
  const b = withRepresentation(a, { protocol: 'HTTP', mediaType: 'application/json', body: '{"x":1}' });
  assert.equal(b.id, a.id);
  assert.equal(b.representation.protocol, 'HTTP');
  assert.equal(b.representation.semanticComplete, true);
});

test('information-object: transformaciones sin pérdida y con pérdida declarada', () => {
  const a = withRepresentation(createInformationObject(base), { protocol: 'HTTP', mediaType: 'application/json', body: '{}' });
  const b = transformInformationObject(a, {
    id: 'http-to-mqtt', fromProtocol: 'HTTP', toProtocol: 'MQTT', lossless: true,
    fieldsPreserved: ['id', 'payload', 'classification'], atMs: NOW + 1, adapterId: 'broker',
    representation: { protocol: 'MQTT', mediaType: 'application/json', body: '{}' },
  });
  assert.equal(b.id, a.id);
  assert.equal(b.transformHistory.length, 1);
  assert.equal(b.transformHistory[0].lossless, true);
  assert.equal(b.representation.semanticComplete, true);

  assert.throws(() => transformInformationObject(b, {
    id: 'mqtt-to-lora', fromProtocol: 'MQTT', toProtocol: 'LORA', lossless: false,
    atMs: NOW + 2,
  }), /LOSSY_WITHOUT_DECLARED_LOSS/);

  const c = transformInformationObject(b, {
    id: 'mqtt-to-lora', fromProtocol: 'MQTT', toProtocol: 'LORA', lossless: false,
    fieldsPreserved: ['id', 'payload'], fieldsLost: ['attachments', 'exactTimestamp'],
    atMs: NOW + 2, adapterId: 'lora-gw',
    representation: { protocol: 'LORA', mediaType: 'application/json', body: '{}' },
  });
  assert.equal(c.id, a.id);
  assert.equal(c.transformHistory.length, 2);
  assert.equal(c.representation.semanticComplete, false);
  assert.deepEqual(c.transformHistory[1].fieldsLost, ['attachments', 'exactTimestamp']);
});

test('information-object: resumen para operador', () => {
  const a = withRepresentation(createInformationObject(base), { protocol: 'HTTP', mediaType: 'application/json' });
  const b = transformInformationObject(a, {
    id: 'h2m', fromProtocol: 'HTTP', toProtocol: 'MQTT', lossless: false,
    fieldsPreserved: ['id'], fieldsLost: ['attachments'], atMs: NOW + 1,
  });
  const s = informationObjectSummary(b);
  assert.equal(s.id, a.id);
  assert.equal(s.semanticComplete, false);
  assert.deepEqual(s.fieldsLost, ['attachments']);
  assert.equal(s.transforms, 1);
});
