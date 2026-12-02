// Piezas vivas de /senda/medir: ejecutan el núcleo real de SENDA (core/*.mjs). Las cifras del capítulo 01 son MEDIDAS
// (feed DATEX II de la DGT, 01-12-2026 00:52 UTC); los capítulos 02 y 03 son SIMULACIONES declaradas en pantalla.
import { locateJoint, locateByRanges } from '/senda/core/rf-hud.mjs';
import { makeChirp, detectChirps, twoWayDistance, soundSpeed } from '/senda/core/acoustic-ranging.mjs';

const $ = (q) => document.querySelector(q);
const fmt = (x, d = 1) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(d).replace('.', ','));
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ── Aparición al hacer scroll ──
const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }, { threshold: 0.15 });
document.querySelectorAll('.rv').forEach((el) => io.observe(el));

// ── 01 · Barras medidas (antes / ahora) ──
const MEASURED = [ // fromDatex sobre los 812 registros reales: «hoy» = clasificación antigua, «ahora» = corregida
  ['Accidente', 0, 24, '#ff5b6e'], ['Vehículo parado', 0, 58, '#fbbf24'], ['Obras', 0, 595, '#ff7756'],
  ['Meteorología', 32, 38, '#91d7e8'], ['Corte', 0, 11, '#c4b5fd'], ['Peligro genérico', 778, 84, '#5b6b74'],
];
const bars = $('#bars'); const MAX = 812;
bars.innerHTML = '<div class="bar"><em></em><em>antes → ahora</em><em></em></div>' + MEASURED.map(([k, a, b, c]) => `<div class="bar"><span>${k}</span><div class="tr"><i style="background:${c};opacity:.35" data-w="${a / MAX * 100}"></i><i style="background:${c}" data-w2="${b / MAX * 100}"></i></div><b>${a}→${b}</b></div>`).join('');
new IntersectionObserver((es, ob) => { if (!es[0].isIntersecting) return; ob.disconnect();
  bars.querySelectorAll('i[data-w]').forEach((i) => { i.style.width = `${i.dataset.w}%`; });
  setTimeout(() => bars.querySelectorAll('i[data-w2]').forEach((i) => { i.style.width = `${Math.max(0.6, i.dataset.w2)}%`; }), RM ? 0 : 900);
}, { threshold: 0.3 }).observe(bars);

// ── 02 · Situar lo que no se ve (SIMULACIÓN con el cálculo real) ──
const room = $('#room'), rx = room.getContext('2d');
const RW = 24, RH = 15.2; // metros del plano
const TRUE = { p1m: -47, n: 2.8, sigmaDb: 4, rttSdM: 1 };
let seed = 20261201; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return (u - 3) * 1.41; };
const S = { hidden: null, pts: [], mode: 'rssi', reveal: false, res: null };
function newHidden() { S.hidden = { x: 13 + rnd() * 9, y: 4 + rnd() * 9 }; S.pts = []; S.res = null; S.reveal = false; $('#reveal').classList.remove('on'); }
function measureAt(x, y) {
  const d = Math.max(0.3, Math.hypot(S.hidden.x - x, S.hidden.y - y));
  for (let k = 0; k < 3; k++) S.pts.push({ x, y, rssi: TRUE.p1m - 10 * TRUE.n * Math.log10(d) + TRUE.sigmaDb * gauss(), dM: Math.max(0, d + TRUE.rttSdM * gauss()), sdM: TRUE.rttSdM });
  solve();
}
function solve() {
  S.res = S.mode === 'rtt'
    ? locateByRanges(S.pts, { minPlaces: 3, minSpreadM: 2, stepM: 0.25, searchM: 14 })
    : locateJoint(S.pts, { minPlaces: 5, minSpreadM: 3, stepM: 0.5, nMin: 1.5, nMax: 6, searchM: 14 });
  const r = S.res, ok = r.state === 'LOCALIZADO' || r.state === 'FUERA_DE_ALCANCE';
  $('#rPts').textContent = new Set(S.pts.map((p) => `${p.x.toFixed(1)}:${p.y.toFixed(1)}`)).size;
  // Qué falta, en llano: más puntos o más separación (antes podía decir «faltan 0»).
  const need = r.state === 'MIDIENDO' || r.state === 'SOLO_DISTANCIA'
    ? (r.places < (r.needPlaces ?? 3) ? `faltan ${(r.needPlaces ?? 3) - r.places} pt` : 'sepáralos más') : null;
  $('#rErr').textContent = ok ? `${fmt(Math.hypot(r.x - S.hidden.x, r.y - S.hidden.y))} m` : (need ?? (r.state === 'SIN_SOLUCION_FISICA' ? 'sin solución' : '–'));
  $('#rReg').textContent = ok ? `${r.ellipse.clipped ? '≥ ' : ''}${fmt(r.ellipse.a)} m` : '–';
  $('#rReg').nextElementSibling.textContent = ok && r.ellipse.clipped ? 'región 95 % abierta: mide desde más sitios' : 'región 95 % (semieje mayor)';
  $('#rN').textContent = r.model ? fmt(r.model.n, 2) : (S.mode === 'rtt' ? 'no aplica' : '–');
}
const toPx = (x, y) => [x / RW * room.width, room.height - y / RH * room.height];
function drawRoom(t) {
  const W = room.width, H = room.height; rx.clearRect(0, 0, W, H);
  rx.strokeStyle = '#13232c'; rx.lineWidth = 1; for (let x = 0; x <= RW; x++) { const [px] = toPx(x, 0); rx.beginPath(); rx.moveTo(px, 0); rx.lineTo(px, H); rx.stroke(); } for (let y = 0; y <= RH; y++) { const [, py] = toPx(0, y); rx.beginPath(); rx.moveTo(0, py); rx.lineTo(W, py); rx.stroke(); }
  // paredes de ejemplo del plano (dibujo de contexto, no afectan al cálculo)
  rx.strokeStyle = '#2b4250'; rx.lineWidth = 6; rx.strokeRect(8, 8, W - 16, H - 16); rx.beginPath(); const [wx] = toPx(11, 0); rx.moveTo(wx, 8); rx.lineTo(wx, H * 0.55); rx.stroke();
  const r = S.res;
  if (r && (r.state === 'LOCALIZADO' || r.state === 'FUERA_DE_ALCANCE')) {
    const [cx, cy] = toPx(r.x, r.y), sx = room.width / RW;
    rx.save(); rx.translate(cx, cy); rx.rotate(-r.ellipse.angleDeg * Math.PI / 180);
    rx.fillStyle = 'rgba(145,215,232,.10)'; rx.strokeStyle = 'rgba(145,215,232,.85)'; rx.lineWidth = 2;
    rx.beginPath(); rx.ellipse(0, 0, r.ellipse.a * sx, r.ellipse.b * sx, 0, 0, 7); rx.fill(); rx.stroke(); rx.restore();
    rx.fillStyle = '#91d7e8'; rx.beginPath(); rx.arc(cx, cy, 9, 0, 7); rx.fill();
    rx.font = '600 22px "IBM Plex Mono",monospace'; rx.fillText(r.state === 'FUERA_DE_ALCANCE' ? 'fuera del área' : r.ellipse.clipped ? 'estimado · región abierta' : 'estimado', cx + 14, cy - 10);
  }
  // círculos de medida (intensidad: radio ∝ distancia con el modelo estimado; RTT: distancia medida)
  const places = new Map(); for (const p of S.pts) { const k = `${p.x.toFixed(1)}:${p.y.toFixed(1)}`; const v = places.get(k) ?? { x: p.x, y: p.y, rssi: 0, dM: 0, n: 0 }; v.rssi += p.rssi; v.dM += p.dM; v.n++; places.set(k, v); }
  for (const v of places.values()) {
    const [px, py] = toPx(v.x, v.y);
    if (S.mode === 'rtt') { rx.strokeStyle = 'rgba(52,211,153,.35)'; rx.lineWidth = 1.5; rx.beginPath(); rx.arc(px, py, v.dM / v.n * room.width / RW, 0, 7); rx.stroke(); }
    const pulse = RM ? 0 : (Math.sin(t / 300 + v.x) + 1) * 3;
    rx.fillStyle = '#34d399'; rx.beginPath(); rx.arc(px, py, 7 + pulse, 0, 7); rx.fill();
  }
  if (S.reveal) { const [hx, hy] = toPx(S.hidden.x, S.hidden.y); rx.strokeStyle = '#ff7756'; rx.lineWidth = 3; rx.beginPath(); rx.moveTo(hx - 12, hy - 12); rx.lineTo(hx + 12, hy + 12); rx.moveTo(hx + 12, hy - 12); rx.lineTo(hx - 12, hy + 12); rx.stroke(); rx.fillStyle = '#ff7756'; rx.font = '600 22px Inter,sans-serif'; rx.fillText('posición real', hx + 16, hy + 6); }
  else if (!S.pts.length) { rx.fillStyle = '#93a7b1'; rx.font = '500 28px Inter,sans-serif'; rx.textAlign = 'center'; rx.fillText('Toca el plano para medir desde ese punto', W / 2, H / 2); rx.textAlign = 'left'; }
}
room.addEventListener('click', (e) => { const b = room.getBoundingClientRect(); const x = (e.clientX - b.left) / b.width * RW, y = (1 - (e.clientY - b.top) / b.height) * RH; measureAt(x, y); });
$('#walk').addEventListener('click', () => { const path = [[2, 2], [4, 2], [6, 2], [8, 2], [10, 2], [12, 2], [14, 2], [14, 4], [14, 6], [14, 8]]; let i = 0; const t = setInterval(() => { measureAt(...path[i]); if (++i >= path.length) clearInterval(t); }, RM ? 0 : 280); });
$('#clear').addEventListener('click', () => { newHidden(); solve(); });
$('#mode').addEventListener('click', () => { S.mode = S.mode === 'rssi' ? 'rtt' : 'rssi'; $('#mode').textContent = `Modo: ${S.mode === 'rtt' ? 'tiempo de vuelo (RTT)' : 'intensidad'}`; $('#mode').classList.toggle('on', S.mode === 'rtt'); if (S.pts.length) solve(); });
$('#reveal').addEventListener('click', () => { S.reveal = !S.reveal; $('#reveal').classList.toggle('on', S.reveal); });
newHidden(); solve();

// ── 03 · Eco acústico (SIMULACIÓN con el cálculo real) ──
const ec = $('#echo'), ex = ec.getContext('2d');
const fs = 48000, chirp = makeChirp({ fs, f0: 2000, f1: 6000, durS: 0.02 });
let echoState = null;
function recording(len, events, noise, s0) {
  const r = new Float32Array(len); let s = s0; const u = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * noise;
  for (let i = 0; i < len; i++) r[i] = u();
  for (const { at, gain } of events) { const i0 = Math.floor(at), fr = at - i0; for (let j = 0; j < chirp.length; j++) { const v = gain * chirp[j]; if (i0 + j < len) r[i0 + j] += v * (1 - fr); if (i0 + j + 1 < len) r[i0 + j + 1] += v * fr; } }
  return r;
}
function ping() {
  const D = +$('#dist').value, tC = 21.5, c = soundSpeed(tC), flight = D / c * fs, self = 0.12 / c * fs, gap = 0.18 * fs + Math.floor(rnd() * 400), att = Math.min(0.9, 1.2 / Math.max(1, D));
  const len = Math.ceil(0.22 * fs + 1400 + flight + chirp.length + gap);
  const A = recording(len, [{ at: 600 + self, gain: 1 }, { at: 600 + gap + flight, gain: att }], 0.04, 7);
  const B = recording(len, [{ at: 300 + flight, gain: att }, { at: 300 + gap + self, gain: 1 }], 0.04, 11);
  const [a1, a2] = detectChirps(A, chirp), [b1, b2] = detectChirps(B, chirp);
  if (!a2 || !b2) { $('#eD').textContent = 'sin eco'; return; }
  const thermo = $('#thermo').checked;
  const r = twoWayDistance({ aSelf: a1.at, aOther: a2.at, bOther: b1.at, bSelf: b2.at }, { fs, kM: 0.12, tempC: thermo ? tC : null, tMinC: 0, tMaxC: 35 });
  const ri = twoWayDistance({ aSelf: a1.at, aOther: a2.at, bOther: b1.at, bSelf: b2.at }, { fs, kM: 0.12, tMinC: 0, tMaxC: 35 });
  $('#eD').textContent = `${fmt(r.dM, 2)} m`; $('#eErr').textContent = `${fmt(Math.abs(r.dM - D) * 100, 1)} cm`;
  $('#eInt').textContent = `${fmt(ri.lo, 2)}–${fmt(ri.hi, 2)} m`; $('#ePk').textContent = fmt(a2.score, 2);
  echoState = { A, peaks: [a1, a2], t0: performance.now(), D };
}
function drawEcho(t) {
  const W = ec.width, H = ec.height; ex.clearRect(0, 0, W, H);
  ex.fillStyle = '#93a7b1'; ex.font = '500 22px Inter,sans-serif'; ex.fillText('Grabación del móvil A: su propio pitido y el eco del otro', 24, 40);
  if (!echoState) { ex.fillText('Pulsa «Emitir»', 24, H / 2); return; }
  const { A, peaks } = echoState, prog = RM ? 1 : Math.min(1, (performance.now() - echoState.t0) / 1400);
  const mid = H * 0.42, n = Math.floor(A.length * prog);
  ex.strokeStyle = '#34d399'; ex.lineWidth = 1.2; ex.beginPath();
  const step = Math.max(1, Math.floor(A.length / W));
  for (let px = 0; px < W * prog; px++) { let m = 0; for (let k = 0; k < step; k++) { const v = A[px * step + k] ?? 0; if (Math.abs(v) > Math.abs(m)) m = v; } const y = mid - m * H * 0.32; px ? ex.lineTo(px, y) : ex.moveTo(px, y); }
  ex.stroke();
  peaks.forEach((p, i) => { const px = p.at / A.length * W; if (p.at > n) return; ex.strokeStyle = i ? '#ff7756' : '#91d7e8'; ex.setLineDash([6, 6]); ex.beginPath(); ex.moveTo(px, 60); ex.lineTo(px, H - 60); ex.stroke(); ex.setLineDash([]); ex.fillStyle = ex.strokeStyle; ex.font = '600 20px "IBM Plex Mono",monospace'; ex.fillText(i ? 'eco de B' : 'propio', px + 8, H - 66); });
  ex.fillStyle = '#93a7b1'; ex.font = '500 20px Inter,sans-serif'; ex.fillText(`muestras (48 kHz) · distancia real ${fmt(echoState.D, 1)} m`, 24, H - 20);
}
$('#dist').addEventListener('input', () => { $('#distV').textContent = `${fmt(+$('#dist').value)} m`; });
$('#ping').addEventListener('click', ping);
$('#thermo').addEventListener('change', () => { if (echoState) ping(); });

// ── Bucle de dibujo (solo con las piezas en pantalla) ──
const vis = new Set(); const vo = new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? vis.add(e.target) : vis.delete(e.target)))); vo.observe(room); vo.observe(ec);
function loop(t) { if (vis.has(room)) drawRoom(t); if (vis.has(ec)) drawEcho(t); requestAnimationFrame(loop); }
drawRoom(0); drawEcho(0); requestAnimationFrame(loop);
