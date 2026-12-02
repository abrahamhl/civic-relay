// /senda/sinred — piezas vivas. Todo lo que se calcula aquí lo calcula el núcleo real (/senda/core).
import { createIssuerKey, createAnchorSet, sealFrame, createAlertStore, KIND } from '/senda/core/offline-alert.mjs';
import { randomContacts, simulateAlertRace, POLICIES } from '/senda/core/offline-alert-sim.mjs';
import { offlineCapabilities, importRendezvousKey, slotOffset, createPairSchedule, autonomyHours } from '/senda/core/rendezvous.mjs';
import { inferOutage, STATUS } from '/senda/core/outage-tomography.mjs';
import { createAssuranceLoop, EVIDENCE } from '/senda/core/assurance-loop.mjs';
import { showQr } from '/senda/qr-io.mjs';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }, { threshold: 0.15 });
document.querySelectorAll('.rv').forEach((el) => io.observe(el));
const visible = new Set();
const vo = new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? visible.add(e.target) : visible.delete(e.target))));
const ASPECT = new WeakMap();
function fit(cv, narrowAspect = null) {
  if (!ASPECT.has(cv)) ASPECT.set(cv, cv.height / cv.width);
  const r = devicePixelRatio || 1, w = cv.clientWidth, h = Math.round(w * (narrowAspect && w < 560 ? narrowAspect : ASPECT.get(cv)));
  cv.style.height = `${h}px`; cv.width = Math.round(w * r); cv.height = Math.round(h * r); const x = cv.getContext('2d'); x.setTransform(r, 0, 0, r, 0, 0); return { x, w, h }; }
const fmtMin = (m) => (m >= 120 ? `${(m / 60).toFixed(1).replace('.', ',')} h` : `${Math.round(m)} min`);

/* ───────── 01 · Capacidades reales de este dispositivo ───────── */
(async () => {
  let kinds = [];
  try { kinds = (await navigator.mediaDevices?.enumerateDevices?.() ?? []).map((d) => d.kind); } catch { /* sin permiso: no se sabe */ }
  let storageFreeMB = 0;
  try { const e = await navigator.storage?.estimate?.(); if (e?.quota) storageFreeMB = Math.max(0, (e.quota - (e.usage ?? 0)) / 1e6); } catch { /* */ }
  let batteryPct = null;
  try { batteryPct = await navigator.getBattery?.().then((b) => Math.round(b.level * 100)); } catch { /* */ }
  let pairedContacts = 0;
  try {
    pairedContacts = await new Promise((ok) => {
      const r = indexedDB.open('senda-mensaje', 1);
      r.onupgradeneeded = () => { r.transaction.abort(); ok(0); };
      r.onsuccess = () => { try { const g = r.result.transaction('kv').objectStore('kv').get('contacts'); g.onsuccess = () => ok((g.result ?? []).length); g.onerror = () => ok(0); } catch { ok(0); } };
      r.onerror = () => ok(0);
    });
  } catch { /* */ }
  const state = {
    ble: false, // desde la web no se puede anunciar por Bluetooth: es de la app Android
    mic: kinds.includes('audioinput'), speaker: typeof AudioContext === 'function', camera: kinds.includes('videoinput'), loraModule: false,
    storageFreeMB, anchoredIssuers: 0, pairedContacts, batteryPct: batteryPct ?? 100,
  };
  const res = offlineCapabilities(state);
  const names = { RECEIVE_OFFICIAL_ALERTS: 'Recibir alertas oficiales', ASK_FOR_HELP: 'Pedir ayuda', RELAY: 'Hacer de relé', CARRY: 'Llevar mensajes de otros', WAIT_FOR_FAMILY: 'Esperar a tu familia' };
  $('#caps').innerHTML = res.capabilities.map((c) => `<li data-cap="${c.id}" data-ok="${c.available}"><span class="${c.available ? 'ok' : 'no'}">${c.available ? '✓' : '·'}</span><span><b>${names[c.id]}</b><small>${esc(c.available ? c.how : 'Falta: ' + c.missing)}</small></span></li>`).join('')
    + `<li><span></span><span><small>${batteryPct == null ? 'El navegador no informa de la batería: se supone suficiente. ' : ''}Bluetooth: en la app Android; desde la web no se puede emitir.</small></span></li>`;
})();

/* ───────── 02 · Alerta sin red ───────── */
const A = { issuer: null, evil: null, anchors: null, a: null, b: null, t: 0, alertId: null, log: [] };
async function resetAlert() {
  A.issuer = await createIssuerKey(); A.evil = await createIssuerKey();
  A.anchors = await createAnchorSet([{ name: 'Organismo de simulacro', publicKeyRaw: A.issuer.publicKeyRaw }]);
  A.a = createAlertStore({ anchors: A.anchors }); A.b = createAlertStore({ anchors: A.anchors });
  A.t = Date.now(); A.t0 = A.t; A.alertId = null; A.log = [];
  $('#a-qr').hidden = true; $('#r-bytes').textContent = '—'; $('#r-verify').textContent = '—';
  renderAlert();
}
function say(s) { A.log.unshift(`+${Math.round((A.t - A.t0) / 60000)} min · ${s}`); $('#a-log').textContent = A.log.slice(0, 8).join('\n'); }
function phoneView(store, el, title) {
  const v = store.view({ localNowMs: A.t });
  const it = v.items[0];
  let st = '<p class="st mute">Sin alertas</p>';
  if (it?.state === 'ACTIVE_AS_OF_LAST_CONTACT') st = `<p class="st warn">Alerta vigente (comprobada)</p><p>${esc(it.text)}</p><p class="cv">Emitida hace ${it.ageMin} min. ${esc(it.caveat)}</p>`;
  if (it?.state === 'RETRACTED') st = `<p class="st ok">Retirada por el organismo</p><p>${esc(it.text)}</p>`;
  if (it?.state === 'EXPIRED') st = '<p class="st mute">Caducada: ya no se muestra como vigente</p><p class="cv">No llegó la retirada a este móvil, pero la caducidad acota la exposición.</p>';
  el.innerHTML = `<h3>${title}</h3>${st}`;
  el.dataset.state = it?.state ?? 'NONE';
}
function renderAlert() {
  $('#p0').innerHTML = `<h3>Organismo (simulacro)</h3><p class="st mute">Clave P-256 generada en este navegador</p><p class="cv">kid ${[...A.issuer.kid].map((b) => b.toString(16).padStart(2, '0')).join('')}</p>`;
  phoneView(A.a, $('#p1'), 'Móvil A');
  phoneView(A.b, $('#p2'), 'Móvil B · sin cruzarse con nadie');
  $('#r-clock').textContent = `+${Math.round((A.t - A.t0) / 60000)} min`;
}
const b64u = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
$('#a-issue').onclick = async () => {
  A.alertId = crypto.getRandomValues(new Uint8Array(8));
  const f = await sealFrame({ kind: KIND.ALERT, issuer: A.issuer, alertId: A.alertId, issuedAtMs: A.t, ttlMin: 120, severity: 4, urgency: 4, lat: 39.4699, lon: -0.3763, radiusM: 5000, text: 'SIMULACRO · Riesgo de inundación: sube a pisos altos y no uses el coche.' });
  const r = await A.a.ingest(f, { localNowMs: A.t });
  $('#r-bytes').textContent = f.length; $('#r-verify').textContent = r.status;
  say(`El organismo emite (${f.length} B). Móvil A: ${r.status}.`);
  $('#a-qr').hidden = false; showQr($('#a-qr'), 'OAL1 ' + b64u(f)).catch(() => { $('#a-qr').hidden = true; });
  renderAlert();
};
$('#a-pass').onclick = async () => {
  const out = A.a.outbox({ peerSummary: A.b.summary(), maxFrames: 4, localNowMs: A.t });
  const sts = []; for (const f of out) sts.push((await A.b.ingest(f, { localNowMs: A.t })).status);
  say(out.length ? `A y B se cruzan: ${out.length} trama(s) → B: ${sts.join(', ')}.` : 'A y B se cruzan: no hay nada nuevo que pasar.');
  if (sts.length) $('#r-verify').textContent = sts.at(-1);
  renderAlert();
};
$('#a-retract').onclick = async () => {
  if (!A.alertId) return say('Primero hay que emitir una alerta.');
  A.t += 10 * 60000;
  const f = await sealFrame({ kind: KIND.RETRACT, issuer: A.issuer, alertId: A.alertId, issuedAtMs: A.t, ttlMin: 360, lat: 39.4699, lon: -0.3763, radiusM: 5000, text: 'Retirada: el aviso anterior fue un error de emisión.' });
  const r = await A.a.ingest(f, { localNowMs: A.t });
  $('#r-verify').textContent = r.status;
  say(`El organismo retira la alerta. Móvil A la recibe: ${r.status}. B no se cruza con nadie.`);
  renderAlert();
};
$('#a-forge').onclick = async () => {
  if (!A.alertId) return say('Primero hay que emitir una alerta.');
  const f = await sealFrame({ kind: KIND.RETRACT, issuer: { ...A.evil, kid: A.issuer.kid }, alertId: A.alertId, version: 9, issuedAtMs: A.t, ttlMin: 360, lat: 0, lon: 0, radiusM: 50, text: 'Falsa alarma, volved a casa.' });
  const r = await A.b.ingest(f, { localNowMs: A.t });
  $('#r-verify').textContent = r.status;
  say(`Alguien difunde una retirada FALSA con el identificador del organismo. Móvil B: ${r.status} (no se cree).`);
  renderAlert();
};
$('#a-time').onclick = () => { A.t += 3 * 3600e3; say('Pasan 3 horas sin cruzarse con nadie.'); renderAlert(); };
$('#a-reset').onclick = resetAlert;
resetAlert();

/* ───────── 03 · La carrera ───────── */
const raceCv = $('#race'); vo.observe(raceCv);
let race = null, raceSeed = 1;
const N = 200, H = 480, T_RETRACT = 20, TTL = 240;
const pos = (() => { let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647); return Array.from({ length: N }, () => [0.04 + 0.92 * r(), 0.08 + 0.84 * r()]); })();
function runRace() {
  const k = +$('#k').value, beta = +$('#beta').value;
  const contacts = randomContacts({ n: N, horizonMin: H, contactsPerNodePerHour: beta, seed: raceSeed++ });
  const sources = Array.from({ length: k }, (_, i) => 1 + i * Math.floor((N - 1) / k));
  const r = simulateAlertRace({ n: N, contacts, horizonMin: H, alert: { source: 0, atMin: 0, ttlMin: TTL }, retraction: { sources, atMin: T_RETRACT }, background: { count: 10, seed: raceSeed }, capacity: 1, policy: POLICIES.PRIORITY_TOMBSTONE });
  const arr = r.retractionArrival.filter(Number.isFinite).sort((a, b) => a - b);
  const half = arr.length >= N / 2 ? arr[N / 2 - 1] - T_RETRACT : null;
  $('#r-half').textContent = half == null ? 'no llega' : fmtMin(half);
  $('#r-pred').textContent = fmtMin(Math.log((N - k) / k) / (beta / 60));
  $('#r-stale').textContent = `${r.nodesEverStale} de ${N}`;
  race = { r, start: performance.now(), sources };
}
function drawRace(now) {
  if (!race) return;
  const { x, w, h } = fit(raceCv);
  const tSim = RM ? H : Math.min(H, ((now - race.start) / 10000) * H);
  x.fillStyle = '#0a1319'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < N; i++) {
    const tA = race.r.alertArrival[i], tR = race.r.retractionArrival[i];
    let c = '#24343e';
    if (tR <= tSim) c = '#34d399';
    else if (tA <= tSim && tSim < TTL) c = tSim >= T_RETRACT ? '#ff5b6e' : '#fbbf24';
    x.fillStyle = c; x.beginPath(); x.arc(pos[i][0] * w, pos[i][1] * h, race.sources.includes(i) ? 5 : 3.2, 0, 7); x.fill();
  }
  x.fillStyle = '#93a7b1'; x.font = '13px "IBM Plex Mono", monospace';
  x.fillText(`t = ${fmtMin(tSim)}${tSim >= TTL ? ' · la alerta ya caducó' : tSim >= T_RETRACT ? ' · retirada emitida' : ''}`, 12, h - 12);
}
$('#k').oninput = () => { $('#kv').textContent = $('#k').value; };
$('#beta').oninput = () => { $('#bv').textContent = $('#beta').value; };
$('#race-run').onclick = runRace;

/* ───────── 04 · Citas a ciegas ───────── */
let kPair = null, kStranger = null;
(async () => { kPair = await importRendezvousKey(crypto.getRandomValues(new Uint8Array(32))); kStranger = await importRendezvousKey(crypto.getRandomValues(new Uint8Array(32))); renderRdv(); })();
async function renderRdv() {
  if (!kPair) return;
  const slot = +$('#f-slot').value, W = Math.max(2, Math.round(+$('#f-w').value || 2)), ppm = $('#f-ppm').value === '' ? null : +$('#f-ppm').value, hrs = +$('#f-h').value || 0;
  // En pantallas estrechas, 30 celdas por ventana (cada celda agrupa W/30 huecos): se dice debajo.
  const show = Math.min(W, innerWidth < 600 ? 30 : 60), rows = [];
  for (const [label, key] of [['Tú', kPair], ['Tu hermano', kPair], ['Desconocido', kStranger]]) {
    const cells = [];
    for (const w of [0, 1]) { const off = await slotOffset(key, w, W), at = Math.floor((off * show) / W); for (let i = 0; i < show; i++) cells.push(i === at ? (label === 'Desconocido' ? 'x' : 'a') : ''); }
    rows.push(`<div class="row"><span>${label}</span><span class="cells">${cells.map((c) => `<i class="${c}"></i>`).join('')}</span></div>`);
  }
  $('#strip').innerHTML = rows.join('') + `<div class="row"><span></span><span style="font-size:12px">2 ventanas de ${W} huecos${show < W ? ` · cada celda agrupa ${(W / show).toFixed(1).replace('.', ',')} huecos` : ''}</span></div>`;
  $('#o-lat').textContent = fmtMin((2 * W * slot) / 60);
  if (ppm == null || !(slot > 0)) { $('#o-duty').textContent = '—'; $('#o-guard').textContent = 'falta la deriva'; $('#o-auto').textContent = '—'; $('#o-always').textContent = '—'; return; }
  const s = createPairSchedule({ key: kPair, slotMs: slot * 1000, W, driftPpm: ppm, initialSkewMs: 0 });
  const since = hrs * 3600e3, duty = s.dutyCycle(since);
  $('#o-duty').textContent = `${(duty * 100).toFixed(2).replace('.', ',')} %`;
  $('#o-guard').textContent = `${(s.guardMs(since) / 1000).toFixed(2).replace('.', ',')} s`;
  const wh = $('#b-wh').value, base = $('#b-base').value, listen = $('#b-listen').value;
  if (wh === '' || base === '' || listen === '') { $('#o-auto').textContent = 'mide tu móvil'; $('#o-always').textContent = '—'; return; }
  const sc = { batteryWh: +wh, baseW: +base, listenW: +listen, txJoulesPerHour: 0 };
  try {
    $('#o-auto').textContent = fmtMin(autonomyHours({ ...sc, duty }) * 60);
    $('#o-always').textContent = fmtMin(autonomyHours({ ...sc, duty: 1 }) * 60);
  } catch { $('#o-auto').textContent = 'valores no válidos'; }
}
document.querySelectorAll('#c4 input').forEach((el) => { el.oninput = renderRdv; });

/* ───────── 05 · Mapa del apagón ───────── */
const tomoCv = $('#tomo');
const SEGS = ['Celular Sur', 'Celular Norte', 'LoRa pasarela 1', 'LoRa pasarela 2', 'Satélite', 'Relé de un vecino', 'Wi-Fi biblioteca', 'Coche portador'];
let tomo = { seed: 11, down: new Set(), result: null };
const lcg = (s) => () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
function newOutage() { const r = lcg(tomo.seed++ * 7919); tomo.down = new Set(SEGS.filter(() => r() < 0.25)); if (!tomo.down.size) tomo.down.add(SEGS[Math.floor(r() * SEGS.length)]); tomo.result = null; drawTomo(); }
function runTomo() {
  const r = lcg(tomo.seed * 31 + 5), obs = [];
  for (let i = 0; i < 30; i++) {
    const path = [...new Set(Array.from({ length: 1 + Math.floor(r() * 3) }, () => SEGS[Math.floor(r() * SEGS.length)]))];
    obs.push({ path, outcome: !path.some((s) => tomo.down.has(s)) && r() > 0.05 ? 'DELIVERED' : 'LOST', atMs: 1000 + i });
  }
  tomo.result = inferOutage({ segments: SEGS, observations: obs, window: { fromMs: 0, toMs: 1e9 }, priorDown: 0.1, lossNoise: 0.05, downThreshold: 0.9 });
  const by = (st) => tomo.result.segments.filter((s) => s.status === st).length;
  $('#t-up').textContent = by(STATUS.PROVEN_UP); $('#t-down').textContent = by(STATUS.LIKELY_DOWN);
  $('#t-amb').textContent = by(STATUS.AMBIGUOUS_GROUP) + by(STATUS.UNCERTAIN) + by(STATUS.NO_DATA);
  drawTomo();
}
function drawTomo() {
  const { x, w, h } = fit(tomoCv, 1.15);
  x.fillStyle = '#0a1319'; x.fillRect(0, 0, w, h);
  const cols = w < 560 ? 2 : 4, rows = Math.ceil(SEGS.length / cols), cw = w / cols, rh = h / rows;
  SEGS.forEach((name, i) => {
    const cx = (i % cols) * cw + 10, cy = Math.floor(i / cols) * rh + 10, bw = cw - 20, bh = rh - 20;
    const s = tomo.result?.segments.find((z) => z.segment === name);
    const fill = !s ? '#13222b' : s.status === STATUS.PROVEN_UP ? '#0f3b2c' : s.status === STATUS.LIKELY_DOWN ? '#4a1620' : '#1a2730';
    x.fillStyle = fill; x.fillRect(cx, cy, bw, bh);
    if ($('#t-truth').checked && tomo.down.has(name)) { x.strokeStyle = '#ff5b6e'; x.lineWidth = 2; x.setLineDash([5, 4]); x.strokeRect(cx + 1, cy + 1, bw - 2, bh - 2); x.setLineDash([]); }
    x.fillStyle = '#eef3f4'; x.font = '600 14px Inter, sans-serif'; x.fillText(name, cx + 10, cy + 22);
    x.fillStyle = '#93a7b1'; x.font = '12.5px "IBM Plex Mono", monospace';
    const lbl = !s ? 'sin mensajes aún' : s.status === STATUS.PROVEN_UP ? 'operativo: demostrado' : s.status === STATUS.LIKELY_DOWN ? `caído: ${s.pDown >= 0.999 ? '≥ 99,9' : (s.pDown * 100).toFixed(1).replace('.', ',')} %` : s.status === STATUS.AMBIGUOUS_GROUP ? `ambiguo con ${s.group.length - 1} más` : s.status === STATUS.NO_DATA ? 'sin datos' : `incierto: ${(s.pDown * 100).toFixed(0)} %`;
    x.fillText(lbl, cx + 10, cy + 42);
  });
}
$('#t-run').onclick = runTomo; $('#t-new').onclick = newOutage; $('#t-truth').onchange = drawTomo;
newOutage();

/* ───────── 06 · Promesas ───────── */
$('#p-run').onclick = () => {
  const paths = [{ id: 'sat', p0: 0.9, latencyMs: 600000 }, { id: 'lora', p0: 0.8, latencyMs: 120000 }, { id: 'sonido-salto', p0: 0.7, latencyMs: 60000 }];
  const TRUE = { sat: 0.4, lora: 0.35, 'sonido-salto': 0.3 };
  const run = (learn, audit) => {
    const rnd = lcg(42 + (learn ? 1 : 0));
    const loop = createAssuranceLoop({ paths, priorStrength: 4, k: 2, deadlineMs: 3600000, target: 0.95, failureModel: 'INDEPENDENT_SHARDS', auditEvery: audit ? 40 : 1e9 });
    let kept = 0, prom = 0, shards = 0, n = 0;
    for (let m = 0; m < 400; m++) {
      const pl = loop.plan(); if (!pl.feasible) continue;
      loop.promise(`m${m}`, pl.probability); prom += pl.probability;
      let got = 0;
      for (const c of pl.counts) for (let j = 0; j < c.count; j++) { const ok = rnd() < TRUE[c.id]; got += ok; shards++; if (learn) loop.observe(c.id, ok ? EVIDENCE.AUTHENTICATED_ACK : EVIDENCE.GAP_LOSS); }
      loop.resolve(`m${m}`, got >= 2); kept += got >= 2; n++;
    }
    return { kept: kept / n, prom: prom / n, shards: shards / n };
  };
  const st = run(false, false), au = run(true, true);
  const bar = (label, v, color) => `<div class="bar"><em>${label}</em><div class="tr"><i style="background:${color};width:${(v * 100).toFixed(1)}%"></i></div><b>${(v * 100).toFixed(1).replace('.', ',')} %</b></div>`;
  $('#pbars').innerHTML = '<p style="margin:0 0 6px;font-weight:600">Sin comprobarse</p>' + bar('Promete', st.prom, '#93a7b1') + bar('Cumple', st.kept, '#ff5b6e')
    + `<p style="margin:16px 0 6px;font-weight:600">Con acuses y auditor</p>` + bar('Promete', au.prom, '#93a7b1') + bar('Cumple', au.kept, '#34d399')
    + `<p style="color:var(--mute);font-size:13.5px;margin:12px 0 0">Coste: ${st.shards.toFixed(1).replace('.', ',')} → ${au.shards.toFixed(1).replace('.', ',')} fragmentos por mensaje. Vías reales: 40 %, 35 % y 30 %; declaradas: 90 %, 80 % y 70 %.</p>`;
};

function frame(now) { if (visible.has(raceCv)) drawRace(now); requestAnimationFrame(frame); }
requestAnimationFrame(frame);
new IntersectionObserver((es, ob) => { if (es[0].isIntersecting) { ob.disconnect(); runRace(); } }, { threshold: 0.3 }).observe(raceCv);
new IntersectionObserver((es, ob) => { if (es[0].isIntersecting) { ob.disconnect(); drawTomo(); } }).observe(tomoCv);
addEventListener('resize', () => { drawTomo(); });
