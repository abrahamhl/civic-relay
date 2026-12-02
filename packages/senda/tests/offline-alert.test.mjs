// Alertas oficiales sin red (OAL1). Criptografía real (ECDSA P-256 de WebCrypto); el simulador es
// basis 'SIMULATION' y aquí solo se usa para comprobar GARANTÍAS (invariantes), no para dar cifras.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createIssuerKey, createAnchorSet, sealFrame, parseFrame, createAlertStore, KIND, MAX_TEXT_BYTES, HEADER_BYTES, SIG_BYTES, forwardPriority } from '../src/offline-alert.mjs';
import { randomContacts, foremostArrival, simulateAlertRace, POLICIES } from '../src/offline-alert-sim.mjs';

const T0 = Date.parse('2026-12-02T10:00:00Z');
const id8 = (n) => Uint8Array.from({ length: 8 }, (_, i) => (n >> (i * 4)) & 0xff);

async function world() {
  const pc = await createIssuerKey(), evil = await createIssuerKey();
  const anchors = await createAnchorSet([{ name: 'Protección Civil (prueba)', publicKeyRaw: pc.publicKeyRaw }]);
  const base = { issuer: pc, alertId: id8(1), issuedAtMs: T0, ttlMin: 120, severity: 4, urgency: 4, lat: 39.4699, lon: -0.3763, radiusM: 5000, text: 'Riesgo de inundación: sube a pisos altos. Simulacro de prueba.' };
  return { pc, evil, anchors, base };
}

test('trama: tamaño acotado y campos que se leen igual que se firmaron', async () => {
  const { base } = await world();
  const f = await sealFrame({ ...base, kind: KIND.ALERT });
  assert.ok(f.length <= HEADER_BYTES + MAX_TEXT_BYTES + SIG_BYTES && f.length <= 254, `${f.length} B`);
  const p = parseFrame(f);
  assert.equal(p.ok, true);
  assert.equal(p.frame.severity, 'EXTREME');
  assert.equal(p.frame.radiusM, 5000);
  assert.ok(Math.abs(p.frame.lat - 39.4699) < 1e-6);
  await assert.rejects(sealFrame({ ...base, kind: KIND.ALERT, text: 'x'.repeat(MAX_TEXT_BYTES + 1) }), /texto/);
  await assert.rejects(sealFrame({ ...base, kind: KIND.ALERT, ttlMin: 361 }), /ttlMin/);
});

test('G1: sin la clave anclada no se cree nada (ni alerta ni retirada)', async () => {
  const { evil, anchors, base } = await world();
  const store = createAlertStore({ anchors });
  const fake = await sealFrame({ ...base, issuer: evil, kind: KIND.ALERT });
  assert.equal((await store.ingest(fake, { localNowMs: T0 })).status, 'UNKNOWN_ISSUER');
  // suplantar el kid del organismo con otra clave → firma inválida
  const real = await sealFrame({ ...base, kind: KIND.ALERT });
  const forged = await sealFrame({ ...base, issuer: { ...evil, kid: base.issuer.kid }, kind: KIND.RETRACT });
  assert.equal((await store.ingest(real, { localNowMs: T0 })).status, 'NEW');
  assert.equal((await store.ingest(forged, { localNowMs: T0 })).status, 'BAD_SIGNATURE', 'una retirada falsa no tumba una alerta real');
  assert.equal(store.view({ localNowMs: T0 }).items[0].state, 'ACTIVE_AS_OF_LAST_CONTACT');
  const t = Uint8Array.from(real); t[50] ^= 1;
  assert.equal((await store.ingest(t, { localNowMs: T0 })).status, 'BAD_SIGNATURE');
});

test('G2: lápida — tras la retirada, la alerta no se vuelve a aceptar ni se reenvía', async () => {
  const { anchors, base } = await world();
  const store = createAlertStore({ anchors });
  const a = await sealFrame({ ...base, kind: KIND.ALERT });
  const r = await sealFrame({ ...base, kind: KIND.RETRACT, issuedAtMs: T0 + 10 * 60000, text: 'Retirada: error de emisión.' });
  await store.ingest(a, { localNowMs: T0 });
  assert.equal((await store.ingest(r, { localNowMs: T0 + 11 * 60000 })).status, 'RETRACTION_ACCEPTED');
  assert.equal((await store.ingest(a, { localNowMs: T0 + 12 * 60000 })).status, 'BLOCKED_BY_RETRACTION');
  const out = store.outbox({ maxFrames: 10, localNowMs: T0 + 12 * 60000 });
  assert.equal(out.length, 1);
  assert.equal(parseFrame(out[0]).frame.kind, KIND.RETRACT);
  assert.equal(store.view({ localNowMs: T0 + 12 * 60000 }).items[0].state, 'RETRACTED');
  // una versión NUEVA (reemisión corregida) sí se acepta
  const v2 = await sealFrame({ ...base, kind: KIND.ALERT, version: 2, issuedAtMs: T0 + 20 * 60000 });
  assert.equal((await store.ingest(v2, { localNowMs: T0 + 21 * 60000 })).status, 'NEW');
});

test('G3 (contacto): con capacidad 1, la retirada sale antes que cualquier alerta, aunque sea EXTREME', async () => {
  const { anchors, base } = await world();
  const store = createAlertStore({ anchors });
  await store.ingest(await sealFrame({ ...base, kind: KIND.ALERT, alertId: id8(2) }), { localNowMs: T0 });
  await store.ingest(await sealFrame({ ...base, kind: KIND.ALERT, alertId: id8(3), severity: 1 }), { localNowMs: T0 });
  await store.ingest(await sealFrame({ ...base, kind: KIND.RETRACT, alertId: id8(9), severity: 0, issuedAtMs: T0 }), { localNowMs: T0 });
  const [first] = store.outbox({ maxFrames: 1, localNowMs: T0 });
  assert.equal(parseFrame(first).frame.kind, KIND.RETRACT);
  assert.throws(() => store.outbox({ localNowMs: T0 }), /maxFrames/, 'la capacidad del contacto no se supone: se declara');
  const pf = parseFrame(first).frame; assert.ok(forwardPriority(pf) > forwardPriority({ ...pf, kind: KIND.ALERT, severity: 'EXTREME', urgency: 'IMMEDIATE' }));
});

test('G4 + G5: caduca aunque la retirada nunca llegue; un reloj atrasado no la resucita', async () => {
  const { anchors, base } = await world();
  const store = createAlertStore({ anchors });
  const first = await sealFrame({ ...base, kind: KIND.ALERT, ttlMin: 60 });
  const firstId = parseFrame(first).frame.alertId;
  await store.ingest(first, { localNowMs: T0 });
  assert.equal(store.view({ localNowMs: T0 + 61 * 60000 }).items[0].state, 'EXPIRED');
  // otra alerta firmada más tarde fija el suelo; el reloj local vuelve a 1970 (batería agotada)
  await store.ingest(await sealFrame({ ...base, kind: KIND.ALERT, alertId: id8(5), issuedAtMs: T0 + 90 * 60000, ttlMin: 30 }), { localNowMs: T0 + 90 * 60000 });
  const v = store.view({ localNowMs: 0 });
  assert.equal(v.clockBehind, true);
  assert.equal(v.items.find((i) => i.alertId === firstId).state, 'EXPIRED', 'la primera sigue caducada con el reloj de suelo');
  assert.equal(v.items.length, 2);
  assert.ok(v.items.every((i) => i.state !== 'ACTIVE_AS_OF_LAST_CONTACT' || i.caveat), 'toda alerta vigente lleva su advertencia de «sin confirmar»');
});

test('G5b: si el reloj salta hacia atrás, lo ya caducado sigue caducado', async () => {
  const { anchors, base } = await world();
  const store = createAlertStore({ anchors });
  await store.ingest(await sealFrame({ ...base, kind: KIND.ALERT, ttlMin: 30 }), { localNowMs: T0 });
  assert.equal(store.view({ localNowMs: T0 + 40 * 60000 }).items[0].state, 'EXPIRED');
  const back = store.view({ localNowMs: T0 + 10 * 60000 });
  assert.equal(back.items[0].state, 'EXPIRED');
  assert.equal(back.clockBehind, true);
});

test('basura: ninguna entrada hace lanzar', async () => {
  const { anchors } = await world();
  const store = createAlertStore({ anchors });
  for (const junk of [new Uint8Array(0), new Uint8Array(103), Uint8Array.from({ length: 200 }, (_, i) => i)]) {
    const r = await store.ingest(junk, { localNowMs: T0 });
    assert.notEqual(r.status, 'NEW');
  }
});

test('simulador: exige el escenario (sin parámetros por defecto)', () => {
  assert.throws(() => randomContacts({ n: 10, horizonMin: 60, seed: 1 }), /contactsPerNodePerHour/);
  assert.throws(() => simulateAlertRace({ n: 10, contacts: [], horizonMin: 60, alert: { source: 0, atMin: 0, ttlMin: 60 }, retraction: { source: 0, atMin: 10 }, background: { count: 0 }, policy: POLICIES.PRIORITY_TOMBSTONE }), /capacity/);
});

test('G3 (red): con prioridad, la retirada llega a cada móvil en el viaje más temprano — 60 trazas aleatorias', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const n = 40, horizonMin = 240;
    const contacts = randomContacts({ n, horizonMin, contactsPerNodePerHour: 3, seed });
    const sc = { n, contacts, horizonMin, alert: { source: 0, atMin: 0, ttlMin: 360 }, retraction: { source: 1, atMin: 30 }, background: { count: 6, seed }, capacity: 1 };
    const res = simulateAlertRace({ ...sc, policy: POLICIES.PRIORITY_TOMBSTONE });
    const best = foremostArrival(n, contacts, 1, 30);
    assert.deepEqual(res.retractionArrival, best, `semilla ${seed}`);
    assert.equal(res.basis, 'SIMULATION');
  }
});

test('contraprueba: sin prioridad la retirada puede llegar más tarde que lo físicamente posible', () => {
  let slower = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const n = 40, horizonMin = 240;
    const contacts = randomContacts({ n, horizonMin, contactsPerNodePerHour: 3, seed });
    const sc = { n, contacts, horizonMin, alert: { source: 0, atMin: 0, ttlMin: 360 }, retraction: { source: 1, atMin: 30 }, background: { count: 6, seed }, capacity: 1 };
    const fifo = simulateAlertRace({ ...sc, policy: POLICIES.FIFO_TOMBSTONE });
    const best = foremostArrival(n, contacts, 1, 30);
    if (fifo.retractionArrival.some((t, i) => t > best[i])) slower++;
    // nunca puede ser más rápida que el viaje más temprano (cota física)
    assert.ok(fifo.retractionArrival.every((t, i) => t >= best[i]));
  }
  assert.ok(slower > 0, 'si FIFO alcanzara siempre el óptimo, la prioridad no aportaría nada');
});

test('G4 (red): la exposición de cada móvil a una alerta retirada nunca supera la caducidad', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const n = 30, horizonMin = 600;
    const contacts = randomContacts({ n, horizonMin, contactsPerNodePerHour: 1, seed });
    for (const policy of Object.values(POLICIES)) {
      const r = simulateAlertRace({ n, contacts, horizonMin, alert: { source: 0, atMin: 0, ttlMin: 90 }, retraction: { source: 0, atMin: 5 }, background: { count: 3, seed }, capacity: 1, policy });
      assert.ok(r.staleNodeMinutes <= r.nodesEverStale * 90 + 1e-9, `${policy} semilla ${seed}`);
    }
  }
});

test('palanca k: sembrar la retirada en más puntos reduce la exposición (misma traza, 30 semillas)', () => {
  let better = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const n = 120, horizonMin = 360;
    const contacts = randomContacts({ n, horizonMin, contactsPerNodePerHour: 2, seed });
    const sc = { n, contacts, horizonMin, alert: { source: 0, atMin: 0, ttlMin: 240 }, background: { count: 4, seed }, capacity: 1, policy: POLICIES.PRIORITY_TOMBSTONE };
    const one = simulateAlertRace({ ...sc, retraction: { sources: [1], atMin: 20 } });
    const ten = simulateAlertRace({ ...sc, retraction: { sources: Array.from({ length: 10 }, (_, i) => 1 + i * 11), atMin: 20 } });
    assert.ok(ten.retractionArrival.every((t, i) => t <= one.retractionArrival[i]), 'más semillas nunca retrasan la retirada');
    if (ten.staleNodeMinutes < one.staleNodeMinutes) better++;
  }
  assert.ok(better >= 25, `mejora en ${better}/30`);
});
