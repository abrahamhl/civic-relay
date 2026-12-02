// Citas a ciegas: garantías comprobadas, no supuestas. Claves reales (ECDH + HKDF + HMAC de WebCrypto).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPairingKeys } from '../src/courier.mjs';
import { deriveRendezvousKey, importRendezvousKey, slotOffset, createPairSchedule, isPrime, discoPrimesForDuty, discoAwake, discoWorstCaseSlots, autonomyHours, dutyForTarget, offlineCapabilities } from '../src/rendezvous.mjs';

const SCEN = { slotMs: 2000, W: 60, driftPpm: 50, initialSkewMs: 200 }; // escenario declarado para la prueba

test('los dos móviles derivan el MISMO calendario sin hablar; un tercero, otro distinto', async () => {
  const a = await createPairingKeys(), b = await createPairingKeys(), x = await createPairingKeys();
  const kab = await deriveRendezvousKey(a, b.publicJwk), kba = await deriveRendezvousKey(b, a.publicJwk), kxb = await deriveRendezvousKey(x, b.publicJwk);
  const sa = [], sb = [], sx = [];
  for (let w = 0; w < 50; w++) { sa.push(await slotOffset(kab, w, 60)); sb.push(await slotOffset(kba, w, 60)); sx.push(await slotOffset(kxb, w, 60)); }
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, sx);
});

test('cita garantizada: desde cualquier instante, la próxima llega en ≤ 2 ventanas', async () => {
  const key = await importRendezvousKey(new Uint8Array(32).fill(7));
  const s = createPairSchedule({ key, ...SCEN });
  for (let i = 0; i < 200; i++) {
    const t = i * 1234567;
    const m = await s.nextMeeting(t, 0);
    assert.ok(m.waitMs <= 2 * s.windowMs, `${m.waitMs} > ${2 * s.windowMs}`);
    assert.ok(m.end > t);
  }
});

test('con desfase de reloj dentro de la guarda, los intervalos de escucha de los dos se solapan', async () => {
  const key = await importRendezvousKey(new Uint8Array(32).fill(9));
  const s = createPairSchedule({ key, ...SCEN });
  const since = 6 * 3600e3; // 6 h sin ajustar la hora
  const g = s.guardMs(since);
  for (let w = 0; w < 100; w++) {
    const mine = await s.listenInterval(w, since);
    const skew = (w % 2 ? 1 : -1) * g * 0.99; // el otro reloj desviado casi toda la guarda
    const theirs = { start: mine.start + skew, end: mine.end + skew };
    assert.ok(Math.min(mine.end, theirs.end) - Math.max(mine.start, theirs.start) >= SCEN.slotMs, 'solape de al menos un hueco');
  }
  // contraprueba: sin guarda, un desfase mayor que el hueco rompe el solape
  const raw = await s.listenInterval(3, 0);
  const bad = { start: raw.slotStart + SCEN.slotMs + 10, end: raw.slotStart + 2 * SCEN.slotMs + 10 };
  assert.ok(Math.min(raw.slotStart + SCEN.slotMs, bad.end) - Math.max(raw.slotStart, bad.start) <= 0);
});

test('consumo y tiempo máximo sin ajustar la hora', async () => {
  const key = await importRendezvousKey(new Uint8Array(32).fill(1));
  const s = createPairSchedule({ key, ...SCEN });
  assert.ok(Math.abs(s.dutyCycle(0) - (2000 + 400) / 120000) < 1e-12);
  assert.ok(s.dutyCycle(24 * 3600e3) > s.dutyCycle(0), 'la guarda crece con la deriva');
  // con guarda máxima de 1 hueco: (2000-200)/(2·50e-6) ms = 5 h
  assert.equal(s.maxTimeWithoutSyncMs(2000), 18e6);
  assert.throws(() => createPairSchedule({ key, slotMs: 2000, W: 60, initialSkewMs: 0 }), /driftPpm/);
});

test('imprevisible sin la clave: los huecos son ~uniformes (χ², 3000 ventanas)', async () => {
  const key = await importRendezvousKey(Uint8Array.from({ length: 32 }, (_, i) => (i * 37 + 11) & 255)); // fija: prueba determinista
  const W = 30, N = 3000, counts = new Array(W).fill(0);
  for (let w = 0; w < N; w++) counts[await slotOffset(key, w, W)]++;
  const e = N / W, chi2 = counts.reduce((a, c) => a + (c - e) ** 2 / e, 0);
  // χ² con 29 g.l.: el percentil 99,9 es ≈ 58,3; uniforme pasa casi siempre
  assert.ok(chi2 < 58.3, `χ²=${chi2.toFixed(1)}`);
});

test('Disco: el peor caso teórico (p·q) se cumple por fuerza bruta en todos los desfases', () => {
  const A = { p: 5, q: 7 }, B = { p: 3, q: 11 };
  const bound = discoWorstCaseSlots(A, B);
  assert.equal(bound, 15);
  for (let pa = 0; pa < 35; pa++) for (let pb = 0; pb < 33; pb++) {
    let met = -1;
    for (let s = 0; s < bound; s++) if (discoAwake(s, pa, A.p, A.q) && discoAwake(s, pb, B.p, B.q)) { met = s; break; }
    assert.ok(met >= 0, `desfases ${pa},${pb} no se encuentran en ${bound} huecos`);
  }
  assert.equal(discoWorstCaseSlots({ p: 7, q: 7 }, { p: 7, q: 7 }), null, 'mismos primos: sin garantía');
  const d = discoPrimesForDuty(0.02);
  assert.ok(isPrime(d.p) && isPrime(d.q) && d.p !== d.q && Math.abs(d.duty - 0.02) < 0.005);
});

test('batería: sin consumos declarados no se calcula nada; con ellos, la cita alarga la autonomía', () => {
  assert.throws(() => autonomyHours({ batteryWh: 15, baseW: 0.05, duty: 0.02, txJoulesPerHour: 0 }), /listenW/);
  // valores de ESCENARIO (no medidos): solo comprueban la aritmética y la monotonía
  const sc = { batteryWh: 15, baseW: 0.05, listenW: 0.5, txJoulesPerHour: 10 };
  const always = autonomyHours({ ...sc, duty: 1 }), rdv = autonomyHours({ ...sc, duty: 0.02 });
  assert.ok(rdv > always * 5);
  const d = dutyForTarget({ ...sc, targetHours: 72 });
  assert.ok(d > 0 && Math.abs(autonomyHours({ ...sc, duty: d }) - 72) < 1e-6);
  assert.equal(dutyForTarget({ ...sc, targetHours: 1e6 }), null);
});

test('no es un pisapapeles: con Bluetooth, una clave anclada y un contacto, puede las 5 cosas', () => {
  const full = offlineCapabilities({ ble: true, mic: true, speaker: true, camera: true, loraModule: false, storageFreeMB: 500, anchoredIssuers: 2, pairedContacts: 1, batteryPct: 40 });
  assert.equal(full.paperweight, false);
  assert.ok(full.capabilities.every((c) => c.available));
  const noAnchors = offlineCapabilities({ ble: true, mic: true, speaker: true, camera: true, loraModule: false, storageFreeMB: 500, anchoredIssuers: 0, pairedContacts: 0, batteryPct: 40 });
  const rx = noAnchors.capabilities.find((c) => c.id === 'RECEIVE_OFFICIAL_ALERTS');
  assert.equal(rx.available, false);
  assert.match(rx.missing, /antes de la emergencia/, 'dice qué falta, no lo promete');
  const low = offlineCapabilities({ ble: true, mic: false, speaker: false, camera: false, loraModule: false, storageFreeMB: 0, anchoredIssuers: 1, pairedContacts: 0, batteryPct: 3 });
  assert.equal(low.capabilities.find((c) => c.id === 'ASK_FOR_HELP').available, true, 'pedir ayuda se conserva siempre que haya una vía');
  assert.equal(low.capabilities.find((c) => c.id === 'RELAY').available, false);
});
