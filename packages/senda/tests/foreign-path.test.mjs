// Camino ajeno verificado: oráculos independientes (RFC 8463, 3GPP TS 23.040, mesh.proto) y ataques.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateIdentity } from '../src/envelope.mjs';
import { encodeShards, packShard, createReassembler } from '../src/erasure.mjs';
import {
  FOREIGN_CHANNELS, b32encode, b32decode, deriveForeignKey, senderTagOf, sealForeign, extractFrames, createForeignReceiver,
  decodeScts, parseSmsDeliverPdu, parseSmsStatusReportPdu, classifySmsStatus, meshtasticHops, verifyDkim, emailEvidence, FOREIGN_EVIDENCE,
  signDeliveryReport, verifyDeliveryReport, channelStats, FRAME_OVERHEAD, FOREIGN_KIND,
} from '../src/foreign-path.mjs';

const RAW_8463 = readFileSync(new URL('./fixtures/rfc8463-a3.eml', import.meta.url), 'utf8');
// RFC 8463 apéndice A.2 (registros DNS publicados en el propio RFC).
const DNS_8463 = {
  'brisbane._domainkey.football.example.com': 'v=DKIM1; k=ed25519; p=11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURo=',
  'test._domainkey.football.example.com': 'v=DKIM1; k=rsa; p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDkHlOQoBTzWRiGs5V6NpP3idY6Wk08a5qhdR6wy5bdOKb2jLQiY/J16JYi0Qvx/byYzCNb3W91y3FutACDfzwQ/BC/e/8uBsCR+yz1Lxj+PL6lHvqMKrM3rG4hstT5QjvHO9PzoxZyVYLzBfO2EeC3Ip3G+2kryOTIKT+l/K4w3QIDAQAB',
};
const resolveKey = (s, d) => DNS_8463[`${s}._domainkey.${d}`];

async function pair() {
  const alice = await generateIdentity(), bob = await generateIdentity();
  const kA = await deriveForeignKey(alice.box.privateKey, bob.publicIdentity.boxPub);
  const kB = await deriveForeignKey(bob.box.privateKey, alice.publicIdentity.boxPub);
  const tagA = await senderTagOf(alice.publicIdentity.fingerprint), tagB = await senderTagOf(bob.publicIdentity.fingerprint);
  return { alice, bob, kA, kB, tagA, tagB };
}
const msg = new TextEncoder().encode('Estamos en el refugio del puente. Dos heridos leves, agua para un día.');

/* ---------- 0. El fallo que corrige este módulo ---------- */

test('ataque reproducido: el reensamblador sin autenticar se cierra con un fragmento falso y entrega basura', () => {
  const id = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
  const { shards } = encodeShards(msg, 3, 5);
  const r = createReassembler();
  const forged = packShard({ id, k: 3, n: 5, len: msg.length, index: 4, data: new Uint8Array(shards[0].length).fill(0x41) });
  r.add(forged, 'atacante');
  r.add(packShard({ id, k: 3, n: 5, len: msg.length, index: 0, data: shards[0] }), 'sms');
  const out = r.add(packShard({ id, k: 3, n: 5, len: msg.length, index: 1, data: shards[1] }), 'correo');
  assert.ok(out, 'se cierra con 3 fragmentos, uno falso');
  assert.notDeepEqual(out.data, msg, 'entrega datos corruptos');
  assert.equal(r.add(packShard({ id, k: 3, n: 5, len: msg.length, index: 2, data: shards[2] }), 'nostr'), null, 'y bloquea los buenos');
});

test('reensamblador autenticado: el mismo ataque no entra y el mensaje llega con los fragmentos legítimos', async () => {
  const { kA, kB, tagA } = await pair();
  const sealed = await sealForeign({ bytes: msg, k: 3, n: 5, key: kA, senderTag: tagA, channels: [FOREIGN_CHANNELS.SMS, FOREIGN_CHANNELS.EMAIL, FOREIGN_CHANNELS.NOSTR, FOREIGN_CHANNELS.MESSENGER_TEXT, FOREIGN_CHANNELS.QR_PAPER] });
  const rx = createForeignReceiver({ key: kB, peerSenderTag: tagA });
  // Fragmento falso con la forma correcta pero sin la clave.
  const forged = Uint8Array.from(sealed.frames[0].bytes); forged[forged.length - 1] ^= 1;
  assert.equal((await rx.ingest(forged, { channel: FOREIGN_CHANNELS.SMS, arrivedAt: 1 })).reason, 'AUTH_FAILED');
  // Ruido aleatorio con la cabecera visible correcta.
  const junk = globalThis.crypto.getRandomValues(new Uint8Array(sealed.frames[0].bytes.length)); junk.set(sealed.frames[0].bytes.subarray(0, 3));
  assert.equal((await rx.ingest(junk, { channel: FOREIGN_CHANNELS.EMAIL, arrivedAt: 2 })).reason, 'AUTH_FAILED');
  // Clave de otra pareja (un tercero con SENDA tampoco puede inyectar).
  const mallory = await pair();
  const evil = await sealForeign({ bytes: new Uint8Array(msg.length).fill(65), k: 3, n: 5, key: mallory.kA, senderTag: tagA, channels: Array(5).fill(FOREIGN_CHANNELS.SMS), msgId: sealed.msgId });
  assert.equal((await rx.ingest(evil.frames[4].bytes, { channel: FOREIGN_CHANNELS.SMS, arrivedAt: 3 })).reason, 'AUTH_FAILED');
  let out;
  for (const i of [3, 0, 2]) out = await rx.ingest(sealed.frames[i].bytes, { channel: sealed.frames[i].channel, arrivedAt: 10 + i });
  assert.equal(out.complete, true);
  assert.deepEqual(out.data, msg);
  assert.deepEqual(rx.rejected(), { SMS: 2, EMAIL: 1 });
});

test('cualquier subconjunto de k fragmentos reconstruye; con k−1 no hay entrega', async () => {
  const { kA, kB, tagA } = await pair();
  const s = await sealForeign({ bytes: msg, k: 3, n: 6, key: kA, senderTag: tagA, channels: Array(6).fill(FOREIGN_CHANNELS.SMS) });
  const idx = [0, 1, 2, 3, 4, 5];
  const combos = idx.flatMap((a) => idx.flatMap((b) => idx.map((c) => [a, b, c]))).filter(([a, b, c]) => a < b && b < c);
  assert.equal(combos.length, 20);
  for (const c of combos) {
    const rx = createForeignReceiver({ key: kB, peerSenderTag: tagA });
    let out;
    for (const [j, i] of c.entries()) { out = await rx.ingest(s.frames[i].bytes, { channel: FOREIGN_CHANNELS.SMS, arrivedAt: j }); if (j < 2) assert.equal(out.complete, false); }
    assert.deepEqual(out.data, msg, `combinación ${c}`);
  }
});

test('un fragmento propio reflejado no se acepta como del otro (senderTag autenticado)', async () => {
  const { kA, tagA, tagB } = await pair();
  const s = await sealForeign({ bytes: msg, k: 1, n: 1, key: kA, senderTag: tagA, channels: [FOREIGN_CHANNELS.SMS] });
  // Alice recibe su propio fragmento de vuelta: misma clave simétrica, pero espera el tag de Bob.
  const rxAlice = createForeignReceiver({ key: kA, peerSenderTag: tagB });
  assert.equal((await rxAlice.ingest(s.frames[0].bytes, { channel: FOREIGN_CHANNELS.SMS, arrivedAt: 0 })).reason, 'NOT_FROM_PEER');
});

test('para quien transporta, fragmentos del mismo mensaje no comparten bytes visibles (no correlacionables)', async () => {
  const { kA, tagA } = await pair();
  const s = await sealForeign({ bytes: msg, k: 2, n: 4, key: kA, senderTag: tagA, channels: Array(4).fill(FOREIGN_CHANNELS.SMS) });
  const visible = s.frames.map((f) => f.bytes.subarray(3, 3 + 12 + 8)); // nonce + primeros bytes cifrados
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.notDeepEqual(visible[i], visible[j]);
  assert.ok(s.frames.every((f) => !f.text.includes(Buffer.from(s.msgId).toString('hex'))));
  assert.equal(FRAME_OVERHEAD, 2 + 1 + 12 + 16 + 19);
});

/* ---------- 1. Texto que sobrevive a las apps ---------- */

test('base32 de Crockford: ida y vuelta y tolerancia a lo que hacen teclados y apps', async () => {
  for (let n = 0; n < 200; n++) { const b = globalThis.crypto.getRandomValues(new Uint8Array(n)); assert.deepEqual(b32decode(b32encode(b)), b); }
  const b = Uint8Array.from([0, 1, 2, 250, 251, 252, 253]);
  const t = b32encode(b);
  const mangled = t.toLowerCase().replace(/0/g, 'o').replace(/1/g, 'l').match(/.{1,4}/g).join('-  \n');
  assert.deepEqual(b32decode(mangled), b);
  assert.equal(b32decode('ABC*'), null);
  assert.equal(b32decode('U'), null, 'U no es de Crockford');
});

test('extractFrames encuentra el fragmento en un SMS reenviado con texto alrededor, en minúsculas y partido', async () => {
  const { kA, kB, tagA } = await pair();
  const s = await sealForeign({ bytes: msg, k: 1, n: 1, key: kA, senderTag: tagA, channels: [FOREIGN_CHANNELS.MESSENGER_TEXT] });
  assert.ok(s.frames[0].text.endsWith('.'));
  const body = s.frames[0].text.slice(4, -1).toLowerCase().match(/.{1,5}/g).join(' ');
  const pasted = `Reenviado:\nHola, me pidieron que te pase esto\nSN2-${body}. gracias ok vale\n-- enviado desde mi móvil`;
  const found = extractFrames(pasted);
  assert.equal(found.length, 1);
  // Sin punto final: corta en la línea en blanco.
  assert.equal(extractFrames(`SN2-${body}\n\nabc def ghij`).length, 1);
  // Dos tramas en el mismo mensaje.
  assert.equal(extractFrames(`${s.frames[0].text} y ${s.frames[0].text}`).length, 2);
  const rx = createForeignReceiver({ key: kB, peerSenderTag: tagA });
  assert.deepEqual((await rx.ingest(found[0], { channel: FOREIGN_CHANNELS.MESSENGER_TEXT, arrivedAt: 0 })).data, msg);
});

test('radioaficionado: se rechaza contenido cifrado (hecho legal), el informe firmado en claro sí puede viajar', async () => {
  const { kA, tagA } = await pair();
  await assert.rejects(sealForeign({ bytes: msg, k: 1, n: 1, key: kA, senderTag: tagA, channels: [FOREIGN_CHANNELS.AMATEUR_RADIO] }), /no se permite contenido cifrado/);
});

/* ---------- 2. Evidencia del canal ---------- */

test('DKIM: los dos mensajes firmados del RFC 8463 (Ed25519 y RSA) verifican', async () => {
  const r = await verifyDkim(RAW_8463, { resolveKey });
  assert.deepEqual(r.map((x) => [x.algorithm, x.result]), [['ed25519-sha256', 'PASS'], ['rsa-sha256', 'PASS']]);
  assert.equal(r[0].signedAt, 1528637909000);
});

test('DKIM: cambiar el cuerpo, una cabecera firmada o la clave hace fallar; cabeceras no firmadas no', async () => {
  const fail = async (raw, opts = { resolveKey }) => (await verifyDkim(raw, opts)).map((x) => x.reason);
  assert.deepEqual(await fail(RAW_8463.replace('hungry', 'angry')), ['BODY_HASH', 'BODY_HASH']);
  assert.deepEqual(await fail(RAW_8463.replace('Is dinner ready?', 'Is lunch ready?')), ['SIGNATURE', 'SIGNATURE']);
  assert.deepEqual(await fail(RAW_8463, { resolveKey: () => null }), ['NO_KEY', 'NO_KEY']);
  assert.deepEqual(await fail(RAW_8463, { resolveKey: (s, d) => DNS_8463[`${s === 'test' ? 'brisbane' : 'test'}._domainkey.${d}`] }), ['ALGORITHM', 'ALGORITHM']);
  // relaxed: espacios extra en cabeceras y líneas en blanco al final del cuerpo no rompen la firma.
  const relaxedOk = RAW_8463.replace('Subject: Is dinner ready?', 'Subject:   Is dinner   ready?').replace(/Joe\.\s*$/, 'Joe.\n\n\n');
  assert.deepEqual((await verifyDkim(relaxedOk, { resolveKey })).map((x) => x.result), ['PASS', 'PASS']);
  // Añadir una cabecera no firmada (como hace cada servidor de paso) no rompe.
  assert.deepEqual((await verifyDkim(`Received: from relay.example by mx.example\n${RAW_8463}`, { resolveKey })).map((x) => x.result), ['PASS', 'PASS']);
  // Un segundo From añadido encima: DKIM firma de abajo arriba, así que la firma ya no cubre el From que se muestra… y falla.
  assert.deepEqual((await verifyDkim(RAW_8463.replace('From: Joe', 'From: Mallory <m@evil.example>\nFrom: Joe'), { resolveKey })).map((x) => x.result), ['FAIL', 'FAIL']);
});

test('emailEvidence: con DKIM válido la clase es FIRMADO_POR_INTERMEDIARIO, sin él OBSERVADO_POR_DESTINATARIO', async () => {
  const ok = await emailEvidence(RAW_8463, { resolveKey });
  assert.equal(ok.class, FOREIGN_EVIDENCE.SIGNED_BY_INTERMEDIARY);
  assert.equal(ok.atMs, 1528637909000);
  const bad = await emailEvidence(RAW_8463.replace('hungry', 'angry'), { resolveKey });
  assert.equal(bad.class, FOREIGN_EVIDENCE.OBSERVED_BY_RECIPIENT);
});

// Codificador independiente escrito a partir del texto de TS 23.040 §9.2.3.11 (no reutiliza el decodificador).
const semiOct = (d2) => ((d2 % 10) << 4) | Math.floor(d2 / 10);
function sctsFromSpec({ y, mo, d, h, mi, s, quarters }) {
  const tz = semiOct(Math.abs(quarters)) | (quarters < 0 ? 0x08 : 0);
  return Uint8Array.from([semiOct(y % 100), semiOct(mo), semiOct(d), semiOct(h), semiOct(mi), semiOct(s), tz]);
}

test('TP-SCTS (3GPP TS 23.040 §9.2.3.11): ejemplo del Reino Unido del propio texto, signo negativo y cuartos de hora', () => {
  // El texto: «en el Reino Unido el ajuste de invierno es 00000000 y el de verano 01000000».
  assert.equal(decodeScts(Uint8Array.from([0x62, 0x70, 0x01, 0x21, 0x00, 0x00, 0x00])).tzMinutes, 0);
  const summer = decodeScts(Uint8Array.from([0x62, 0x70, 0x01, 0x21, 0x00, 0x00, 0b01000000]));
  assert.equal(summer.tzMinutes, 60);
  assert.equal(summer.utcMs, Date.UTC(2026, 6, 10, 11, 0, 0));
  for (const c of [
    { y: 2026, mo: 12, d: 3, h: 10, mi: 5, s: 9, quarters: 4 },
    { y: 2026, mo: 12, d: 3, h: 10, mi: 5, s: 9, quarters: -20 }, // UTC−5
    { y: 2030, mo: 2, d: 28, h: 23, mi: 59, s: 59, quarters: 22 }, // UTC+5:30
    { y: 2026, mo: 1, d: 1, h: 0, mi: 15, s: 0, quarters: -14 }, // UTC−3:30
  ]) {
    const r = decodeScts(sctsFromSpec(c));
    assert.equal(r.tzMinutes, c.quarters * 15);
    assert.equal(r.utcMs, Date.UTC(c.y, c.mo - 1, c.d, c.h, c.mi, c.s) - c.quarters * 15 * 60_000);
  }
  // «Si recibe un valor no entero, asume el dígito 0»
  assert.equal(decodeScts(Uint8Array.from([0x62, 0x70, 0x01, 0x21, 0x0f, 0x00, 0x00])).local.minute, 0);
  assert.throws(() => decodeScts(new Uint8Array(6)));
});

test('SMS-DELIVER completo construido campo a campo según §9.2.2.1: remitente, sello y texto; evidencia sin firma', () => {
  const gsm7 = (str) => { // empaquetado de septetos para ASCII básico (coincide con GSM 7 bits en letras, cifras y espacio)
    const out = []; let acc = 0, bits = 0;
    for (const ch of str) { acc |= ch.charCodeAt(0) << bits; bits += 7; while (bits >= 8) { out.push(acc & 255); acc >>= 8; bits -= 8; } }
    if (bits) out.push(acc & 255);
    return out;
  };
  const bcd = (digits) => { const d = digits.length % 2 ? `${digits}F` : digits; const o = []; for (let i = 0; i < d.length; i += 2) o.push(parseInt(d[i + 1] + d[i], 16)); return o; };
  const text = 'SN2 PRUEBA 42';
  const pdu = [
    7, 0x91, ...bcd('34600000001'), // SMSC internacional
    0x04, // SMS-DELIVER, TP-MMS
    11, 0x91, ...bcd('34611223344'), // remitente
    0x00, 0x00, // PID, DCS GSM 7 bits
    ...sctsFromSpec({ y: 2026, mo: 12, d: 3, h: 11, mi: 30, s: 0, quarters: 4 }),
    text.length, ...gsm7(text),
  ];
  const hexPdu = pdu.map((x) => x.toString(16).padStart(2, '0')).join('');
  const r = parseSmsDeliverPdu(hexPdu);
  assert.equal(r.smsc, '+34600000001');
  assert.equal(r.originator, '+34611223344');
  assert.equal(r.text, text);
  assert.equal(r.scts.utcMs, Date.UTC(2026, 11, 3, 10, 30, 0));
  assert.equal(r.evidence.class, FOREIGN_EVIDENCE.DECLARED_BY_NETWORK);
  assert.equal(r.evidence.signed, false);
  assert.throws(() => parseSmsDeliverPdu('00' + '01' + '00'.repeat(20)), /SMS-DELIVER/);
});

test('SMS-STATUS-REPORT (§9.2.2.3): el emisor recibe de la red la hora de entrega al móvil (TP-DT) y el resultado (TP-ST)', () => {
  const bcd = (digits) => { const d = digits.length % 2 ? `${digits}F` : digits; const o = []; for (let i = 0; i < d.length; i += 2) o.push(parseInt(d[i + 1] + d[i], 16)); return o; };
  const build = (st) => [0x00, 0x06, 0x2a, 11, 0x91, ...bcd('34611223344'),
    ...sctsFromSpec({ y: 2026, mo: 12, d: 3, h: 11, mi: 0, s: 0, quarters: 4 }),
    ...sctsFromSpec({ y: 2026, mo: 12, d: 3, h: 11, mi: 0, s: 42, quarters: 4 }), st].map((x) => x.toString(16).padStart(2, '0')).join('');
  const r = parseSmsStatusReportPdu(build(0x00));
  assert.equal(r.messageRef, 0x2a);
  assert.equal(r.recipient, '+34611223344');
  assert.equal(r.dischargedAtMs - r.submittedAtMs, 42_000);
  assert.equal(r.status.outcome, 'RECIBIDO_POR_EL_MOVIL');
  assert.equal(r.evidence.class, FOREIGN_EVIDENCE.DECLARED_BY_NETWORK);
  assert.equal(r.evidence.signed, false);
  // Tabla de §9.2.3.15
  assert.equal(classifySmsStatus(0x01).outcome, 'REENVIADO_SIN_CONFIRMAR');
  assert.equal(classifySmsStatus(0x21).final, false); // SME busy, el centro sigue intentando
  assert.equal(classifySmsStatus(0x46).outcome, 'ERROR_PERMANENTE'); // validez caducada
  assert.equal(classifySmsStatus(0x62).outcome, 'ERROR_TEMPORAL_SIN_MAS_INTENTOS');
  assert.equal(classifySmsStatus(0x80).code, 0x63, 'reservado → «Service rejected»');
  assert.throws(() => parseSmsStatusReportPdu(build(0).replace(/^0006/, '0004')), /STATUS-REPORT/);
});

test('Meshtastic: saltos = hop_start − hop_limit; hop_start 0 sin bitfield es DESCONOCIDO, no directo', () => {
  assert.deepEqual(meshtasticHops({ hopStart: 3, hopLimit: 1 }).hops, 2);
  assert.equal(meshtasticHops({ hopStart: 3, hopLimit: 3 }).hops, 0);
  assert.equal(meshtasticHops({ hopStart: 0, hopLimit: 0 }).status, 'DESCONOCIDO');
  assert.equal(meshtasticHops({ hopStart: 0, hopLimit: 0, bitfieldPresent: true }).hops, 0);
  assert.equal(meshtasticHops({ hopStart: 2, hopLimit: 5 }).status, 'INCOHERENTE');
  assert.equal(meshtasticHops({ hopStart: 3, hopLimit: 1 }).evidence.signed, false);
});

/* ---------- 3. Informe de entrega y traza ---------- */

async function roundTrip({ deliver, k = 3, n = 5 }) {
  const p = await pair();
  const channels = [FOREIGN_CHANNELS.SMS, FOREIGN_CHANNELS.EMAIL, FOREIGN_CHANNELS.NOSTR, FOREIGN_CHANNELS.MESHTASTIC, FOREIGN_CHANNELS.QR_PAPER].slice(0, n);
  const sentAt = Date.UTC(2026, 11, 3, 10, 0, 0);
  const s = await sealForeign({ bytes: msg, k, n, key: p.kA, senderTag: p.tagA, channels });
  const rx = createForeignReceiver({ key: p.kB, peerSenderTag: p.tagA });
  for (const [i, obsChan, delayS, evidence] of deliver) await rx.ingest(s.frames[i].bytes, { channel: obsChan, arrivedAt: sentAt + delayS * 1000, evidence });
  const g = rx.group(Buffer.from(s.msgId).toString('hex'));
  const report = await signDeliveryReport(p.bob.sign.privateKey, g, { at: sentAt + 3600_000 });
  const sent = { msgIdHex: Buffer.from(s.msgId).toString('hex'), k, sentAt, frames: s.frames.map((f) => ({ idx: f.idx, channel: f.channel })) };
  return { p, s, report, sent };
}

test('informe firmado: el emisor ve por dónde llegó cada fragmento, cuándo y con qué prueba; detecta desvíos', async () => {
  const { p, report, sent } = await roundTrip({ deliver: [
    [0, FOREIGN_CHANNELS.SMS, 40, { class: FOREIGN_EVIDENCE.DECLARED_BY_NETWORK, by: 'SMSC', atMs: 1 }],
    [1, FOREIGN_CHANNELS.EMAIL, 300, { class: FOREIGN_EVIDENCE.SIGNED_BY_INTERMEDIARY, by: 'example.org (DKIM)', atMs: 2 }],
    [3, FOREIGN_CHANNELS.QR_PAPER, 1800], // el fragmento de Meshtastic llegó impreso en papel
  ] });
  assert.ok(report.length <= 16 + 5 * 12 + 64);
  const t = await verifyDeliveryReport(report, p.bob.publicIdentity.signPub, sent);
  assert.equal(t.verified, true);
  assert.equal(t.delivered, true);
  const byIdx = Object.fromEntries(t.hops.map((h) => [h.idx, h]));
  assert.equal(byIdx[0].arrivedVia, 'SMS'); assert.equal(byIdx[0].latencyS, 40); assert.equal(byIdx[0].evidence, FOREIGN_EVIDENCE.DECLARED_BY_NETWORK);
  assert.equal(byIdx[1].evidence, FOREIGN_EVIDENCE.SIGNED_BY_INTERMEDIARY);
  assert.equal(byIdx[3].rerouted, true); assert.equal(byIdx[3].arrivedVia, 'QR_PAPER');
  assert.equal(byIdx[2].status, 'NO_CONSTA');
  assert.equal(byIdx[4].status, 'NO_CONSTA');
});

test('informe: firma ajena, un bit cambiado, otro mensaje o basura → nada se presenta como entregado', async () => {
  const { p, report, sent } = await roundTrip({ deliver: [[0, FOREIGN_CHANNELS.SMS, 1], [1, FOREIGN_CHANNELS.EMAIL, 2], [2, FOREIGN_CHANNELS.NOSTR, 3]] });
  const other = await generateIdentity();
  assert.equal((await verifyDeliveryReport(report, other.publicIdentity.signPub, sent)).reason, 'BAD_SIGNATURE');
  for (let i = 0; i < report.length; i += 7) {
    const r = Uint8Array.from(report); r[i] ^= 0x10;
    const v = await verifyDeliveryReport(r, p.bob.publicIdentity.signPub, sent);
    assert.equal(v.verified, false, `byte ${i}`);
  }
  assert.equal((await verifyDeliveryReport(report, p.bob.publicIdentity.signPub, { ...sent, msgIdHex: '00'.repeat(8) })).reason, 'OTHER_MESSAGE');
  assert.equal((await verifyDeliveryReport(new Uint8Array(10), p.bob.publicIdentity.signPub, sent)).reason, 'MALFORMED');
  assert.equal((await verifyDeliveryReport(report, p.bob.publicIdentity.signPub, sent)).delivered, true);
});

test('informe incompleto (menos de k): verificado pero NO entregado', async () => {
  const { p, report, sent } = await roundTrip({ deliver: [[0, FOREIGN_CHANNELS.SMS, 1], [4, FOREIGN_CHANNELS.QR_PAPER, 2]] });
  const t = await verifyDeliveryReport(report, p.bob.publicIdentity.signPub, sent);
  assert.equal(t.verified, true);
  assert.equal(t.delivered, false);
  assert.equal(t.complete, false);
});

test('el informe vuelve por el canal bidireccional: troceado y sellado con la misma clave de pareja (FOREIGN_KIND.REPORT)', async () => {
  const { p, report } = await roundTrip({ deliver: [[0, FOREIGN_CHANNELS.SMS, 1], [1, FOREIGN_CHANNELS.EMAIL, 2], [2, FOREIGN_CHANNELS.NOSTR, 3]] });
  const back = await sealForeign({ bytes: report, k: 2, n: 3, key: p.kB, senderTag: p.tagB, channels: [FOREIGN_CHANNELS.SMS, FOREIGN_CHANNELS.SMS, FOREIGN_CHANNELS.EMAIL], kind: FOREIGN_KIND.REPORT });
  const rxA = createForeignReceiver({ key: p.kA, peerSenderTag: p.tagB });
  await rxA.ingest(back.frames[2].bytes, { channel: FOREIGN_CHANNELS.EMAIL, arrivedAt: 0 });
  const out = await rxA.ingest(back.frames[0].bytes, { channel: FOREIGN_CHANNELS.SMS, arrivedAt: 1 });
  assert.equal(out.kind, FOREIGN_KIND.REPORT);
  assert.deepEqual(out.data, report);
});

test('channelStats: solo cuenta trazas verificadas; «no consta» no se confunde con «perdido»', async () => {
  const a = await roundTrip({ deliver: [[0, FOREIGN_CHANNELS.SMS, 10], [1, FOREIGN_CHANNELS.EMAIL, 20], [2, FOREIGN_CHANNELS.NOSTR, 30]] });
  const b = await roundTrip({ deliver: [[0, FOREIGN_CHANNELS.SMS, 50], [3, FOREIGN_CHANNELS.QR_PAPER, 60], [4, FOREIGN_CHANNELS.QR_PAPER, 70]] });
  const ta = await verifyDeliveryReport(a.report, a.p.bob.publicIdentity.signPub, a.sent);
  const tb = await verifyDeliveryReport(b.report, b.p.bob.publicIdentity.signPub, b.sent);
  const s = channelStats([ta, tb, { verified: false, reason: 'BAD_SIGNATURE', hops: [{ sentVia: 'SMS', status: 'RECIBIDO' }] }]);
  assert.deepEqual(s.SMS, { received: 2, notReported: 0, latenciesS: [10, 50], rerouted: 0 });
  assert.deepEqual(s.MESHTASTIC, { received: 1, notReported: 1, latenciesS: [60], rerouted: 1 });
  assert.equal(s.EMAIL.notReported, 1);
});

/* ---------- 4. Estructura ---------- */

test('el módulo no hace red ni toca APIs del dispositivo: la consulta DNS y la captura de canal las aporta quien llama', () => {
  const src = readFileSync(new URL('../src/foreign-path.mjs', import.meta.url), 'utf8');
  for (const bad of ['fetch(', 'XMLHttpRequest', 'navigator.', 'require(']) assert.ok(!src.includes(bad), bad);
});
