// Primera vez en SENDA: 4 pasos saltables, recordados en este móvil (localStorage con try/catch).
// El paso 3 es un EJERCICIO declarado (basis: 'SIMULATION' para el transporte): no se envía nada ni se llama a nadie.
// El cifrado y la comprobación sí son reales: los calcula /senda/core/courier.mjs (ECDH P-256 + HKDF + AES-GCM) en este navegador.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'senda.primeraVez';
const mark = (v) => { try { localStorage.setItem(KEY, v); } catch { /* sin almacenamiento: no pasa nada */ } };
const TOTAL = 4;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, reduced ? 0 : ms));

export const EXERCISE = Object.freeze({ basis: 'SIMULATION', sendsAnything: false, transport: 'dentro de esta pantalla' });

function current() {
  const n = Number((location.hash.match(/^#paso-(\d)$/) || [])[1]);
  return n >= 1 && n <= TOTAL ? n : 1;
}

function render(focus) {
  const n = current();
  document.querySelectorAll('.step').forEach((s) => { s.hidden = Number(s.dataset.step) !== n; });
  document.querySelectorAll('.dots i').forEach((d, i) => d.classList.toggle('on', i < n));
  $('#paso-n').textContent = `Paso ${n} de ${TOTAL}`;
  $('#atras').hidden = n === 1;
  $('#siguiente').textContent = n === TOTAL ? 'Terminar' : n === 3 ? 'Continuar' : 'Siguiente';
  $('#saltar').hidden = n === TOTAL;
  if (n === TOTAL) mark('hecho');
  window.scrollTo(0, 0);
  if (focus) $(`#h${n}`)?.focus({ preventScroll: true });
}

const go = (n) => { location.hash = `#paso-${n}`; };
addEventListener('hashchange', () => render(true));
$('#siguiente').addEventListener('click', () => {
  const n = current();
  if (n < TOTAL) go(n + 1); else { mark('hecho'); location.href = '/senda/app'; }
});
$('#atras').addEventListener('click', () => go(Math.max(1, current() - 1)));
$('#saltar').addEventListener('click', () => { mark('saltado'); location.href = '/senda/app'; });
for (const id of ['#fin-identidad', '#fin-inicio']) $(id).addEventListener('click', () => mark('hecho'));

// ── Ejercicio (paso 3) ──
const pasos = $('#pasos');
const step = async (html) => { pasos.insertAdjacentHTML('beforeend', `<li>${html}</li>`); await wait(700); };

async function runExercise(text, btns) {
  btns.forEach((b) => { b.disabled = true; b.setAttribute('aria-pressed', String(b.dataset.msg === text)); });
  pasos.innerHTML = '';
  $('#m-yo').textContent = `«${text}»`;
  $('#m-ella').textContent = '—';
  try {
    if (!globalThis.crypto?.subtle) throw new Error('Este navegador no permite cifrar aquí (hace falta https).');
    const { createPairingKeys, derivePairing, sealCompact, openCompact } = await import('/senda/core/courier.mjs');
    const yo = await createPairingKeys(), lucia = await createPairingKeys();
    const pYo = await derivePairing(yo, lucia.publicJwk), pLucia = await derivePairing(lucia, yo.publicJwk);
    await step('Vuestros móviles ya se emparejaron una vez (en la vida real, con un QR o un sonido). Cada uno guarda su clave; nunca se envía.');
    const sealed = await sealCompact(pYo, text);
    const line = btoa(String.fromCharCode(...sealed)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    await step(`Tu móvil lo cifra. Ahora es esto, <span class="num">${line.length}</span> caracteres que nadie más puede leer:<code>${esc(line)}</code><span class="truth t-calc">Calculado ahora en este navegador (courier.mjs, AES-GCM).</span>`);
    $('#via').classList.add('on');
    await step('En una emergencia, SENDA lo intentaría por las vías que tu móvil tenga: Bluetooth, sonido, SMS, archivo o Internet. <span class="truth">Simulación: aquí no sale de la pantalla.</span>');
    await wait(500);
    $('#via').classList.remove('on');
    const opened = await openCompact(pLucia, sealed);
    $('#m-ella').textContent = opened.ok ? `«${opened.text}»` : 'No se pudo abrir';
    await step(opened.ok ? '<span class="ok">Lucía lo abre</span> con su clave. Solo ella podía.' : `<span class="no">No se pudo abrir (${esc(opened.reason)}).</span>`);
    const bad = sealed.slice(); bad[bad.length - 1] ^= 1;
    const forged = await openCompact(pLucia, bad);
    await step(forged.ok ? '<span class="no">Se aceptó un mensaje alterado.</span>' : '<span class="ok">Si alguien cambia un solo carácter por el camino, se rechaza.</span>');
    await step('Fin del ejercicio. Pulsa «Continuar» para ver cómo empezar de verdad.');
  } catch (err) {
    await step(`<span class="no">${esc(err.message || err)}</span>`);
  }
  btns.forEach((b) => { b.disabled = false; });
}

const btns = [...document.querySelectorAll('[data-msg]')];
btns.forEach((b) => b.addEventListener('click', () => runExercise(b.dataset.msg, btns)));

render(false);
