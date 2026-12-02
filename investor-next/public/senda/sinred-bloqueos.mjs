// /senda/sinred · capítulo 07: cinco bloqueos de la descentralización, con los módulos reales del núcleo.
import { emptySketch, add, merge, estimate } from '/senda/core/welfare-census.mjs';
import { createSeniorityBuffer } from '/senda/core/seniority-buffer.mjs';
import { marzullo } from '/senda/core/witness-clock.mjs';
import { createSurvivalRelay } from '/senda/core/survival-relay.mjs';

const $ = (s) => document.querySelector(s);
const te = new TextEncoder();
let seed = 99;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const fmt = (n) => n.toLocaleString('es-ES');
const bar = (label, v, max, color, txt) => `<div class="bar"><em>${label}</em><div class="tr"><i style="background:${color};width:${Math.min(100, (v / max) * 100).toFixed(1)}%"></i></div><b>${txt ?? fmt(v)}</b></div>`;

/* 1 · Censo «Estoy bien»: cada portador ve un subconjunto al azar; se fusionan los bocetos. */
function runCensus() {
  const N = +$('#cn').value, K = +$('#ck').value;
  const sketches = [];
  let naive = 0;
  const seen = new Set();
  for (let k = 0; k < K; k++) {
    const s = emptySketch();
    for (let i = 0; i < N; i++) if (rnd() < 0.35) { add(s, te.encode(`vecino-${i}`)); naive++; seen.add(i); }
    sketches.push(s);
  }
  const merged = sketches.reduce((a, b) => merge(a, b));
  const e = estimate(merged), truth = seen.size, max = Math.max(naive, e.ci95[1], truth);
  $('#b-census').innerHTML = '<p style="margin:0 0 6px;font-weight:600">Censo «Estoy bien» de una zona</p>'
    + bar('Personas reales', truth, max, '#93a7b1')
    + bar('Suma ingenua', naive, max, '#ff5b6e', `${fmt(naive)} (×${(naive / truth).toFixed(1).replace('.', ',')})`)
    + bar('SENDA', e.estimate, max, '#34d399', `${fmt(e.estimate)} (${fmt(e.ci95[0])}–${fmt(e.ci95[1])})`)
    + `<p style="color:var(--mute);font-size:13.5px;margin:8px 0 0" data-census-truth="${truth}" data-census-est="${e.estimate}">${K} portadores · cada boceto ocupa 256 bytes · error ${((Math.abs(e.estimate - truth) / truth) * 100).toFixed(1).replace('.', ',')} %</p>`;
}

/* 2 · Ataque con identidades falsas: almacén FIFO frente a almacén con antigüedad. */
function runSybil() {
  const B = 200, H = 3600e3, buf = createSeniorityBuffer({ capacity: B, newKeyFraction: 0.2, seniorityMs: 24 * H });
  const fifo = [];
  const fam = Array.from({ length: 8 }, (_, i) => `familia${i}`);
  for (const k of fam) buf.observeKey(k, 0);
  for (const k of fam) for (let j = 0; j < 15; j++) { buf.offer({ id: `${k}-${j}`, key: k }, 72 * H); fifo.push(k); }
  for (let j = 0; j < 10000; j++) { const k = `falsa${j % 1000}`; buf.observeKey(k, 72 * H); buf.offer({ id: `f${j}`, key: k }, 72 * H); fifo.push(k); if (fifo.length > B) fifo.shift(); }
  const st = buf.stats();
  const famFifo = fifo.filter((k) => k.startsWith('familia')).length, famSen = fam.reduce((a, k) => a + (st.perKeySenior[k] ?? 0), 0);
  $('#b-sybil').innerHTML = '<p style="margin:0 0 6px;font-weight:600">10 000 mensajes de 1000 claves falsas contra 120 mensajes de 8 familias</p>'
    + bar('Almacén normal', famFifo, 120, '#ff5b6e', `${famFifo} de 120`)
    + bar('Con antigüedad', famSen, 120, '#34d399', `${famSen} de 120`)
    + `<p style="color:var(--mute);font-size:13.5px;margin:8px 0 0" data-sybil-fam="${famSen}">Las claves falsas ocupan ${st.newUsed} de ${B} huecos (tope ${st.capNew}).</p>`;
}

/* 3 · Reloj de testigos: 7 intervalos, 2 mentirosos; Marzullo con f = 2. */
function runClock() {
  const cv = $('#clock'), r = devicePixelRatio || 1, w = cv.clientWidth, h = Math.round(w * (260 / 900));
  cv.width = w * r; cv.height = h * r; cv.style.height = `${h}px`;
  const x = cv.getContext('2d'); x.setTransform(r, 0, 0, r, 0, 0);
  const truth = 0, iv = [];
  for (let i = 0; i < 7; i++) {
    if (i < 2) { const c = (rnd() < 0.5 ? -1 : 1) * (40 + rnd() * 40); iv.push({ lo: c - 6, hi: c + 6, liar: true }); }
    else { const u = 8 + rnd() * 20, c = (rnd() - 0.5) * u; iv.push({ lo: c - u, hi: c + u, liar: false }); }
  }
  const res = marzullo(iv, 2);
  const span = 100, px = (v) => w / 2 + (v / span) * (w / 2 - 16);
  x.fillStyle = '#0a1319'; x.fillRect(0, 0, w, h);
  const rowH = (h - 60) / 7;
  iv.forEach((it, i) => { x.fillStyle = it.liar ? '#ff5b6e' : '#91d7e8'; x.fillRect(px(it.lo), 10 + i * rowH, Math.max(2, px(it.hi) - px(it.lo)), rowH * 0.55); });
  if (res.status === 'OK') { x.fillStyle = 'rgba(52,211,153,.35)'; x.fillRect(px(res.lo), 4, px(res.hi) - px(res.lo), h - 44); }
  x.strokeStyle = '#fbbf24'; x.lineWidth = 2; x.beginPath(); x.moveTo(px(truth), 0); x.lineTo(px(truth), h - 40); x.stroke();
  x.fillStyle = '#93a7b1'; x.font = '12.5px "IBM Plex Mono", monospace';
  x.fillText('−100 s', 6, h - 14); x.fillText('+100 s', w - 52, h - 14);
  const inside = res.status === 'OK' && truth >= res.lo && truth <= res.hi;
  $('#w-out').textContent = res.status === 'OK' ? `Intervalo ±${((res.hi - res.lo) / 2).toFixed(1).replace('.', ',')} s · la hora real ${inside ? 'está dentro' : 'NO está dentro'}` : 'Sin quórum: no se da hora';
  $('#w-out').dataset.inside = String(inside);
}

/* 5 · Relé con suelo de supervivencia (costes de escenario, no medidos). */
function runRelay() {
  const q = Array.from({ length: 6 }, (_, i) => ({ id: `m${i}`, fromKey: i === 1 ? 'vecina' : 'x', kind: i === 0 ? 'SAFETY' : 'MESSAGE', costJ: 300 }));
  let naive = 1000; for (const m of q) if (naive >= m.costJ) naive -= m.costJ;
  const r = createSurvivalRelay({ energyJ: 1000, sosCostJ: 20, sosReserveCount: 10, idleW: 0, horizonH: 1 });
  r.creditReciprocity('vecina');
  const out = r.selectForContact(q);
  $('#b-relay').innerHTML = '<p style="margin:0 0 6px;font-weight:600">Seis mensajes de otros, 300 J cada uno; reserva para 10 peticiones de ayuda propias (200 J)</p>'
    + bar('Relé ingenuo', naive, 1000, '#ff5b6e', `${naive} J · ${Math.floor(naive / 20)} SOS`)
    + bar('Con suelo', r.energyJ, 1000, '#34d399', `${r.energyJ} J · ${Math.floor(r.energyJ / 20)} SOS`)
    + `<p style="color:var(--mute);font-size:13.5px;margin:8px 0 0" data-relay-sent="${out.sent.map((s) => s.id).join(',')}">Pasó primero la retirada oficial y después el mensaje de quien antes te llevó los tuyos; el resto espera a que haya energía de sobra.</p>`;
}

$('#cn').oninput = () => { $('#cnv').textContent = $('#cn').value; };
$('#ck').oninput = () => { $('#ckv').textContent = $('#ck').value; };
$('#c-run').onclick = runCensus; $('#s-run').onclick = runSybil; $('#w-run').onclick = runClock;
new IntersectionObserver((es, ob) => { if (es[0].isIntersecting) { ob.disconnect(); runCensus(); runSybil(); runClock(); runRelay(); } }, { threshold: 0.1 }).observe($('#c7'));
addEventListener('resize', () => { if ($('#w-out').textContent) runClock(); });
