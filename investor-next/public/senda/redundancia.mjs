import { buildScenario, simulateRun, BEARERS, DEFAULT_PARAMS, seedFromNow } from '/senda/core/redundancy-scenario.mjs';

const $ = (s, r = document) => r.querySelector(s);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const pct = (x) => Number.isFinite(x) ? `${(100 * x).toFixed(1)} %` : '—';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)').matches : false;

const state = {
  params: { ...DEFAULT_PARAMS },
  bearers: BEARERS.map((b) => ({ ...b })),
  scenario: null,
  run: null,
  seed: 0,
  seedCounter: 0,
  anim: 0,
};

const PATHS = {
  SAT: { p0: [130, 100], p1: [500, 22], p2: [790, 380], color: '#91d7e8', label: 'SATÉLITE' },
  LTE: { p0: [245, 320], p1: [520, 250], p2: [790, 380], color: '#34d399', label: 'LTE' },
  BLE: { p0: [430, 430], p1: [640, 390], p2: [790, 380], color: '#fbbf24', label: 'BLE' },
  ACU: { p0: [330, 500], p1: [620, 520], p2: [790, 380], color: '#ff7756', label: 'SONIDO' },
};

function fmtQ(q) { return `${Math.round((q ?? 0) * 100)} %`; }
function fmtLat(ms) { return Number.isFinite(ms) ? `${ms} ms` : '—'; }

function buildBearerControls() {
  const box = $('#bearer-controls');
  box.innerHTML = state.bearers.map((b) => `
    <div class="bearer" data-id="${b.id}">
      <div class="bearer-head"><i style="background:${b.color}"></i><b>${esc(b.label)}</b><span class="mono" id="q-${b.id}-val">${Math.round(b.q * 100)} %</span></div>
      <div class="param"><label for="q-${b.id}">Éxito</label><input id="q-${b.id}" data-field="q" type="range" min="0" max="100" step="1" value="${Math.round(b.q * 100)}"></div>
      <div class="param"><label for="lat-${b.id}">Latencia <span class="mono" id="lat-${b.id}-val">${b.latencyMs} ms</span></label><input id="lat-${b.id}" data-field="latencyMs" type="range" min="80" max="10000" step="20" value="${b.latencyMs}"></div>
    </div>`).join('');
  box.oninput = (e) => {
    const input = e.target.closest('input[data-field]');
    if (!input) return;
    const wrap = input.closest('.bearer');
    const b = state.bearers.find((x) => x.id === wrap?.dataset.id);
    if (!b) return;
    const v = Number(input.value);
    if (input.dataset.field === 'q') { b.q = v / 100; $(`#q-${b.id}-val`).textContent = `${v} %`; }
    else { b.latencyMs = v; $(`#lat-${b.id}-val`).textContent = `${v} ms`; }
    update();
  };
}

function readMain() {
  const k = Number($('#k').value);
  let budget = Number($('#budget').value);
  if (budget < k) { budget = k; $('#budget').value = String(k); }
  $('#budget').min = String(k);
  state.params = { k, budget, deadlineMs: Number($('#deadline').value), failureModel: $('#model').value };
  $('#k-val').textContent = String(k);
  $('#budget-val').textContent = String(budget);
  $('#deadline-val').textContent = `${state.params.deadlineMs} ms`;
}

function renderStats(s) {
  $('#exact-p').textContent = pct(s.exact.probability);
  $('#greedy-p').textContent = pct(s.greedy.probability);
  $('#uniform-p').textContent = pct(s.uniform.probability);
  const gain = 100 * s.improvedVsGreedy;
  $('#gain-p').textContent = s.exact.feasible ? `${gain >= 0 ? '+' : ''}${gain.toFixed(1)} pts` : 'sin camino';
}

function renderBars(s) {
  $('#bars').innerHTML = s.bars.map((b) => `
    <div class="bar"><label><span>${esc(b.label)}</span><b class="mono">${pct(b.probability)}</b></label>
    <div class="track"><div class="fill" style="width:${clamp(100 * b.probability, 0, 100).toFixed(1)}%;background:${b.color}"></div></div></div>`).join('');
}

function renderAlloc(s) {
  const excluded = new Set((s.excluded ?? []).map((e) => e.id));
  $('#alloc-body').innerHTML = s.exact.counts.map((c) => {
    const b = c.bearer;
    const q = c.successProbability ?? b?.q ?? 0;
    const lat = c.latencyMs ?? b?.latencyMs ?? 0;
    const isExcluded = excluded.has(c.id) || !(c.eligible ?? true);
    return `<tr><td><span class="dot" style="background:${b?.color ?? '#fff'}"></span>${esc(b?.label ?? c.id)}</td><td class="right mono">${c.count}</td><td class="right mono">${fmtQ(q)}</td><td class="right mono">${fmtLat(lat)}</td><td class="${isExcluded ? 'muted' : ''}">${isExcluded ? 'excluido por plazo' : 'elegible'}</td></tr>`;
  }).join('');
}

function update() {
  readMain();
  state.scenario = buildScenario({ bearers: state.bearers, ...state.params });
  renderStats(state.scenario);
  renderBars(state.scenario);
  renderAlloc(state.scenario);
  draw(0, state.scenario, null);
  stopAnim();
  state.run = null;
  $('#run-log').textContent = 'Parámetros actualizados. Pulsa «Simular llegada» para lanzar una muestra; la probabilidad del modelo ya está calculada.';
  if (heroVisible) drawHeroOnce();
}

function runSample() {
  if (!state.scenario) update();
  stopAnim();
  state.seedCounter++;
  state.seed = (seedFromNow(Date.now()) ^ Math.imul(state.seedCounter, 2654435761)) >>> 0;
  const r = simulateRun({ scenario: state.scenario, seed: state.seed });
  state.run = r;
  const lines = [
    `semilla ${r.seed} · ${r.correlation === 'CORRELATED_PATH_OUTAGE' ? 'apagón correlacionado' : 'fragmentos independientes'}`,
    `llegaron ${r.received}/${r.needed} necesarios · ${r.total} enviados`,
    r.ok ? `reconstruido: «${r.decodedText}»` : (r.decodeError ? `error de decodificación: ${r.decodeError}` : 'NO reconstruido: no llegaron k fragmentos'),
    `probabilidad del modelo: ${pct(r.modelProbability)} · una muestra no es la probabilidad`,
  ];
  $('#run-log').textContent = lines.join('\n');
  if (reduced) { draw(1, state.scenario, r); return; }
  const start = performance.now(), dur = 2400;
  const step = (now) => {
    const t = clamp((now - start) / dur, 0, 1);
    draw(t, state.scenario, r);
    if (t < 1) state.anim = requestAnimationFrame(step);
  };
  state.anim = requestAnimationFrame(step);
}
function stopAnim() { if (state.anim) cancelAnimationFrame(state.anim); state.anim = 0; }

/* ---------------- lienzo ---------------- */
let labCv = null, labCtx = null;
function fitLab() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  labCv.width = 1000 * dpr; labCv.height = 560 * dpr;
  labCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
function draw(t, scenario, run) { paint(labCtx, 1000, 560, t, scenario, run, false); }

let heroCv = null;
let heroCtx = null, heroW = 1200, heroH = 700, heroVisible = true, heroRaf = 0;
function fitHero() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  heroW = heroCv.clientWidth || 1200; heroH = heroCv.clientHeight || 700;
  heroCv.width = Math.round(heroW * dpr); heroCv.height = Math.round(heroH * dpr);
  heroCtx = heroCv.getContext('2d'); heroCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
function drawHeroOnce() {
  if (!heroCtx) return;
  const s = state.scenario ?? buildScenario();
  paint(heroCtx, heroW, heroH, 0.42, s, null, true);
}
function heroFrame(now) {
  if (!document.hidden && heroVisible) {
    const s = state.scenario ?? buildScenario();
    paint(heroCtx, heroW, heroH, (now / 9000) % 1, s, null, true);
  }
  heroRaf = requestAnimationFrame(heroFrame);
}

function bezier(p0, p1, p2, t) {
  const u = 1 - t;
  return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]];
}
function rr(ctx, x, y, w, h, r) {
  if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); return; }
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function glow(ctx, x, y, r, color, alpha = 1) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(0.35, `${color}88`); g.addColorStop(1, `${color}00`);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}
function label(ctx, text, x, y, color = '#93a7b1', size = 11, align = 'left') {
  ctx.save(); ctx.fillStyle = color; ctx.font = `600 ${size}px "IBM Plex Mono", ui-monospace, monospace`; ctx.textAlign = align; ctx.fillText(text, x, y); ctx.restore();
}

const STARS = Array.from({ length: 90 }, (_, i) => {
  let s = i * 2654435761 >>> 0;
  s = Math.imul(s ^ (s >>> 15), 2246822519) >>> 0;
  return [((s & 0xffff) / 0xffff) * 1000, (((s >>> 8) & 0xffff) / 0xffff) * 260, 0.5 + ((s >>> 20) & 7) / 8];
});
const CITY = [18, 34, 26, 52, 38, 64, 30, 46, 22, 58, 36, 72, 28, 44, 20, 54, 32, 48, 26, 60, 34, 42];

function paint(ctx, w, h, t, scenario, run, hero) {
  if (!ctx) return;
  const sx = w / 1000, sy = h / 560;
  ctx.save(); ctx.clearRect(0, 0, w, h); ctx.scale(sx, sy);
  const bg = ctx.createLinearGradient(0, 0, 0, 560);
  bg.addColorStop(0, '#061019'); bg.addColorStop(0.55, '#04080b'); bg.addColorStop(1, '#020507');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 1000, 560);
  for (const [x, y, a] of STARS) { ctx.globalAlpha = 0.18 + 0.55 * a; ctx.fillStyle = '#e8f6ff'; ctx.fillRect(x, y, 1.3, 1.3); }
  ctx.globalAlpha = 1;
  drawCity(ctx);
  drawPaths(ctx, scenario);
  drawSatellite(ctx, t);
  drawTower(ctx, t);
  drawPhone(ctx, scenario, run, t);
  if (run) drawRun(ctx, run, t, scenario); else drawAmbient(ctx, scenario, t);
  drawLegend(ctx, scenario, hero);
  if (!hero) {
    label(ctx, 'SIMULACIÓN · escenario sintético', 24, 540, '#fbbf2488', 10);
    label(ctx, 'deadline-redundancy.mjs', 976, 540, '#91d7e866', 10, 'right');
  }
  ctx.restore();
}

function drawCity(ctx) {
  ctx.save(); ctx.fillStyle = '#050b10';
  let x = 0;
  CITY.forEach((hh, i) => { const wd = 38 + (i % 4) * 8; ctx.fillRect(x, 560 - hh, wd, hh); if (i % 3 === 0) { ctx.fillStyle = '#fbbf2411'; for (let y = 560 - hh + 8; y < 552; y += 14) ctx.fillRect(x + 8, y, 3, 3); ctx.fillStyle = '#050b10'; } x += wd + 6; });
  ctx.restore();
}

function drawPaths(ctx, scenario) {
  const excluded = new Set((scenario?.excluded ?? []).map((e) => e.id));
  for (const b of BEARERS) {
    const p = PATHS[b.id]; if (!p) continue;
    const out = excluded.has(b.id) || b.latencyMs > (scenario?.input?.deadlineMs ?? Infinity);
    ctx.save(); ctx.strokeStyle = out ? '#ffffff14' : `${p.color}55`; ctx.lineWidth = out ? 1 : 1.4;
    if (out) ctx.setLineDash([4, 8]); else ctx.setLineDash([7, 7]);
    ctx.beginPath(); ctx.moveTo(...p.p0); ctx.quadraticCurveTo(...p.p1, ...p.p2); ctx.stroke(); ctx.restore();
    const mid = bezier(p.p0, p.p1, p.p2, 0.56);
    label(ctx, out ? `${p.label} · fuera` : p.label, mid[0], mid[1] - 10, out ? '#93a7b177' : p.color, 10, 'center');
  }
}

function drawSatellite(ctx, t) {
  glow(ctx, 130, 100, 60, '#91d7e8', 0.22);
  ctx.save(); ctx.translate(130, 100); ctx.rotate(-0.18);
  ctx.fillStyle = '#c9d8df'; rr(ctx, -10, -8, 20, 16, 3); ctx.fill();
  ctx.fillStyle = '#1b4b63'; rr(ctx, -52, -5, 34, 10, 1); ctx.fill(); rr(ctx, 18, -5, 34, 10, 1); ctx.fill();
  ctx.strokeStyle = '#91d7e8aa'; ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, -18); ctx.stroke();
  ctx.restore();
  ctx.save(); ctx.strokeStyle = '#91d7e822'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(130, 100, 88, 34, -0.2, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  label(ctx, 'SATÉLITE NTN', 130, 148, '#91d7e8', 10, 'center');
}

function drawTower(ctx, t) {
  glow(ctx, 245, 330, 44, '#34d399', 0.14);
  ctx.save(); ctx.strokeStyle = '#93a7b188'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(245, 430); ctx.lineTo(245, 320); ctx.stroke();
  ctx.strokeStyle = '#34d39966'; ctx.beginPath(); ctx.moveTo(235, 340); ctx.lineTo(255, 340); ctx.stroke();
  for (let i = 0; i < 3; i++) { const r = 22 + i * 17 + ((t * 20 + i * 6) % 8); ctx.globalAlpha = 0.26 - i * 0.06; ctx.beginPath(); ctx.arc(245, 322, r, -0.9, 0.9); ctx.strokeStyle = '#34d399'; ctx.stroke(); }
  ctx.globalAlpha = 1; ctx.restore();
  label(ctx, 'LTE / 5G', 245, 454, '#34d399', 10, 'center');
}

function drawPhone(ctx, scenario, run, t) {
  const x = 725, y = 266, w = 130, h = 226;
  glow(ctx, 790, 380, 90, run?.ok ? '#34d399' : '#91d7e8', 0.16);
  ctx.save(); ctx.fillStyle = '#0a0f12'; ctx.strokeStyle = '#2a3a44'; ctx.lineWidth = 3; rr(ctx, x, y, w, h, 22); ctx.fill(); ctx.stroke();
  const sg = ctx.createLinearGradient(x, y, x, y + h); sg.addColorStop(0, run?.ok ? '#0d3024' : '#0a1b26'); sg.addColorStop(1, '#050b10');
  ctx.fillStyle = sg; rr(ctx, x + 9, y + 14, w - 18, h - 28, 14); ctx.fill();
  ctx.fillStyle = '#1b2732'; rr(ctx, x + w / 2 - 18, y + 7, 36, 5, 3); ctx.fill();
  label(ctx, 'SENDA', 790, y + 44, run?.ok ? '#34d399' : '#91d7e8', 11, 'center');
  if (run && t > 0.82) {
    if (run.ok) {
      label(ctx, 'RECONSTRUIDO', 790, y + 70, '#34d399', 9, 'center');
      const lines = wrapText(ctx, run.decodedText ?? '', 96, '7px "IBM Plex Mono", monospace');
      lines.slice(0, 5).forEach((line, i) => label(ctx, line, 790, y + 92 + i * 10, '#c8d3d7', 7, 'center'));
    } else {
      label(ctx, 'SIN k FRAGMENTOS', 790, y + 70, '#ff5b6e', 9, 'center');
      label(ctx, 'no se inventa', 790, y + 88, '#93a7b1', 7, 'center');
      label(ctx, 'la entrega', 790, y + 98, '#93a7b1', 7, 'center');
    }
  } else {
    label(ctx, 'esperando', 790, y + 70, '#93a7b1', 8, 'center');
    label(ctx, 'fragmentos', 790, y + 82, '#93a7b1', 8, 'center');
  }
  if (run && run.received >= run.needed && t > 0.78) {
    const p = clamp((t - 0.78) / 0.22, 0, 1);
    ctx.save(); ctx.globalAlpha = 1 - p; ctx.strokeStyle = '#34d399'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(790, 380, 40 + p * 95, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  ctx.restore();
}

function wrapText(ctx, text, maxWidth, font) {
  ctx.save(); ctx.font = font;
  const words = String(text).split(/\s+/); const lines = []; let line = '';
  for (const word of words) { const test = line ? `${line} ${word}` : word; if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = word; } else line = test; }
  if (line) lines.push(line);
  ctx.restore();
  return lines;
}

function drawRun(ctx, run, t, scenario) {
  const byPath = new Map();
  for (const a of run.arrivals) byPath.set(a.bearerId, (byPath.get(a.bearerId) ?? 0) + 1);
  let seen = new Map();
  for (const a of run.arrivals) {
    const p = PATHS[a.bearerId]; if (!p) continue;
    const k = (seen.get(a.bearerId) ?? 0) + 1; seen.set(a.bearerId, k);
    const total = byPath.get(a.bearerId) ?? 1;
    const delay = 0.04 + (k / Math.max(1, total)) * 0.18;
    const local = clamp((t - delay) / (1 - delay), 0, 1);
    const progress = a.ok ? local : Math.min(local, 0.58);
    const pos = bezier(p.p0, p.p1, p.p2, progress);
    const prev = bezier(p.p0, p.p1, p.p2, Math.max(0, progress - 0.06));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = a.ok ? `${p.color}88` : '#ff5b6e66'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(pos[0], pos[1]); ctx.stroke();
    ctx.globalAlpha = a.ok ? 1 : 0.9;
    glow(ctx, pos[0], pos[1], a.ok ? 12 : 9, a.ok ? p.color : '#ff5b6e', 0.85);
    ctx.fillStyle = a.ok ? p.color : '#ff5b6e'; ctx.beginPath(); ctx.arc(pos[0], pos[1], 3.1, 0, Math.PI * 2); ctx.fill();
    if (!a.ok && local > 0.55) { ctx.strokeStyle = '#ff5b6e'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(pos[0] - 5, pos[1] - 5); ctx.lineTo(pos[0] + 5, pos[1] + 5); ctx.moveTo(pos[0] + 5, pos[1] - 5); ctx.lineTo(pos[0] - 5, pos[1] + 5); ctx.stroke(); }
    ctx.restore();
  }
  label(ctx, `${run.received}/${run.needed} · ${run.ok ? 'reconstruido' : 'sin reconstrucción'}`, 790, 514, run.ok ? '#34d399' : '#ff5b6e', 11, 'center');
}

function drawAmbient(ctx, scenario, t) {
  for (const b of BEARERS) {
    const p = PATHS[b.id]; if (!p) continue;
    const out = (scenario?.excluded ?? []).some((e) => e.id === b.id) || b.latencyMs > (scenario?.input?.deadlineMs ?? Infinity);
    if (out) continue;
    const prog = (t + b.q * 0.7) % 1;
    const pos = bezier(p.p0, p.p1, p.p2, prog);
    glow(ctx, pos[0], pos[1], 10, p.color, 0.45);
    ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(pos[0], pos[1], 2.4, 0, Math.PI * 2); ctx.fill();
  }
}

function drawLegend(ctx, scenario, hero) {
  if (hero) return;
  const counts = new Map((scenario?.exact?.counts ?? []).map((c) => [c.id, c.count]));
  ctx.save(); ctx.fillStyle = 'rgba(4,8,11,.72)'; rr(ctx, 736, 26, 240, 108, 10); ctx.fill();
  ctx.strokeStyle = '#ffffff12'; ctx.lineWidth = 1; ctx.stroke();
  label(ctx, 'reparto recomendado', 750, 46, '#93a7b1', 10);
  BEARERS.forEach((b, i) => {
    const y = 66 + i * 17;
    ctx.fillStyle = b.color; ctx.beginPath(); ctx.arc(754, y - 3, 3, 0, Math.PI * 2); ctx.fill();
    label(ctx, b.label, 765, y, '#d5dfe2', 10);
    label(ctx, `${counts.get(b.id) ?? 0}`, 962, y, '#eef3f4', 10, 'right');
  });
  ctx.restore();
}

/* ---------------- evidencia ---------------- */
async function loadEvidence() {
  try {
    const r = await fetch('/senda/data/research/deadline-redundancy.json', { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const e = await r.json();
    const x = e.results ?? {};
    const ind = x.deadlineIndependent, cor = x.deadlineCorrelated;
    $('#evidence-meta').innerHTML = `<span class="truth t-calc">simulación verificable</span> ${esc(e.status)} · ${esc(e.generatedAt)} · commit <span class="mono">${esc(e.source?.commit ?? '—')}</span>${e.source?.worktreeDirty ? ' · árbol con cambios sin commit' : ''}`;
    const rows = [
      ['Fragmentos independientes', ind?.exact?.probability, ind?.greedy?.probability, ind?.uniform?.probability],
      ['Apagón correlacionado', cor?.exact?.probability, cor?.greedy?.probability, cor?.uniform?.probability],
    ];
    $('#evidence-rows').innerHTML = rows.map(([name, a, b, c]) => `<tr><td>${name}</td><td class="right mono">${pct(a)}</td><td class="right mono">${pct(b)}</td><td class="right mono">${pct(c)}</td></tr>`).join('');
    const mcI = x.monteCarloIndependent, mcC = x.monteCarloCorrelated, mb = x.minBudget, eb = x.exactVsBrute, gg = x.greedyGap;
    $('#evidence-note').innerHTML = `<h4>Monte Carlo y presupuesto</h4><p>Reed-Solomon real: independiente ${pct(mcI?.predicted)} predicho / ${pct(mcI?.empirical)} empírico; correlacionado ${pct(mcC?.predicted)} / ${pct(mcC?.empirical)}. Errores de decodificación: ${mcI?.decodeErrors ?? '—'} y ${mcC?.decodeErrors ?? '—'}.</p><p>Exacto vs fuerza bruta: ${eb?.instances ?? '—'} instancias, error máximo ${eb?.maxAbsError?.toExponential?.(2) ?? '—'}. Greedy subóptimo en ${gg?.gaps ?? '—'}/${gg?.total ?? '—'}.</p><p>Presupuesto 99 % (modelo): ${mb?.feasible ? `${mb.totalBlocks} fragmentos, p=${pct(mb.probability)}` : 'no alcanzado'}.</p>`;
  } catch (err) {
    $('#evidence-meta').textContent = 'Resumen local no disponible; abre el dossier o el JSON del repositorio.';
    $('#evidence-note').innerHTML = '<h4>Evidencia</h4><p>No se pudo cargar el resumen. El dossier y el JSON están en el repositorio; no se inventan cifras.</p>';
  }
}

/* ---------------- arranque ---------------- */
function startHero() {
  fitHero();
  if (reduced) { drawHeroOnce(); return; }
  heroRaf = requestAnimationFrame(heroFrame);
}

function init() {
  labCv = $('#lab-cv'); labCtx = labCv?.getContext('2d') ?? null;
  heroCv = $('#hero-cv');
  fitLab();
  buildBearerControls();
  for (const id of ['#k', '#budget', '#deadline']) $(id).addEventListener('input', update);
  $('#model').addEventListener('change', update);
  $('#run').addEventListener('click', () => runSample());
  $('#reseed').addEventListener('click', () => runSample());
  $('#demo').addEventListener('click', () => {
    state.bearers = BEARERS.map((b) => ({ ...b }));
    $('#model').value = 'CORRELATED_PATH_OUTAGE';
    $('#k').value = '3'; $('#budget').value = '7'; $('#deadline').value = '2000';
    buildBearerControls(); update(); runSample();
  });
  $('#reset').addEventListener('click', () => {
    state.bearers = BEARERS.map((b) => ({ ...b }));
    $('#model').value = 'INDEPENDENT_SHARDS';
    $('#k').value = '3'; $('#budget').value = '7'; $('#deadline').value = '2000';
    buildBearerControls(); update();
  });
  $('#mode').addEventListener('click', () => {
    const sci = document.body.classList.toggle('mode-sci');
    $('#mode').setAttribute('aria-pressed', String(sci));
    $('#mode').textContent = sci ? 'Modo: Ciencia' : 'Modo: Guía';
  });
  if (typeof IntersectionObserver === 'function') {
    const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
    document.querySelectorAll('.rv').forEach((el) => io.observe(el));
    const hio = new IntersectionObserver((entries) => entries.forEach((e) => { heroVisible = e.isIntersecting; }), { threshold: 0.02 });
    if (heroCv) hio.observe(heroCv);
  } else {
    document.querySelectorAll('.rv').forEach((el) => el.classList.add('in'));
  }
  addEventListener('resize', () => { fitHero(); if (reduced) drawHeroOnce(); });
  update();
  startHero();
  loadEvidence();
}

if (typeof document !== 'undefined') init();
