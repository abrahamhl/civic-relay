// SENDA · Escáner 3D de radio. Cámara con fósforo verde + escena 3D orientada con los sensores del móvil.
// Todo lo que se dibuja sale de MEDIDAS: barrido Wi-Fi/Bluetooth real (app Android), tus pasos con largo calibrado,
// la brújula y la inclinación del móvil, y el contorno del edificio (OpenStreetMap) alineado con tu GPS.
// Posición y modelo de propagación se estiman juntos (core/rf-hud.mjs · locateJoint). Nada simulado ni supuesto.
import * as THREE from '/senda/vendor/three.module.min.js';
import { locateJoint, locateByRanges, learnEnvironment, motionState, calibrateStep, warmer, classifyDevice, stepForward, bearingTo, rssiToRange } from '/senda/core/rf-hud.mjs';
import { overpassQuery, buildingsFromOverpass, prepareBuilding, pointInPoly } from '/senda/core/building-twin.mjs';

const $ = (q) => document.querySelector(q);
const LS = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } } };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const N = window.SendaNative;
const HAS_RADIO = typeof N?.radioScan === 'function';

// Opciones del ALGORITMO (no son física): rejilla de 0,5 m, 5 estaciones y 3 m de recorrido para que el problema esté
// determinado, búsqueda hasta 25 m; n fuera de [1,5 · 6] se descarta por físicamente imposible en interiores.
const OPT = { minPlaces: 5, minSpreadM: 3, stepM: 0.5, nMin: 1.5, nMax: 6, searchM: 25 };
const KIND_ES = { ROUTER: 'Router Wi-Fi', MOVIL_HOTSPOT: 'Móvil compartiendo datos', MOVIL: 'Móvil / tableta / Mac', AURICULARES: 'Auriculares', LOCALIZADOR: 'Localizador', TV: 'TV / altavoz', BALIZA: 'Baliza', DISPOSITIVO_ANDROID: 'Accesorio Android', PORTATIL: 'Ordenador', SENDA: 'Móvil con SENDA', DESCONOCIDO: 'Desconocido' };
const COLOR = { ROUTER: 0x39ff8f, MOVIL_HOTSPOT: 0x91d7e8, MOVIL: 0x91d7e8, LOCALIZADOR: 0xfbbf24, SENDA: 0xff7756, AURICULARES: 0xc4b5fd, TV: 0xc4b5fd, DESCONOCIDO: 0x7fbf9c };

const st = {
  me: { x: 0, y: 0 }, path: [{ x: 0, y: 0, t: Date.now() }], heading: 0, pitch: 0, hasOrientation: false,
  stepM: LS.get('senda.scan.stepM', null), fovDeg: LS.get('senda.scan.fovDeg', null), oneMeter: LS.get('senda.scan.p1m', {}),
  devs: new Map(), env: null, lastScan: 0, scanning: true, showWalls: true, showCam: true,
  lab: LS.get('senda.scan.lab', false), steps: 0, stepCal: null, fovCal: null, gpsOrigin: null, gps: null, walls: [], selected: null, scanN: 0, wifiFresh: null,
};

// ── Escena 3D ───────────────────────────────────────────────────────────────
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
cam.position.set(0, 1.4, 0);
const grid = new THREE.GridHelper(60, 60, 0x39ff8f, 0x0f5a32); grid.material.transparent = true; grid.material.opacity = 0.35; scene.add(grid);
const wallsGroup = new THREE.Group(); scene.add(wallsGroup);
const devGroup = new THREE.Group(); scene.add(devGroup);
const trailGeo = new THREE.BufferGeometry(); const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: 0x91d7e8, transparent: true, opacity: 0.8 })); scene.add(trail);
const W3 = (p, h = 0) => new THREE.Vector3(p.x, h, -p.y); // local (x este, y norte) → three (x, altura, −z = norte)

function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); cam.aspect = w / h;
  // Con campo de visión MEDIDO la escena se alinea con la cámara; sin medir, es una vista libre (no superpuesta).
  const hf = st.fovDeg ?? 60; cam.fov = 2 * Math.atan(Math.tan((hf * Math.PI) / 360) / cam.aspect) * 180 / Math.PI;
  cam.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// ── Orientación: brújula + inclinación (DeviceOrientation absoluta) → cámara 3D ─────────────
const zee = new THREE.Vector3(0, 0, 1), eul = new THREE.Euler(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
function onOrient(e) {
  if (e.alpha == null) return;
  const alpha = e.webkitCompassHeading != null ? (360 - e.webkitCompassHeading) : e.alpha;
  const orient = ((screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI) / 180;
  eul.set((e.beta * Math.PI) / 180, (alpha * Math.PI) / 180, (-e.gamma * Math.PI) / 180, 'YXZ');
  cam.quaternion.setFromEuler(eul); cam.quaternion.multiply(q1); cam.quaternion.multiply(q0.setFromAxisAngle(zee, -orient));
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
  st.heading = (Math.atan2(f.x, -f.z) * 180 / Math.PI + 360) % 360; st.pitch = Math.asin(Math.max(-1, Math.min(1, f.y))) * 180 / Math.PI;
  st.hasOrientation = true;
}
addEventListener('deviceorientationabsolute', onOrient, true);
addEventListener('deviceorientation', (e) => { if (e.absolute || e.webkitCompassHeading != null) onOrient(e); }, true);
// Sin sensores (ordenador): arrastrar para mirar alrededor. Es navegación de la vista, no una medida.
let drag = null;
canvas.addEventListener('pointerdown', (e) => { if (!st.hasOrientation) drag = { x: e.clientX, y: e.clientY, h: st.heading, p: st.pitch }; });
addEventListener('pointerup', () => { drag = null; });
addEventListener('pointermove', (e) => {
  if (!drag) return; st.heading = (drag.h - (e.clientX - drag.x) * 0.3 + 360) % 360; st.pitch = Math.max(-80, Math.min(80, drag.p + (e.clientY - drag.y) * 0.3));
  cam.quaternion.setFromEuler(new THREE.Euler((st.pitch * Math.PI) / 180, (-st.heading * Math.PI) / 180, 0, 'YXZ'));
});

// ── Pasos (dead reckoning): pico de aceleración = paso; avanza el largo CALIBRADO en tu rumbo ─────────────
const acc = { lp: 9.81, last: 0, up: false };
addEventListener('devicemotion', (e) => {
  const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
  const m = Math.hypot(a.x, a.y, a.z); acc.lp = acc.lp * 0.8 + m * 0.2; const now = performance.now();
  // Detector de pasos clásico (picos de |a| filtrado sobre g + 1,2 m/s², ≥ 300 ms entre pasos: cadencia humana ≤ 3,3 pasos/s).
  if (!acc.up && acc.lp > 11.0 && now - acc.last > 300) { acc.up = true; acc.last = now; onStep(); }
  if (acc.up && acc.lp < 9.6) acc.up = false;
});
function onStep() {
  st.steps++;
  if (st.stepCal) st.stepCal.steps++;
  if (!st.stepM) return; // sin paso calibrado no hay metros: no se mueve el «tú» (se dice en pantalla)
  st.me = stepForward(st.me, st.heading, st.stepM.stepM); st.path.push({ ...st.me, t: Date.now() });
  if (st.path.length > 2000) st.path.shift();
  updateTrail();
}
function updateTrail() { trailGeo.setFromPoints(st.path.map((p) => W3(p, 0.02))); }

// ── GPS: alinea el plano de OpenStreetMap (solo si la precisión lo permite) y calibra el paso al aire libre ──
navigator.geolocation?.watchPosition((p) => {
  st.gps = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() };
  if (!st.gpsOrigin && p.coords.accuracy <= 25) { st.gpsOrigin = { lat: st.gps.lat, lon: st.gps.lon, acc: p.coords.accuracy, me: { ...st.me } }; loadWalls(); }
}, () => {}, { enableHighAccuracy: true, maximumAge: 2000 });

async function loadWalls() {
  if (!navigator.onLine || !st.gpsOrigin) return;
  try {
    const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(overpassQuery(st.gpsOrigin, 120)) });
    const bs = buildingsFromOverpass(await r.json()).map((b) => prepareBuilding(b, st.gpsOrigin));
    st.walls = bs; drawWalls();
  } catch { /* sin red: sin plano */ }
}
function drawWalls() {
  wallsGroup.clear();
  const off = st.gpsOrigin?.me ?? { x: 0, y: 0 };
  for (const b of st.walls) {
    const pts = b.local.map((p) => ({ x: p.x + off.x, y: p.y + off.y }));
    const inside = pointInPoly(st.me, pts);
    const h = b.heightM; const seg = [];
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], c = pts[i + 1]; seg.push(W3(a, 0), W3(c, 0), W3(a, h), W3(c, h), W3(a, 0), W3(a, h)); }
    const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(seg), new THREE.LineBasicMaterial({ color: inside ? 0x39ff8f : 0x1f8a52, transparent: true, opacity: inside ? 0.9 : 0.45 }));
    wallsGroup.add(lines);
    for (let i = 0; i < pts.length - 1; i++) { // paños de pared translúcidos: «dónde está la pared»
      const a = pts[i], c = pts[i + 1], L = Math.hypot(c.x - a.x, c.y - a.y); if (L < 0.5) continue;
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(L, h), new THREE.MeshBasicMaterial({ color: 0x39ff8f, transparent: true, opacity: inside ? 0.06 : 0.03, side: THREE.DoubleSide, depthWrite: false }));
      pl.position.copy(W3({ x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }, h / 2)); pl.rotation.y = Math.atan2(c.y - a.y, c.x - a.x); wallsGroup.add(pl);
    }
  }
  wallsGroup.visible = st.showWalls;
}

// ── Barrido de radio real ───────────────────────────────────────────────────
const prevRadio = window.sendaRadio;
window.sendaRadio = (scan) => { prevRadio?.(scan); ingest(scan); };
function ingest(scan) {
  const now = Date.now(); st.lastScan = now; st.scanN++; st.wifiFresh = scan.wifiFresh;
  const here = { ...st.me };
  const add = (kind, d) => {
    if (!d.id) return;
    let v = st.devs.get(d.id);
    if (!v) { v = { id: d.id, kind, first: now, readings: [], info: d, cls: null, loc: null, motion: null, restSdDb: null, obj: null }; st.devs.set(d.id, v); }
    v.info = d; v.last = now;
    v.cls = classifyDevice(kind === 'wifi' ? { kind, band: d.g, open: d.o, hotspot: d.h } : { kind, company: d.co, appleType: d.at, services: d.sv, senda: d.s, connectable: d.cn });
    // Wi-Fi: Android limita los barridos; una lectura vieja no corresponde a este sitio → no se usa para situar.
    if (kind === 'wifi' && scan.wifiFresh === false) return;
    v.readings.push({ t: now, x: here.x, y: here.y, rssi: d.r }); if (v.readings.length > 600) v.readings.shift();
    // Wi-Fi RTT (802.11mc): distancia MEDIDA por tiempo de vuelo (σ que da el propio chip, mínimo 0,1 m).
    if (kind === 'wifi' && d.ftMm != null && d.fOk > 0) { (v.ranges ??= []).push({ t: now, x: here.x, y: here.y, dM: d.ftMm / 1000, sdM: Math.max(0.1, (d.fsMm ?? 0) / 1000), ok: d.fOk, n: d.fN }); if (v.ranges.length > 400) v.ranges.shift(); }
  };
  for (const w of scan.wifi ?? []) add('wifi', w);
  for (const b of scan.ble ?? []) add('ble', b);
  analyse();
}
// Texto de la región de incertidumbre: «abierta» si toca el borde de la búsqueda (es mayor de lo que se ve).
const regionTxt = (L) => (L.ellipse.clipped ? `≥ ${L.ellipse.a} m (región abierta)` : `±${L.ellipse.a} m`);
const isSituado = (L) => L?.state === 'LOCALIZADO' && !L.ellipse?.clipped;
function observerMoved(sinceMs) { const p = st.path.filter((q) => q.t >= sinceMs); if (p.length < 2) return 0; return Math.hypot(p.at(-1).x - p[0].x, p.at(-1).y - p[0].y); }
function analyse() {
  const located = [];
  for (const v of st.devs.values()) {
    v.loc = !st.stepM ? { state: 'SIN_PASO_CALIBRADO', places: 0 }
      : v.ranges?.length ? (() => { const r = locateByRanges(v.ranges, { minPlaces: 3, minSpreadM: 2, stepM: 0.25, searchM: OPT.searchM }); return r.state === 'LOCALIZADO' ? r : locateJoint(v.readings, OPT); })()
      : locateJoint(v.readings, OPT);
    if (v.loc.state === 'LOCALIZADO') located.push(v.loc); // learnEnvironment descarta las regiones abiertas
    const win = v.readings.filter((r) => r.t >= Date.now() - 12_000), moved = observerMoved(Date.now() - 12_000);
    v.motion = motionState(win, { observerMovedM: moved, stillMaxM: 0.5, restSdDb: v.restSdDb });
    if (v.motion.state === 'QUIETO' && v.restSdDb == null && v.motion.n >= 8) v.restSdDb = v.motion.sdDb; // reposo MEDIDO de este emisor
  }
  st.env = learnEnvironment(located);
  if (!$('#settings').hidden) paintCal();
  syncObjects(); paintStatus(); coach();
  if (st.selected) openInfo(st.selected, true);
}

// ── Objetos 3D de cada emisor ───────────────────────────────────────────────
function syncObjects() {
  for (const v of st.devs.values()) {
    const col = COLOR[v.cls?.type] ?? COLOR.DESCONOCIDO;
    if (!v.obj) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 14), new THREE.MeshBasicMaterial({ color: col })));
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.32, 20, 14), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, depthWrite: false })); g.add(halo);
      const beam = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -1, 0)]), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.6 })); g.add(beam);
      const ell = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 64), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })); ell.rotation.x = -Math.PI / 2; g.add(ell);
      const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false })); fill.rotation.x = -Math.PI / 2; g.add(fill);
      v.obj = { g, halo, ell, fill }; devGroup.add(g);
    }
    const L = v.loc; const show = L?.state === 'LOCALIZADO' || L?.state === 'FUERA_DE_ALCANCE';
    v.obj.g.visible = show;
    if (show) {
      // Altura NO medida: se dibuja a 1 m y se dice en la ficha. La elipse en el suelo es la región del 95 %.
      v.obj.g.position.copy(W3(L, 1));
      for (const m of [v.obj.ell, v.obj.fill]) { m.scale.set(L.ellipse.a, L.ellipse.b, 1); m.position.y = -0.98; m.rotation.z = (L.ellipse.angleDeg * Math.PI) / 180; }
      v.obj.fill.material.opacity = L.ellipse.a > 8 ? 0.025 : 0.07; // región grande = poca certeza: se dibuja tenue
      const moving = v.motion?.state === 'SE_MUEVE'; v.obj.halo.scale.setScalar(moving ? 1.6 : 1);
    }
  }
}

// ── Etiquetas en pantalla (texto nítido, proyectado desde 3D) ────────────────
const tags = $('#tags'); const tagEls = new Map();
function paintTags() {
  const w = innerWidth, h = innerHeight; const seen = new Set();
  for (const v of st.devs.values()) {
    const L = v.loc; if (!(L?.state === 'LOCALIZADO' || L?.state === 'FUERA_DE_ALCANCE')) continue;
    const p = W3(L, 1.15).project(cam); const behind = p.z > 1;
    let el = tagEls.get(v.id);
    if (!el) { el = document.createElement('button'); el.className = 'tag'; el.addEventListener('click', () => openInfo(v.id)); tags.appendChild(el); tagEls.set(v.id, el); }
    seen.add(v.id);
    const { distM } = bearingTo(st.me, L);
    const mv = v.motion?.state === 'SE_MUEVE' ? (v.motion.why === 'se acerca' ? ' ▲' : v.motion.why === 'se aleja' ? ' ▼' : ' ~') : '';
    el.className = `tag k-${v.cls?.type ?? 'DESCONOCIDO'}`;
    el.innerHTML = `<span class="box"><b>${esc(KIND_ES[v.cls?.type] ?? '?')}</b>${mv}${L.basis === 'DISTANCIA_MEDIDA' ? ' · RTT' : ''}<small>${L.state === 'FUERA_DE_ALCANCE' ? 'lejos · fuera del área' : `${distM.toFixed(1)} m · ${regionTxt(L)}`} · ${v.readings.at(-1)?.rssi ?? '–'} dBm</small></span><i></i>`;
    el.setAttribute('aria-label', `${KIND_ES[v.cls?.type] ?? 'Emisor'} a ${distM.toFixed(1)} metros`);
    if (behind || Math.abs(p.x) > 1.2 || Math.abs(p.y) > 1.2) { el.style.display = 'none'; continue; }
    el.style.display = ''; el.style.left = `${(p.x + 1) / 2 * w}px`; el.style.top = `${(1 - p.y) / 2 * h}px`;
  }
  for (const [id, el] of tagEls) if (!seen.has(id)) { el.remove(); tagEls.delete(id); }
}

// ── Cinta de rumbo y radar cenital ───────────────────────────────────────────
const tape = $('#tapeC').getContext('2d');
function paintTape() {
  const W = 1120, H = 60; tape.clearRect(0, 0, W, H); tape.strokeStyle = '#39ff8f'; tape.fillStyle = '#39ff8f'; tape.font = '600 22px "IBM Plex Mono",monospace'; tape.textAlign = 'center';
  const pxPerDeg = W / 120;
  for (let d = -60; d <= 60; d++) {
    const deg = Math.round(st.heading) + d, x = W / 2 + (deg - st.heading) * pxPerDeg, n = ((deg % 360) + 360) % 360;
    if (n % 5) continue; tape.globalAlpha = 1 - Math.abs(d) / 70; tape.beginPath(); tape.moveTo(x, n % 15 ? 40 : 30); tape.lineTo(x, 58); tape.lineWidth = 2; tape.stroke();
    if (!(n % 15)) tape.fillText({ 0: 'N', 90: 'E', 180: 'S', 270: 'O' }[n] ?? String(n), x, 24);
  }
  tape.globalAlpha = 1; $('#hdg').textContent = `${String(Math.round(st.heading)).padStart(3, '0')}° · incl. ${Math.round(st.pitch)}°`;
}
const rc = $('#radar').getContext('2d');
function paintRadar() {
  const S = 360, R = 170, maxM = 20; rc.clearRect(0, 0, S, S); rc.save(); rc.translate(S / 2, S / 2);
  rc.strokeStyle = 'rgba(57,255,143,.35)'; rc.lineWidth = 1.5; rc.fillStyle = 'rgba(57,255,143,.7)'; rc.font = '600 15px "IBM Plex Mono",monospace';
  for (const m of [5, 10, 20]) { rc.beginPath(); rc.arc(0, 0, R * m / maxM, 0, 7); rc.stroke(); rc.fillText(`${m}`, 4, -R * m / maxM + 16); }
  rc.rotate((-st.heading * Math.PI) / 180); // la dirección a la que miras queda arriba
  const toR = (p) => [(p.x - st.me.x) * R / maxM, -(p.y - st.me.y) * R / maxM];
  if (st.showWalls) { rc.strokeStyle = 'rgba(57,255,143,.55)'; const off = st.gpsOrigin?.me ?? { x: 0, y: 0 }; for (const b of st.walls) { rc.beginPath(); b.local.forEach((p, i) => { const [x, y] = toR({ x: p.x + off.x, y: p.y + off.y }); i ? rc.lineTo(x, y) : rc.moveTo(x, y); }); rc.stroke(); } }
  rc.strokeStyle = 'rgba(145,215,232,.8)'; rc.beginPath(); st.path.slice(-300).forEach((p, i) => { const [x, y] = toR(p); i ? rc.lineTo(x, y) : rc.moveTo(x, y); }); rc.stroke();
  for (const v of st.devs.values()) {
    const L = v.loc; if (!(L?.state === 'LOCALIZADO' || L?.state === 'FUERA_DE_ALCANCE')) continue;
    const [x, y] = toR(L); const col = '#' + (COLOR[v.cls?.type] ?? COLOR.DESCONOCIDO).toString(16).padStart(6, '0');
    rc.save(); rc.translate(x, y); rc.rotate((-L.ellipse.angleDeg * Math.PI) / 180); rc.strokeStyle = col; rc.globalAlpha = 0.6; rc.beginPath(); rc.ellipse(0, 0, L.ellipse.a * R / maxM, L.ellipse.b * R / maxM, 0, 0, 7); rc.stroke(); rc.restore();
    rc.fillStyle = col; rc.beginPath(); rc.arc(x, y, 6, 0, 7); rc.fill();
  }
  rc.restore(); rc.fillStyle = '#e9fff3'; rc.beginPath(); rc.moveTo(S / 2, S / 2 - 12); rc.lineTo(S / 2 + 8, S / 2 + 8); rc.lineTo(S / 2 - 8, S / 2 + 8); rc.fill();
}

// ── Estado, guía A → B → C y ficha de cada emisor ───────────────────────────
function paintStatus() {
  const all = [...st.devs.values()], loc = all.filter((v) => isSituado(v.loc)).length;
  $('#stDev').textContent = `${all.length} emisores`; $('#stLoc').textContent = `${loc} situados`;
  $('#stPos').textContent = st.stepM ? `tú: ${st.me.x.toFixed(1)}, ${st.me.y.toFixed(1)} m · ${st.steps} pasos` : `paso sin calibrar · ${st.steps} pasos`;
  $('#stSrc').textContent = HAS_RADIO ? `barrido ${st.scanN} · Wi-Fi ${st.wifiFresh === false ? 'limitado por Android' : 'fresco'}` : 'sin radio';
}
let coachExtra = ''; // aviso secundario (p. ej. sin cámara): se añade, no tapa la guía principal
function coach() {
  const c = $('#coach'), say = (t) => { c.textContent = coachExtra ? `${t} ${coachExtra}` : t; };
  if (!HAS_RADIO) { say(st.stepM ? 'Paso calibrado. Para situar aparatos, abre esta pantalla en la app SENDA de Android.' : 'Puedes empezar ya: botón Calibración → 1 · Tu paso.'); return; }
  if (!st.stepM) { say('Paso 1 de 3: calibra tu paso (botón Calibración) para que tus desplazamientos tengan metros reales.'); return; }
  const devs = [...st.devs.values()], byRssi = (a, b) => (b.readings.at(-1)?.rssi ?? -200) - (a.readings.at(-1)?.rssi ?? -200);
  const best = devs.filter((v) => v.loc?.state === 'MIDIENDO').sort(byRssi)[0];
  const open = devs.filter((v) => v.loc?.state === 'LOCALIZADO' && v.loc.ellipse?.clipped).sort(byRssi)[0];
  if (!best && open) { say(`«${KIND_ES[open.cls.type]}» tiene una posición aproximada, pero su región aún es abierta: mide desde 2–3 sitios más, separados unos metros («Medir aquí»).`); return; }
  if (!best) { say(st.devs.size ? 'Todo lo medido está situado. Camina para descubrir más.' : 'Escaneando… (la primera lectura tarda unos segundos)'); return; }
  const L = best.loc, rd = best.readings, w = rd.length >= 2 ? warmer(rd.at(-2).rssi, rd.at(-1).rssi, best.restSdDb) : null;
  const hot = w?.trend === 'MAS_CERCA' ? ` · más cerca (+${w.deltaDb} dB)` : w?.trend === 'MAS_LEJOS' ? ` · más lejos (${w.deltaDb} dB)` : w?.trend === 'SIN_RUIDO_MEDIDO' ? ` · ${w.deltaDb > 0 ? '+' : ''}${w.deltaDb} dB (quédate quieto unos segundos para saber si es ruido)` : '';
  const placesLeft = Math.max(0, L.needPlaces - L.places);
  say(L.spreadM < L.needSpreadM
    ? `Para situar «${KIND_ES[best.cls.type]}»: camina ${Math.max(1, Math.ceil(L.needSpreadM - L.spreadM))} m más, mejor en forma de L${hot}.`
    : `Para situar «${KIND_ES[best.cls.type]}»: para en ${placesLeft || 1} sitio(s) más, quieto 3 s en cada uno («Medir aquí»)${hot}.`);
}
function spark(cv, rd) {
  const x = cv.getContext('2d'), W = cv.width = cv.clientWidth * 2, H = cv.height = 128; x.clearRect(0, 0, W, H);
  const s = rd.slice(-120); if (s.length < 2) return; const lo = Math.min(...s.map((r) => r.rssi)) - 2, hi = Math.max(...s.map((r) => r.rssi)) + 2;
  x.strokeStyle = '#39ff8f'; x.lineWidth = 3; x.beginPath(); s.forEach((r, i) => { const px = i / (s.length - 1) * W, py = H - (r.rssi - lo) / (hi - lo) * H; i ? x.lineTo(px, py) : x.moveTo(px, py); }); x.stroke();
}
function openInfo(id, refresh = false) {
  const v = st.devs.get(id); if (!v) return; st.selected = id; const box = $('#info'); if (refresh && box.hidden) return;
  const L = v.loc, d = v.info, last = v.readings.at(-1);
  const pos = L?.state === 'LOCALIZADO' || L?.state === 'FUERA_DE_ALCANCE'
    ? (L.state === 'FUERA_DE_ALCANCE' ? `más allá del área de búsqueda (${OPT.searchM} m): solo la dirección aproximada es útil` : `${bearingTo(st.me, L).distM.toFixed(1)} m · región 95 %: ${L.ellipse.clipped ? 'abierta, al menos ' : ''}${L.ellipse.a} × ${L.ellipse.b} m (${L.places} sitios medidos)${L.ellipse.clipped ? ' · mide desde más sitios para cerrarla' : ''}`)
    : L?.state === 'MIDIENDO' ? `midiendo: ${L.places}/${L.needPlaces} sitios, ${L.spreadM}/${L.needSpreadM} m recorridos` : L?.state === 'SIN_PASO_CALIBRADO' ? 'calibra tu paso para situarlo' : (L?.state ?? '–');
  const model = L?.model ? `P1m ${L.model.p1m} dBm · n ${L.model.n} · σ ${L.model.sigmaDb} dB · R² ${L.model.r2}` : 'aún no estimado';
  const kv = [
    ['Tipo', `${KIND_ES[v.cls.type]}${v.cls.maker ? ' · ' + v.cls.maker : ''} (confianza ${v.cls.confidence.toLowerCase()})`],
    ['Radio', v.kind === 'wifi' ? `Wi-Fi ${d.g} GHz · ${d.o ? 'abierta' : 'con contraseña'}${d.std ? ' · estándar ' + d.std : ''}` : `Bluetooth LE${d.cn ? ' · admite conexión' : ''}${d.sv?.length ? ' · servicios ' + d.sv.join(', ') : ''}`],
    ['Señal', last ? `${last.rssi} dBm ahora · mejor ${Math.max(...v.readings.map((r) => r.rssi))} dBm` : '–'],
    ['Posición', pos],
    ['Distancia medida', (() => { const r = v.ranges?.at(-1); return r ? `${r.dM.toFixed(2)} m ± ${r.sdM.toFixed(2)} m · Wi-Fi RTT (tiempo de vuelo), ${r.ok}/${r.n} ráfagas` : (d.ftm ? 'el router admite RTT: esperando medida' : 'sin medida de tiempo de vuelo (el aparato no la admite)'); })()],
    ['Método', L?.basis === 'DISTANCIA_MEDIDA' ? 'posición con distancias medidas (RTT)' : 'posición con intensidad + modelo estimado de tus medidas'],
    ['Modelo medido', model],
    ['Distancia (modelo medido)', (() => { const c = st.oneMeter[v.id]; if (!c || !st.env || !last) return c ? 'falta aprender el entorno (sitúa al menos un emisor)' : 'calibra este aparato a 1 m'; const r = rssiToRange(last.rssi, { p1m: c.p1m, n: st.env.n, sigmaDb: st.env.sigmaDb }); return `${r.d.toFixed(1)} m (${r.lo.toFixed(1)}–${r.hi.toFixed(1)} m, ±1σ)`; })()],
    ['Movimiento', `${v.motion?.state === 'SE_MUEVE' ? 'se mueve' : v.motion?.state === 'QUIETO' ? 'quieto' : 'sin decidir'} · ${v.motion?.why ?? ''}${v.motion?.tStat != null ? ` (t = ${v.motion.tStat})` : ''}`],
    ['Altura', 'no medida (se dibuja a 1 m)'],
    ...(st.lab ? [['Identificadores (laboratorio)', v.kind === 'wifi' ? `SSID «${d.ssid ?? '?'}» · BSSID ${d.bssid ?? '?'} · ${d.mhz ?? '?'} MHz · ${d.caps ?? ''}` : `MAC ${d.mac ?? '?'} (en Bluetooth suele ser aleatoria y cambia)`]] : []),
    ...(v.echo ? [['Eco GATT', v.echo.ok ? `respondió en ${v.echo.connectMs} ms · RSSI de conexión ${v.echo.rssi ?? '–'} dBm${v.echo.manufacturer ? ' · ' + v.echo.manufacturer : ''}${v.echo.model ? ' ' + v.echo.model : ''} · ${v.echo.services?.length ?? 0} servicios` : `sin conexión: ${v.echo.err}`]] : []),
    ['Visto', `${v.readings.length} lecturas · desde ${new Date(v.first).toLocaleTimeString('es-ES')} · id de sesión ${esc(v.id)}`],
  ];
  box.innerHTML = `<h3><span><span class="sq" style="background:#${(COLOR[v.cls.type] ?? COLOR.DESCONOCIDO).toString(16).padStart(6, '0')}"></span>${esc(KIND_ES[v.cls.type])}</span><button id="infoClose">Cerrar</button></h3>
    <p class="sub">${v.cls.why.map(esc).join(' · ')}</p>
    <dl class="kv">${kv.map(([k, val]) => `<dt>${k}</dt><dd>${esc(val)}</dd>`).join('')}</dl>
    <canvas id="spark" aria-label="Historia de la señal"></canvas>
    <button id="cal1m">Calibrar a 1 m (pon el móvil a un metro y pulsa)</button>
    ${st.lab && v.kind === 'ble' && HAS_RADIO && typeof N.gattEcho === 'function' ? '<button id="echoBtn">Eco GATT: conectar sin emparejar, medir y desconectar</button>' : ''}
    <p class="note">No se muestra ni se guarda la dirección MAC ni el nombre de la red: el identificador cambia en cada sesión.</p>`;
  box.hidden = false; spark($('#spark'), v.readings);
  $('#infoClose').onclick = () => { box.hidden = true; st.selected = null; };
  $('#cal1m').onclick = () => calibrateOneMeter(v);
  const eb = $('#echoBtn'); if (eb) eb.onclick = () => { eb.textContent = 'Eco enviado… (hasta 8 s)'; eb.disabled = true; N.gattEcho(v.id); };
}
function calibrateOneMeter(v) {
  const t0 = Date.now(); $('#cal1m').textContent = 'Midiendo 6 s… no muevas el móvil';
  setTimeout(() => {
    const rs = v.readings.filter((r) => r.t >= t0).map((r) => r.rssi);
    if (rs.length < 2) { $('#cal1m').textContent = 'Pocas lecturas: repite (el Bluetooth da más que el Wi-Fi)'; return; }
    const m = rs.reduce((a, b) => a + b, 0) / rs.length;
    st.oneMeter[v.id] = { p1m: +m.toFixed(1), n: rs.length, at: Date.now(), basis: 'MEDIDO_A_1_M' }; LS.set('senda.scan.p1m', st.oneMeter);
    $('#cal1m').textContent = `Medido: ${m.toFixed(1)} dBm a 1 m (${rs.length} lecturas)`;
  }, 6000);
}

// ── Calibración: paso y campo de visión ─────────────────────────────────────
const CAPS = (() => { try { return JSON.parse(N?.radioCaps?.() ?? 'null'); } catch { return null; } })();
// Qué permite cada capacidad y qué pasa si el móvil no la tiene (lenguaje llano).
const CAP_INFO = [
  ['wifiRtt', 'Wi-Fi RTT (tiempo de vuelo)', 'mide la distancia a los routers compatibles (802.11mc) en vez de deducirla de la intensidad', 'se sitúa solo con la intensidad: hay que medir desde más sitios y la región sale mayor'],
  ['uwb', 'UWB (banda ultraancha)', 'mide distancias muy cortas con otros aparatos UWB', 'el escáner no la usa todavía: no cambia nada'],
  ['leCodedPhy', 'Bluetooth de largo alcance (Coded)', 'oye balizas Bluetooth desde más lejos', 'el alcance del Bluetooth es el normal'],
  ['wifiAware', 'Wi-Fi Aware', 'enlace directo entre móviles sin router', 'los móviles se encuentran por Bluetooth'],
];
function capsHtml() {
  if (!CAPS) return '<p class="note">Qué puede medir este móvil (Wi-Fi RTT, UWB, Bluetooth Coded, Wi-Fi Aware) solo lo sabe la app SENDA de Android: este navegador no tiene acceso a la radio.</p>';
  return `<ul class="caps">${CAP_INFO.map(([k, name, yes, no]) => `<li><span class="sq" style="background:${CAPS[k] ? 'var(--g)' : '#5b6b74'}"></span><b>${name}: ${CAPS[k] ? 'sí' : 'no'}</b><span>${CAPS[k] ? yes : 'Sin ella: ' + no}</span></li>`).join('')}</ul><p class="note">Android API ${esc(CAPS.sdk ?? '–')} · ${esc(CAPS.model ?? '')} (lo informa el sistema).</p>`;
}
// Guía de calibración: 3 pasos con estado, resultado, incertidumbre y origen (medido / estimado).
function calSteps() {
  const sm = st.stepM, env = st.env;
  return [
    { done: !!sm, title: 'Tu paso', res: sm ? `${sm.stepM.toFixed(2)} m por paso${sm.sdM != null ? ` ± ${sm.sdM.toFixed(2)} m` : ''}` : null,
      origin: sm ? (sm.basis === 'MEDIDO_GPS' ? `medido con GPS (${sm.steps} pasos, ${sm.distanceM} m)${sm.relErr > 0.1 ? ' · margen grande: camina más metros o mide con cinta' : ''}` : `medido a mano (${sm.steps} pasos, ${sm.distanceM} m; incertidumbre no medida)`) : null },
    { done: !!st.fovDeg, title: 'Campo de visión de la cámara', res: st.fovDeg ? `${Math.round(st.fovDeg)}°` : null, origin: st.fovDeg ? 'medido con la brújula al girar' : null },
    { done: !!env, title: 'Entorno de radio', res: env ? `n ${env.n} · σ ${env.sigmaDb} dB` : null,
      origin: env ? `estimado de ${env.emitters} emisor(es) situado(s) en esta sesión` : null, auto: true },
  ];
}
function paintCal() {
  const steps = calSteps(), done = steps.filter((x) => x.done).length;
  $('#calProg').innerHTML = `<div class="prog-h"><b>${done} de 3 hechos</b><span>${done === 3 ? 'Calibración completa' : `Siguiente: ${steps.find((x) => !x.done).title.toLowerCase()}`}</span></div><div class="prog"><i style="width:${(done / 3) * 100}%"></i></div>`;
  steps.forEach((x, k) => {
    const el = $(`#calSt${k + 1}`); if (!el) return;
    el.innerHTML = x.done ? `<span class="sq" style="background:var(--g)"></span><b>Hecho:</b> ${esc(x.res)} <span class="org">· ${esc(x.origin)}</span>`
      : `<span class="sq" style="background:#5b6b74"></span><b>Pendiente</b>${x.auto ? (HAS_RADIO ? ' · se completa solo al situar el primer emisor' : ' · necesita la app Android (radio)') : ''}`;
  });
  $('#calCaps').innerHTML = capsHtml();
}
$('#calStep').addEventListener('click', () => {
  const b = $('#calStep');
  if (!st.stepCal) { st.stepCal = { steps: 0, gps0: st.gps && st.gps.acc <= 8 ? { ...st.gps } : null }; b.textContent = 'Midiendo… pulsa al terminar'; return; }
  const c = st.stepCal; st.stepCal = null; let dist = null, distSd = null;
  // GPS: la incertidumbre de la distancia combina la de los dos extremos (precisión que da el propio móvil, ≈ 1σ).
  if (c.gps0 && st.gps && st.gps.acc <= 8) { const k = Math.cos(c.gps0.lat * Math.PI / 180); dist = Math.hypot((st.gps.lon - c.gps0.lon) * 111320 * k, (st.gps.lat - c.gps0.lat) * 111320); distSd = Math.hypot(c.gps0.acc, st.gps.acc); if (dist < 15) { dist = null; distSd = null; } }
  if (dist == null) { const v = prompt(`Has dado ${c.steps} pasos. ¿Cuántos metros has recorrido? (medidos con cinta o baldosas)`); dist = v ? +String(v).replace(',', '.') : null; }
  const r = calibrateStep({ distanceM: dist, steps: c.steps, distanceSdM: distSd });
  b.textContent = r ? `Paso calibrado: ${r.stepM.toFixed(2)} m${r.sdM != null ? ` ± ${r.sdM.toFixed(2)} m` : ''} · pulsa para repetir` : 'No se pudo: hacen falta ≥ 5 pasos y una distancia medida. Pulsa para repetir';
  if (r) { st.stepM = r; LS.set('senda.scan.stepM', r); }
  paintCal(); paintStatus(); coach();
});
$('#calFov').addEventListener('click', () => {
  const b = $('#calFov');
  if (!st.hasOrientation) { b.textContent = 'Este dispositivo no da brújula: aquí no se puede medir (la vista 3D se muestra sin superponer)'; return; }
  if (!st.fovCal) { st.fovCal = { h0: st.heading }; b.textContent = 'Ahora gira hasta el borde DERECHO y pulsa'; return; }
  const d = ((st.fovCal.h0 - st.heading + 540) % 360) - 180; st.fovCal = null; // girar a la izquierda mueve el objeto hacia la derecha
  const fov = Math.abs(d);
  if (fov < 20 || fov > 120) { b.textContent = `Giro medido ${fov.toFixed(0)}°: no es plausible para una cámara (20–120°). Pulsa para repetir`; return; }
  st.fovDeg = fov; LS.set('senda.scan.fovDeg', fov); resize(); b.textContent = `Campo de visión medido: ${fov.toFixed(0)}°`; paintCal(); syncCam();
});
const labLabel = () => { $('#calLab').textContent = `Modo laboratorio: ${st.lab ? 'ENCENDIDO' : 'apagado'}`; };
$('#calLab').addEventListener('click', () => { st.lab = !st.lab; LS.set('senda.scan.lab', st.lab); try { N?.radioLab?.(st.lab); } catch { /* */ } labLabel(); });
labLabel(); try { if (st.lab) N?.radioLab?.(true); } catch { /* */ }
// Respuesta del eco GATT (Android): se guarda en el aparato y se refresca su ficha.
window.sendaEcho = (o) => { const v = st.devs.get(o?.id); if (!v) return; v.echo = o; if (o.ok && Number.isFinite(o.rssi)) v.readings.push({ t: Date.now(), x: st.me.x, y: st.me.y, rssi: o.rssi }); if (st.selected === o.id) openInfo(o.id, true); };
$('#calReset').addEventListener('click', () => { for (const k of ['senda.scan.stepM', 'senda.scan.fovDeg', 'senda.scan.p1m']) localStorage.removeItem(k); st.stepM = null; st.fovDeg = null; st.oneMeter = {}; resize(); paintCal(); syncCam(); coach(); });

// ── Cámara (solo se superpone con campo de visión medido) y botones ───────────
let camStream = null;
async function syncCam() {
  const want = st.showCam;
  $('#cam').classList.toggle('off', !want || !camStream);
  if (want && !camStream) {
    try { camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }); $('#cam').srcObject = camStream; $('#cam').classList.remove('off'); }
    catch { coachExtra = '(Sin cámara: se ve solo la escena 3D.)'; coach(); }
  }
  if (!want && camStream) { camStream.getTracks().forEach((t) => t.stop()); camStream = null; }
  grid.material.opacity = st.fovDeg && camStream ? 0.22 : 0.35;
}
const tog = (id, key, fn) => $(id).addEventListener('click', () => { st[key] = !st[key]; $(id).classList.toggle('on', st[key]); $(id).setAttribute('aria-pressed', String(st[key])); fn?.(); });
tog('#bCam', 'showCam', syncCam);
tog('#bScan', 'scanning');
tog('#bWalls', 'showWalls', () => { wallsGroup.visible = st.showWalls; });
$('#bHere').addEventListener('click', () => { // estación de medida: quieto 3 s → varias lecturas en el mismo sitio
  const b = $('#bHere'); b.textContent = 'Quieto 3 s…'; b.disabled = true;
  let k = 0; const t = setInterval(() => { if (HAS_RADIO) N.radioScan(); if (++k >= 3) { clearInterval(t); b.textContent = 'Medir aquí'; b.disabled = false; } }, 1000);
});
$('#bSet').addEventListener('click', () => { $('#settings').hidden = false; paintCal(); });
$('#setClose').addEventListener('click', () => { $('#settings').hidden = true; });
document.addEventListener('visibilitychange', () => { if (document.hidden && camStream) { camStream.getTracks().forEach((t) => t.stop()); camStream = null; } else if (!document.hidden) syncCam(); });

// ── Bucle ───────────────────────────────────────────────────────────────────
$('#sim').hidden = HAS_RADIO;
// Gancho de pruebas automáticas (solo con ?debug=1): estado y paso del observador para la e2e.
if (new URLSearchParams(location.search).has('debug')) window.__escaner = { st, moveTo: (p) => { st.me = { x: p.x, y: p.y }; st.path.push({ ...st.me, t: Date.now() }); updateTrail(); }, look: (h, pt = 0) => { st.heading = h; st.pitch = pt; cam.quaternion.setFromEuler(new THREE.Euler((pt * Math.PI) / 180, (-h * Math.PI) / 180, 0, 'YXZ')); } };
function loop() {
  if (HAS_RADIO && st.scanning && Date.now() - st.lastScan > 3500) { st.lastScan = Date.now(); try { N.radioScan(); } catch { /* */ } }
  cam.position.set(st.me.x, 1.4, -st.me.y);
  renderer.render(scene, cam); paintTags(); paintTape(); paintRadar();
  requestAnimationFrame(loop);
}
syncCam(); paintStatus(); coach(); updateTrail(); requestAnimationFrame(loop);
