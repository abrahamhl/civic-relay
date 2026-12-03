// Suite adversaria AUD-01…AUD-07 de la Especificación Maestra (SEED = 20261203). Resultados de SIMULACIÓN
// en el sentido de CLAUDE.md: se ejecutan contra el código del repo, no son medidas de campo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { STATE, bloomAdd } from '../src/dtn-state.mjs';
import { encode, decode } from '../src/cbor-det.mjs';
import { readCap, capToCanonical, parseXmlSafe } from '../src/cap-xml.mjs';
import { createOsintSandbox } from '../src/osint-sandbox.mjs';
import { epochTagFor } from './_epoch-shim.mjs';
import { SEED, rng, hex, issuer, ring, node, capBundle, crlBundle, shardBundles, T0, PROFILE, meta } from './_senda-fixtures.mjs';
import { signBundle, encodeShardPayload } from '../src/senda-bundle.mjs';

const CAP_XML = `<?xml version="1.0" encoding="UTF-8"?>
<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
  <identifier>ES-AEMET-2026-0001</identifier><sender>urn:test:aemet</sender><sent>2026-12-03T08:00:00+00:00</sent>
  <status>Actual</status><msgType>Alert</msgType><scope>Public</scope>
  <info><language>es-ES</language><category>Met</category><event>Inundación</event>
    <urgency>Immediate</urgency><severity>Extreme</severity><certainty>Observed</certainty>
    <headline>Prueba &amp; ensayo</headline>
    <area><areaDesc>Zona de prueba</areaDesc><geocode><valueName>EMMA_ID</valueName><value>ES612</value></geocode></area>
  </info>
</alert>`;

test('AUD-01 · ningún bundle con 1 bit alterado llega a ACTIVE_VALIDATED (barrido exhaustivo de bits)', async () => {
  const a = await issuer(1);
  const good = await capBundle(a);
  // TransportMeta no está firmado (por diseño de la especificación): sus bits pueden cambiar sin invalidar la
  // firma. Se localiza y se prueba aparte; el resto (versión, tipo, sobre COSE completo) se barre bit a bit.
  const v = decode(good); const metaBytes = encode(v[2]); const off = hex(good).indexOf(hex(metaBytes)) / 2;
  let passed = 0, tried = 0;
  for (let byte = 0; byte < good.length; byte++) {
    if (byte >= off && byte < off + metaBytes.length) continue;
    for (let bit = 0; bit < 8; bit++) {
      const t = good.slice(); t[byte] ^= 1 << bit; tried++;
      const { n } = node(ring(a));
      if ((await n.ingest(t)).state === STATE.ACTIVE_VALIDATED) passed++;
    }
  }
  assert.equal(passed, 0, `${passed} de ${tried} alteraciones aceptadas`);
  console.log(`AUD-01: ${tried} alteraciones de un bit probadas, ${passed} aceptadas`);
  assert.equal(tried, (good.length - metaBytes.length) * 8);
});
test('AUD-01 · XML: XXE, «billion laughs» y 5 000 mutaciones aleatorias nunca lanzan ni resuelven entidades', () => {
  const xxe = '<?xml version="1.0"?><!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">&x;</alert>';
  assert.equal(readCap(xxe).reason, 'XML_DTD_FORBIDDEN');
  const lol = '<!DOCTYPE l [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">]><alert>&b;</alert>';
  assert.equal(readCap(lol).reason, 'XML_DTD_FORBIDDEN');
  assert.equal(readCap(CAP_XML.replace('&amp;', '&foo;')).reason, 'XML_ENTITY_FORBIDDEN');
  const ok = readCap(CAP_XML); assert.equal(ok.ok, true); assert.equal(ok.value.severity, 1);
  const r = rng(SEED); let accepted = 0;
  for (let i = 0; i < 5000; i++) {
    const s = CAP_XML.split('');
    for (let j = 0; j < 1 + Math.floor(r() * 4); j++) s[Math.floor(r() * s.length)] = String.fromCharCode(32 + Math.floor(r() * 95));
    const out = readCap(s.join('')); // no debe lanzar nunca
    if (out.ok) accepted++;
  }
  assert.ok(accepted < 5000); // algunas mutaciones caen en texto libre (p. ej. el titular) y el documento sigue válido
});
test('AUD-01 · CAP: valores no representables en el CDDL se rechazan con motivo (no se inventa equivalencia)', () => {
  assert.match(readCap(CAP_XML.replace('<severity>Extreme', '<severity>Unknown')).reason, /SEVERITY_NOT_REPRESENTABLE/);
  assert.match(readCap(CAP_XML.replace('<certainty>Observed', '<certainty>Very Likely')).reason, /CERTAINTY_NOT_REPRESENTABLE/);
});
test('AUD-01 · de XML CAP a bundle firmado con Zstd (Node) y SHA-256 del XML', async () => {
  const c = await capToCanonical(CAP_XML, { compress: (b) => zlib.zstdCompressSync(b) });
  assert.equal(c.ok, true);
  assert.equal(zlib.zstdDecompressSync(c.value.capXmlZstd).toString('utf8'), CAP_XML);
  const a = await issuer(1); const { n } = node(ring(a));
  assert.equal((await n.ingest(await capBundle(a, c.value))).state, STATE.ACTIVE_VALIDATED);
  assert.throws(() => parseXmlSafe('<a>'.repeat(20) + '</a>'.repeat(20)), /XML_TOO_DEEP/);
});

test('AUD-02 · partición de 48 h, clave operativa comprometida y reconexión con CRL: revocación en el mismo ciclo de ingesta', async () => {
  const root = await issuer(1, 'ROOT'), op = await issuer(1);
  for (const mode of ['SPEC_ISSUED_AT', 'RECEIVED_AT', 'ALL_FROM_KID']) {
    const { n, clock } = node(ring(root, op), { revocationMode: mode });
    await n.ingest(await capBundle(op, { msgId: 'LEGIT' }, { issuedAt: T0, expiresAt: T0 + 4 * 86400 }));
    // Partición 48 h: el atacante con la clave robada inyecta una alerta ANTEDATADA (issued_at anterior al compromiso)
    clock.t = T0 + 48 * 3600;
    const compromiseAt = T0 + 47 * 3600;
    await n.ingest(await capBundle(op, { msgId: 'FALSA' }, { issuedAt: T0 + 3600, expiresAt: T0 + 4 * 86400 }));
    // Reconexión: llega la CRL que revoca la clave desde el compromiso
    const r = await n.ingest(await crlBundle(root, 1, [{ kid: op.kid, revokedFrom: compromiseAt, reason: 1 }], { issuedAt: T0 + 48 * 3600 }));
    const st = (id) => n.record(`urn:test:auth\n${id}`).state;
    if (mode === 'SPEC_ISSUED_AT') {
      // Texto literal: la alerta falsa antedatada SOBREVIVE (fallo documentado en THREAT_MODEL_OPSEC.md)
      assert.equal(st('FALSA'), STATE.ACTIVE_VALIDATED); assert.equal(r.revokedNow, 0);
    } else {
      assert.equal(st('FALSA'), STATE.REVOKED);
      assert.equal(st('LEGIT'), mode === 'ALL_FROM_KID' ? STATE.REVOKED : STATE.ACTIVE_VALIDATED);
    }
    // Y nada nuevo de esa clave entra después
    assert.equal((await n.ingest(await capBundle(op, { msgId: 'POST' }, { issuedAt: T0 + 48 * 3600 + 60, expiresAt: T0 + 4 * 86400 }))).reason, 'KID_REVOKED');
  }
});

test('AUD-03 · RS (k=8, m=4): recuperación exacta con m pérdidas en ráfaga; fragmento corrupto firmado → ROOT_MISMATCH', async () => {
  const a = await issuer(1);
  const inner = await capBundle(a, { msgId: 'GRANDE', areaGeohash: Array.from({ length: 40 }, (_, i) => `g${i}`) });
  const sh = await shardBundles(a, inner, 8, 4);
  for (let start = 0; start <= 8; start++) { // todas las ráfagas de 4 consecutivas
    const { n } = node(ring(a));
    let last;
    for (let i = 0; i < 12; i++) if (i < start || i >= start + 4) last = await n.ingest(sh[i]);
    assert.equal(last.state, STATE.ACTIVE_VALIDATED, `ráfaga en ${start}`); assert.equal(last.reconstructed, true);
    assert.equal(hex(n.active()[0].bytes), hex(inner));
  }
  // m + 1 pérdidas: no se reconstruye
  { const { n } = node(ring(a)); let last; for (let i = 0; i < 7; i++) last = await n.ingest(sh[i]); assert.equal(last.state, STATE.AUTHENTICATED_SHARD); }
  // Fragmento con datos corruptos pero FIRMADO por la misma clave (insider) y con la raíz del objeto bueno:
  // la firma pasa; la raíz BLAKE2b-256 del objeto reconstruido lo detecta.
  const good0 = decode(decode(sh[0])[3][2]);
  const forged = await signBundle({ type: 3, payload: encodeShardPayload({ objectRootHash: good0[0], rsK: 8, rsM: 4, shardIndex: 0, totalBytes: good0[4], shardData: good0[5].map((x) => x ^ 0x55) }),
    header: { trustTier: 1, issuedAt: T0, expiresAt: T0 + 7200, seq: 99999 }, privateKey: a.privateKey, rawPublicKey: a.raw, profile: PROFILE, meta: meta() });
  const { n } = node(ring(a));
  await n.ingest(forged); let last; for (let i = 1; i < 8; i++) last = await n.ingest(sh[i]);
  assert.equal(last.reason, 'ROOT_MISMATCH'); assert.equal(n.active().length, 0);
});

test('AUD-04 · 10 000 objetos incompletos (k−1 fragmentos) no saturan memoria ni expulsan alertas P1', async () => {
  const a = await issuer(1), insider = await issuer(2), outsider = await issuer(2);
  const { n } = node(ring(a, insider), { capacityBytes: 2_000_000 });
  await n.ingest(await capBundle(a, { msgId: 'EXTREMA' }));
  const k = 2; // k − 1 = 1 fragmento por objeto: 10 000 objetos huérfanos distintos
  const r = rng(SEED);
  let maxBuffers = 0;
  const heap0 = process.memoryUsage().heapUsed;
  for (let i = 0; i < 10000; i++) {
    const who = i % 2 ? insider : outsider; // mitad con clave válida de relé, mitad con clave desconocida
    const inner = Uint8Array.from({ length: 64 }, () => Math.floor(r() * 256));
    const [s0] = await shardBundles(who, inner, k, 1);
    await n.ingest(s0);
    maxBuffers = Math.max(maxBuffers, n.bufferCount());
  }
  const heapGrowthMb = (process.memoryUsage().heapUsed - heap0) / 1e6;
  assert.ok(maxBuffers <= 64, `búferes ${maxBuffers}`);
  assert.equal(n.record('urn:test:auth\nEXTREMA').state, STATE.ACTIVE_VALIDATED);
  const u = n.partitionUsage(); assert.ok(u.used.P3 <= u.quota.P3);
  // Dato informativo de la ejecución (no es un umbral de la especificación):
  console.log(`AUD-04: búferes máx ${maxBuffers}, crecimiento de heap ${heapGrowthMb.toFixed(1)} MB (incluye el registro de auditoría)`);
});

test('AUD-05 · retroceder el reloj del sistema no permite reinyectar una alerta caducada (T_mono persistido)', async () => {
  const a = await issuer(1);
  const old = await capBundle(a, { msgId: 'VIEJA' }, { issuedAt: T0, expiresAt: T0 + 3600 });
  const { n, clock, store } = node(ring(a));
  clock.t = T0 + 2 * 3600;
  await n.ingest(await capBundle(a, { msgId: 'NUEVA' }, { issuedAt: T0 + 2 * 3600 - 60, expiresAt: T0 + 5 * 3600 }));
  // Reinicio del nodo con el reloj del sistema atrasado a antes de la caducidad de la vieja
  const { n: n2 } = node(ring(a), { store, t: T0 + 100 });
  assert.ok(n2.tMono >= T0 + 2 * 3600 - 60);
  assert.equal((await n2.ingest(old)).reason, 'EXPIRED_AT_INGEST');
});

test('AUD-06 · fallo o corrupción total de la caja OSINT no toca colas ni alertas', async () => {
  const a = await issuer(1); const { n } = node(ring(a));
  await n.ingest(await capBundle(a));
  const before = JSON.stringify(n.active().map((r) => [r.key, r.state, hex(r.bytes)]));
  const cases = [
    { fetchText: async () => { throw new Error('sin red'); }, parse: () => [] },
    { fetchText: async () => '<<<<\u0000basura', parse: (t) => JSON.parse(t) },
    { fetchText: async () => 'x'.repeat(2_000_000), parse: () => [] },
    { fetchText: async () => '[]', parse: () => { throw new TypeError('roto'); } },
    { fetchText: async () => '{}', parse: () => ({ not: 'array' }) },
    { fetchText: async () => '[1]', parse: () => [{ evil: () => 1, bytes: new Uint8Array(10), n: NaN, nested: { a: 1 } }] },
  ];
  for (const c of cases) {
    const sb = createOsintSandbox({ ...c, maxBytes: 1_000_000, maxSignals: 100 });
    const out = await sb.refresh();
    assert.equal(out.basis, 'OSINT_NO_VERIFICADO'); assert.ok(Object.isFrozen(out));
    if (out.ok) { const s = out.signals[0]; assert.equal(s.evil, undefined); assert.equal(s.bytes, null); assert.equal(s.n, null); assert.ok(Object.isFrozen(s.nested)); }
    // La salida no es un bundle: el nodo la rechaza
    assert.equal((await n.ingest(new TextEncoder().encode(JSON.stringify(out)))).state, STATE.DROPPED_INVALID);
  }
  assert.equal(JSON.stringify(n.active().map((r) => [r.key, r.state, hex(r.bytes)])), before);
});

test('AUD-07 · tras 10 saltos el bundle no lleva identificadores del nodo: el id efímero rota por salto y época', async () => {
  const a = await issuer(1);
  const relays = await Promise.all(Array.from({ length: 10 }, () => issuer(2)));
  const kr = ring(a, ...relays);
  let wire = await capBundle(a);
  const persistent = relays.map((r) => r.raw); // lo que identificaría a un relé de forma estable
  const seenIds = [];
  for (let hop = 0; hop < 10; hop++) {
    const { n } = node(kr);
    assert.equal((await n.ingest(wire)).state, STATE.ACTIVE_VALIDATED);
    const eph = await epochTagFor(hop, relays[hop]); // id efímero derivado de una semilla aleatoria por época
    seenIds.push(hex(eph));
    [wire] = n.forwardQueue({ ephemeralSenderId: eph, routeBloomAdd: (b) => bloomAdd(b, eph, 3) });
  }
  const v = decode(wire);
  assert.equal(v[2][0], 10);
  const wh = hex(wire);
  for (const p of persistent) { assert.ok(!wh.includes(hex(p))); assert.ok(!wh.includes(hex(p).slice(0, 16))); }
  for (const r of relays) assert.ok(!wh.includes(hex(r.kid)), 'el kid de un relé no viaja: solo firma la autoridad');
  assert.equal(new Set(seenIds).size, 10);
});
