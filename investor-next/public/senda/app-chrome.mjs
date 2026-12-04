// Marco común y guía contextual de SENDA:
// - Dentro de la app (Android WebView, PWA standalone o ?app=1): barra superior Apple HIG (‹ Inicio + título + Ayuda)
// - En navegador normal (páginas secundarias): barra ligera superior (sin interferir en vistas full-screen como conducir/alrededor/explica)
// - Carga /senda/core/app-guide.mjs bajo demanda al abrir «Ayuda» para no añadir 0 KB al arranque en 4G.
// - Un solo botón de ayuda por pantalla: si la página ya trae el suyo ([data-senda-guide]) la barra no añade otro,
//   y dentro de la app se ocultan los enlaces y botones antiguos de la cabecera ([data-legacy-nav]) que la barra sustituye.
const params = new URLSearchParams(location.search);
const isEmbed = params.has('embed');
const inApp = !!window.SendaNative || params.has('app') || matchMedia('(display-mode: standalone)').matches
  || sessionStorage.getItem('senda.inApp') === '1';

const cleanPage = () => {
  const p = location.pathname.replace(/^\/+|\/+$/g, '').replace(/^senda\/?/, '').replace(/\.html$/, '');
  return p || 'index';
};

const page = cleanPage();
const isAppShell = page === 'app';
const isFullBleed = ['conducir', 'escaner', 'medir', 'sinred', 'inteligencia', 'alrededor', 'explica', 'tejido', 'index', 'app'].includes(page);

if (inApp && !isAppShell) {
  try { sessionStorage.setItem('senda.inApp', '1'); } catch { /* sin almacenamiento */ }
  document.documentElement.classList.add('in-app');
}

const title = (document.title || 'SENDA').replace(/^SENDA(-3D)?\s*[·—:-]?\s*/i, '').replace(/\s*—.*$/, '').trim() || 'SENDA';

const css = `
.senda-chrome{position:sticky;top:0;z-index:2147483000;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;
  height:48px;padding:0 10px;background:rgba(10,12,16,.9);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);
  border-bottom:.5px solid rgba(84,84,88,.6);font:15px/1 Inter,-apple-system,system-ui,sans-serif;letter-spacing:-.01em;color:#fff}
.senda-chrome.web{position:relative;height:42px;background:#0c0e13}
.senda-chrome a.back{display:inline-flex;align-items:center;gap:3px;color:#ff8f74;text-decoration:none;padding:8px 6px;min-height:44px;font-size:15px;font-weight:600;justify-self:start}
.senda-chrome a.back svg{width:18px;height:18px}
.senda-chrome b{font-weight:600;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:52vw;text-align:center}
.senda-chrome button.gbtn{justify-self:end;border:.5px solid rgba(255,255,255,.18);background:#1c1c1e;color:#91d7e8;border-radius:999px;padding:10px 13px;font:600 12.5px/1 Inter,-apple-system,system-ui,sans-serif;cursor:pointer;min-height:40px}
html.in-app [data-legacy-nav]>a.pill,html.in-app [data-legacy-nav]>.back-app,html.in-app [data-legacy-nav]>[data-senda-guide]{display:none!important}
.senda-chrome .gspace{justify-self:end;width:1px}
dialog.senda-gdlg{background:#15181e;color:#f3f5f7;border:.5px solid rgba(255,255,255,.16);border-radius:20px;max-width:520px;width:92vw;padding:20px;font:15px/1.45 Inter,-apple-system,system-ui,sans-serif;box-shadow:0 24px 64px rgba(0,0,0,.75)}
dialog.senda-gdlg::backdrop{background:rgba(0,0,0,.72)}
.senda-gdlg h2{margin:6px 0 8px;font-size:21px;line-height:1.2;color:#fff}
.senda-gdlg .g-k{font:500 13px/1.3 Inter,-apple-system,system-ui,sans-serif;color:#93a7b1;margin:0}
.senda-gdlg .g-try{display:block;font-size:14px;font-weight:600;color:#cbd3dc;margin-top:4px}
.senda-gdlg .g-first{display:block;margin:0 0 14px;font-size:14px;color:#91d7e8}
.senda-gdlg .g-sum{margin:0 0 12px;color:#cbd3dc}
.senda-gdlg ol{margin:8px 0 14px;padding-left:20px;color:#eef2f6}.senda-gdlg li{margin:6px 0}
.senda-gdlg .g-truth{display:flex;align-items:flex-start;gap:8px;padding:10px 12px;border-radius:12px;background:#0c0e12;font-size:13px;color:#cbd3dc;margin-bottom:14px}
.senda-gdlg .g-sq{width:9px;height:9px;border-radius:2px;margin-top:5px;flex:none}
.senda-gdlg .g-acts{display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;align-items:center}
.senda-gdlg .g-acts a,.senda-gdlg .g-acts button{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:8px 14px;border-radius:10px;font:600 14px Inter,sans-serif;text-decoration:none;cursor:pointer;border:0}
.senda-gdlg .g-tabs{display:flex;gap:4px;margin:0 0 12px;background:#0c0e12;border-radius:8px;padding:3px;width:max-content}
.senda-gdlg .g-tabs button{border:0;background:transparent;color:#93a7b1;font:600 13px Inter,sans-serif;padding:7px 12px;border-radius:6px;cursor:pointer}
.senda-gdlg .g-tabs button[aria-selected=true]{background:#242933;color:#fff}
.senda-gdlg .g-sci{max-height:52vh;overflow:auto;margin:0 0 14px;padding-right:4px}
.senda-gdlg .g-mod{padding:10px 0;border-top:.5px solid rgba(255,255,255,.08)}
.senda-gdlg .g-mod code{font:600 12.5px "IBM Plex Mono",ui-monospace,monospace;color:#91d7e8}
.senda-gdlg .g-mod p{margin:4px 0;color:#dfe5ea;font-size:14px}
.senda-gdlg .g-meta{font:12px "IBM Plex Mono",ui-monospace,monospace;color:#93a7b1;display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center}
.senda-gdlg .g-meta i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px;vertical-align:0}
.senda-gdlg details summary{cursor:pointer;color:#91d7e8;font-size:13px;margin-top:4px}
.senda-gdlg details pre{white-space:pre-wrap;font:12.5px/1.5 "IBM Plex Mono",ui-monospace,monospace;color:#cbd3dc;background:#0c0e12;border-radius:8px;padding:10px;margin:6px 0 0}
.senda-gdlg .g-next{background:#eef3f4;color:#05090c}.senda-gdlg .g-home{background:#242933;color:#fff}.senda-gdlg .g-close{background:transparent;color:#a4acb8}
@media (prefers-reduced-motion:reduce){.senda-chrome,dialog.senda-gdlg{transition:none;animation:none}}`;

const style = document.createElement('style');
style.textContent = css;
document.head.appendChild(style);

let dlg = null;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function openGuide() {
  try {
    const { getGuide, BASIS_META, PILLARS, GUIDES } = await import('/senda/core/app-guide.mjs');
    const g = getGuide(page);
    const pil = PILLARS.find((p) => p.id === g.pillar);
    const basis = BASIS_META[g.basis] || BASIS_META.REAL;
    const sqColor = g.basis === 'REAL' ? '#34d399' : g.basis === 'CALCULO' ? '#91d7e8' : '#fbbf24';
    const nextGuide = GUIDES[g.next];
    const nextHref = g.next === 'index' ? '/senda' : g.next === 'app' ? '/senda/app' : `/senda/${g.next}`;

    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.className = 'senda-gdlg';
      dlg.setAttribute('aria-label', 'Guía de esta pantalla');
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
      document.body.appendChild(dlg);
    }
    dlg.innerHTML = `
      <p class="g-k">${esc(pil?.title || 'SENDA')}</p>
      <h2>${esc(g.plainTitle)}</h2>
      <div class="g-tabs" role="tablist"><button type="button" role="tab" aria-selected="true" data-tab="guia">Guía</button><button type="button" role="tab" aria-selected="false" data-tab="ciencia">Ciencia</button></div>
      <div data-pane="guia">
      <p class="g-sum">${esc(g.summary)}</p>
      <strong class="g-try">Qué probar aquí</strong>
      <ol>${g.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      </div>
      <div data-pane="ciencia" hidden><div class="g-sci" id="senda-gsci">Cargando la ficha técnica…</div></div>
      <div class="g-truth">
        <span class="g-sq" style="background:${sqColor}"></span>
        <div><b>${esc(basis.label)}:</b> ${esc(g.limit)}</div>
      </div>
      ${page === 'primera-vez' ? '' : '<a class="g-first" href="/senda/primera-vez">¿Primera vez? Qué es SENDA y una prueba sin riesgo, en 2 minutos →</a>'}
      <div class="g-acts">
        <a class="g-home" href="/senda/app">‹ Inicio</a>
        <div style="display:flex;gap:8px;align-items:center">
          <button type="button" class="g-close" id="senda-gdlg-x">Cerrar</button>
          ${nextGuide ? `<a class="g-next" href="${esc(nextHref)}">Siguiente: ${esc(nextGuide.plainTitle)} →</a>` : ''}
        </div>
      </div>`;
    dlg.querySelector('#senda-gdlg-x').addEventListener('click', () => dlg.close());
    dlg.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
      dlg.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      dlg.querySelectorAll('[data-pane]').forEach((x) => { x.hidden = x.dataset.pane !== b.dataset.tab; });
      if (b.dataset.tab === 'ciencia') renderScience(dlg.querySelector('#senda-gsci'));
    }));
    dlg.showModal();
  } catch (err) {
    alert('No se pudo abrir la guía: ' + (err?.message || err));
  }
}

/** Colores de las bases de veracidad (skill senda-cinematic-web §6). */
const BASIS_SQ = { REAL: '#34d399', MEASURED: '#34d399', OBSERVED: '#34d399', SOURCE_SNAPSHOT: '#34d399', CALCULATED: '#91d7e8', MODEL: '#91d7e8', SIMULATION: '#fbbf24', SYNTHETIC: '#fbbf24', ILLUSTRATIVE: '#fbbf24', HYPOTHETICAL: '#fbbf24' };
const sqOf = (b) => BASIS_SQ[b] ?? (/SIM|SYNTH|ILLUS|HYPO|DEMO|FICT/.test(b) ? '#fbbf24' : /MEAS|REAL|OBS|FIELD/.test(b) ? '#34d399' : '#91d7e8');

/**
 * Ficha técnica DERIVADA DEL CÓDIGO (investor-next/scripts/build-fichas.mjs): qué módulos del núcleo ejecuta
 * esta pantalla, qué dice su autor que hacen, el modelo, qué bases declara y cuántas pruebas lo ejercitan.
 */
async function renderScience(box) {
  if (box.dataset.done) return;
  try {
    const f = await (await fetch('/senda/data/fichas.json', { cache: 'force-cache' })).json();
    const sheet = f.pages?.[page];
    if (!sheet || !sheet.modules.length) {
      box.innerHTML = '<p class="g-sum">Esta pantalla no ejecuta módulos del núcleo de SENDA: es presentación o navegación.</p>';
    } else {
      const total = sheet.modules.reduce((a, m) => a + m.tests, 0);
      box.innerHTML = `<p class="g-sum">Esta pantalla ejecuta <b>${sheet.modules.length}</b> módulo(s) del núcleo en tu dispositivo. Ficha generada a partir del código: lo que ves es lo que corre.</p>`
        + sheet.modules.map((m) => `<div class="g-mod"><code>${esc(m.module)}.mjs</code>
          <p>${esc(m.what || 'sin descripción en la cabecera del módulo')}</p>
          <div class="g-meta"><span>${m.tests ? `${m.tests} pruebas en ${m.testFiles.length} archivo(s)` : 'sin prueba propia directa'}</span>
          ${m.bases.map((b) => `<span><i style="background:${sqOf(b)}"></i>${esc(b)}</span>`).join('')}</div>
          ${m.science ? `<details><summary>Modelo, supuestos y límites</summary><pre>${esc(m.science)}</pre></details>` : ''}</div>`).join('')
        + `<p class="g-meta" style="margin-top:10px">Total: ${total} pruebas automáticas (sintéticas salvo que el módulo declare datos reales). Las pruebas no equivalen a validación de campo.</p>`;
    }
    box.dataset.done = '1';
  } catch (err) {
    box.textContent = 'No se pudo cargar la ficha técnica: ' + (err?.message || err);
  }
}

document.addEventListener('click', (e) => {
  if (e.target.closest?.('[data-senda-guide]')) openGuide();
});

if (!isEmbed && !isAppShell && (inApp || !isFullBleed)) {
  const bar = document.createElement('nav');
  bar.className = inApp ? 'senda-chrome' : 'senda-chrome web';
  bar.setAttribute('aria-label', 'Navegación de SENDA');

  const back = document.createElement('a');
  back.className = 'back';
  back.href = '/senda/app';
  back.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>Inicio';

  const name = document.createElement('b');
  name.textContent = title;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'gbtn';
  btn.setAttribute('data-senda-guide', '1');
  btn.setAttribute('aria-label', 'Ayuda: qué es esta pantalla y qué probar');
  btn.textContent = 'Ayuda';

  const mount = () => {
    // Si la página ya tiene su propio botón de ayuda visible (fuera de la cabecera antigua que se oculta en la app),
    // la barra no añade un segundo: nunca dos «Ayuda» en la misma pantalla.
    const own = [...document.querySelectorAll('[data-senda-guide]')].some((el) => !(inApp && el.closest('[data-legacy-nav]')));
    const end = own ? Object.assign(document.createElement('span'), { className: 'gspace' }) : btn;
    bar.append(back, name, end);
    document.body.prepend(bar);
  };
  if (document.body) mount(); else addEventListener('DOMContentLoaded', mount, { once: true });
}
