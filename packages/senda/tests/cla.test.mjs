import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTransportAdapter, createAdapterRegistry, probeAvailability, selectAdapters,
  deriveBearerState, createReferenceAdapters, REFERENCE_CAPABILITIES, ClaContractError,
  BEARER_STATES,
} from '../src/cla.mjs';

const NOW = 1_700_000_000_000;
const caps = (over = {}) => ({
  maxPayloadBytes: 1024, mtuBytes: 512, rateBps: 1000, latencyMs: 100,
  energy: 1, supported: true, availability: 'UNVERIFIED', epistemicClass: 'UNVERIFIED',
  ...over,
});
const adapter = (id, over = {}, probes = {}) => createTransportAdapter({
  id, capabilities: caps(over.capabilities), probe: probes.probe, send: probes.send,
});
const okProbe = (epistemicClass = 'VERIFIED_LIVE', extra = {}) => async () => ({
  available: true, epistemicClass, observedAt: NOW, peerVerified: true, linkConnected: true, ...extra,
});

test('el contrato rechaza capacidades imposibles o ambiguas', () => {
  assert.throws(() => createTransportAdapter({ id: 'x', capabilities: caps({ mtuBytes: 2048 }) }), (e) => e instanceof ClaContractError && e.code === 'BAD_MTU');
  assert.throws(() => createTransportAdapter({ id: 'x', capabilities: caps({ maxPayloadBytes: 0 }) }), /BAD_MAX_PAYLOAD/);
  assert.throws(() => createTransportAdapter({ id: 'x', capabilities: caps({ availability: 'MAYBE' }) }), /BAD_AVAILABILITY/);
  assert.throws(() => createTransportAdapter({ id: 'x', capabilities: caps({ epistemicClass: 'REAL' }) }), /BAD_EPISTEMIC/);
  assert.throws(() => createTransportAdapter({ id: '', capabilities: caps() }), /BAD_ID/);
});

test('sin sonda ni envío, el adaptador falla cerrado (no inventa disponibilidad ni entrega)', async () => {
  const a = adapter('acoustic');
  const p = await a.probe();
  assert.equal(p.available, false);
  assert.equal(p.reason, 'NO_PROBE_IMPLEMENTED');
  const s = await a.send({ bytes: 10 });
  assert.equal(s.ok, false);
  assert.equal(s.reason, 'NOT_IMPLEMENTED');
  assert.equal(s.acceptedByDriver, false);
});

test('una sonda que lanza se convierte en no disponible, no en éxito', async () => {
  const a = adapter('ble', {}, { probe: async () => { throw new Error('radio apagada'); } });
  const p = await a.probe();
  assert.equal(p.available, false);
  assert.equal(p.reason, 'PROBE_THREW');
});

test('un adaptador no puede declarar entrega remota desde send()', async () => {
  const a = adapter('relay-ip', {}, { send: async () => ({ ok: true, delivered: true }) });
  const s = await a.send({ bytes: 10 });
  assert.equal(s.ok, false);
  assert.equal(s.reason, 'ADAPTER_MAY_NOT_CLAIM_REMOTE_DELIVERY');
});

test('aceptado por el driver no es entregado: el estado se queda en DRIVER_ACCEPTED', async () => {
  const a = adapter('ble', {}, { send: async () => ({ ok: true, acceptedByDriver: true, fragmentId: 'f1' }) });
  const s = await a.send({ bytes: 10 });
  assert.equal(s.ok, true);
  assert.equal(s.acceptedByDriver, true);
  assert.equal('delivered' in s, false);
  const d = deriveBearerState({ supported: true, available: true, peerDiscovered: true, peerVerified: true, linkConnected: true, driverAccepted: true });
  assert.equal(d.state, 'DRIVER_ACCEPTED');
  assert.equal(d.remoteConfirmed, false);
  assert.equal(d.consistent, true);
  assert.equal(BEARER_STATES.at(-1), 'REMOTE_CONFIRMED');
});

test('un flag de acuse remoto sin la cadena previa es inconsistente y no promociona', () => {
  const d = deriveBearerState({ supported: true, remoteAckVerified: true });
  assert.equal(d.state, 'SUPPORTED');
  assert.equal(d.consistent, false);
  assert.equal(d.remoteConfirmed, false);
});

test('el límite de tamaño y el cifrado se aplican antes de enviar', async () => {
  let called = 0;
  const a = adapter('aprs', { capabilities: { maxPayloadBytes: 46, mtuBytes: 46, encryptionAllowed: false } }, { send: async () => { called++; return { ok: true }; } });
  const tooBig = await a.send({ bytes: 100 });
  assert.equal(tooBig.reason, 'PAYLOAD_TOO_LARGE');
  const enc = await a.send({ bytes: 10, requiresEncryption: true });
  assert.equal(enc.reason, 'ENCRYPTION_NOT_ALLOWED_ON_BEARER');
  assert.equal(called, 0);
});

test('probeAvailability aisla fallos y selectAdapters solo usa lo disponible AHORA', async () => {
  const down = adapter('down', {}, { probe: async () => ({ available: false, reason: 'NO_LINK' }) });
  const up = adapter('up', {}, { probe: okProbe('VERIFIED_LIVE') });
  const sim = adapter('sim', {}, { probe: async () => ({ available: true, epistemicClass: 'SIMULATED_MODEL', peerVerified: true, linkConnected: true }) });
  const probed = await probeAvailability([down, up, sim], { now: NOW });
  assert.deepEqual(probed.map((p) => p.available), [false, true, true]);

  const candidates = [
    { adapter: down, probe: probed[0] },
    { adapter: up, probe: probed[1] },
    { adapter: sim, probe: probed[2] },
  ];
  const strict = selectAdapters({ bytes: 100, requiresEncryption: true }, { requireVerifiedEpistemic: true, requirePeerVerified: true, requireLinkConnected: true }, candidates);
  assert.deepEqual(strict.selected.map((s) => s.id), ['up']);
  assert.equal(strict.rejected.find((r) => r.id === 'down').reason, 'NOT_AVAILABLE_NOW');
  assert.equal(strict.rejected.find((r) => r.id === 'sim').reason, 'EPISTEMIC_SIMULATED_MODEL');

  const byLatency = selectAdapters({ bytes: 100 }, {}, [
    { adapter: up, probe: { available: true, epistemicClass: 'OBSERVED_RECENT', latencyMs: 900, peerVerified: true, linkConnected: true } },
    { adapter: adapter('fast', { capabilities: { latencyMs: 10 } }), probe: { available: true, epistemicClass: 'VERIFIED_LIVE', peerVerified: true, linkConnected: true } },
  ]);
  assert.deepEqual(byLatency.selected.map((s) => s.id), ['fast', 'up']);
});

test('el registro no admite ids duplicados y los adaptadores de referencia no fingen estar listos', async () => {
  const reg = createAdapterRegistry();
  reg.register(adapter('a'));
  assert.throws(() => reg.register(adapter('a')), /DUPLICATE_ADAPTER/);
  assert.equal(reg.size(), 1);
  const refs = createReferenceAdapters();
  assert.deepEqual(Object.keys(refs).sort(), Object.keys(REFERENCE_CAPABILITIES).sort());
  for (const ref of Object.values(refs)) {
    const p = await ref.probe();
    assert.equal(p.available, false, ref.id);
    assert.equal(p.epistemicClass, 'UNVERIFIED', ref.id);
  }
  assert.equal(selectAdapters({ bytes: 10 }, { requireVerifiedEpistemic: true }, Object.values(refs).map((a) => ({ adapter: a, probe: { available: true, epistemicClass: 'UNVERIFIED' } }))).selected.length, 0);
});
