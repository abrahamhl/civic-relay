// Pieza viva de /senda/asistencia: el núcleo real (device-assist.mjs) ejecutándose con datos de SIMULACIÓN.
// Organismo, móviles, baterías y políticas son un escenario inventado; las claves se generan aquí mismo.
import { generateIdentity } from '/senda/core/envelope.mjs';
import { createOrganization, issueCredential } from '/senda/core/roles.mjs';
import { keyThumb } from '/senda/core/remote-command.mjs';
import {
  CAPABILITIES, LEVELS, TRANSITIONS, HARD_LIMITS, COMMITTEE_REVIEW, OS_SOURCES,
  signPolicy, acceptPolicyUpdate, signAssistRequest, receiveRequest, applyEvent, tick, revokeCapability,
  verifyLedger, ownerLog, signResponse, operatorRow,
} from '/senda/core/device-assist.mjs';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hhmmss = (ms) => new Date(ms).toLocaleTimeString('es-ES', { hour12: false });
const CAP_KEYS = Object.keys(CAPABILITIES);
const SHORT = { GPS_PRECISION: 'GPS', EMIT_BEACON: 'Baliza', BLUETOOTH_ON: 'BT', OFFER_CAMERA: 'Cámara', SEND_STATUS: 'Estado' };
const LEVEL_TXT = { NO: 'No', PREGUNTAR: 'Preguntarme', PREAUTORIZADO: 'Preautorizado' };
const REASON = {
  NO_CONSENT: 'El dueño no lo permite', POLICY_MALFORMED: 'Sin política firmada por el dueño', POLICY_BAD_SIGNATURE: 'Política no firmada por el dueño',
  POLICY_ASKS_OWNER: 'La política dice «preguntarme»', PREAUTH_ONLY_IN_DECLARED_ZONE: 'Fuera de zona declarada: se pregunta', PREAUTH_NOT_ALLOWED: 'No admite preautorización',
  OS_REQUIRES_OWNER_GESTURE: 'El sistema operativo exige un toque del dueño', OS_PERMISSION_NOT_GRANTED: 'Permiso del sistema no concedido', RADIO_OFF: 'Radio apagada',
  PREAUTHORIZED_IN_DECLARED_ZONE: 'Preautorizado por el dueño, en zona declarada', BAD_SIGNATURE: 'Firma no válida: petición manipulada', REPLAY: 'Petición repetida',
  EXPIRED: 'Petición caducada', ROLE_NOT_ALLOWED: 'Rol no autorizado', ORG_KIND_NOT_CONSENTED: 'El dueño no autoriza a ese tipo de organismo', NOT_TARGETED: 'No iba dirigida a este móvil',
  OWNER_ACCEPT: 'El dueño aceptó con un toque', OWNER_DECLINE: 'El dueño rechazó', TIMEOUT: 'Nadie respondió a tiempo', OWNER_REVOKE: 'El dueño lo revocó', GRANT_ENDED: 'Terminó el tiempo concedido', OPERATOR_CLOSE: 'El operador lo cerró',
};
const why = (r) => (r ? String(r).split('+').map((x) => REASON[x] ?? x).join(' · ') : '');

// Escenario declarado (SIMULACIÓN): ningún valor es una medida.
const DEVICES = [
  { id: 'A', label: 'Móvil A', kind: 'android', reachable: true, battery: 41, sensors: ['GPS', 'BLE', 'barómetro'], maxGrantS: 900,
    os: { permissions: { location_precise: true, bluetooth_advertise: true, camera: true }, radios: { bluetooth: true } },
    levels: { GPS_PRECISION: 'PREAUTORIZADO', EMIT_BEACON: 'PREAUTORIZADO', SEND_STATUS: 'PREAUTORIZADO', OFFER_CAMERA: 'PREGUNTAR', BLUETOOTH_ON: 'PREGUNTAR' } },
  { id: 'B', label: 'Móvil B', kind: 'iOS', reachable: true, battery: 73, sensors: ['GPS', 'BLE'], maxGrantS: 600,
    os: { permissions: { location_precise: false, bluetooth_advertise: true, camera: true }, radios: { bluetooth: false } },
    levels: { SEND_STATUS: 'PREGUNTAR', GPS_PRECISION: 'PREGUNTAR', BLUETOOTH_ON: 'PREGUNTAR' } },
  { id: 'C', label: 'Móvil C', kind: 'android', reachable: true, battery: 18, sensors: ['GPS'], maxGrantS: 600,
    os: { permissions: { location_precise: true, bluetooth_advertise: false, camera: false }, radios: { bluetooth: true } }, levels: null },
  { id: 'D', label: 'Móvil D', kind: 'android', reachable: false, battery: null, sensors: [], maxGrantS: 600,
    os: { permissions: {}, radios: {} }, levels: { SEND_STATUS: 'PREAUTORIZADO' } },
];

const S = { zone: true, selected: 'A', op: null, credential: null, org: null, lastReq: null };

async function boot() {
  S.org = await createOrganization({ id: 'sala-112-sim', name: '112 (simulado)', kind: 'CIVIL_PROTECTION' });
  S.op = await generateIdentity();
  const now = Date.now();
  S.credential = await issueCredential(S.org, { subject: await keyThumb(S.op.publicIdentity.signPub), role: 'INSTITUTIONAL_OPERATOR', unit: 'SALA-1', validFrom: now - 60_000, validUntil: now + 8 * 3600_000 });
  for (const d of DEVICES) {
    d.id_ = await generateIdentity();
    d.fp = d.id_.publicIdentity.fingerprint;
    d.policy = d.levels ? await signPolicy(d.id_.sign, { deviceFp: d.fp, version: 1, issuedAt: now, maxGrantS: d.maxGrantS, levels: d.levels }) : null;
    d.ledger = []; d.seen = new Set(); d.sessions = []; d.resp = null;
  }
  $('who').textContent = '112 simulado · INSTITUTIONAL_OPERATOR · SALA-1';
  renderStatic(); renderAll();
  setInterval(onTick, 1000);
}

const ctxFor = (d, now) => ({ anchors: [S.org.anchor], policy: d.policy, ownerPub: d.id_.publicIdentity.signPub, inDeclaredZone: S.zone, os: d.os, seen: d.seen, ledger: d.ledger, now, simulation: true });

async function respond(d, session, now) {
  d.resp = await signResponse(d.id_.sign, { session, deviceFp: d.fp, at: now, ledger: d.ledger, status: { battery: d.battery, sensors: d.sensors, deviceType: d.kind } });
}

async function issue(capability, { tamper = false } = {}) {
  const now = Date.now();
  let req = await signAssistRequest({ issuerKeys: S.op.sign, credential: S.credential, capability, incidentId: 'INC-SIM-1', purpose: 'Localizar a personas atrapadas en el edificio 14', target: { zoneId: 'Z-SIM-1' }, issuedAt: now, expiresAt: now + 120_000 });
  if (tamper) req = { ...req, capability: 'OFFER_CAMERA' }; // alterada DESPUÉS de firmar
  S.lastReq = { capability: tamper ? `${capability} → alterada a OFFER_CAMERA` : capability, at: now, id: req.id };
  for (const d of DEVICES) {
    if (!d.reachable) continue; // apagado: la petición nunca llega
    const s = await receiveRequest(req, ctxFor(d, now));
    d.sessions.push(s);
    await respond(d, s, now);
  }
  await renderAll();
}

async function ownerAct(d, idx, ev) {
  const now = Date.now();
  d.sessions[idx] = await applyEvent(d.sessions[idx], ev, { now, ledger: d.ledger, policy: d.policy });
  await respond(d, d.sessions[idx], now);
  await renderAll();
}

async function setLevel(d, cap, level) {
  const now = Date.now();
  if (level === LEVELS.NO && d.policy) {
    const r = await revokeCapability({ ownerSignKeys: d.id_.sign, policy: d.policy, capability: cap, now, sessions: d.sessions, ledger: d.ledger });
    const changed = r.sessions.findIndex((s, i) => s !== d.sessions[i]);
    d.policy = r.policy; d.sessions = r.sessions;
    if (changed >= 0) await respond(d, d.sessions[changed], now);
  } else {
    const levels = { ...(d.policy?.levels ?? {}), [cap]: level };
    const next = await signPolicy(d.id_.sign, { deviceFp: d.fp, version: (d.policy?.version ?? 0) + 1, issuedAt: now, maxGrantS: d.policy?.maxGrantS ?? d.maxGrantS, levels });
    const ok = await acceptPolicyUpdate(d.policy, next, d.id_.publicIdentity.signPub);
    if (ok.ok) d.policy = ok.policy;
  }
  await renderAll();
}

let ticking = false;
async function onTick() {
  $('clock').textContent = hhmmss(Date.now());
  if (ticking) return; ticking = true;
  try {
    let dirty = false;
    for (const d of DEVICES) {
      if (!d.policy || !d.sessions.length) continue;
      const now = Date.now();
      const next = await tick(d.sessions, { now, ledger: d.ledger, policy: d.policy });
      const ch = next.findIndex((s, i) => s !== d.sessions[i]);
      if (ch >= 0) { d.sessions = next; await respond(d, next[ch], now); dirty = true; }
    }
    if (dirty) await renderAll(); else renderBoardAges();
  } finally { ticking = false; }
}

/* ---------- Render ---------- */

function renderStatic() {
  $('caps').innerHTML = CAP_KEYS.map((k) => `<button data-cap="${k}">${esc(CAPABILITIES[k].label)}</button>`).join('');
  $('caps').onclick = (e) => { const b = e.target.closest('button[data-cap]'); if (b) issue(b.dataset.cap); };
  $('tamper').onclick = () => issue('SEND_STATUS', { tamper: true });
  $('zone').onclick = () => { S.zone = !S.zone; $('zone').setAttribute('aria-pressed', String(S.zone)); $('zone').textContent = `Zona declarada: ${S.zone ? 'sí' : 'no'}`; };
  $('limits').innerHTML = HARD_LIMITS.map((l) => `<div><b>${esc({ APAGADO: 'Un móvil apagado no se enciende', ENCUBIERTO: 'Nada encubierto', SIN_CONSENTIMIENTO: 'Sin consentimiento, nada' }[l.id])}</b><p>${esc(l.text)}</p></div>`).join('');
  $('sources').innerHTML = Object.values(OS_SOURCES).map((s) => `<li>${esc(s)}</li>`).join('');
  $('committee').innerHTML = COMMITTEE_REVIEW.map((s) => `<li>${esc(s)}</li>`).join('');
}

const rows = new Map();
async function renderAll() {
  const now = Date.now();
  if (S.lastReq) $('lastreq').textContent = `Última petición ${hhmmss(S.lastReq.at)} · ${S.lastReq.capability} · id ${S.lastReq.id.slice(0, 8)}…`;
  const tb = $('board'); tb.innerHTML = '';
  for (const d of DEVICES) {
    const row = await operatorRow({ deviceLabel: d.label, devicePub: d.id_.publicIdentity.signPub, response: d.reachable ? d.resp : null, nowMs: now });
    rows.set(d.id, row);
    const consent = d.policy ? CAP_KEYS.map((k) => `<span class="b L-${d.policy.levels[k] ?? 'NO'}" title="${esc(CAPABILITIES[k].label)}: ${esc(LEVEL_TXT[d.policy.levels[k] ?? 'NO'])}">${SHORT[k]}</span>`).join('') : '<span class="why">Sin política: todo denegado</span>';
    const last = !d.resp && d.reachable ? '<span class="why">Aún sin peticiones</span>'
      : `<span class="st st-${esc(row.state)}">${esc(row.state.replace('_', ' '))}</span>${row.verified ? ` <span class="why">· firma del móvil verificada</span>` : ''}<div class="why">${esc(row.verified ? why(row.reason) : row.detail)}</div><div class="why" data-age="${d.id}">${row.verified ? `hace ${row.ageS} s` : ''}</div>`;
    const st = row.status ? `${row.status.battery} % · ${esc(row.status.sensors.join(', '))} · ${esc(row.status.deviceType)}<div class="why">reportado por el móvil · ${hhmmss(row.at)}</div>` : '<span class="why">—</span>';
    const tr = document.createElement('tr');
    if (d.id === S.selected) tr.className = 'sel';
    tr.innerHTML = `<td><b>${esc(d.label)}</b><div class="why">${esc(d.kind)}${d.reachable ? '' : ' · apagado'}</div><div class="why mono">${esc(d.fp.slice(0, 8))}…</div></td><td><div class="badges">${consent}</div></td><td>${last}</td><td>${st}</td>`;
    tr.onclick = () => { S.selected = d.id; renderAll(); };
    tb.appendChild(tr);
  }
  await renderOwner();
  renderFsm();
}

function renderBoardAges() {
  const now = Date.now();
  for (const d of DEVICES) {
    const el = document.querySelector(`[data-age="${d.id}"]`);
    if (el && d.resp && rows.get(d.id)?.verified) el.textContent = `hace ${Math.round((now - d.resp.at) / 1000)} s`;
  }
}

async function renderOwner() {
  const d = DEVICES.find((x) => x.id === S.selected);
  $('ownername').textContent = `${d.label}${d.reachable ? '' : ' (apagado)'}`;
  $('polver').textContent = d.policy ? `política v${d.policy.version} · concesión máx. ${d.policy.maxGrantS} s` : 'sin política';
  const now = Date.now();
  const pend = d.sessions.map((s, i) => [s, i]).filter(([s]) => s.state === 'OFERTA_PENDIENTE');
  $('offers').innerHTML = pend.map(([s, i]) => `<div class="offer"><p><b>${esc(s.issuer?.orgKind)} · ${esc(s.issuer?.unit)}</b> te pide: ${esc(CAPABILITIES[s.capability].label)}</p>
    <p class="why">${esc(why(s.reason))}${s.indicator ? ' · verás el indicador de cámara del sistema' : ''} · caduca en ${Math.max(0, Math.round((s.offerExpiresAt - now) / 1000))} s</p>
    <button class="pri" data-i="${i}" data-ev="OWNER_ACCEPT">Aceptar</button> <button data-i="${i}" data-ev="OWNER_DECLINE">Rechazar</button></div>`).join('');
  $('offers').onclick = (e) => { const b = e.target.closest('button[data-ev]'); if (b) ownerAct(d, +b.dataset.i, b.dataset.ev); };
  $('policy').innerHTML = CAP_KEYS.map((k) => {
    const cur = d.policy?.levels[k] ?? 'NO';
    const opts = Object.values(LEVELS).map((l) => `<option value="${l}" ${l === cur ? 'selected' : ''} ${l === 'PREAUTORIZADO' && !CAPABILITIES[k].preauthAllowed ? 'disabled' : ''}>${LEVEL_TXT[l]}${l === 'PREAUTORIZADO' && !CAPABILITIES[k].preauthAllowed ? ' (lo decide el comité)' : ''}</option>`).join('');
    return `<label for="pl-${k}">${esc(CAPABILITIES[k].label)}</label><select id="pl-${k}" data-cap="${k}" ${d.reachable ? '' : 'disabled'}>${opts}</select>`;
  }).join('');
  $('policy').onchange = (e) => { const s = e.target.closest('select[data-cap]'); if (s) setLevel(d, s.dataset.cap, s.value); };
  const v = await verifyLedger(d.ledger);
  $('chain').textContent = d.ledger.length ? `${v.ok ? 'cadena íntegra' : 'CADENA ROTA'} · ${d.ledger.length} entradas · cabeza ${d.ledger.at(-1).hash.slice(0, 8)}…` : 'sin entradas';
  $('log').innerHTML = ownerLog(d.ledger).reverse().map((e) => `<li><span class="t">${hhmmss(e.at)}</span><b>${esc(e.estado)}</b> · ${esc(e.que)} · ${esc(e.quien)}${e.motivo ? `<div class="why">${esc(why(e.motivo))}</div>` : ''}</li>`).join('') || '<li class="why">Nadie te ha pedido nada.</li>';
}

const POS = { RECIBIDA: [80, 115], OFERTA_PENDIENTE: [320, 45], CONCEDIDA: [320, 185], DENEGADA: [600, 25], CADUCADA: [600, 85], REVOCADA: [600, 145], FINALIZADA: [600, 205] };
function renderFsm() {
  const d = DEVICES.find((x) => x.id === S.selected);
  const last = d.sessions.at(-1);
  const visited = new Set(last ? d.ledger.filter((e) => e.requestId === last.requestId).map((e) => e.state) : []);
  const W = 150, H = 30;
  let edges = '';
  for (const [from, row] of Object.entries(TRANSITIONS)) for (const to of new Set(Object.values(row))) {
    const [x1, y1] = POS[from], [x2, y2] = POS[to];
    const on = visited.has(from) && visited.has(to);
    const vert = x1 === x2, dy = Math.sign(y2 - y1);
    edges += `<line x1="${vert ? x1 : x1 + W / 2}" y1="${vert ? y1 + dy * H / 2 : y1}" x2="${vert ? x2 : x2 - W / 2 - 6}" y2="${vert ? y2 - dy * (H / 2 + 6) : y2}" stroke="${on ? '#e6e8eb' : '#30363e'}" stroke-width="${on ? 2 : 1.2}" marker-end="url(#ah${on ? 1 : 0})"/>`;
  }
  const col = { CONCEDIDA: '#3fb27f', DENEGADA: '#e5484d', OFERTA_PENDIENTE: '#f0a73a' };
  const nodes = Object.entries(POS).map(([s, [x, y]]) => {
    const cur = last?.state === s, seen = visited.has(s);
    return `<g><rect x="${x - W / 2}" y="${y - H / 2}" width="${W}" height="${H}" rx="6" fill="${cur ? (col[s] ?? '#808893') : '#13161a'}" stroke="${seen ? '#e6e8eb' : '#30363e'}"/><text x="${x}" y="${y + 4}" text-anchor="middle" font-size="11.5" fill="${cur ? '#0c0e11' : seen ? '#e6e8eb' : '#808893'}" font-family="IBM Plex Mono, monospace">${s.replace('_', ' ')}</text></g>`;
  }).join('');
  $('fsm').innerHTML = `<defs>${[0, 1].map((i) => `<marker id="ah${i}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="${i ? '#e6e8eb' : '#30363e'}"/></marker>`).join('')}</defs>${edges}${nodes}`;
}

boot().catch((e) => { $('who').textContent = `Error al preparar las claves: ${e.message}`; console.error(e); });
