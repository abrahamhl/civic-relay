// Portada guiada de la app SENDA: perfiles de entrada, recorridos paso a paso, catálogo por pilares y acceso por rol.
import { createAdmin, issueCredential, issueRevocation, acceptRevocation, resolveRole, ROLES, GRANTS, encodeQr, decodeQr, QR_PREFIX, sameAnchor } from './core/app-roles.mjs';
import { MODULES, SECTIONS, allowed, search, visibleModules } from './core/app-catalog.mjs';
import { PILLARS, PROFILES, JOURNEYS, BASIS_META, GUIDES, recommendForProfile } from './core/app-guide.mjs';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ── Iconos (trazos simples, estilo símbolo del sistema) ──
const P = {
  sos: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  msg: '<path d="M4 5h16v11H9l-5 4z"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  flame: '<path d="M12 3c3 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-5 3-7 1 2 2 3 3 3 0-3 0-5 0-7z"/>',
  wave: '<path d="M5 12a7 7 0 0 1 14 0M8 12a4 4 0 0 1 8 0"/><circle cx="12" cy="12" r="1"/><path d="M12 13v7"/>',
  cube: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l2 2"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  down: '<path d="M12 4v12M6 11l6 6 6-6M5 20h14"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
};
const ico = (n, color = '#fff') => `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[n] || P.grid}</svg>`;
const paintIcons = () => document.querySelectorAll('[data-ico]').forEach((el) => { el.innerHTML = ico(el.dataset.ico); });

// ── Almacenamiento local (nunca sale del móvil) ──
const LS = {
  get(k, d = null) { try { const v = localStorage.getItem('senda.app.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('senda.app.' + k, JSON.stringify(v)); } catch { /* modo privado */ } },
};
const idb = () => new Promise((ok, ko) => { const r = indexedDB.open('senda-app', 1); r.onupgradeneeded = () => r.result.createObjectStore('keys'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
async function idbGet(k) { const db = await idb(); return new Promise((ok) => { const r = db.transaction('keys').objectStore('keys').get(k); r.onsuccess = () => ok(r.result ?? null); r.onerror = () => ok(null); }); }
async function idbPut(k, v) { const db = await idb(); return new Promise((ok, ko) => { const t = db.transaction('keys', 'readwrite'); t.objectStore('keys').put(v, k); t.oncomplete = ok; t.onerror = () => ko(t.error); }); }

// ── Lenguaje llano para la portada (no cambia los nombres internos de app-guide/app-catalog, de los que dependen otras pantallas) ──
// Solo se reescriben título y subtítulo visibles de los módulos esenciales; el nombre técnico se conserva dentro del subtítulo cuando ayuda a buscarlo.
const PLAIN = Object.freeze({
  index: { title: 'SOS y mensajes sin red', sub: 'Avisa «estoy bien» o «necesito ayuda» a los tuyos aunque no haya cobertura.' },
  mensaje: { title: 'Mensaje corto cifrado', sub: 'Un mensaje que cabe en un SMS y solo puede leer la otra persona.' },
  reportar: { title: 'Reportar un peligro', sub: 'Foto y posición en 10 s; borra los datos ocultos de la foto y difumina caras en tu móvil.' },
  avisos: { title: 'Avisos de peligro y nivel del río', sub: 'Avisos con firma digital y medida de la subida de un río con una foto.' },
  triaje: { title: 'Primeros auxilios paso a paso', sub: 'Ayuda a decidir a quién atender primero mientras llega ayuda (método START).' },
  ruta: { title: 'Ruta segura', sub: 'Evita calles con agua observada y cortes, y la envía a Maps o Waze.' },
  copiloto: { title: 'Ayuda al volante', sub: 'Copiloto 5D: agarre, distancia de frenada y riesgo de aquaplaning calculados en tu móvil.' },
  conducir: { title: 'Conducir con avisos', sub: 'Mapa con avisos oficiales de tráfico, radares y cámara asistida.' },
  alrededor: { title: 'Cámara del entorno', sub: 'Muestra sobre la cámara los avisos de tráfico y las cámaras públicas cercanas.' },
  explica: { title: 'Qué es SENDA, en 8 capítulos', sub: 'Historia visual con piezas que se ejecutan de verdad, en modo Guía o Ciencia.' },
  personas: { title: 'Radar de personas', sub: 'Con un sensor de radar por USB sigue hasta 3 personas, o abre una grabación real.' },
});
const PLAIN_STEP = Object.freeze({
  reportar: { title: 'Avisar de un peligro sin revelar quién eres', detail: 'Prepara un aviso con firma digital, sin datos ocultos de la foto y con las caras difuminadas.' },
  conducir: { title: 'Mapa de ruta y avisos de tráfico', detail: 'Avisos oficiales de tráfico (DGT en España, NDW en Países Bajos), radares y caja negra.' },
});
const plainTitle = (m, guide) => PLAIN[m.page]?.title || guide?.plainTitle || m.title;
const plainSub = (m, guide) => PLAIN[m.page]?.sub || (guide?.summary ? guide.summary.split('.')[0] + '.' : m.sub);

// ── Primera vez: tarjeta de entrada que se recuerda en este móvil (try/catch: modo privado o WebView sin almacenamiento) ──
const FIRST_KEY = 'senda.primeraVez';
const firstSeen = () => { try { return !!localStorage.getItem(FIRST_KEY); } catch { return false; } };
const markFirst = (v) => { try { localStorage.setItem(FIRST_KEY, v); } catch { /* sin almacenamiento: se volverá a ofrecer */ } };

// ── Rol y perfil activos ──
const REASON = {
  OWNS_ADMIN_KEY: 'Este móvil tiene la clave de administrador', VALID: 'Credencial válida', NONE: 'Modo abierto (sin credencial de operador)',
  EXPIRED: 'Tu credencial caducó', NOT_YET_VALID: 'Tu credencial aún no está vigente', REVOKED: 'Tu credencial fue revocada',
  BAD_SIGNATURE: 'La credencial no está firmada por tu administrador', NO_ANCHOR: 'Falta la clave pública del administrador',
  CLOCK_ROLLBACK: 'La hora del móvil ha retrocedido: revisa fecha y hora', ROLE_NOT_ISSUABLE: 'Código no válido', MALFORMED: 'Código dañado',
};
const ROLE_NAME = { ADMIN: 'Administrador', OBSERVADOR_TOTAL: 'Observador total', CIUDADANO: 'Ciudadano' };
const ROLE_COLOR = { ADMIN: 'var(--acc)', OBSERVADOR_TOTAL: 'var(--menta)', CIUDADANO: 'var(--cielo)' };

let me = { role: ROLES.CIUDADANO, grants: [], reason: 'NONE' };
let adminKeys = null;
let activeProfile = LS.get('profile', 'ciudadano');
if (!PROFILES.some((p) => p.id === activeProfile)) activeProfile = 'ciudadano';
let activePillar = 'all';
let showAllModules = false;

async function refreshRole() {
  adminKeys = await idbGet('admin').catch(() => null);
  const now = Date.now();
  me = await resolveRole({ adminKeys: adminKeys?.privateKey ? adminKeys : null, anchor: LS.get('anchor'), credential: LS.get('credential'), revocation: LS.get('revocation'), now, lastSeenMs: LS.get('lastSeen', 0) });
  if (me.reason !== 'CLOCK_ROLLBACK') LS.set('lastSeen', Math.max(now, LS.get('lastSeen', 0)));
}

const LAB_MODE = new URLSearchParams(location.search).has('lab') || location.pathname.startsWith('/senda/lab');
const CATALOG = visibleModules(MODULES, { lab: LAB_MODE });

// ── Renderizado de componentes ──
function card(m, lockedView = false) {
  const sec = SECTIONS.find((s) => s.id === m.section);
  const guide = GUIDES[m.page];
  const basis = BASIS_META[guide?.basis || 'REAL'];
  const ok = allowed(m, me.role);
  const title = plainTitle(m, guide);
  const sub = plainSub(m, guide);
  return `<a class="card${ok ? '' : ' lock'}" href="${ok ? m.href : '#ajustes'}" data-page="${m.page}" ${ok ? '' : 'aria-disabled="true"'}>
    ${ok ? '' : `<span class="lk" aria-label="Requiere acceso de operador">${ico('lock', 'currentColor').replace('<svg', '<svg width="15" height="15"')}</span>`}
    <div class="pv"><img src="/senda/previews/${esc(m.page)}.webp" alt="" loading="lazy"><div class="tile" style="background:${sec.color}">${ico(sec.icon)}</div></div>
    <div class="tx"><b>${esc(title)}</b><small>${esc(sub)}</small>${lockedView ? '' : `<span class="truth-tag"><span class="truth-sq ${guide?.basis || 'REAL'}"></span>${esc(basis.label)}</span>`}</div></a>`;
}

function renderProfiles() {
  $('#profile-pills').innerHTML = PROFILES.map((p) =>
    `<button type="button" role="tab" aria-selected="${p.id === activeProfile}" class="prof-btn${p.id === activeProfile ? ' on' : ''}" data-profile="${esc(p.id)}">${esc(p.label)}</button>`
  ).join('');
}

function renderHero() {
  const prof = PROFILES.find((p) => p.id === activeProfile) || PROFILES[0];
  const exp = me.expiresAt ? ` · hasta ${new Date(me.expiresAt).toLocaleDateString('es-ES')}` : '';
  $('#role-dot').style.background = ROLE_COLOR[me.role];
  $('#role-short').textContent = `${ROLE_NAME[me.role]}${exp}`;
  $('#hero').innerHTML = `
    <p class="hero-kicker">${esc(prof.label)}</p>
    <h2 class="hero-h">${esc(prof.tagline)}</h2>
    <p class="hero-p">${esc(prof.explain)}</p>
    <div class="hero-cta-row">
      <a class="cta-main" href="${esc(prof.primary.href)}">${esc(prof.primary.label)} →</a>
      <a class="cta-ghost" href="/senda/explica">Cómo funciona SENDA</a>
    </div>
    <p class="hero-hint">${esc(prof.primary.hint)}</p>`;
}

function renderJourney() {
  const j = JOURNEYS.find((x) => x.profile === activeProfile) || JOURNEYS[0];
  const stepsHtml = j.steps.map((st, idx) => {
    const mod = CATALOG.find((m) => m.page === st.page);
    const ok = !mod || allowed(mod, me.role);
    const href = ok ? (mod?.href || `/senda/${st.page}`) : '#ajustes';
    return `<a class="j-step" href="${esc(href)}" data-page="${esc(st.page)}"${ok ? '' : ' aria-disabled="true"'}>
      <span class="j-num">${idx + 1}</span>
      <span class="j-body"><b>${esc(PLAIN_STEP[st.page]?.title || st.title)}${ok ? '' : ' (requiere acceso)'}</b><small>${esc(PLAIN_STEP[st.page]?.detail || st.detail)}</small></span>
      <span class="chev" aria-hidden="true">›</span>
    </a>`;
  }).join('');
  $('#journey-box').innerHTML = `
    <div class="journey-head">
      <div><b>${esc(j.title)}</b><small>${esc(j.goal)}</small></div>
      <span class="dur-badge">${esc(j.duration)}</span>
    </div>
    <div class="step-list">${stepsHtml}</div>`;
}

function renderFeatured() {
  const el = $('#featured'); if (!el) return;
  const { items } = recommendForProfile(activeProfile, me.role);
  const unlocked = items.filter((x) => x.unlocked);
  const list = unlocked.length ? unlocked : items;
  el.innerHTML = list.map(({ mod, guide, unlocked: ok }) => {
    const pil = PILLARS.find((p) => p.id === guide?.pillar);
    const href = ok ? mod.href : '#ajustes';
    const sub = plainSub(mod, guide);
    const basisKey = guide?.basis || 'REAL';
    return `<a href="${esc(href)}" data-page="${esc(mod.page)}">
      <img src="/senda/previews/${esc(mod.page)}.webp" alt="" loading="lazy">
      <div class="ft">
        <small><span class="truth-sq ${esc(basisKey)}"></span>${esc(pil?.title || '')} · ${esc(BASIS_META[basisKey]?.label || basisKey)}</small>
        <b>${esc(plainTitle(mod, guide))}</b>
        <span>${esc(sub)}</span>
      </div></a>`;
  }).join('');
}

function renderRecent() {
  const rec = LS.get('recent', []).map((p) => CATALOG.find((m) => m.page === p)).filter(Boolean).slice(0, 4);
  $('#recent').innerHTML = rec.map((m) => card(m)).join('');
  $('#recent-empty').classList.toggle('hide', rec.length > 0);
}

function renderPillarBar() {
  const bar = $('#pillar-bar');
  const btns = [{ id: 'all', title: 'Todos' }, ...PILLARS.map((p) => ({ id: p.id, title: p.title }))];
  bar.innerHTML = btns.map((b) =>
    `<button type="button" class="pil-btn${activePillar === b.id ? ' on' : ''}" data-pillar="${esc(b.id)}">${esc(b.title)}</button>`
  ).join('');
}

function renderCatalog() {
  const q = $('#q').value.trim();
  const matched = search(q, CATALOG);
  const byPillar = (m) => activePillar === 'all' || GUIDES[m.page]?.pillar === activePillar;
  const openList = matched.filter((m) => allowed(m, me.role) && byPillar(m));
  const lockedList = matched.filter((m) => !allowed(m, me.role) && byPillar(m));

  // En vista por defecto (sin búsqueda), priorizar módulos esenciales ('core') y dejar el resto accesible con un clic
  const coreOnly = !q && !showAllModules;
  const visibleOpen = coreOnly ? openList.filter((m) => GUIDES[m.page]?.tier === 'core') : openList;
  const hiddenMoreCount = openList.length - visibleOpen.length;

  $('#catalog-count').textContent = q
    ? `${openList.length} resultados disponibles`
    : coreOnly
      ? `${visibleOpen.length} esenciales (${hiddenMoreCount} laboratorios más en «Ver todo»)`
      : `${openList.length} módulos disponibles`;
  $('#scope-toggle').textContent = showAllModules ? 'Ver solo esenciales' : `Ver todo (${CATALOG.length})`;
  $('#scope-toggle').hidden = !!q;

  const grouped = PILLARS.map((p) => {
    const mods = visibleOpen.filter((m) => GUIDES[m.page]?.pillar === p.id);
    if (!mods.length) return '';
    return `<h2>${esc(p.title)}</h2><p class="foot" style="margin:-4px 4px 10px">${esc(p.lead)}</p><div class="grid">${mods.map((m) => card(m)).join('')}</div>`;
  }).join('');

  const lockedSection = lockedList.length
    ? `<details class="locked-drawer"${q ? ' open' : ''}>
        <summary><span>Herramientas de mando y análisis avanzado (${lockedList.length})</span><span class="chev">›</span></summary>
        <p class="foot" style="margin:6px 0 12px">Se desbloquean en «Ajustes» escaneando el QR de un coordinador. Así mantenemos la pantalla principal despejada para cualquier persona.</p>
        <div class="grid">${lockedList.map((m) => card(m, true)).join('')}</div>
      </details>`
    : '';

  $('#catalog').innerHTML = (grouped || '<p class="foot">Ningún módulo coincide con esa búsqueda.</p>') + lockedSection;
}

function renderSettings() {
  $('#role-name').textContent = ROLE_NAME[me.role];
  $('#role-why').textContent = REASON[me.reason] || '';
  const isAdmin = me.role === ROLES.ADMIN;
  try { localStorage.setItem('senda.pro', isAdmin ? '1' : '0'); } catch { /* */ }
  $('#admin-zone').classList.toggle('hide', !isAdmin);
  $('#setup-zone').classList.toggle('hide', isAdmin || !!LS.get('anchor'));
  const issued = LS.get('issued', []);
  $('#issued').innerHTML = issued.length ? issued.map((c) => `<div class="row"><div class="t"><b>${esc(c.subject)}</b><small>${c.revoked ? 'Revocado' : 'Hasta el ' + new Date(c.validUntil).toLocaleDateString('es-ES')}${c.vault ? ' · con bóveda' : ''}</small></div>${c.revoked ? '' : `<button class="row" style="width:auto;color:var(--rosa);min-height:0;padding:6px" data-revoke="${esc(c.id)}">Revocar</button>`}</div>`).join('')
    : '<div class="row"><div class="t"><small>Todavía no has dado acceso a nadie.</small></div></div>';
}

function renderFirstRun() {
  const box = $('#first-run'); if (!box) return;
  box.hidden = firstSeen();
}

function renderAll() {
  renderFirstRun();
  renderProfiles();
  renderHero();
  renderJourney();
  renderFeatured();
  renderRecent();
  renderPillarBar();
  renderCatalog();
  renderSettings();
  paintIcons();
}

function show(tab) {
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('on', v.id === 'v-' + tab));
  document.querySelectorAll('nav.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
  window.scrollTo(0, 0);
}
if (window.SendaNative) try { sessionStorage.setItem('senda.inApp', '1'); } catch { /* sin almacenamiento */ }
const route = () => show(['inicio', 'modulos', 'ajustes'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'inicio');
addEventListener('hashchange', route);

document.addEventListener('error', (e) => {
  if (e.target instanceof HTMLImageElement && e.target.closest('.pv, .feat')) e.target.remove();
}, true);

document.addEventListener('click', (e) => {
  const pBtn = e.target.closest('[data-profile]');
  if (pBtn) {
    activeProfile = pBtn.dataset.profile;
    LS.set('profile', activeProfile);
    renderAll();
    return;
  }
  const pil = e.target.closest('[data-pillar]');
  if (pil) {
    activePillar = pil.dataset.pillar;
    renderPillarBar();
    renderCatalog();
    paintIcons();
    return;
  }
  const c = e.target.closest('a[data-page]');
  const mod = c && CATALOG.find((m) => m.page === c.dataset.page);
  if (mod?.native && !c.hasAttribute('aria-disabled')) {
    e.preventDefault();
    const fn = window.SendaNative?.[mod.native];
    if (typeof fn === 'function') fn.call(window.SendaNative); else alert('Esta función solo existe en la app de Android.');
  }
  if (c && !c.hasAttribute('aria-disabled')) LS.set('recent', [c.dataset.page, ...LS.get('recent', []).filter((p) => p !== c.dataset.page)].slice(0, 8));
});

$('#first-skip')?.addEventListener('click', () => { markFirst('saltado'); renderFirstRun(); });
$('#first-run')?.addEventListener('click', (e) => { if (e.target.closest('a[href="/senda/primera-vez"]')) markFirst('empezado'); });

$('#scope-toggle').addEventListener('click', () => {
  showAllModules = !showAllModules;
  renderCatalog();
  paintIcons();
});
$('#q').addEventListener('input', () => { renderCatalog(); paintIcons(); });

// ── QR (bibliotecas incluidas en /senda/vendor, licencias en LICENSES.md; se cargan solo al usarlas) ──
const scripts = {};
const loadScript = (src) => (scripts[src] ??= new Promise((ok, ko) => { const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = () => ko(new Error('No se pudo cargar ' + src)); document.head.appendChild(el); }));
async function showQr(el, text) {
  await loadScript('/senda/vendor/qrcode-generator-1.4.4.js');
  const qr = window.qrcode(0, 'L'); qr.addData(text); qr.make();
  el.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
}
let scanStream = null, scanOn = false;
function stopScan() { scanOn = false; scanStream?.getTracks().forEach((t) => t.stop()); scanStream = null; $('#scanner').hidden = true; }
$('#scan-close').addEventListener('click', stopScan);
$('#scan').addEventListener('click', async () => {
  try {
    await loadScript('/senda/vendor/jsqr-1.4.0.js');
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  } catch (err) { $('#in-msg').className = 'foot ko'; $('#in-msg').textContent = 'No se pudo abrir la cámara: ' + (err.message || err.name) + '. Puedes pegar el texto.'; return; }
  const v = $('#scan-video'); v.srcObject = scanStream; await v.play();
  $('#scanner').hidden = false; $('#scan-msg').textContent = 'Apunta al QR del otro móvil'; scanOn = true;
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  const tick = () => {
    if (!scanOn) return;
    if (v.videoWidth) {
      const w = Math.min(v.videoWidth, 720), h = Math.round(v.videoHeight * (w / v.videoWidth));
      cv.width = w; cv.height = h; cx.drawImage(v, 0, 0, w, h);
      const hit = window.jsQR(cx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
      if (hit?.data) {
        if (hit.data.startsWith(QR_PREFIX.CREDENTIAL) || hit.data.startsWith(QR_PREFIX.REVOCATION)) { stopScan(); $('#in-code').value = hit.data; $('#in-apply').click(); return; }
        $('#scan-msg').textContent = 'Ese QR no es de SENDA.';
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});

// ── Acciones de administración ──
async function shareText(text, title) {
  try { if (navigator.share) { await navigator.share({ title, text }); return; } } catch { /* cancelado */ }
  try { await navigator.clipboard.writeText(text); alert('Copiado. Pégalo en el chat con la otra persona.'); } catch { alert('Mantén pulsado el código para copiarlo.'); }
}
$('#become-admin').addEventListener('click', async () => {
  if (!confirm('Este móvil será el administrador de SENDA. La clave no se puede copiar: si pierdes el móvil, habrá que empezar de cero. ¿Continuar?')) return;
  const admin = await createAdmin();
  await idbPut('admin', admin.keys);
  LS.set('anchor', admin.anchor);
  await refreshRole(); renderAll();
});
$('#g-issue').addEventListener('click', async () => {
  const subject = $('#g-name').value.trim();
  if (!subject) { $('#g-name').focus(); return; }
  const now = Date.now(), days = Number($('#g-days').value);
  const cred = await issueCredential({ keys: adminKeys }, { subject, grants: $('#g-vault').checked ? [GRANTS.VAULT] : [], validFrom: now - 60_000, validUntil: now + days * 86_400_000 });
  const code = encodeQr(QR_PREFIX.CREDENTIAL, { anchor: LS.get('anchor'), credential: cred });
  LS.set('issued', [{ id: cred.id, subject, validUntil: cred.validUntil, vault: cred.grants.includes(GRANTS.VAULT) }, ...LS.get('issued', [])]);
  $('#g-code').value = code; $('#g-out').classList.remove('hide'); renderSettings();
  await showQr($('#g-qr'), code);
});
$('#g-share').addEventListener('click', () => shareText($('#g-code').value, 'Acceso a SENDA'));
$('#issued').addEventListener('click', async (e) => {
  const id = e.target.closest('[data-revoke]')?.dataset.revoke;
  if (!id || !confirm('¿Revocar este acceso? Tendrás que enviarle el código de revocación.')) return;
  const issued = LS.get('issued', []).map((c) => (c.id === id ? { ...c, revoked: true } : c));
  LS.set('issued', issued);
  const rev = await issueRevocation({ keys: adminKeys }, { revokedIds: issued.filter((c) => c.revoked).map((c) => c.id), issuedAt: Date.now() });
  $('#r-code').value = encodeQr(QR_PREFIX.REVOCATION, rev); $('#r-out').classList.remove('hide'); renderSettings();
  await showQr($('#r-qr'), $('#r-code').value);
});
$('#r-share').addEventListener('click', () => shareText($('#r-code').value, 'Revocación de SENDA'));

// ── Pegar un código recibido ──
$('#in-apply').addEventListener('click', async () => {
  const text = $('#in-code').value.trim(), msg = $('#in-msg');
  try {
    if (text.startsWith(QR_PREFIX.CREDENTIAL)) {
      const { anchor, credential } = decodeQr(QR_PREFIX.CREDENTIAL, text);
      const pinned = LS.get('anchor');
      if (pinned && !sameAnchor(pinned, anchor)) throw new Error('Este código es de otro administrador. Por seguridad no se acepta.');
      const r = await resolveRole({ anchor, credential, revocation: LS.get('revocation'), now: Date.now(), lastSeenMs: LS.get('lastSeen', 0) });
      if (r.role !== ROLES.OBSERVADOR_TOTAL) throw new Error(REASON[r.reason] || 'Código no válido');
      LS.set('anchor', anchor); LS.set('credential', credential);
    } else if (text.startsWith(QR_PREFIX.REVOCATION)) {
      const anchor = LS.get('anchor');
      if (!anchor) throw new Error('Primero hace falta un código de acceso de tu administrador.');
      const res = await acceptRevocation(LS.get('revocation'), decodeQr(QR_PREFIX.REVOCATION, text), anchor);
      if (!res.ok) throw new Error(res.reason === 'OLDER_THAN_STORED' ? 'Esta revocación es más antigua que la guardada.' : 'Revocación no válida.');
      LS.set('revocation', res.revocation);
    } else throw new Error('No es un código de SENDA.');
    msg.className = 'foot ok'; msg.textContent = 'Código aplicado.'; $('#in-code').value = '';
  } catch (err) { msg.className = 'foot ko'; msg.textContent = err.message; }
  await refreshRole(); renderAll();
});

await refreshRole();
renderAll();
route();
