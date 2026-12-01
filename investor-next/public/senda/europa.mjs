const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STATUS_CLASS = {
  RESUELTO_EN_CODIGO: 's-ready', REFERENCIA_EN_CODIGO: 's-ref',
  PROTOTIPO: 's-proto', SIMULADO: 's-sim', PARCIAL: 's-partial',
  REQUIERE_SOCIO: 's-partner', PENDIENTE_CAMPO: 's-field', NO_RESUELTO_DISENO: 's-gap',
};
const STATUS_COLOR = {
  RESUELTO_EN_CODIGO: '#34d399', REFERENCIA_EN_CODIGO: '#91d7e8',
  PROTOTIPO: '#b79cff', SIMULADO: '#ff5b6e', PARCIAL: '#93a7b1',
  REQUIERE_SOCIO: '#fbbf24', PENDIENTE_CAMPO: '#ff7756', NO_RESUELTO_DISENO: '#ff4d4d',
};
const state = { cases: [], selected: null, filter: 'ALL', hover: null, t: 0, anim: 0 };

function group(status) {
  if (status === 'RESUELTO_EN_CODIGO' || status === 'REFERENCIA_EN_CODIGO') return 'READY';
  if (status === 'PROTOTIPO' || status === 'SIMULADO' || status === 'PARCIAL') return 'PROTO';
  return 'GAP';
}
function matches(c) {
  return state.filter === 'ALL' || group(c.status) === state.filter;
}
function statusBadge(c) {
  return `<span class="badge ${STATUS_CLASS[c.status] ?? 's-partial'}">${esc(c.statusLabel ?? c.status)}</span>`;
}
function caseLink(path) {
  return `https://github.com/abrahamhl/civic-relay/blob/master/${path}`;
}

function renderCounts() {
  const counts = { READY: 0, PROTO: 0, GAP: 0 };
  for (const c of state.cases) counts[group(c.status)]++;
  const el = $('#counts');
  if (el) el.innerHTML = `<span><b>${state.cases.length}</b> casos</span><span><b>${counts.READY}</b> resueltos / referencia</span><span><b>${counts.PROTO}</b> prototipo / simulación</span><span><b>${counts.GAP}</b> socio / campo / brecha</span>`;
}

function renderDetail(c) {
  const box = $('#case-detail');
  if (!box || !c) return;
  box.innerHTML = `
    <h3>${esc(c.title)}</h3>
    ${statusBadge(c)}
    <p><b>Problema.</b> ${esc(c.problem)}</p>
    <p><b>Por qué importa.</b> ${esc(c.why)}</p>
    <p><b>Resuelto hoy.</b> ${esc(c.resolved)}</p>
    <p><b>Brecha.</b> ${esc(c.gap)}</p>
    <p><b>Siguiente paso.</b> ${esc(c.nextStep)}</p>
    <p><b>Evidencia.</b></p>
    <ul>${(c.evidence ?? []).map((p) => `<li class="mono"><a href="${caseLink(p)}">${esc(p)}</a></li>`).join('')}</ul>
    <p><b>Encaje de financiación.</b> ${(c.fundingFit ?? []).map(esc).join(' · ')}</p>
    <p class="cap" style="margin:0"><span class="truth t-sim">Estado declarado; sin subvención concedida</span></p>`;
}

function renderTable() {
  const body = $('#case-rows');
  if (!body) return;
  body.innerHTML = state.cases.map((c, i) => `<tr data-id="${esc(c.id)}" class="${c.id === state.selected?.id ? 'sel' : ''}" ${matches(c) ? '' : 'hidden'}>
    <td class="mono">${String(i + 1).padStart(2, '0')}</td>
    <td><b>${esc(c.title)}</b><br><span style="color:var(--mute);font-size:13px">${esc(c.short)}</span></td>
    <td>${statusBadge(c)}</td>
    <td style="color:#c8d3d7">${esc(c.nextStep)}</td>
  </tr>`).join('');
  for (const row of body.querySelectorAll('tr[data-id]')) {
    row.addEventListener('click', () => select(row.dataset.id));
  }
}

function renderSelect() {
  const sel = $('#case-select');
  if (!sel) return;
  sel.innerHTML = state.cases.map((c, i) => `<option value="${esc(c.id)}">${String(i + 1).padStart(2, '0')} · ${esc(c.title)}</option>`).join('');
  sel.value = state.selected?.id ?? state.cases[0]?.id ?? '';
  sel.onchange = () => select(sel.value);
}

function renderFilters() {
  for (const b of document.querySelectorAll('#filters button')) {
    b.classList.toggle('on', b.dataset.filter === state.filter);
    b.onclick = () => { state.filter = b.dataset.filter; renderFilters(); renderTable(); renderCounts(); };
  }
}

function select(id) {
  const c = state.cases.find((x) => x.id === id);
  if (!c) return;
  state.selected = c;
  renderDetail(c);
  renderSelect();
  renderTable();
}

function statusColor(c) { return STATUS_COLOR[c.status] ?? '#93a7b1'; }

function setupCanvas() {
  const cv = $('#constellation');
  if (!cv) return null;
  const dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = 1000 * dpr; cv.height = 620 * dpr;
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { cv, ctx };
}

function nodePositions() {
  const cx = 500, cy = 310, R = 228;
  return state.cases.map((c, i) => {
    const a = -Math.PI / 2 + (i / state.cases.length) * Math.PI * 2;
    return { c, x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R, i };
  });
}

function draw(ctx, cv) {
  const w = 1000, h = 620, t = state.t;
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#061019'); bg.addColorStop(0.6, '#04080b'); bg.addColorStop(1, '#020507');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  // estrellas deterministas
  for (let i = 0; i < 90; i++) {
    const x = (i * 73.7) % w, y = (i * 41.3) % 300, a = 0.15 + ((i * 17) % 10) / 18;
    ctx.fillStyle = `rgba(232,246,255,${a})`; ctx.fillRect(x, y, 1.4, 1.4);
  }
  // órbitas
  ctx.save(); ctx.strokeStyle = '#ffffff10'; ctx.lineWidth = 1;
  for (const r of [120, 228, 300]) { ctx.beginPath(); ctx.arc(500, 310, r, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
  const nodes = nodePositions();
  // enlaces
  for (const n of nodes) {
    const visible = matches(n.c);
    const col = statusColor(n.c);
    ctx.save(); ctx.globalAlpha = visible ? 0.32 : 0.08; ctx.strokeStyle = col; ctx.lineWidth = n.c.id === state.selected?.id ? 2 : 1;
    ctx.beginPath(); ctx.moveTo(500, 310); ctx.lineTo(n.x, n.y); ctx.stroke();
    if (visible) {
      const p = (t + n.i * 0.1) % 1;
      const x = 500 + (n.x - 500) * p, y = 310 + (n.y - 310) * p;
      ctx.globalAlpha = 0.9; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  // hub
  const glow = ctx.createRadialGradient(500, 310, 0, 500, 310, 120);
  glow.addColorStop(0, 'rgba(145,215,232,.22)'); glow.addColorStop(1, 'rgba(145,215,232,0)');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(500, 310, 120, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#071018'; ctx.strokeStyle = '#91d7e8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(500, 310, 48, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#eef3f4'; ctx.font = '650 15px "Inter", system-ui'; ctx.textAlign = 'center'; ctx.fillText('EUROPA', 500, 307);
  ctx.fillStyle = '#93a7b1'; ctx.font = '10px "IBM Plex Mono", monospace'; ctx.fillText('10 casos', 500, 324);
  // nodos
  for (const n of nodes) {
    const visible = matches(n.c);
    const selected = n.c.id === state.selected?.id;
    const hover = n.c.id === state.hover;
    const col = statusColor(n.c);
    ctx.save(); ctx.globalAlpha = visible ? 1 : 0.18;
    const r = selected ? 15 : hover ? 13 : 10;
    const g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, r * 2.6);
    g.addColorStop(0, `${col}cc`); g.addColorStop(1, `${col}00`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(n.x, n.y, r * 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = selected ? '#eef3f4' : '#04080b'; ctx.lineWidth = selected ? 2 : 3; ctx.stroke();
    const right = n.x >= 500;
    ctx.fillStyle = visible ? '#d5dfe2' : '#93a7b1'; ctx.font = '600 11px "Inter", system-ui'; ctx.textAlign = right ? 'left' : 'right';
    const label = String(n.i + 1).padStart(2, '0') + ' · ' + (n.c.title.length > 26 ? n.c.title.slice(0, 25) + '…' : n.c.title);
    ctx.fillText(label, n.x + (right ? 20 : -20), n.y + 4);
    ctx.restore();
  }
  ctx.fillStyle = '#ff775688'; ctx.font = '10px "IBM Plex Mono", monospace'; ctx.textAlign = 'left'; ctx.fillText('ESQUEMA CONCEPTUAL · NO ES UN MAPA', 24, 598);
}

function animate() {
  const canvas = setupCanvas();
  if (!canvas) return;
  const { cv, ctx } = canvas;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { draw(ctx, cv); return; }
  let visible = true;
  const io = new IntersectionObserver((e) => { visible = e[0].isIntersecting; }, { threshold: 0.05 });
  io.observe(cv);
  const loop = (now) => {
    if (visible && !document.hidden) { state.t = (now / 7000) % 1; draw(ctx, cv); }
    state.anim = requestAnimationFrame(loop);
  };
  state.anim = requestAnimationFrame(loop);
  cv.addEventListener('mousemove', (e) => {
    const r = cv.getBoundingClientRect();
    const x = (e.clientX - r.left) * 1000 / r.width, y = (e.clientY - r.top) * 620 / r.height;
    const hit = nodePositions().find((n) => Math.hypot(n.x - x, n.y - y) <= 20);
    state.hover = hit?.c.id ?? null; cv.style.cursor = hit ? 'pointer' : 'default';
  });
  cv.addEventListener('click', (e) => {
    const r = cv.getBoundingClientRect();
    const x = (e.clientX - r.left) * 1000 / r.width, y = (e.clientY - r.top) * 620 / r.height;
    const hit = nodePositions().find((n) => Math.hypot(n.x - x, n.y - y) <= 20);
    if (hit) select(hit.c.id);
  });
}

async function load() {
  try {
    const r = await fetch('/senda/data/defense-cases.json', { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = await r.json();
    state.cases = d.cases ?? [];
    if (state.cases.length !== 10) throw new Error(`se esperaban 10 casos, hay ${state.cases.length}`);
    state.selected = state.cases[0];
    renderCounts(); renderFilters(); renderSelect(); renderTable(); renderDetail(state.selected);
    animate();
  } catch (err) {
    const box = $('#case-detail');
    if (box) box.innerHTML = `<h3>Datos no disponibles</h3><p>No se pudo cargar <code>/senda/data/defense-cases.json</code>; no se inventan casos ni estados.</p>`;
    const rows = $('#case-rows'); if (rows) rows.innerHTML = '<tr><td colspan="4">Sin datos.</td></tr>';
    const counts = $('#counts'); if (counts) counts.textContent = 'Sin datos; abre el JSON o el dossier.';
  }
}

if (typeof document !== 'undefined') load();
