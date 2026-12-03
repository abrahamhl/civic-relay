// Petición de asistencia a dispositivo: cuatro candados, máquina de estados fail-closed y oráculo independiente.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateIdentity } from '../src/envelope.mjs';
import { createOrganization, issueCredential } from '../src/roles.mjs';
import { keyThumb } from '../src/remote-command.mjs';
import {
  STATES, TERMINAL, TRANSITIONS, nextState, CAPABILITIES, LEVELS, ASSIST_ROLES, DEVICE_ASSIST_PUBLIC_ENABLED, COMMITTEE_REVIEW, HARD_LIMITS,
  signPolicy, acceptPolicyUpdate, signAssistRequest, checkAuthority, receiveRequest, applyEvent, tick, revokeCapability, decide,
  verifyLedger, ownerLog, signResponse, verifyResponse, operatorRow,
} from '../src/device-assist.mjs';

const NOW = Date.UTC(2026, 11, 3, 10);
const EVENTS = ['EVALUATE_DENY', 'EVALUATE_OFFER', 'EVALUATE_GRANT', 'OWNER_ACCEPT', 'OWNER_DECLINE', 'TIMEOUT', 'OWNER_REVOKE', 'GRANT_ENDED', 'OPERATOR_CLOSE'];
const OS_ALL = { permissions: { location_precise: true, bluetooth_advertise: true, camera: true }, radios: { bluetooth: true } };

async function world({ role = 'INSTITUTIONAL_OPERATOR', levels = {}, orgKinds = null, maxGrantS = 600 } = {}) {
  const org = await createOrganization({ id: '112-test', name: '112 de prueba', kind: 'CIVIL_PROTECTION' });
  const op = await generateIdentity();
  const credential = await issueCredential(org, { subject: await keyThumb(op.publicIdentity.signPub), role, unit: 'SALA-1', validFrom: NOW - 1e6, validUntil: NOW + 1e8 });
  const owner = await generateIdentity();
  const deviceFp = owner.publicIdentity.fingerprint;
  const policy = await signPolicy(owner.sign, { deviceFp, version: 1, issuedAt: NOW - 1000, maxGrantS, orgKinds, levels });
  const ctx = (extra = {}) => ({ anchors: [org.anchor], policy, ownerPub: owner.publicIdentity.signPub, inDeclaredZone: true, os: OS_ALL, seen: new Set(), ledger: [], now: NOW, simulation: true, ...extra });
  const request = (capability, extra = {}) => signAssistRequest({ issuerKeys: op.sign, credential, capability, incidentId: 'INC-1', purpose: 'Localizar a una persona atrapada', target: { deviceFp }, issuedAt: NOW - 1000, expiresAt: NOW + 900_000, ...extra });
  return { org, op, credential, owner, deviceFp, policy, ctx, request };
}

/* ---------- Máquina de estados ---------- */

test('tabla de transiciones: exhaustiva, terminales sin salida y todo estado alcanzable desde RECIBIDA', () => {
  for (const s of STATES) for (const e of EVENTS) {
    const allowed = TRANSITIONS[s][e];
    if (allowed) assert.equal(nextState(s, e), allowed);
    else assert.throws(() => nextState(s, e), /no permitida/, `${s} --${e}`);
  }
  for (const t of TERMINAL) assert.deepEqual(Object.keys(TRANSITIONS[t]), [], t);
  const reach = new Set(['RECIBIDA']); let grew = true;
  while (grew) { grew = false; for (const s of [...reach]) for (const to of Object.values(TRANSITIONS[s])) if (!reach.has(to)) { reach.add(to); grew = true; } }
  assert.deepEqual([...reach].sort(), [...STATES].sort());
  assert.throws(() => nextState('INVENTADO', 'OWNER_ACCEPT'), /desconocido/);
  // CONCEDIDA solo se alcanza por evaluación (preautorizado) o por el toque del dueño.
  const into = STATES.flatMap((s) => Object.entries(TRANSITIONS[s]).filter(([, to]) => to === 'CONCEDIDA').map(([e]) => `${s}:${e}`));
  assert.deepEqual(into.sort(), ['OFERTA_PENDIENTE:OWNER_ACCEPT', 'RECIBIDA:EVALUATE_GRANT']);
});

/* ---------- Candado 1: autoridad ---------- */

test('autoridad: la petición válida pasa; cada fallo tiene su motivo y acaba DENEGADA', async () => {
  const w = await world({ levels: { SEND_STATUS: 'PREAUTORIZADO' } });
  const ok = await w.request('SEND_STATUS');
  assert.equal((await checkAuthority(ok, w.ctx())).ok, true);
  const cases = [
    ['REPLAY', ok, { seen: new Set([ok.id]) }],
    ['EXPIRED', ok, { now: NOW + 901_000 }],
    ['NOT_YET_VALID', await w.request('SEND_STATUS', { issuedAt: NOW + 3_600_000, expiresAt: NOW + 7_200_000 }), {}],
    ['CREDENTIAL_UNKNOWN_ORG', ok, { anchors: [] }],
    ['CREDENTIAL_REVOKED', ok, { revoked: new Set([w.credential.sig]) }],
    ['BAD_SIGNATURE', { ...ok, capability: 'OFFER_CAMERA' }, {}],
    ['BAD_SIGNATURE', { ...ok, purpose: 'Otra finalidad' }, {}],
    ['BAD_SIGNATURE', { ...ok, target: { deviceFp: 'otro', zoneId: null } }, {}],
    ['KEY_NOT_BOUND_TO_CREDENTIAL', { ...ok, issuer: { ...ok.issuer, pub: (await generateIdentity()).publicIdentity.signPub } }, {}],
    ['NO_PURPOSE', { ...ok, purpose: '  ' }, {}],
    ['UNKNOWN_CAPABILITY', { ...ok, capability: 'ENCENDER_MOVIL' }, {}],
    ['MALFORMED', null, {}],
    ['MALFORMED', { ...ok, issuer: null }, {}],
  ];
  for (const [reason, req, extra] of cases) {
    const c = w.ctx(extra);
    assert.equal((await checkAuthority(req, c)).reason, reason, reason);
    const s = await receiveRequest(req, w.ctx(extra));
    assert.deepEqual([s.state, s.reason], ['DENEGADA', reason], `receive ${reason}`);
  }
  for (const role of ['VOLUNTEER', 'CITIZEN', 'NO_COORDINADOR', 'institutional_operator', '']) {
    const v = await world({ role: role || 'X', levels: { SEND_STATUS: 'PREAUTORIZADO' } });
    assert.equal((await receiveRequest(await v.request('SEND_STATUS'), v.ctx())).reason, 'ROLE_NOT_ALLOWED', role);
  }
  assert.ok(ASSIST_ROLES.includes('INSTITUTIONAL_OPERATOR') && ASSIST_ROLES.includes('COORDINADOR'));
});

test('autoridad: una petición aceptada no se puede reutilizar (anti-replay)', async () => {
  const w = await world({ levels: { SEND_STATUS: 'PREAUTORIZADO' } });
  const req = await w.request('SEND_STATUS');
  const c = w.ctx();
  assert.equal((await receiveRequest(req, c)).state, 'CONCEDIDA');
  assert.deepEqual([(await receiveRequest(req, c)).state, (await receiveRequest(req, c)).reason], ['DENEGADA', 'REPLAY']);
});

/* ---------- Candado 2: consentimiento ---------- */

test('consentimiento: sin política válida de este móvil, DENEGADA', async () => {
  const w = await world({ levels: { SEND_STATUS: 'PREAUTORIZADO' } });
  const stranger = await generateIdentity();
  const forged = await signPolicy(stranger.sign, { deviceFp: w.deviceFp, version: 9, issuedAt: NOW, maxGrantS: 600, levels: { SEND_STATUS: 'PREAUTORIZADO', GPS_PRECISION: 'PREAUTORIZADO' } });
  const cases = [
    ['POLICY_MALFORMED', { policy: null }],
    ['POLICY_BAD_SIGNATURE', { policy: forged }],
    ['POLICY_BAD_SIGNATURE', { policy: { ...w.policy, levels: { ...w.policy.levels, GPS_PRECISION: 'PREAUTORIZADO' } } }],
    ['POLICY_BAD_SIGNATURE', { policy: { ...w.policy, maxGrantS: 999_999 } }],
    ['POLICY_PREAUTH_NOT_ALLOWED', { policy: { ...w.policy, levels: { OFFER_CAMERA: 'PREAUTORIZADO' } } }],
  ];
  for (const [reason, extra] of cases) {
    const s = await receiveRequest(await w.request('SEND_STATUS'), w.ctx(extra));
    assert.deepEqual([s.state, s.reason], ['DENEGADA', reason], reason);
  }
  const other = await receiveRequest(await w.request('SEND_STATUS', { target: { deviceFp: 'otro-movil' } }), w.ctx());
  assert.deepEqual([other.state, other.reason], ['DENEGADA', 'NOT_TARGETED']);
});

test('consentimiento: capacidad ausente = NO; PREGUNTAR = oferta; PREAUTORIZADO solo concede dentro de zona declarada', async () => {
  const w = await world({ levels: { GPS_PRECISION: 'PREAUTORIZADO', SEND_STATUS: 'PREGUNTAR', EMIT_BEACON: 'NO' } });
  assert.deepEqual(Object.values(await (async () => { const s = await receiveRequest(await w.request('OFFER_CAMERA'), w.ctx()); return { s: s.state, r: s.reason }; })()), ['DENEGADA', 'NO_CONSENT']);
  assert.equal((await receiveRequest(await w.request('EMIT_BEACON'), w.ctx())).reason, 'NO_CONSENT');
  const ask = await receiveRequest(await w.request('SEND_STATUS'), w.ctx());
  assert.deepEqual([ask.state, ask.reason], ['OFERTA_PENDIENTE', 'POLICY_ASKS_OWNER']);
  const granted = await receiveRequest(await w.request('GPS_PRECISION'), w.ctx());
  assert.equal(granted.state, 'CONCEDIDA');
  assert.equal(granted.grantEndsAt, NOW + 600_000, 'la concesión dura lo que fijó el dueño, no lo que pide el operador');
  const outZone = await receiveRequest(await w.request('GPS_PRECISION'), w.ctx({ inDeclaredZone: false }));
  assert.deepEqual([outZone.state, outZone.reason], ['OFERTA_PENDIENTE', 'PREAUTH_ONLY_IN_DECLARED_ZONE']);
  const noZoneInfo = await receiveRequest(await w.request('GPS_PRECISION'), w.ctx({ inDeclaredZone: undefined }));
  assert.equal(noZoneInfo.state, 'OFERTA_PENDIENTE', 'sin dato de zona no se presume zona');
});

test('consentimiento: el dueño puede limitarlo a tipos de organismo', async () => {
  const w = await world({ levels: { SEND_STATUS: 'PREAUTORIZADO' }, orgKinds: ['FIRE', 'HEALTH'] });
  const s = await receiveRequest(await w.request('SEND_STATUS'), w.ctx());
  assert.deepEqual([s.state, s.reason], ['DENEGADA', 'ORG_KIND_NOT_CONSENTED']);
});

test('política: no se firma una política inválida y no se puede volver a una versión anterior', async () => {
  const w = await world({ levels: { SEND_STATUS: 'PREAUTORIZADO' } });
  await assert.rejects(signPolicy(w.owner.sign, { deviceFp: w.deviceFp, version: 1, issuedAt: NOW, levels: {} }), /POLICY_NO_MAX_GRANT/, 'sin duración máxima no hay valor por defecto');
  await assert.rejects(signPolicy(w.owner.sign, { deviceFp: w.deviceFp, version: 1, issuedAt: NOW, maxGrantS: 60, levels: { OFFER_CAMERA: 'PREAUTORIZADO' } }), /POLICY_PREAUTH_NOT_ALLOWED/);
  await assert.rejects(signPolicy(w.owner.sign, { deviceFp: w.deviceFp, version: 1, issuedAt: NOW, maxGrantS: 60, levels: { BLUETOOTH_ON: 'PREAUTORIZADO' } }), /POLICY_PREAUTH_NOT_ALLOWED/);
  await assert.rejects(signPolicy(w.owner.sign, { deviceFp: w.deviceFp, version: 1, issuedAt: NOW, maxGrantS: 60, levels: { MICROFONO: 'PREGUNTAR' } }), /POLICY_UNKNOWN_CAPABILITY/);
  const v2 = await signPolicy(w.owner.sign, { deviceFp: w.deviceFp, version: 2, issuedAt: NOW, maxGrantS: 600, levels: {} });
  assert.equal((await acceptPolicyUpdate(w.policy, v2, w.owner.publicIdentity.signPub)).ok, true);
  assert.equal((await acceptPolicyUpdate(v2, w.policy, w.owner.publicIdentity.signPub)).reason, 'POLICY_ROLLBACK');
  assert.equal((await acceptPolicyUpdate(v2, { ...v2, version: 3 }, w.owner.publicIdentity.signPub)).reason, 'POLICY_BAD_SIGNATURE');
});

/* ---------- Candado 3: sistema operativo ---------- */

test('SO: la cámara y encender Bluetooth siempre pasan por el dueño; sin permiso o radio, oferta (nunca concesión)', async () => {
  const w = await world({ levels: { OFFER_CAMERA: 'PREGUNTAR', BLUETOOTH_ON: 'PREGUNTAR', EMIT_BEACON: 'PREAUTORIZADO', GPS_PRECISION: 'PREAUTORIZADO' } });
  const cam = await receiveRequest(await w.request('OFFER_CAMERA'), w.ctx());
  assert.equal(cam.state, 'OFERTA_PENDIENTE'); assert.equal(cam.indicator, true); assert.equal(cam.osPrompt, true);
  assert.match(cam.reason, /OS_REQUIRES_OWNER_GESTURE/);
  const bt = await receiveRequest(await w.request('BLUETOOTH_ON'), w.ctx());
  assert.equal(bt.state, 'OFERTA_PENDIENTE'); assert.match(bt.reason, /OS_REQUIRES_OWNER_GESTURE/);
  const radioOff = await receiveRequest(await w.request('EMIT_BEACON'), w.ctx({ os: { ...OS_ALL, radios: { bluetooth: false } } }));
  assert.deepEqual([radioOff.state, radioOff.reason, radioOff.osPrompt], ['OFERTA_PENDIENTE', 'RADIO_OFF', true]);
  const approx = await receiveRequest(await w.request('GPS_PRECISION'), w.ctx({ os: { ...OS_ALL, permissions: { ...OS_ALL.permissions, location_precise: false } } }));
  assert.deepEqual([approx.state, approx.reason], ['OFERTA_PENDIENTE', 'OS_PERMISSION_NOT_GRANTED']);
  for (const k of ['OFFER_CAMERA', 'BLUETOOTH_ON']) assert.equal(CAPABILITIES[k].preauthAllowed, false, k);
  assert.ok(CAPABILITIES.OFFER_CAMERA.sources.length >= 2 && CAPABILITIES.BLUETOOTH_ON.sources.length >= 1, 'las restricciones del SO citan fuente');
});

/* ---------- Candado 4: auditoría ---------- */

test('auditoría: todo queda en una cadena verificable que el dueño lee; manipular una entrada la rompe', async () => {
  const w = await world({ levels: { SEND_STATUS: 'PREGUNTAR' } });
  const c = w.ctx();
  const s = await receiveRequest(await w.request('SEND_STATUS'), c);
  const g = await applyEvent(s, 'OWNER_ACCEPT', { now: NOW + 5000, ledger: c.ledger, policy: w.policy });
  await receiveRequest(await w.request('OFFER_CAMERA'), c); // denegada: también se registra
  assert.equal(g.state, 'CONCEDIDA');
  assert.deepEqual(c.ledger.map((e) => e.state), ['RECIBIDA', 'OFERTA_PENDIENTE', 'CONCEDIDA', 'RECIBIDA', 'DENEGADA']);
  assert.deepEqual(await verifyLedger(c.ledger), { ok: true, length: 5 });
  const log = ownerLog(c.ledger);
  assert.equal(log[0].quien, 'CIVIL_PROTECTION · INSTITUTIONAL_OPERATOR · SALA-1');
  assert.equal(log[0].finalidad, 'Localizar a una persona atrapada');
  const tampered = c.ledger.map((e) => ({ ...e }));
  tampered[2].state = 'DENEGADA';
  assert.equal((await verifyLedger(tampered)).ok, false);
  const dropped = c.ledger.filter((_, i) => i !== 1);
  assert.equal((await verifyLedger(dropped)).reason, 'LINK_BROKEN', 'borrar una entrada intermedia rompe el enlace');
  // Límite honesto: recortar la COLA deja una cadena válida más corta. Lo detecta la cabeza (ledgerHead)
  // que el móvil firma en cada respuesta y que conserva el operador.
  const truncated = c.ledger.slice(0, 3);
  assert.equal((await verifyLedger(truncated)).ok, true);
  const resp = await signResponse(w.owner.sign, { session: g, deviceFp: w.deviceFp, at: NOW + 6000, ledger: c.ledger });
  assert.notEqual(resp.ledgerHead, truncated.at(-1).hash);
  assert.equal(resp.ledgerHead, c.ledger.at(-1).hash);
});

/* ---------- Ciclo de vida ---------- */

test('ciclo: oferta aceptada → concedida → finaliza sola; aceptar tarde = caducada; revocar corta y no hay vuelta atrás', async () => {
  const w = await world({ levels: { SEND_STATUS: 'PREGUNTAR', GPS_PRECISION: 'PREAUTORIZADO' }, maxGrantS: 120 });
  const c = w.ctx();
  const offer = await receiveRequest(await w.request('SEND_STATUS'), c);
  const g = await applyEvent(offer, 'OWNER_ACCEPT', { now: NOW + 10_000, ledger: c.ledger, policy: w.policy });
  assert.equal(g.grantEndsAt, NOW + 130_000);
  assert.equal((await tick([g], { now: NOW + 129_000, ledger: c.ledger, policy: w.policy }))[0].state, 'CONCEDIDA');
  assert.equal((await tick([g], { now: NOW + 130_000, ledger: c.ledger, policy: w.policy }))[0].state, 'FINALIZADA');
  const late = await receiveRequest(await w.request('SEND_STATUS'), c);
  assert.equal((await applyEvent(late, 'OWNER_ACCEPT', { now: NOW + 901_000, ledger: c.ledger, policy: w.policy })).state, 'CADUCADA');
  const declined = await applyEvent(await receiveRequest(await w.request('SEND_STATUS'), c), 'OWNER_DECLINE', { now: NOW, ledger: c.ledger, policy: w.policy });
  assert.equal(declined.state, 'DENEGADA');
  await assert.rejects(applyEvent(declined, 'OWNER_ACCEPT', { now: NOW, ledger: c.ledger, policy: w.policy }), /no permitida/, 'un estado terminal no se reabre');
  const gps = await receiveRequest(await w.request('GPS_PRECISION'), c);
  const r = await revokeCapability({ ownerSignKeys: w.owner.sign, policy: w.policy, capability: 'GPS_PRECISION', now: NOW + 1000, sessions: [gps], ledger: c.ledger });
  assert.equal(r.sessions[0].state, 'REVOCADA');
  assert.equal(r.policy.version, 2); assert.equal(r.policy.levels.GPS_PRECISION, 'NO');
  assert.equal((await acceptPolicyUpdate(r.policy, w.policy, w.owner.publicIdentity.signPub)).reason, 'POLICY_ROLLBACK');
  const again = await receiveRequest(await w.request('GPS_PRECISION'), w.ctx({ policy: r.policy }));
  assert.deepEqual([again.state, again.reason], ['DENEGADA', 'NO_CONSENT']);
  assert.equal((await verifyLedger(c.ledger)).ok, true);
});

/* ---------- Respuesta firmada y vista del operador ---------- */

test('respuesta firmada: el operador la verifica; el estado solo viaja con SEND_STATUS concedido y declarado como reportado', async () => {
  const w = await world({ levels: { SEND_STATUS: 'PREAUTORIZADO' } });
  const c = w.ctx();
  const s = await receiveRequest(await w.request('SEND_STATUS'), c);
  const status = { battery: 37, sensors: ['gps', 'ble'], deviceType: 'android' };
  const resp = await signResponse(w.owner.sign, { session: s, deviceFp: w.deviceFp, at: NOW + 2000, ledger: c.ledger, status });
  assert.equal(resp.status.basis, 'REPORTADO_POR_EL_MOVIL');
  assert.equal((await verifyResponse(resp, w.owner.publicIdentity.signPub)).ok, true);
  assert.equal((await verifyResponse({ ...resp, state: 'DENEGADA' }, w.owner.publicIdentity.signPub)).reason, 'BAD_SIGNATURE');
  assert.equal((await verifyResponse({ ...resp, status: { ...resp.status, battery: 99 } }, w.owner.publicIdentity.signPub)).reason, 'BAD_SIGNATURE');
  const row = await operatorRow({ deviceLabel: 'M1', devicePub: w.owner.publicIdentity.signPub, response: resp, nowMs: NOW + 62_000 });
  assert.deepEqual([row.verified, row.state, row.ageS, row.status.battery], [true, 'CONCEDIDA', 60, 37]);
  const denied = await receiveRequest(await w.request('OFFER_CAMERA'), c);
  const leak = await signResponse(w.owner.sign, { session: denied, deviceFp: w.deviceFp, at: NOW, ledger: c.ledger, status });
  assert.equal(leak.status, null, 'una denegación no filtra el estado del móvil');
  const silent = await operatorRow({ deviceLabel: 'M2', devicePub: w.owner.publicIdentity.signPub, response: null, nowMs: NOW });
  assert.equal(silent.state, 'SIN_RESPUESTA'); assert.match(silent.detail, /No se puede encender a distancia/);
  const forged = await operatorRow({ deviceLabel: 'M3', devicePub: (await generateIdentity()).publicIdentity.signPub, response: resp, nowMs: NOW });
  assert.equal(forged.verified, false);
});

/* ---------- Oráculo independiente ---------- */

// Especificación escrita aparte, sin leer CAPABILITIES: qué capacidades admiten preautorización, cuáles
// exigen siempre gesto del dueño y qué permiso/radio necesita cada una.
const ORACLE_SPEC = {
  GPS_PRECISION: { preauth: true, tap: false, perm: 'location_precise', radio: null },
  EMIT_BEACON: { preauth: true, tap: false, perm: 'bluetooth_advertise', radio: 'bluetooth' },
  BLUETOOTH_ON: { preauth: false, tap: true, perm: null, radio: null },
  OFFER_CAMERA: { preauth: false, tap: true, perm: 'camera', radio: null },
  SEND_STATUS: { preauth: true, tap: false, perm: null, radio: null },
};
function oracle({ cap, level, zone, perm, radio, orgOk }) {
  const s = ORACLE_SPEC[cap];
  if (!orgOk || level === 'NO' || level === undefined) return 'DENEGADA';
  const autoOk = level === 'PREAUTORIZADO' && s.preauth && zone === true && !s.tap && (!s.perm || perm) && (!s.radio || radio);
  return autoOk ? 'CONCEDIDA' : 'OFERTA_PENDIENTE';
}

test('oráculo: la decisión coincide con la especificación independiente en las 5×4×3×2×2×2 combinaciones', () => {
  assert.deepEqual(Object.keys(ORACLE_SPEC).sort(), Object.keys(CAPABILITIES).sort());
  let n = 0, granted = 0;
  for (const cap of Object.keys(ORACLE_SPEC)) for (const level of ['NO', 'PREGUNTAR', 'PREAUTORIZADO', undefined]) for (const zone of [true, false, undefined])
    for (const perm of [true, false]) for (const radio of [true, false]) for (const orgOk of [true, false]) {
      const os = { permissions: { location_precise: perm, bluetooth_advertise: perm, camera: perm }, radios: { bluetooth: radio } };
      const d = decide({ capability: cap, level, inDeclaredZone: zone, os, issuerOrgKind: 'FIRE', orgKinds: orgOk ? null : ['HEALTH'] });
      const got = { EVALUATE_DENY: 'DENEGADA', EVALUATE_OFFER: 'OFERTA_PENDIENTE', EVALUATE_GRANT: 'CONCEDIDA' }[d.event];
      assert.equal(got, oracle({ cap, level, zone, perm, radio, orgOk }), JSON.stringify({ cap, level, zone, perm, radio, orgOk }));
      n++; if (got === 'CONCEDIDA') granted++;
    }
  assert.equal(n, 5 * 4 * 3 * 2 * 2 * 2);
  // GPS (permiso sí; radio indiferente: 2) + baliza (permiso y radio: 1) + estado (permiso y radio indiferentes: 4).
  assert.equal(granted, 7, 'solo 7 de 480 combinaciones conceden sin toque del dueño');
});

test('fail-closed bajo manipulación: 300 peticiones alteradas al azar jamás acaban CONCEDIDA', async () => {
  const w = await world({ levels: { GPS_PRECISION: 'PREAUTORIZADO', EMIT_BEACON: 'PREAUTORIZADO', SEND_STATUS: 'PREAUTORIZADO' } });
  const base = await w.request('SEND_STATUS');
  let seed = 0x5eed;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
  const mutations = [
    (r) => ({ ...r, sig: r.sig.slice(0, 10) + (r.sig[10] === 'A' ? 'B' : 'A') + r.sig.slice(11) }),
    (r) => ({ ...r, capability: ['GPS_PRECISION', 'EMIT_BEACON'][Math.floor(rnd() * 2)] }),
    (r) => ({ ...r, expiresAt: r.expiresAt + 1 }),
    (r) => ({ ...r, incidentId: 'INC-' + Math.floor(rnd() * 1e6) }),
    (r) => ({ ...r, issuer: { ...r.issuer, credential: { ...r.issuer.credential, role: 'INSTITUTIONAL_OPERATOR', unit: 'OTRA' } } }),
    (r) => ({ ...r, issuer: { ...r.issuer, credential: { ...r.issuer.credential, validUntil: r.issuer.credential.validUntil + 1 } } }),
    (r) => ({ ...r, id: 'x' + Math.floor(rnd() * 1e9) }),
    (r) => ({ ...r, v: 2 }),
  ];
  for (let i = 0; i < 300; i++) {
    const m = mutations[Math.floor(rnd() * mutations.length)];
    const s = await receiveRequest(m(base), w.ctx());
    assert.notEqual(s.state, 'CONCEDIDA', `iteración ${i}`);
    assert.equal(s.state, 'DENEGADA');
  }
});

/* ---------- Estructura: no es una puerta trasera ---------- */

test('estructura: interruptor público apagado, sin red ni acceso a cámara en el núcleo, límites y comité declarados', () => {
  assert.equal(DEVICE_ASSIST_PUBLIC_ENABLED, false);
  const src = readFileSync(new URL('../src/device-assist.mjs', import.meta.url), 'utf8');
  for (const forbidden of [/\bfetch\(/, /XMLHttpRequest/, /WebSocket/, /getUserMedia/, /requestDevice/, /navigator\./]) assert.doesNotMatch(src, forbidden, String(forbidden));
  assert.deepEqual(HARD_LIMITS.map((l) => l.id), ['APAGADO', 'ENCUBIERTO', 'SIN_CONSENTIMIENTO']);
  assert.ok(COMMITTEE_REVIEW.length >= 5);
  assert.ok(Object.values(LEVELS).length === 3);
});


test('interruptor público: sin simulación declarada la petición se deniega y queda auditada', async () => {
  const w = await world({ levels: { SEND_STATUS: 'PREAUTORIZADO' } });
  const c = w.ctx({ simulation: false });
  const out = await receiveRequest(await w.request('SEND_STATUS'), c);
  assert.equal(out.state, 'DENEGADA');
  assert.equal(out.reason, 'PUBLIC_DEVICE_ASSIST_DISABLED');
  assert.equal((await verifyLedger(c.ledger)).ok, true);
  assert.equal(c.ledger.at(-1).reason, 'PUBLIC_DEVICE_ASSIST_DISABLED');
});
