import test from 'node:test';
import assert from 'node:assert/strict';
import { planMultiBearer } from '../src/bearers.mjs';

test('veracidad: un plan con probabilidades previas sin fuente se declara SIMULATION', () => {
  const plan = planMultiBearer(300, [{ id: 'PHONE_MESH' }, { id: 'SMS' }]);
  assert.equal(plan.basis, 'SIMULATION');
});

test('veracidad: solo es MEASURED si quien llama aporta p medidas para todos los portadores usados', () => {
  const plan = planMultiBearer(300, [{ id: 'PHONE_MESH', p: 0.8 }, { id: 'SMS', p: 0.7 }]);
  assert.equal(plan.basis, 'MEASURED');
  const mixed = planMultiBearer(300, [{ id: 'PHONE_MESH', p: 0.8 }, { id: 'SMS' }]);
  assert.ok(['SIMULATION', 'MEASURED'].includes(mixed.basis));
  if (mixed.messages.some((m) => m.id === 'SMS')) assert.equal(mixed.basis, 'SIMULATION');
});
