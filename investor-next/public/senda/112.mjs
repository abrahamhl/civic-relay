import { DELIVERY_STATES, ticksFor } from '/senda/core/delivery-state.mjs';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STATE_NOTES = {
  LOCAL: 'Guardado; sin confirmación.',
  NO_PATH: 'No hay camino ahora; no se finge.',
  QUEUED_PATH: 'Hay camino; el mensaje espera.',
  CUSTODY: 'Un portador firmó; no es entrega final.',
  DELIVERED: 'Acuse criptográfico verificado.',
  EXPIRED: 'Caducó sin acuse.',
  FAILED: 'Falló.',
};

function ticksHtml(state) {
  const t = ticksFor(state);
  if (t.count === 0) return '<span class="ticks" role="img" aria-label="sin ticks"></span>';
  const cls = t.color === 'blue' ? 'blue' : 'gray';
  const plural = t.count > 1;
  const color = t.color === 'blue' ? (plural ? 'azules' : 'azul') : (plural ? 'grises' : 'gris');
  const nombre = `${t.count} tick${plural ? 's' : ''} ${color}`;
  return `<span class="ticks" role="img" aria-label="${nombre}">${Array.from({ length: t.count }, () => `<i class="${cls}"></i>`).join('')}</span>`;
}

function renderStates() {
  const box = $('#states');
  if (!box) return;
  const order = ['LOCAL', 'NO_PATH', 'QUEUED_PATH', 'CUSTODY', 'DELIVERED', 'EXPIRED', 'FAILED'];
  box.innerHTML = order.map((id) => {
    const s = DELIVERY_STATES[id];
    return `<div class="state"><b>${esc(s.label)}</b><span>${esc(STATE_NOTES[id])}</span><div>${ticksHtml(id)}</div></div>`;
  }).join('');
}

function renderCase(data) {
  const a = data.assessment ?? {};
  const k = data.kpis ?? {};
  const cap = data.cap ?? {};
  const audit = data.audit ?? {};
  const set = (id, text) => { const el = $(id); if (el) el.textContent = text; };
  set('#case-reports', `${k.reports ?? '—'} reportes / ${k.reporters ?? '—'} seudónimos · ${(data.cluster?.kinds ?? []).join(', ') || '—'}`);
  const why = Array.isArray(a.why) && a.why.length ? ` · ${a.why[0]}` : '';
  set('#case-assessment', `${a.state ?? '—'} · p=${k.pReal ?? '—'} (modelo sin calibrar)${why}`);
  set('#case-cap', `CAP ${cap.status ?? '—'}/${cap.scope ?? '—'} · ${cap.xml?.length ?? '—'} B · SHA ${String(cap.sha256 ?? '').slice(0, 12)}…`);
  set('#case-audit', `${audit.entries?.length ?? '—'} entradas · ${audit.ok ? 'verificada' : 'rota'} · manipulación ${audit.tamperedRejected ? 'rechazada' : 'ACEPTADA'}`);
  const stateEl = $('#case-state');
  if (stateEl) { stateEl.textContent = a.state ?? '—'; stateEl.className = 'pill info'; }
  set('#case-cap-meta', `${cap.status ?? '—'}/${cap.scope ?? '—'} · ${cap.xml?.length ?? '—'} B`);
  set('#case-audit-meta', `${audit.entries?.length ?? '—'} entradas · ${audit.ok ? 'OK' : 'ROTA'}`);
  const pre = $('#audit-json');
  if (pre) pre.textContent = JSON.stringify(audit.entries ?? [], null, 2);
  const dl = $('#download-cap');
  if (dl) dl.disabled = !cap.xml;
  const tg = $('#toggle-audit');
  if (tg) tg.disabled = !audit.entries;
}

async function loadCase() {
  try {
    const r = await fetch('/senda/data/112-case.json', { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    renderCase(data);
    const dl = $('#download-cap');
    if (dl) dl.addEventListener('click', () => {
      const xml = data.cap?.xml;
      if (!xml) return;
      const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `SENDA-CAP-Exercise-${data.assessment?.incidentId ?? 'caso'}.xml`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  } catch (err) {
    const set = (id, text) => { const el = $(id); if (el) el.textContent = text; };
    set('#case-reports', 'Datos no disponibles.');
    set('#case-assessment', 'Abre /senda/data/112-case.json o ejecuta scripts/demo-112-case.mjs.');
    set('#case-cap', 'Sin CAP cargado; no se inventan cifras.');
    set('#case-audit', 'Sin auditoría cargada.');
    const dl = $('#download-cap'); if (dl) dl.disabled = true;
    const tg = $('#toggle-audit'); if (tg) tg.disabled = true;
  }
}

function init() {
  renderStates();
  const tg = $('#toggle-audit');
  if (tg) tg.addEventListener('click', () => {
    const pre = $('#audit-json');
    if (!pre) return;
    pre.hidden = !pre.hidden;
    tg.textContent = pre.hidden ? 'Ver auditoría JSON' : 'Ocultar auditoría';
  });
  loadCase();
}

if (typeof document !== 'undefined') init();
