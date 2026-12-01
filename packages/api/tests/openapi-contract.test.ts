/** Auditoría P2-1: el contrato OpenAPI de MessageEnvelope coincide con MessageEnvelopeSchema (zod). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MessageEnvelopeSchema, MessageType, Priority, VerificationState } from '@civic-relay/schemas';

const yaml = readFileSync(new URL('../docs/openapi.yaml', import.meta.url), 'utf8');
const block = yaml.slice(yaml.indexOf('    MessageEnvelope:'), yaml.indexOf('    CADTicket:'));
const enumOf = (field: string) => (new RegExp(`\\n        ${field}: \\{[^}]*enum: \\[([^\\]]+)\\]`).exec(block)?.[1] ?? '').split(',').map((x) => x.trim()).sort();

test('OpenAPI MessageEnvelope ≡ MessageEnvelopeSchema', () => {
  const zodKeys = Object.keys(MessageEnvelopeSchema.shape).sort();
  const required = (/required: \[([^\]]+)\]/.exec(block)?.[1] ?? '').split(',').map((x) => x.trim()).sort();
  assert.deepEqual(required, zodKeys, 'mismos campos obligatorios');
  assert.match(block, /additionalProperties: false/);
  assert.deepEqual(enumOf('priority'), Object.values(Priority).sort());
  assert.deepEqual(enumOf('payloadType'), Object.values(MessageType).sort());
  assert.deepEqual(enumOf('verificationState'), Object.values(VerificationState).sort());
  assert.doesNotMatch(yaml, /4\.2 min/, 'sin cifras inventadas en el contrato');
});
