// /senda/inteligencia — cinco capacidades de investigación con el núcleo real y un dictamen analítico
// normalizado (ICD 203 + Almirantazgo + cadena SHA-256) por capítulo. Escenarios simulados y declarados.
import { emptySketch, add } from '/senda/core/welfare-census.mjs';
import { unaccountedFromSketches } from '/senda/core/capture-recapture.mjs';
import { detectRogueCells } from '/senda/core/rogue-cell-detector.mjs';
import { verifyAttribution } from '/senda/core/attribution-gate.mjs';
import { detectCoordination } from '/senda/core/coordination-detector.mjs';
import { createEvidenceGraph } from '/senda/core/evidence-graph.mjs';
import { makeDictamen, verifyChain } from '/senda/core/analytic-dictamen.mjs';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }, { threshold: 0.15 });
document.querySelectorAll('.rv').forEach((el) => io.observe(el));
let seed = 41; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const te = new TextEncoder();
const fmt = (n) => Math.round(n).toLocaleString('es-ES');
const bar = (label, v, max, color, txt) => `<div class="bar"><em>${label}</em><div class="tr"><i style="background:${color};width:${Math.min(100, (v / max) * 100).toFixed(1)}%"></i></div><b>${txt ?? fmt(v)}</b></div>`;

/* Cadena de dictámenes de esta sesión (cadena de custodia visible). */
const chain = [];
async function dictamen(slot, d) {
  const out = await makeDictamen({ ...d, issuedAt: new Date().toISOString(), prevHash: chain.at(-1)?.hash ?? null });
  chain.push(out);
  const v = await verifyChain(chain);
  $(slot).innerHTML = `<b>Dictamen</b> · ${esc(out.estimate.term)}${out.estimate.probability != null ? ` (${Math.round(out.estimate.probability * 100)} %)` : ''} · confianza ${esc(out.confidence)} · fuentes ${out.sources.map((s) => `${esc(s.id)} [${esc(s.admiralty)}]`).join(', ') || 'ninguna'}<br>`
    + `<b>Para el comité:</b> ${out.committeeReview.map(esc).join(' · ')}<br>`
    + `<span style="font-family:'IBM Plex Mono',monospace">#${chain.length} ${out.hash.slice(0, 16)}… ← ${out.prevHash ? out.prevHash.slice(0, 8) + '…' : 'inicio'} · cadena ${v.ok ? 'íntegra' : 'ROTA'}</span>`;
  $(slot).dataset.term = out.estimate.term; $(slot).dataset.chainOk = String(v.ok);
}

/* 01 · Los que faltan */
async function runCR() {
  const N = +$('#cr-n').value, pa = +$('#cr-a').value / 100, pb = +$('#cr-b').value / 100;
  const A = emptySketch(), B = emptySketch(); let seen = 0;
  for (let i = 0; i < N; i++) { const id = te.encode(`p${seed}-${i}`), a = rnd() < pa, b = rnd() < pb; if (a) add(A, id); if (b) add(B, id); if (a || b) seen++; }
  const r = unaccountedFromSketches(A, B, { minOverlap: 30 });
  const max = Math.max(N, r.totalCi95?.[1] ?? N);
  $('#cr-bars').innerHTML = r.status !== 'OK' ? '<p style="margin:0;color:var(--sun)">Solapamiento insuficiente entre canales: no se da cifra.</p>'
    : '<p style="margin:0 0 6px;font-weight:600">Zona simulada</p>' + bar('Han dado señal', r.union, max, '#34d399') + bar('Total estimado', r.totalEstimate, max, '#91d7e8', `${fmt(r.totalEstimate)} (${fmt(r.totalCi95[0])}–${fmt(r.totalCi95[1])})`)
      + bar('Faltan (estimado)', r.unaccountedEstimate, max, '#ff5b6e', `${fmt(r.unaccountedEstimate)} (${fmt(r.unaccountedCi95[0])}–${fmt(r.unaccountedCi95[1])})`) + bar('Verdad simulada', N, max, '#93a7b1', `${fmt(N)} · faltan ${fmt(N - seen)}`)
      + `<p style="color:var(--mute);font-size:13.5px;margin:8px 0 0" data-cr-ok="${N >= r.totalCi95[0] && N <= r.totalCi95[1]}">La verdad simulada ${N >= r.totalCi95[0] && N <= r.totalCi95[1] ? 'cae dentro' : 'queda FUERA'} del intervalo.</p>`;
  if (r.status === 'OK') await dictamen('#cr-committee', { question: '¿Cuántas personas de la zona no han dado señal?', finding: `Se estiman ${r.unaccountedEstimate} sin señal (IC 95 % ${r.unaccountedCi95[0]}–${r.unaccountedCi95[1]})`, basis: 'SIMULATION', module: 'capture-recapture', kind: 'INTERVAL',
    sources: [{ id: 'canal-A-red', admiralty: 'C3' }, { id: 'canal-B-QR', admiralty: 'B2' }], assumptions: ['Canales independientes', 'Población cerrada en la ventana'], alternatives: ['Canales correlacionados: el total estaría subestimado'], committeeReview: r.committeeReview });
}

/* 02 · Antenas falsas */
async function runRC() {
  const meas = (tx, id, n, P0 = -40) => Array.from({ length: n }, () => { const x = Math.max(0, Math.min(2000, tx.x + (rnd() - 0.5) * 1400)), y = Math.max(0, Math.min(2000, tx.y + (rnd() - 0.5) * 1400)); const d = Math.max(1, Math.hypot(x - tx.x, y - tx.y)); return { cellId: id, x, y, rsrp: P0 - 30 * Math.log10(d) + 4 * gauss() }; });
  const clone = $('#rc-clone').checked;
  const ms = [...meas({ x: 500, y: 600 }, 'Celda 214-07', 30), ...meas({ x: 1500, y: 500 }, 'Celda 214-12', 16), ...(clone ? meas({ x: 1400, y: 1600 }, 'Celda 214-12', 16, -30) : meas({ x: 1500, y: 500 }, 'Celda 214-12', 16))];
  const r = detectRogueCells(ms, { eta: 3, sigma: 4, maxRangeM: 3000, llrThreshold: 25, gridStepM: 100, extentM: 2000 });
  const cv = $('#rc'), dpr = devicePixelRatio || 1, w = cv.clientWidth, h = Math.round(w * (w < 560 ? 0.95 : 560 / 900));
  cv.width = w * dpr; cv.height = h * dpr; cv.style.height = `${h}px`; const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.fillStyle = '#0a1319'; x.fillRect(0, 0, w, h);
  const col = { 'Celda 214-07': '#91d7e8', 'Celda 214-12': '#fbbf24' };
  for (const m of ms) { const a = Math.max(0.25, Math.min(1, (m.rsrp + 140) / 90)); x.globalAlpha = a; x.fillStyle = col[m.cellId]; x.beginPath(); x.arc((m.x / 2000) * (w - 20) + 10, (m.y / 2000) * (h - 30) + 10, 4, 0, 7); x.fill(); }
  x.globalAlpha = 1; x.fillStyle = '#93a7b1'; x.font = '12.5px "IBM Plex Mono", monospace'; x.fillText('2 km × 2 km · brillo = intensidad medida', 10, h - 8);
  $('#rc-out').innerHTML = `<div class="tblw"><table class="tbl"><tr><th>Identificador</th><th>Medidas</th><th>LLR</th><th>Estado</th></tr>${r.cells.map((c) => `<tr><td><span style="color:${col[c.cellId]}">■</span> ${esc(c.cellId)}</td><td>${c.measurements}</td><td>${c.llr}</td><td class="${c.flagged ? 'bad' : 'ok'}" data-rc="${c.cellId}" data-flag="${c.flagged}">${c.flagged ? 'Revisión: ' + c.reasons.join(', ') : 'Coherente'}</td></tr>`).join('')}</table></div>`;
  const flagged = r.cells.filter((c) => c.flagged);
  await dictamen('#rc-committee', { question: '¿Hay una estación base suplantada en la zona?', finding: flagged.length ? `${flagged.map((c) => c.cellId).join(', ')}: candidata a clon, pendiente de confirmar con el operador` : 'Sin anomalías con los umbrales declarados', basis: 'SIMULATION', module: 'rogue-cell-detector',
    probability: flagged.length ? 0.85 : 0.1, sources: [{ id: 'medidas-colaborativas', admiralty: 'C3' }], assumptions: ['Modelo log-distancia η = 3, σ = 4 dB', 'Detección 91/100, falsas alarmas 0/100 en validación simulada'], alternatives: ['Reflexiones multitrayecto fuertes', 'Celda reconfigurada por el operador'], committeeReview: r.committeeReview });
}

/* 03 · IA que no inventa */
const SRC = 'Boletín de las 14:20. Desbordamiento del río Magro a su paso por Carlet. 340 personas evacuadas al polideportivo municipal. Cortada la CV-50 en el kilómetro 12. No hay víctimas confirmadas.';
async function runAG() {
  const src = $('#ag-src').value;
  const at = (s) => { const i = src.indexOf(s); return i < 0 ? undefined : [i, i + s.length]; };
  const extraction = {
    municipio: { value: 'Carlet', span: at('Carlet') },
    evacuados: { value: 430, span: at('340 personas evacuadas') },
    via_cortada: { value: 'CV-50', span: at('CV-50') },
    victimas: { value: '2 fallecidos' },
  };
  const r = verifyAttribution(src, extraction);
  const label = { SUPPORTED: ['ok', 'Apoyado por la cita'], SPAN_DOES_NOT_SUPPORT: ['bad', 'La cita no dice eso'], NO_SPAN: ['bad', 'Sin cita'], BAD_SPAN: ['bad', 'Cita inválida'] };
  $('#ag-out').innerHTML = `<div class="tblw"><table class="tbl"><tr><th>Campo</th><th>Valor que propone la IA</th><th>Comprobación</th></tr>${Object.entries(r.fields).map(([k, f]) => `<tr><td>${esc(k)}</td><td>${esc(f.value)}</td><td class="${label[f.status][0]}">${label[f.status][1]}${f.quote ? ` · «${esc(f.quote)}»` : ''}</td></tr>`).join('')}</table></div>`
    + `<p style="padding:8px 12px;margin:0;font-size:14px" data-publishable="${r.publishable}">Cifras inventadas: <b class="bad">${r.inventedNumbers.join(', ') || 'ninguna'}</b> · ${r.publishable ? '<span class="ok">publicable</span>' : '<span class="bad">NO publicable</span>'} (${r.supported}/${r.total} campos apoyados)</p>`;
  await dictamen('#ag-committee', { question: '¿Es publicable la extracción automática del boletín?', finding: r.publishable ? 'Publicable' : `No publicable: ${r.total - r.supported} campo(s) sin apoyo y cifras inventadas ${r.inventedNumbers.join(', ')}`, basis: 'DETERMINISTIC_CHECK', module: 'attribution-gate', kind: 'DETERMINISTIC', sources: [{ id: 'boletin-1420', admiralty: 'B2' }], assumptions: ['El boletín es la única fuente'], committeeReview: r.committeeReview });
}

/* 04 · Campañas coordinadas */
async function runCD() {
  const base = 'Se ha roto la presa de Forata, evacuad Yátova ya, lo dice Protección Civil';
  const reports = [];
  for (let i = 0; i < 25; i++) reports.push({ id: `c${i}`, key: `k${i}`, text: base + (i % 3 ? '!!' : ' urgente'), tMs: 1000 + i * 20e3 });
  const words = 'agua calle coche luz puente río casa nivel lluvia barro vecinos ayuda'.split(' ');
  for (let i = 0; i < 120; i++) reports.push({ id: `h${i}`, key: `u${i}`, text: Array.from({ length: 9 }, () => words[Math.floor(rnd() * words.length)]).join(' ') + ` ${i}`, tMs: rnd() * 36e5 });
  const r = detectCoordination(reports, { similarity: 0.8, minKeys: 10, windowMs: 15 * 60e3 });
  const g = r.flagged[0];
  $('#cd-out').innerHTML = '<p style="margin:0 0 6px;font-weight:600">145 reportes ciudadanos simulados en una hora</p>' + bar('Reportes', 145, 145, '#93a7b1')
    + bar('Pares candidatos (LSH)', r.candidatePairs, Math.max(r.candidatePairs, 300), '#91d7e8') + bar('Pares verificados', r.verifiedPairs, Math.max(r.candidatePairs, 300), '#fbbf24')
    + `<p style="margin:8px 0 0;font-size:14px" data-cd-groups="${r.flagged.length}">${g ? `<b class="warn">1 posible campaña</b>: ${g.reportIds.length} textos casi iguales de ${g.distinctKeysInWindow} claves distintas en 15 min · «${esc(base)}»` : 'Sin campañas'}</p>`;
  await dictamen('#cd-committee', { question: '¿Hay una campaña coordinada de reportes en la última hora?', finding: g ? `Posible campaña de ${g.reportIds.length} reportes; revisar antes de cualquier acción` : 'Sin indicios', basis: 'SIMULATION', module: 'coordination-detector',
    probability: g ? 0.7 : 0.1, sources: [{ id: 'reportes-ciudadanos', admiralty: 'E4' }], assumptions: ['Similitud ≥ 0,8 y ≥ 10 claves en 15 min'], alternatives: ['Un aviso real reenviado masivamente'], committeeReview: r.committeeReview });
}

/* 05 · Grafo de evidencia */
let G, obsN = 3;
function resetEG() {
  obsN = 3;
  G = createEvidenceGraph({ functionalPredicates: ['estado'], confirmRoots: 2 });
  G.derives('Periódico A', 'Agencia X'); G.derives('Periódico B', 'Agencia X');
  G.observe({ id: 'o1', source: 'Periódico A', subject: 'Puente CV-50 km 12', predicate: 'estado', object: 'cortado' });
  G.observe({ id: 'o2', source: 'Periódico B', subject: 'Puente CV-50 km 12', predicate: 'estado', object: 'cortado' });
  return renderEG();
}
async function renderEG() {
  const a = G.assess('Puente CV-50 km 12', 'estado');
  const st = { CONFIRMED_INDEPENDENT: ['ok', 'Confirmado por fuentes independientes'], SINGLE_ROOT: ['warn', 'Una sola raíz (aunque haya varias noticias)'], CONTESTED: ['bad', 'En disputa: se muestran las versiones'], NO_DATA: ['', 'Sin datos'] }[a.status];
  $('#eg-out').innerHTML = `<p style="padding:12px 14px 0;margin:0;font-size:15px" data-eg="${a.status}"><b>Puente CV-50 km 12 · estado:</b> <span class="${st[0]}">${st[1]}</span></p><div class="tblw"><table class="tbl"><tr><th>Versión</th><th>Raíces independientes</th><th>Justificación mínima</th><th>Raíces</th></tr>${a.versions.map((v) => `<tr><td>${esc(v.object)}</td><td>${v.independentRoots}</td><td>${v.minimalJustification.join(', ')}</td><td>${v.roots.map(esc).join(', ')}</td></tr>`).join('')}</table></div>`;
  const top = a.versions[0];
  await dictamen('#eg-committee', { question: '¿Está cortado el puente de la CV-50 en el km 12?', finding: `${st[1]} (${top?.object ?? '—'})`, basis: 'SIMULATION', module: 'evidence-graph',
    probability: a.status === 'CONFIRMED_INDEPENDENT' ? 0.9 : a.status === 'CONTESTED' ? 0.5 : 0.65,
    // Solo cuentan las fuentes que APOYAN la versión dictaminada; la disputa limita la confianza.
    sources: (top?.roots ?? []).map((r) => ({ id: r, admiralty: r.startsWith('Cámara') ? 'A2' : r.startsWith('Tuit') ? 'E5' : 'B2' })), contested: a.status === 'CONTESTED',
    alternatives: a.versions.slice(1).map((v) => `${v.object} (${v.independentRoots} raíz/raíces)`), assumptions: ['Linaje de fuentes declarado'], committeeReview: a.committeeReview });
}

$('#ag-src').value = SRC;
for (const [r, o, f] of [['#cr-n', '#cr-nv', (v) => v], ['#cr-a', '#cr-av', (v) => `${v} %`], ['#cr-b', '#cr-bv', (v) => `${v} %`]]) $(r).oninput = () => { $(o).textContent = f($(r).value); };
$('#cr-run').onclick = runCR; $('#rc-run').onclick = runRC; $('#rc-clone').onchange = runRC; $('#ag-run').onclick = runAG; $('#cd-run').onclick = runCD;
$('#eg-add').onclick = () => { G.observe({ id: `o${obsN++}`, source: 'Cámara DGT V-21', subject: 'Puente CV-50 km 12', predicate: 'estado', object: 'cortado' }); renderEG(); };
$('#eg-contra').onclick = () => { G.observe({ id: `o${obsN++}`, source: 'Tuit anónimo', subject: 'Puente CV-50 km 12', predicate: 'estado', object: 'abierto' }); renderEG(); };
$('#eg-reset').onclick = resetEG;
// Orden fijo de la primera ejecución para que la cadena de custodia sea reproducible.
(async () => { await runCR(); await runRC(); await runAG(); await runCD(); await resetEG(); })();
