// @ts-check
/**
 * SENDA · Petición de asistencia a dispositivo, con cuatro candados y máquina de estados fail-closed.
 *
 * Qué es: un organismo verificado (p. ej. un 112) PIDE a un móvil que le ayude en un operativo
 * (subir la precisión del GPS, emitir baliza, encender Bluetooth, ofrecer la cámara, enviar su estado).
 * El móvil —que controla su dueño— DECIDE según una política que el dueño firmó de antemano.
 * Qué NO es: una puerta trasera. El organismo nunca «entra» en el móvil; sin política que lo cubra,
 * la respuesta es DENEGADA.
 *
 * Los cuatro candados, en este orden y sin excepción:
 *  1. AUTORIDAD   petición firmada con la clave ligada a una credencial institucional (roles.mjs),
 *                 vigente, de un rol de la lista cerrada, sin repetición (anti-replay).
 *  2. CONSENTIMIENTO política firmada por el dueño, granular por capacidad (NO / PREGUNTAR /
 *                 PREAUTORIZADO), versionada (no se puede volver a una versión anterior) y revocable.
 *  3. SISTEMA OPERATIVO nada encubierto: lo que el SO exige que pase por el dueño, pasa por el dueño.
 *  4. AUDITORÍA   cada petición, decisión y cambio de estado entra en una cadena SHA-256 a prueba de
 *                 manipulación (la de analytic-dictamen.mjs) que el dueño ve. La respuesta del móvil va
 *                 firmada por el propio móvil (mismo patrón que custody-receipt.mjs: serialización
 *                 canónica en array fijo + ECDSA P-256).
 *
 * Interruptor público: igual que las órdenes remotas (remote-command.mjs, auditoría SEC-02), esto queda
 * APAGADO en superficies públicas mientras no exista una PKI institucional con anclas incluidas en la
 * compilación. Las piezas web lo ejecutan como SIMULACIÓN declarada, con claves generadas en el navegador.
 */
import { b64, unb64 } from './b64.mjs';
import { verifyCredential, COORDINATOR_ROLES } from './roles.mjs';
import { keyThumb } from './remote-command.mjs';
import { canon, sha256Hex, verifyChain } from './analytic-dictamen.mjs';

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' };
const SIG = { name: 'ECDSA', hash: 'SHA-256' };

export const DEVICE_ASSIST_PUBLIC_ENABLED = false;
/** La función pública solo se ejecuta si el interruptor está activo o si el llamador declara simulación. */
export function deviceAssistAllowed({ simulation = false } = {}) { return DEVICE_ASSIST_PUBLIC_ENABLED || simulation === true; }
/** Tolerancia de reloj: la misma convención de diseño que roles/custody/signed-beacon (no es un dato medido). */
export const CLOCK_SKEW_MS = 5 * 60 * 1000;

/** Roles que pueden pedir asistencia (comparación exacta). INSTITUTIONAL_OPERATOR es el rol de rbac.mjs. */
export const ASSIST_ROLES = Object.freeze([...COORDINATOR_ROLES, 'INSTITUTIONAL_OPERATOR']);

export const LEVELS = Object.freeze({ NO: 'NO', PREGUNTAR: 'PREGUNTAR', PREAUTORIZADO: 'PREAUTORIZADO' });

/** Fuentes de las restricciones del sistema operativo (consultadas el 2026-12-03). */
export const OS_SOURCES = Object.freeze({
  ANDROID9_BG_SENSORS: 'developer.android.com/about/versions/pie/android-9.0-changes-all — «Your app cannot access the microphone or camera» en segundo plano (Android 9+)',
  ANDROID12_INDICATORS: 'developer.android.com/about/versions/12/behavior-changes-all — icono en la barra de estado al usar cámara o micrófono (Android 12+)',
  ANDROID13_BT_ENABLE: 'developer.android.com/reference/android/bluetooth/BluetoothAdapter — desde TIRAMISU (API 33) las apps no pueden encender/apagar Bluetooth; usar ACTION_REQUEST_ENABLE (diálogo al usuario)',
  ANDROID_LOCATION_ACCURACY: 'developer.android.com/develop/sensors-and-location/location/permissions — el permiso de ubicación es preciso o aproximado y lo elige el usuario',
  IOS_BG_CAMERA: 'developer.apple.com — AVCaptureSession.InterruptionReason.videoDeviceNotAvailableInBackground (existe el caso; el texto de la página no se pudo leer: no verificado en detalle)',
});

/**
 * Capacidades. `osTapAlways`: el SO exige un gesto del dueño aunque él lo haya preautorizado.
 * `preauthAllowed`: si la política del dueño puede preautorizarla (false = siempre oferta; decisión
 * provisional y conservadora, reservada al comité). `osPermission`/`radio`: requisitos del SO.
 */
export const CAPABILITIES = Object.freeze({
  GPS_PRECISION: Object.freeze({ label: 'Subir la precisión del GPS', osPermission: 'location_precise', radio: null, osTapAlways: false, preauthAllowed: true, indicator: false, sources: ['ANDROID_LOCATION_ACCURACY'] }),
  EMIT_BEACON: Object.freeze({ label: 'Emitir baliza Bluetooth', osPermission: 'bluetooth_advertise', radio: 'bluetooth', osTapAlways: false, preauthAllowed: true, indicator: false, sources: [] }),
  BLUETOOTH_ON: Object.freeze({ label: 'Encender Bluetooth', osPermission: null, radio: null, osTapAlways: true, preauthAllowed: false, indicator: false, sources: ['ANDROID13_BT_ENABLE'] }),
  OFFER_CAMERA: Object.freeze({ label: 'Ofrecer la cámara', osPermission: 'camera', radio: null, osTapAlways: true, preauthAllowed: false, indicator: true, sources: ['ANDROID9_BG_SENSORS', 'ANDROID12_INDICATORS', 'IOS_BG_CAMERA'] }),
  SEND_STATUS: Object.freeze({ label: 'Enviar estado (batería, sensores, tipo de equipo)', osPermission: null, radio: null, osTapAlways: false, preauthAllowed: true, indicator: false, sources: [] }),
});

/** Límites físicos y legales que la interfaz debe decir (no se rodean). */
export const HARD_LIMITS = Object.freeze([
  { id: 'APAGADO', text: 'Un móvil apagado no se puede encender por software. Alternativa honesta: modo de baja energía con baliza, configurado antes por el dueño y con el teléfono encendido.' },
  { id: 'ENCUBIERTO', text: 'La cámara y el micrófono no se pueden activar a escondidas: el SO exige permiso y muestra un indicador. Hacerlo sería stalkerware.' },
  { id: 'SIN_CONSENTIMIENTO', text: 'Controlar un dispositivo ajeno sin consentimiento previo es ilegal (RGPD; art. 197 del Código Penal) y anula cualquier certificación. Todo pasa por los cuatro candados.' },
]);

/** Lo que decide un comité certificado, no este código. Los valores actuales son provisionales y conservadores. */
export const COMMITTEE_REVIEW = Object.freeze([
  '¿Puede preautorizarse alguna vez la cámara o el micrófono para emergencias? (hoy: no, siempre oferta)',
  '¿Qué roles institucionales pueden pedir asistencia y con qué alcance territorial? (hoy: lista cerrada ASSIST_ROLES)',
  '¿Quién declara la zona de emergencia que activa las preautorizaciones y cómo se firma esa declaración?',
  'Duración máxima de una concesión (hoy: la fija el dueño en su política; no hay valor por defecto)',
  'Retención y custodia del registro de auditoría, y quién más que el dueño puede leerlo',
  'Precisión de posición que se comparte y si se rebaja fuera de la zona declarada',
]);

/* ------------------------------ Máquina de estados ------------------------------ */

export const STATES = Object.freeze(['RECIBIDA', 'DENEGADA', 'OFERTA_PENDIENTE', 'CONCEDIDA', 'CADUCADA', 'REVOCADA', 'FINALIZADA']);
export const TERMINAL = Object.freeze(['DENEGADA', 'CADUCADA', 'REVOCADA', 'FINALIZADA']);
/** Única tabla de transiciones permitidas. Todo lo que no está aquí se rechaza. */
export const TRANSITIONS = Object.freeze({
  RECIBIDA: Object.freeze({ EVALUATE_DENY: 'DENEGADA', EVALUATE_OFFER: 'OFERTA_PENDIENTE', EVALUATE_GRANT: 'CONCEDIDA' }),
  OFERTA_PENDIENTE: Object.freeze({ OWNER_ACCEPT: 'CONCEDIDA', OWNER_DECLINE: 'DENEGADA', TIMEOUT: 'CADUCADA', OWNER_REVOKE: 'DENEGADA' }),
  CONCEDIDA: Object.freeze({ GRANT_ENDED: 'FINALIZADA', OPERATOR_CLOSE: 'FINALIZADA', OWNER_REVOKE: 'REVOCADA' }),
  DENEGADA: Object.freeze({}), CADUCADA: Object.freeze({}), REVOCADA: Object.freeze({}), FINALIZADA: Object.freeze({}),
});

/** Transición pura. Un evento no previsto en el estado actual lanza: nunca se «adivina» un estado. */
export function nextState(state, event) {
  const row = TRANSITIONS[state];
  if (!row) throw new RangeError(`estado desconocido: ${state}`);
  const to = row[event];
  if (!to) throw new RangeError(`transición no permitida: ${state} --${event}-->`);
  return to;
}

/* ------------------------------ Política del dueño ------------------------------ */

const policyBytes = (p) => enc.encode(JSON.stringify(['SENDA-DEVICE-POLICY-v1', p.deviceFp, p.version, p.issuedAt, p.maxGrantS, p.orgKinds, Object.keys(CAPABILITIES).map((c) => p.levels[c] ?? LEVELS.NO)]));

/** Valida la forma; devuelve un código de error o null. */
export function validatePolicyShape(p) {
  if (!p || typeof p !== 'object' || p.v !== 1) return 'POLICY_MALFORMED';
  if (typeof p.deviceFp !== 'string' || !p.deviceFp) return 'POLICY_MALFORMED';
  if (!Number.isSafeInteger(p.version) || p.version < 1 || !Number.isSafeInteger(p.issuedAt)) return 'POLICY_MALFORMED';
  if (!Number.isSafeInteger(p.maxGrantS) || p.maxGrantS < 1) return 'POLICY_NO_MAX_GRANT';
  if (p.orgKinds !== null && !(Array.isArray(p.orgKinds) && p.orgKinds.every((k) => typeof k === 'string'))) return 'POLICY_MALFORMED';
  if (!p.levels || typeof p.levels !== 'object') return 'POLICY_MALFORMED';
  for (const [cap, lvl] of Object.entries(p.levels)) {
    if (!CAPABILITIES[cap]) return 'POLICY_UNKNOWN_CAPABILITY';
    if (!Object.values(LEVELS).includes(lvl)) return 'POLICY_BAD_LEVEL';
    if (lvl === LEVELS.PREAUTORIZADO && !CAPABILITIES[cap].preauthAllowed) return 'POLICY_PREAUTH_NOT_ALLOWED';
  }
  return null;
}

/**
 * El dueño firma su política con la clave de su propio móvil. `maxGrantS` es obligatorio: lo decide él,
 * no hay valor por defecto. Capacidades ausentes = NO.
 */
export async function signPolicy(ownerSignKeys, { deviceFp, version, issuedAt, maxGrantS, levels, orgKinds = null }) {
  const p = { v: 1, deviceFp, version, issuedAt, maxGrantS, orgKinds: orgKinds && [...orgKinds].sort(), levels: { ...levels } };
  const bad = validatePolicyShape(p);
  if (bad) throw new RangeError(bad);
  p.sig = b64(await subtle.sign(SIG, ownerSignKeys.privateKey, policyBytes(p)));
  return p;
}

async function verifyPolicy(p, ownerPub) {
  if (validatePolicyShape(p)) return validatePolicyShape(p);
  try {
    const key = await subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: ownerPub.x, y: ownerPub.y }, ECDSA, false, ['verify']);
    return (await subtle.verify(SIG, key, unb64(p.sig), policyBytes(p))) ? null : 'POLICY_BAD_SIGNATURE';
  } catch { return 'POLICY_BAD_SIGNATURE'; }
}

/**
 * Sustituye la política guardada por una nueva (p. ej. una revocación). Solo si está bien firmada, es de
 * este móvil y su versión es MAYOR que la guardada: no se puede volver a una política más permisiva antigua.
 */
export async function acceptPolicyUpdate(current, incoming, ownerPub) {
  const bad = await verifyPolicy(incoming, ownerPub);
  if (bad) return { ok: false, reason: bad };
  if (current && incoming.deviceFp !== current.deviceFp) return { ok: false, reason: 'POLICY_OTHER_DEVICE' };
  if (current && incoming.version <= current.version) return { ok: false, reason: 'POLICY_ROLLBACK' };
  return { ok: true, policy: incoming };
}

/* ------------------------------ Petición del operador ------------------------------ */

const reqBytes = (r) => enc.encode(JSON.stringify(['SENDA-ASSIST-REQ-v1', r.id, r.incidentId, r.purpose, r.capability, r.issuedAt, r.expiresAt, r.target.deviceFp ?? null, r.target.zoneId ?? null, r.issuer.credential.sig, r.issuer.pub.x, r.issuer.pub.y]));

/** El operador firma con la clave ligada a su credencial (la credencial nombra la huella de esa clave). */
export async function signAssistRequest({ issuerKeys, credential, capability, incidentId, purpose, target, issuedAt, expiresAt, id }) {
  if (!CAPABILITIES[capability]) throw new RangeError(`capacidad desconocida: ${capability}`);
  if (typeof purpose !== 'string' || !purpose.trim()) throw new TypeError('la finalidad es obligatoria (se muestra al dueño y queda auditada)');
  if (typeof incidentId !== 'string' || !incidentId.trim()) throw new TypeError('incidentId obligatorio');
  if (!(Number.isSafeInteger(issuedAt) && Number.isSafeInteger(expiresAt) && expiresAt > issuedAt)) throw new RangeError('expiresAt debe ser posterior a issuedAt');
  const pub = await subtle.exportKey('jwk', issuerKeys.publicKey);
  const r = { v: 1, type: 'SENDA_DEVICE_ASSIST_REQUEST', id: id ?? b64(globalThis.crypto.getRandomValues(new Uint8Array(12))), incidentId, purpose, capability, issuedAt, expiresAt,
    target: { deviceFp: target?.deviceFp ?? null, zoneId: target?.zoneId ?? null }, issuer: { credential, pub: { kty: 'EC', crv: 'P-256', x: pub.x, y: pub.y } } };
  r.sig = b64(await subtle.sign(SIG, issuerKeys.privateKey, reqBytes(r)));
  return r;
}

/** Candado 1. Devuelve {ok, reason?, issuer?}. Nunca lanza. */
export async function checkAuthority(req, { anchors, now, seen, revoked }) {
  try {
    if (!req || req.v !== 1 || req.type !== 'SENDA_DEVICE_ASSIST_REQUEST' || typeof req.id !== 'string' || !req.issuer?.credential || !req.issuer?.pub || !req.target) return { ok: false, reason: 'MALFORMED' };
    if (!CAPABILITIES[req.capability]) return { ok: false, reason: 'UNKNOWN_CAPABILITY' };
    if (typeof req.purpose !== 'string' || !req.purpose.trim()) return { ok: false, reason: 'NO_PURPOSE' };
    if (seen?.has(req.id)) return { ok: false, reason: 'REPLAY' };
    if (now + CLOCK_SKEW_MS < req.issuedAt) return { ok: false, reason: 'NOT_YET_VALID' };
    if (now > req.expiresAt) return { ok: false, reason: 'EXPIRED' };
    if (req.issuer.credential.subject !== await keyThumb(req.issuer.pub)) return { ok: false, reason: 'KEY_NOT_BOUND_TO_CREDENTIAL' };
    const v = await verifyCredential(req.issuer.credential, anchors ?? [], now, revoked);
    if (!v.valid) return { ok: false, reason: `CREDENTIAL_${v.reason}` };
    if (!ASSIST_ROLES.includes(v.role)) return { ok: false, reason: 'ROLE_NOT_ALLOWED' };
    const key = await subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: req.issuer.pub.x, y: req.issuer.pub.y }, ECDSA, false, ['verify']);
    if (!(await subtle.verify(SIG, key, unb64(req.sig), reqBytes(req)))) return { ok: false, reason: 'BAD_SIGNATURE' };
    return { ok: true, issuer: { orgId: req.issuer.credential.orgId, orgKind: v.orgKind, role: v.role, unit: v.unit } };
  } catch { return { ok: false, reason: 'MALFORMED' }; }
}

/* ------------------------------ Registro de auditoría ------------------------------ */

/** Añade una entrada a la cadena (mismo canónico y SHA-256 que analytic-dictamen.mjs; verificable con verifyChain). */
export async function appendLedger(ledger, entry) {
  const body = { schema: 'senda-device-assist-log/1', seq: ledger.length, ...entry, prevHash: ledger.length ? ledger[ledger.length - 1].hash : null };
  const rec = { ...body, hash: await sha256Hex(canon(body)) };
  ledger.push(rec);
  return rec;
}
export const verifyLedger = (ledger) => verifyChain(ledger);

/** Lo que ve el dueño: quién le pidió qué, cuándo y qué pasó. */
export function ownerLog(ledger) {
  return ledger.map((e) => ({
    at: e.at, requestId: e.requestId,
    quien: e.issuer ? `${e.issuer.orgKind} · ${e.issuer.role}${e.issuer.unit ? ` · ${e.issuer.unit}` : ''}` : 'no verificado',
    que: CAPABILITIES[e.capability]?.label ?? e.capability ?? '—', finalidad: e.purpose ?? null, estado: e.state, motivo: e.reason ?? null,
  }));
}

/* ------------------------------ Evaluación en el móvil ------------------------------ */

/**
 * Candados 2 y 3 sobre una petición ya autenticada. Pura: devuelve la decisión y su motivo.
 * os: { permissions: {location_precise, bluetooth_advertise, camera}, radios: {bluetooth} }
 */
export function decide({ capability, level, inDeclaredZone, os, issuerOrgKind, orgKinds }) {
  const cap = CAPABILITIES[capability];
  if (!cap) return { event: 'EVALUATE_DENY', reason: 'UNKNOWN_CAPABILITY' };
  if (orgKinds && !orgKinds.includes(issuerOrgKind)) return { event: 'EVALUATE_DENY', reason: 'ORG_KIND_NOT_CONSENTED' };
  if (level !== LEVELS.PREGUNTAR && level !== LEVELS.PREAUTORIZADO) return { event: 'EVALUATE_DENY', reason: 'NO_CONSENT' };
  const permOk = !cap.osPermission || os?.permissions?.[cap.osPermission] === true;
  const radioOk = !cap.radio || os?.radios?.[cap.radio] === true;
  const why = [];
  if (level === LEVELS.PREGUNTAR) why.push('POLICY_ASKS_OWNER');
  if (level === LEVELS.PREAUTORIZADO && !cap.preauthAllowed) why.push('PREAUTH_NOT_ALLOWED');
  if (level === LEVELS.PREAUTORIZADO && inDeclaredZone !== true) why.push('PREAUTH_ONLY_IN_DECLARED_ZONE');
  if (cap.osTapAlways) why.push('OS_REQUIRES_OWNER_GESTURE');
  if (!permOk) why.push('OS_PERMISSION_NOT_GRANTED');
  if (!radioOk) why.push('RADIO_OFF');
  if (why.length) return { event: 'EVALUATE_OFFER', reason: why.join('+'), osPrompt: !permOk || cap.osTapAlways || !radioOk, indicator: cap.indicator };
  return { event: 'EVALUATE_GRANT', reason: 'PREAUTHORIZED_IN_DECLARED_ZONE', indicator: cap.indicator };
}

/**
 * Recibe una petición en el móvil y la lleva a DENEGADA, OFERTA_PENDIENTE o CONCEDIDA, registrándolo todo.
 * ctx: { anchors, revoked?, policy, ownerPub, inDeclaredZone, os, seen:Set, ledger:Array, now }
 * Sin política válida de este móvil → DENEGADA.
 */
export async function receiveRequest(req, ctx) {
  const { now, ledger } = ctx;
  const base = { at: now, requestId: typeof req?.id === 'string' ? req.id : null, capability: CAPABILITIES[req?.capability] ? req.capability : null, purpose: typeof req?.purpose === 'string' ? req.purpose : null, incidentId: typeof req?.incidentId === 'string' ? req.incidentId : null };
  if (!deviceAssistAllowed({ simulation: ctx.simulation === true })) {
    await appendLedger(ledger, { ...base, event: 'EVALUATE_DENY', state: 'DENEGADA', issuer: null, reason: 'PUBLIC_DEVICE_ASSIST_DISABLED' });
    return { requestId: base.requestId, capability: base.capability, issuer: null, state: 'DENEGADA', reason: 'PUBLIC_DEVICE_ASSIST_DISABLED', osPrompt: false, indicator: false, offerExpiresAt: null, grantEndsAt: null };
  }
  const auth = await checkAuthority(req, ctx);
  await appendLedger(ledger, { ...base, event: 'RECEIVED', state: 'RECIBIDA', issuer: auth.ok ? auth.issuer : null, reason: null });
  const finish = async (d, issuer) => {
    const state = nextState('RECIBIDA', d.event);
    await appendLedger(ledger, { ...base, event: d.event, state, issuer, reason: d.reason });
    const session = { requestId: base.requestId, capability: base.capability, issuer, state, reason: d.reason, osPrompt: !!d.osPrompt, indicator: !!d.indicator,
      offerExpiresAt: state === 'OFERTA_PENDIENTE' ? req.expiresAt : null, grantEndsAt: state === 'CONCEDIDA' ? Math.min(req.expiresAt, now + ctx.policy.maxGrantS * 1000) : null };
    return session;
  };
  if (!auth.ok) return finish({ event: 'EVALUATE_DENY', reason: auth.reason }, null);
  const pBad = await verifyPolicy(ctx.policy, ctx.ownerPub ?? {});
  if (pBad) return finish({ event: 'EVALUATE_DENY', reason: pBad }, auth.issuer);
  if (req.target.deviceFp && req.target.deviceFp !== ctx.policy.deviceFp) return finish({ event: 'EVALUATE_DENY', reason: 'NOT_TARGETED' }, auth.issuer);
  ctx.seen?.add(req.id);
  const d = decide({ capability: req.capability, level: ctx.policy.levels[req.capability] ?? LEVELS.NO, inDeclaredZone: ctx.inDeclaredZone, os: ctx.os, issuerOrgKind: auth.issuer.orgKind, orgKinds: ctx.policy.orgKinds });
  return finish(d, auth.issuer);
}

/**
 * Eventos posteriores: el dueño acepta o rechaza la oferta, la revoca, vence el tiempo o el operador cierra.
 * Aceptar una oferta caducada no concede nada: se registra CADUCADA.
 */
export async function applyEvent(session, event, { now, ledger, policy }) {
  let ev = event;
  if (session.state === 'OFERTA_PENDIENTE' && ev === 'OWNER_ACCEPT' && now > session.offerExpiresAt) ev = 'TIMEOUT';
  const state = nextState(session.state, ev);
  const out = { ...session, state, reason: ev };
  if (state === 'CONCEDIDA') out.grantEndsAt = Math.min(session.offerExpiresAt, now + policy.maxGrantS * 1000);
  if (state !== 'CONCEDIDA') out.grantEndsAt = session.state === 'CONCEDIDA' ? now : null;
  await appendLedger(ledger, { at: now, requestId: session.requestId, capability: session.capability, issuer: session.issuer, event: ev, state, reason: ev, purpose: null, incidentId: null });
  return out;
}

/** Avanza el reloj: ofertas vencidas → CADUCADA; concesiones vencidas → FINALIZADA. */
export async function tick(sessions, { now, ledger, policy }) {
  const out = [];
  for (const s of sessions) {
    if (s.state === 'OFERTA_PENDIENTE' && now > s.offerExpiresAt) out.push(await applyEvent(s, 'TIMEOUT', { now, ledger, policy }));
    else if (s.state === 'CONCEDIDA' && now >= s.grantEndsAt) out.push(await applyEvent(s, 'GRANT_ENDED', { now, ledger, policy }));
    else out.push(s);
  }
  return out;
}

/** El dueño revoca una capacidad: nueva política (versión + 1) y cierre de lo que esa capacidad tenía abierto. */
export async function revokeCapability({ ownerSignKeys, policy, capability, now, sessions, ledger }) {
  const next = await signPolicy(ownerSignKeys, { deviceFp: policy.deviceFp, version: policy.version + 1, issuedAt: now, maxGrantS: policy.maxGrantS, orgKinds: policy.orgKinds, levels: { ...policy.levels, [capability]: LEVELS.NO } });
  const updated = [];
  for (const s of sessions) updated.push(s.capability === capability && (s.state === 'CONCEDIDA' || s.state === 'OFERTA_PENDIENTE') ? await applyEvent(s, 'OWNER_REVOKE', { now, ledger, policy: next }) : s);
  return { policy: next, sessions: updated };
}

/* ------------------------------ Respuesta firmada al operador ------------------------------ */

const respBytes = (r) => enc.encode(JSON.stringify(['SENDA-ASSIST-RESP-v1', r.requestId, r.deviceFp, r.state, r.reason, r.at, r.ledgerHead, r.status ? canon(r.status) : null]));

/**
 * El móvil firma su respuesta (patrón de custody-receipt.mjs). `status` solo viaja si SEND_STATUS está
 * CONCEDIDA, y siempre declarado como REPORTADO por el propio móvil (no medido por el organismo).
 */
export async function signResponse(deviceSignKeys, { session, deviceFp, at, ledger, status = null }) {
  const allowStatus = session.capability === 'SEND_STATUS' && session.state === 'CONCEDIDA';
  const r = { v: 1, type: 'SENDA_DEVICE_ASSIST_RESPONSE', requestId: session.requestId, deviceFp, state: session.state, reason: session.reason, at,
    ledgerHead: ledger.length ? ledger[ledger.length - 1].hash : null, status: allowStatus && status ? { ...status, basis: 'REPORTADO_POR_EL_MOVIL' } : null };
  r.sig = b64(await subtle.sign(SIG, deviceSignKeys.privateKey, respBytes(r)));
  return r;
}

/** El operador verifica la respuesta contra la clave pública del dispositivo que tiene registrada. */
export async function verifyResponse(r, devicePub) {
  try {
    if (!r || r.v !== 1 || r.type !== 'SENDA_DEVICE_ASSIST_RESPONSE' || !STATES.includes(r.state)) return { ok: false, reason: 'MALFORMED' };
    const key = await subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: devicePub.x, y: devicePub.y }, ECDSA, false, ['verify']);
    return (await subtle.verify(SIG, key, unb64(r.sig), respBytes(r))) ? { ok: true } : { ok: false, reason: 'BAD_SIGNATURE' };
  } catch { return { ok: false, reason: 'MALFORMED' }; }
}

/** Fila de la consola del operador: solo lo verificado, con su marca de tiempo; sin respuesta = «sin noticias». */
export async function operatorRow({ deviceLabel, devicePub, response, nowMs }) {
  if (!response) return { deviceLabel, state: 'SIN_RESPUESTA', verified: false, detail: 'Sin respuesta: el móvil puede estar apagado, sin cobertura o sin SENDA. No se puede encender a distancia.' };
  const v = await verifyResponse(response, devicePub);
  if (!v.ok) return { deviceLabel, state: 'RESPUESTA_NO_VERIFICADA', verified: false, detail: `Firma no válida (${v.reason}): se descarta` };
  return { deviceLabel, state: response.state, reason: response.reason, verified: true, at: response.at, ageS: Math.round((nowMs - response.at) / 1000), status: response.status };
}
