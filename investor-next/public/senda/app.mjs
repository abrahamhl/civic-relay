/**
 * SENDA Campo — aplicación offline-first.
 * Toda la lógica crítica (cifrado, sobres, almacenamiento-transporte, módem acústico)
 * es el núcleo probado de packages/senda copiado sin cambios en ./core.
 */
import { b64, unb64 } from './core/b64.mjs';
import { generateIdentity, exportIdentity, importIdentity, sealMessage, openMessage, packEnvelope, unpackEnvelope, packContact, unpackContact } from './core/envelope.mjs';
import { packRich, unpackRich, isRich, MAX_TEXT_CHARS, MAX_IMAGE_BYTES } from './core/message-media.mjs';
import { createBundleStore, exportBundleFile, importBundleFile, serializeBundlePacket } from './core/bundle.mjs';
import { createEchoController } from './core/echo-gateway.mjs';
import { parseUsgs, SOURCES } from './core/feeds.mjs';
import { zoneFromQuake, relayActivation, createConsentProfile } from './core/zones.mjs';
import { detectCrash, crashResponsePolicy, buildIncidentReport, fuseIncidentReports, emergencyBrief, G } from './core/rail-incident.mjs';
import * as kv from './db.mjs';
import { safetyNumber } from './core/safety-number.mjs';
import { createEfsSession, acceptBundleMessage, sealToContact, BUNDLE_PREFIX } from './core/efs-session.mjs';
import { emit, listen, decodeSamples } from './audio.mjs';
import { initCoordination } from './coord.mjs';
import { initMultimodalNexus } from './nexus-ui.mjs';

const $ = (s) => document.querySelector(s);
const now = () => Date.now();
const S = { me: null, name: '', contacts: [], inbox: [], sent: [], chat: null, store: null, consent: null, zones: [], pos: null, listening: null, echoAuto: true, gatewayMode: false };
let manualBleRes = null;
window.SENDA_TEST = { lastEmission: null, state: S };

/* ---------------- utilidades de interfaz ---------------- */
function toast(t, ms = 2600) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), ms); }
function ask(text, value = '') { const d = $('#dlg'); $('#dlg-text').textContent = text; $('#dlg-input').value = value; d.showModal(); return new Promise((r) => d.addEventListener('close', () => r(d.returnValue === 'ok' ? $('#dlg-input').value.trim() : null), { once: true })); }
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nameOf = (fp) => S.contacts.find((c) => c.fingerprint === fp)?.name ?? (fp === S.me?.publicIdentity.fingerprint ? 'tú' : `${fp.slice(0, 6)}…`);
function show(tab) {
  document.querySelectorAll('.view').forEach((v) => (v.hidden = v.id !== tab));
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  render();
}

/* ---------------- persistencia ---------------- */
async function persist() {
  if (S.efs) await kv.set('efs', await S.efs.serialize(now())); // anillo de épocas ya purgado: nunca se guarda una clave caducada
  await kv.set('store', S.store.snapshot());
  await kv.set('contacts', S.contacts);
  await kv.set('inbox', S.inbox);
  await kv.set('sent', S.sent);
  await kv.set('consent', S.consent);
  await kv.set('gatewayMode', S.gatewayMode);
  await kv.set('msglog', S.log ?? []);
}

async function boot() {
  const saved = await kv.get('identity');
  if (!saved) { $('#onboard').hidden = false; try { localStorage.removeItem('senda.hasIdentity'); } catch { /* */ } return; }
  $('#onboard').hidden = true; try { localStorage.setItem('senda.hasIdentity', '1'); } catch { /* */ }
  S.me = await importIdentity(saved.keys); S.name = saved.name;
  S.contacts = (await kv.get('contacts')) ?? [];
  // Secreto hacia delante por épocas (EFS): anillo de claves de época propio, restaurado y purgado.
  S.efs = await createEfsSession({ identity: S.me, now: now(), saved: (await kv.get('efs')) ?? null });
  S.inbox = (await kv.get('inbox')) ?? [];
  S.sent = (await kv.get('sent')) ?? [];
  S.log = (await kv.get('msglog')) ?? [];
  S.consent = (await kv.get('consent')) ?? null;
  S.gatewayMode = (await kv.get('gatewayMode')) === true;
  S.zones = (await kv.get('zones')) ?? [];
  S.store = createBundleStore({ owner: S.me.publicIdentity.fingerprint, ownAliases: () => S.efs?.ring.tags() ?? [] }); // etiquetas de época EFS = direcciones propias
  const snap = await kv.get('store'); if (snap) S.store.restore(snap, { now: now() });
  S.store.purgeExpired(now());
  await CO.load();
  for (const b of S.store.listBroadcasts()) await CO.handleBroadcast(b, 'almacenado');
  CO.startAutoRelay(); // si hay relés configurados, sube y baja solo cada vez que haya red
  S.net = (await kv.get('net')) ?? { servers: '', publicExtra: true };
  S.echoAuto = (await kv.get('echoAuto')) !== false;
  if ($('#echo-auto')) $('#echo-auto').checked = S.echoAuto;
  if (S.echoAuto) ECHO.start();
  // EFS: al arrancar y cada hora, purga claves caducadas y reparte el lote si cambió o un contacto no lo tiene.
  const efsTick = async () => { try { const changed = await S.efs.tick(now()); const need = S.contacts.filter((c) => changed || !c.epochBundleSentAt); if (need.length) await shareEpochBundle(need); await persist(); } catch (e) { logEv({ ev: 'EFS_ERROR', msg: String(e?.message ?? e) }); } };
  setTimeout(efsTick, 3000); setInterval(efsTick, 3_600_000);
  startNetLater(); // red SENDA: se carga después de pintar la pantalla (no retrasa el arranque en 4G)
  if (await kv.get('easyOnly')) { document.body.classList.add('easy-only'); $('#easy-only').checked = true; }
  $('#tabs').hidden = false; show('home');
}

$('#ob-go').addEventListener('click', async () => {
  const name = $('#ob-name').value.trim() || 'Sin nombre';
  const id = await generateIdentity();
  S.consent = createConsentProfile({ termsVersion: 'senda-campo-1', relayInDeclaredZones: $('#ob-relay').checked, acceptedAt: new Date().toISOString() });
  await kv.set('identity', { name, keys: await exportIdentity(id) });
  await kv.set('consent', S.consent);
  $('#onboard').hidden = true; await boot(); toast('Identidad creada. Tus claves no salen de este teléfono.');
});

/* ---------------- recepción universal ---------------- */
/** Cualquier cosa recibida (sonido, texto, archivo) entra por aquí. */
async function receiveBytes(bytes, via) {
  if (bytes[0] === 0xc1) {
    const c = await unpackContact(bytes);
    if (c.fingerprint === S.me.publicIdentity.fingerprint) return toast('Es tu propia tarjeta');
    if (!S.contacts.some((x) => x.fingerprint === c.fingerprint)) { S.contacts.push({ ...c, addedVia: via, addedAt: now() }); NOSTR.contactsChanged(); await shareEpochBundle([S.contacts[S.contacts.length - 1]]); }
    await persist(); render(); return toast(`Contacto añadido: ${c.name}`);
  }
  if (bytes[0] === 0xe2) return receiveEnvelope(unpackEnvelope(bytes), via);
  throw new Error('Formato no reconocido');
}

async function receiveEnvelope(env, via) {
  if (S.efs ? S.efs.isForMe(env) : env.header.to === S.me.publicIdentity.fingerprint) {
    if (S.inbox.some((m) => m.id === env.header.id)) { logEv({ ev: 'DUPLICADO', id: env.header.id, via }); return toast('Ya lo tenías (duplicado descartado)'); }
    const m = S.efs ? await S.efs.open(env, { now: now() }) : { ...(await openMessage({ recipient: S.me, envelope: env, now: now() })), forwardSecrecy: 'NONE' };
    if (typeof m.body === 'string' && m.body.startsWith(BUNDLE_PREFIX)) return onEpochBundle(m, env, via);
    let rich = null; if (m.body instanceof Uint8Array && isRich(m.body)) { rich = unpackRich(m.body); m.body = rich.text; }
    const sender = S.contacts.find((c) => c.signPub.x === m.from.x && c.signPub.y === m.from.y);
    let incident = null;
    if (typeof m.body === 'string' && m.body.startsWith(INCIDENT_PREFIX)) { try { incident = JSON.parse(m.body.slice(INCIDENT_PREFIX.length).split('\n')[0]); } catch { /* texto libre */ } }
    const coordText = typeof m.body === 'string' && m.body.startsWith(CO.RESPONSE_PREFIX) ? CO.onResponseMessage(m.body, m.from) : null;
    S.inbox.unshift({ id: env.header.id, fromFp: sender?.fingerprint ?? null, from: sender?.name ?? (coordText ? 'Residente (firma válida)' : 'Desconocido (firma válida)'), body: incident ? humanIncident(incident) : coordText ?? m.body, kind: env.header.kind, at: now(), via, incident, coordination: !!coordText, img: rich?.image ? await toDataUrl(rich.image) : null, createdAt: rich?.createdAt ?? null, forwardSecrecy: m.forwardSecrecy });
    logEv({ ev: 'RECIBIDO', forwardSecrecy: m.forwardSecrecy, id: env.header.id, via, bytes: packEnvelope(env).length, createdAt: rich?.createdAt ?? null, receivedAt: now(), latencyMs: rich?.createdAt ? now() - rich.createdAt : null, withImage: !!rich?.image, from: sender?.name ?? null });
    let receiptWrap = null;
    if (sender) {
      try {
        const { prewrapReceipt } = await import('./core/nostr-mailbox.mjs');
        receiptWrap = await prewrapReceipt({ identity: S.me, contact: sender, receipt: m.receipt, nowMs: now() });
      } catch { /* sin envoltorio Nostr: el recibo viaja igual por DTN/BLE/sonido */ }
    }
    await S.store.acceptReceipt({ ...m.receipt, wrap: receiptWrap, own: true }, { now: now() }); // el recibo (y su sobre ciego) viajará y borrará copias en tránsito
    NOSTR.sendReceipt(m.receipt, sender?.fingerprint); // y llega al remitente en segundos si hay Internet directo
    await persist(); render();
    ECHO.pulse('receipt-ready');
    return toast(`Mensaje de ${sender?.name ?? 'desconocido'} vía ${via}`);
  }
  const act = relayActivation({ zones: S.zones, position: S.pos ?? { lat: 0, lon: 0 }, consent: S.consent, now: now() });
  if (!S.consent?.relayInDeclaredZones) return toast('No tienes activado el transporte para otros');
  const r = S.store.put(env, { now: now(), copies: 4 });
  await persist(); render();
  if (r.stored) ECHO.pulse('transit-single');
  toast(r.stored ? `Transportando mensaje cifrado para ${env.header.to.slice(0, 6)}… (${act.mode})` : `No guardado: ${r.reason}`);
}

/* ---------------- acciones ---------------- */
// Bluetooth cercano (puente nativo de la app Android: BleMailbox). En la web no existe.
const hasBle = () => typeof window.SendaNative?.p2pSend === 'function';
// Contacto elegido en la agenda de Android (sin permiso de leer la agenda: solo el que el usuario toca).
window.sendaContact = (c) => {
  if (!c?.phone) return toast(c?.error ? 'No se pudo leer el contacto' : 'Cancelado');
  const card = 'SENDA:' + b64(packContact(S.me.publicIdentity, S.name));
  const text = `${S.name} te invita a SENDA (mensajes de emergencia que llegan sin red). Abre la app y pega este código en Contactos: ${card}`;
  location.href = `sms:${encodeURIComponent(c.phone)}?&body=${encodeURIComponent(text)}`;
};
const prevRadioHook = window.sendaRadio;
window.sendaRadio = (scan) => { prevRadioHook?.(scan); ECHO?.onRadioScan(scan); };
window.sendaP2P = (ev) => {
  if (ev.event === 'status') { const el = $('#ble-status'); if (el) el.textContent = ev.text; renderEcho(); return; }
  if (ev.event === 'peers' || ev.event === 'sent') {
    if (ev.event === 'sent' && manualBleRes) {
      const pending = manualBleRes; manualBleRes = null;
      if ((ev.ok || 0) > 0) { pending.commit(); persist().then(render); } else pending.rollback();
    }
    ECHO?.onBleEvent(ev);
    return;
  }
  if (ev.event === 'received') {
    const bytes = unb64(ev.b64);
    if (bytes[0] === 0xa5) { // paquete de avisos de carretera (hazard-share): se guarda para Conducir y Ruta
      import('./core/hazard-share.mjs').then(({ unpackReports, mergeReports }) => {
        const key = 'senda.ruta.reports'; let cur = []; try { cur = JSON.parse(localStorage.getItem(key)) ?? []; } catch { /* */ }
        const { reports: got } = unpackReports(bytes); const m = mergeReports(cur, got);
        try { localStorage.setItem(key, JSON.stringify(m.reports)); } catch { /* */ }
        toast(`Avisos de carretera recibidos: ${m.added} nuevos (sin verificar). Míralos en Conducir.`);
      }).catch((err) => toast('Paquete de avisos no válido: ' + err.message));
      return;
    }
    const run = bytes[0] === 0x7b ? receiveText(new TextDecoder().decode(bytes), 'BLUETOOTH') : receiveBytes(bytes, 'BLUETOOTH'); // «{» = paquete .senda
    run.then(() => persist()).catch((err) => toast('Recibido por Bluetooth, pero no se pudo abrir: ' + err.message));
  }
};
document.addEventListener('click', (e) => { const li = e.target.closest('[data-chat]'); if (li) { S.chat = li.dataset.chat; render(); } });
const ACTIONS = {
  async 'chat-back'() { S.chat = null; render(); },
  async 'pick-contact'() {
    if (typeof window.SendaNative?.pickContact !== 'function') return toast('Elegir contactos del móvil solo funciona en la app de Android');
    window.SendaNative.pickContact();
  },
  async 'net-save'() { await NOSTR.configure({ servers: $('#net-servers').value.trim(), publicExtra: $('#net-public').checked }); ECHO.pulse('net-save'); },
  async 'echo-now'() {
    if (!ECHO.isRunning()) ECHO.start();
    await ECHO.pulse('manual-echo');
    toast('Eco emitido en las circunferencias disponibles');
  },
  async 'echo-scan'() {
    if (typeof window.SendaNative?.p2pProbe === 'function') window.SendaNative.p2pProbe();
    if (typeof window.SendaNative?.radioScan === 'function') window.SendaNative.radioScan();
    await ECHO.pulse('perimeter-scan');
    toast(hasBle() ? 'Explorando móviles SENDA y puntos abiertos cercanos…' : 'Comprobando bus local y troncales configuradas…');
  },
  async 'opt-fountain'() { await NEXUS.emitOpticalFountain(); },
  async 'opt-flash'() { await NEXUS.emitOpticalManchesterPulse(); },
  async 'opt-scan'() { await NEXUS.scanOpticalCamera(); },
  async 'kiss-connect'() { await NEXUS.connectKissHardware(); },
  async 'kiss-send'() { await NEXUS.sendKissLoRa(); },
  async 'ble-open'() { if (!hasBle()) return toast('El Bluetooth cercano solo funciona en la app de Android'); window.SendaNative.p2pStart(); renderEcho(); },
  async 'ble-send'() {
    if (!hasBle()) return toast('El Bluetooth cercano solo funciona en la app de Android');
    const items = outgoing(), sum = S.store.summary();
    if (!items.length && !sum.receipts.length && !sum.pendingReceipts.length && !sum.broadcasts.length && !(sum.blindDrops?.length)) return toast('Nada pendiente de enviar');
    // Reserva sin quemar copias: solo se descuentan cuando BleMailbox confirma `sent.ok > 0`.
    if (manualBleRes) { manualBleRes.rollback(); manualBleRes = null; }
    const res = S.store.reserveFor({ owner: null, ids: [], receipts: [] }, { now: now(), maxBytes: 60 * 1024, firstHopEscape: true });
    const text = serializeBundlePacket(res, { from: S.store.owner, now: now() });
    const bytes = new TextEncoder().encode(text);
    if (bytes.length > 64 * 1024) { res.rollback(); return toast('Demasiado para Bluetooth de una vez: usa «Compartir paquete»'); }
    manualBleRes = res;
    if (!window.SendaNative.p2pSend(b64(bytes))) { manualBleRes.rollback(); manualBleRes = null; return toast('No se pudo iniciar el envío Bluetooth'); }
    logEv({ ev: 'ENVIADO', via: 'BLUETOOTH', ids: items.map((i) => i.id), bytes: bytes.length });
  },
  async 'card-sound'() { toast('Emitiendo tu tarjeta…', 8000); await emit(packContact(S.me.publicIdentity, S.name), { canvas: $('#scope') }); toast('Tarjeta emitida'); },
  async 'card-copy'() { await copy('SENDA:' + b64(packContact(S.me.publicIdentity, S.name))); },
  async 'card-file'() { await shareFile(`${S.name}.sendacard`, 'SENDA:' + b64(packContact(S.me.publicIdentity, S.name)), 'text/plain'); },
  async paste() {
    const t = await ask('Pega el código SENDA (empieza por «SENDA:») o el contenido de un paquete .senda');
    if (t) await receiveText(t, 'texto');
  },
  async listen() {
    if (S.listening) { S.listening.stop(); return; }
    $('#audio-status').textContent = 'Escuchando… acerca el otro teléfono y pulsa «Emitir» allí.';
    try {
      S.listening = await listen({ maxS: 90, canvas: $('#scope'), onPayload: (b) => receiveBytes(b, 'sonido').catch((e) => toast(e.message)) });
      const n = await S.listening.done; S.listening = null;
      $('#audio-status').textContent = n ? `Recibido por sonido: ${n}` : 'No se detectó ninguna transmisión.';
    } catch (e) { S.listening = null; toast('Micrófono no disponible: ' + e.message); }
  },
  async emit() {
    const items = outgoing();
    if (!items.length) return toast('Nada pendiente de enviar');
    const env = S.store.get(items[0].id);
    $('#audio-status').textContent = `Emitiendo ${packEnvelope(env).length} bytes cifrados (prioridad ${env.header.priority})…`;
    const t0 = now(); await emit(packEnvelope(env), { canvas: $('#scope') }); logEv({ ev: 'ENVIADO', via: 'SONIDO', ids: [items[0].id], bytes: packEnvelope(env).length, durationMs: now() - t0 });
    $('#audio-status').textContent = 'Emitido. Si el otro teléfono lo recibió, verás su recibo en la próxima sincronización.';
  },
  async 'bundle-share'() {
    const text = exportBundleFile(S.store, { now: now() }); logEv({ ev: 'ENVIADO', via: 'PAQUETE_COMPARTIDO', ids: outgoing().map((i) => i.id), bytes: text.length });
    await persist(); await shareFile(`senda-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.senda`, text, 'application/json');
  },
  async sms() {
    const it = outgoing()[0]; if (!it) return toast('Nada pendiente');
    const sms = 'SENDA:' + b64(packEnvelope(S.store.get(it.id))); logEv({ ev: 'ENVIADO', via: 'SMS', ids: [it.id], chars: sms.length }); await persist();
    location.href = `sms:?&body=${encodeURIComponent(sms)}`;
  },
  async 'text-copy'() { const it = outgoing()[0]; if (!it) return toast('Nada pendiente'); const t = 'SENDA:' + b64(packEnvelope(S.store.get(it.id))); logEv({ ev: 'ENVIADO', via: 'TEXTO_COPIADO', ids: [it.id], chars: t.length }); await persist(); await copy(t); },
  async 'log-export'() {
    const doc = { format: 'senda-registro-mensajes/1', exportedAt: new Date().toISOString(), device: S.name, note: 'Latencias con los relojes de cada móvil: activad la hora automática en los dos. Sin contenido de los mensajes.', events: S.log ?? [] };
    await shareFile(`senda-registro-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.json`, JSON.stringify(doc, null, 1), 'application/json');
  },
  async attach() { $('#attach-file').click(); },
  async 'attach-clear'() { S.pendingImg = null; $('#attach-preview').hidden = true; },
  async feeds() {
    if (!navigator.onLine) return toast('Sin red: se usan las últimas fuentes guardadas');
    try {
      const r = await fetch(SOURCES.USGS_ALL_HOUR.replace('all_hour', '4.5_day'));
      S.zones = parseUsgs(await r.json()).map((e) => zoneFromQuake(e));
      await kv.set('zones', S.zones); await kv.set('feedsAt', now()); render(); toast(`Fuentes actualizadas: ${S.zones.length} zonas sísmicas`);
    } catch (e) { toast('No se pudo actualizar: ' + e.message); }
  },
};

function outgoing() { return S.store.list().filter((i) => i.to !== S.me.publicIdentity.fingerprint).sort((a, b) => a.priority - b.priority || a.expiresAt - b.expiresAt); }

async function receiveText(t, via) {
  t = t.trim();
  if (t.startsWith('{')) {
    const r = await importBundleFile(S.store, t, { now: now() });
    for (const e of r.forMe) await receiveEnvelope(e, via);
    for (const b of r.newBroadcasts ?? []) await CO.handleBroadcast(b, via);
    if (r.newBlindDrops?.length) await ECHO.processUnwrappedDrops(r.newBlindDrops, `${via}+nostr`);
    if (r.pullPubs?.length) NOSTR.pullForPeers?.(r.pullPubs);
    await persist(); render();
    if (r.stored.length || r.receipts || r.newBlindDrops?.length) { CO.relayNow(); NOSTR.flush(); ECHO.pulse('bundle-import'); }
    return toast(`Paquete: ${r.forMe.length} para ti, ${r.stored.length} en tránsito${r.newBroadcasts?.length ? `, ${r.newBroadcasts.length} alerta(s)` : ''}`);
  }
  const m = t.match(/SENDA:([A-Za-z0-9_-]+)/); if (!m) return toast('No es un código SENDA');
  await receiveBytes(unb64(m[1]), via);
}

async function copy(text) { try { await navigator.clipboard.writeText(text); toast('Copiado'); } catch { await ask('Copia este código:', text); } }
async function shareFile(name, text, type) {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: 'SENDA' }); return; } catch { /* cancelado */ } }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name }); a.click(); toast('Archivo guardado');
}

async function sendMessage() {
  const to = S.contacts.find((c) => c.fingerprint === $('#to').value);
  const body = $('#body').value.trim(), img = S.pendingImg; if (!to || (!body && !img)) return toast('Elige contacto y escribe algo o adjunta una foto');
  if ([...body].length > MAX_TEXT_CHARS) return toast(`Máximo ${MAX_TEXT_CHARS} caracteres`);
  const prio = +$('#prio').value, createdAt = now();
  const rich = packRich({ text: body, createdAt, image: img ? { mime: img.mime, bytes: img.bytes } : null });
  const sealed = await sealToContact({ sender: S.me, contact: to, body: rich, priority: prio, ttlS: 7 * 86400, now: createdAt, kind: prio === 0 ? 'SOS' : 'PERSONAL' });
  const env = sealed.envelope;
  await putOwn(env, to, 8);
  S.sent.unshift({ id: env.header.id, toFp: to.fingerprint, body, kind: prio === 0 ? 'SOS' : 'PERSONAL', at: createdAt, img: img?.url ?? null, forwardSecrecy: sealed.forwardSecrecy });
  logEv({ ev: 'CIFRADO', id: env.header.id, to: to.name, createdAt, bytes: packEnvelope(env).length, textChars: [...body].length, imageBytes: img?.bytes.length ?? 0, forwardSecrecy: sealed.forwardSecrecy, exposureEndsAt: sealed.exposureEndsAt ?? null, cipher: sealed.forwardSecrecy === 'EPOCH' ? 'EFS: ECDH P-256 contra clave de ÉPOCA del receptor (se borra al cerrar su ventana) → HKDF-SHA-256 → AES-256-GCM · firma ECDSA P-256' : 'v2: ECDH P-256 contra clave ESTÁTICA (sin secreto hacia delante: aún no hay lote de épocas de este contacto) → HKDF-SHA-256 → AES-256-GCM · firma ECDSA P-256' });
  CO.relayNow(); // con red y relé configurado, sale ya hacia el otro país
  setTimeout(() => NOSTR.flush(), 0); // y por la red descentralizada, si hay Internet
  S.pendingImg = null; $('#attach-preview').hidden = true;
  await persist(); $('#body').value = ''; $('#body-count').textContent = `0/${MAX_TEXT_CHARS}`; render();
  ECHO.pulse('send-message');
  toast(NOSTR.active() && navigator.onLine !== false ? 'Cifrado y enviado por Internet (red SENDA). Si no hay red, sale solo al volver o por Bluetooth, SMS o sonido.' : 'Cifrado y en eco autónomo. Viajará por cualquier pasarela SENDA o canal cercano disponible.');
}

/* Modo fácil: un toque = estado + posición cifrados a todos los contactos. */
const QUICK = { OK: 'ESTOY BIEN', NEED_HELP: 'NECESITO AYUDA', TRAPPED: 'ESTOY ATRAPADO' };
async function quickStatus(status) {
  if (!S.contacts.length) { toast('Añade primero un contacto (pestaña Contactos).', 5000); show('contacts'); return null; }
  const where = S.pos ? `${S.pos.lat.toFixed(5)},${S.pos.lon.toFixed(5)}` : 'posición desconocida';
  const urgent = status !== 'OK';
  const body = `${QUICK[status]} · ${S.name} · ${where} · ${new Date().toLocaleString()}`;
  for (const c of S.contacts) await putOwn((await sealToContact({ sender: S.me, contact: c, body, priority: urgent ? 0 : 3, ttlS: 3 * 86400, now: now(), kind: urgent ? 'SOS' : 'HUMAN_STATUS' })).envelope, c, 16);
  S.lastQuick = { status, body, at: now() }; await persist(); render();
  ECHO.pulse('quick-status');
  toast(`«${QUICK[status]}» cifrado para ${S.contacts.length} contacto(s).${urgent ? ' Eco autónomo activo.' : ''}`, 5000);
  if (urgent) show('transfer');
  return S.lastQuick;
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-quick]'); if (b) quickStatus(b.dataset.quick).catch((err) => toast(err.message)); });
document.addEventListener('change', async (e) => {
  if (e.target.id === 'easy-only') { document.body.classList.toggle('easy-only', e.target.checked); await kv.set('easyOnly', e.target.checked); }
  if (e.target.id === 'echo-auto') {
    S.echoAuto = e.target.checked;
    await kv.set('echoAuto', S.echoAuto);
    if (S.echoAuto) ECHO.start(); else ECHO.stop();
    renderEcho();
  }
});

async function sos() {
  if (!S.contacts.length) return toast('Añade al menos un contacto primero');
  let where = 'posición no disponible';
  try { const p = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }));
    S.pos = { lat: p.coords.latitude, lon: p.coords.longitude }; where = `${p.coords.latitude.toFixed(5)},${p.coords.longitude.toFixed(5)} ±${Math.round(p.coords.accuracy)} m`; } catch { /* GPS no disponible */ }
  for (const c of S.contacts) await putOwn((await sealToContact({ sender: S.me, contact: c, body: `SOS · ${S.name} necesita ayuda · ${where} · ${new Date().toLocaleString()}`, priority: 0, ttlS: 3 * 86400, now: now(), kind: 'SOS' })).envelope, c, 16);
  await persist(); render(); ECHO.pulse('sos'); toast(`SOS cifrado para ${S.contacts.length} contacto(s). Eco autónomo activo.`, 5000); show('transfer');
}


/* ---------------- modo viaje: detección de accidente ---------------- */
const INCIDENT_PREFIX = 'SENDA-INCIDENTE ';
const STATUS_ES = { OK: 'está bien', HELPING_OTHERS: 'está bien y ayuda a otros', NEED_HELP: 'NECESITA AYUDA', INJURED_SERIOUS: 'HERIDO GRAVE', TRAPPED: 'ATRAPADO', NO_RESPONSE: 'SIN RESPUESTA tras el impacto' };
const humanIncident = (r) => `🚨 Accidente${r.train ? ' en ' + r.train : ''}${r.coach ? ', coche ' + r.coach : ''}: ${STATUS_ES[r.status]}${r.nearbyInjured ? ` · ${r.nearbyInjured} herido(s) cerca` : ''} · ${r.lat.toFixed(5)},${r.lon.toFixed(5)}`;
S.trip = { active: false, motion: [], gps: [], pending: false, watch: null };
const tnow = () => performance.now() / 1000;

function onMotion(e) {
  const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
  const s = { t: tnow(), ax: a.x, ay: a.y, az: a.z };
  S.trip.motion.push(s); const cut = s.t - 120; while (S.trip.motion.length && S.trip.motion[0].t < cut) S.trip.motion.shift();
  if (!S.trip.pending && Math.abs(Math.hypot(s.ax, s.ay, s.az) - G) / G >= 2.5) { S.trip.pending = true; setTimeout(evaluateCrash, 9000); }
}
function onGps(p) {
  const c = p.coords; S.pos = { lat: c.latitude, lon: c.longitude };
  S.trip.gps.push({ t: tnow(), speed: c.speed ?? 0, lat: c.latitude, lon: c.longitude, heading: c.heading, accuracy: c.accuracy });
  const cut = tnow() - 300; while (S.trip.gps.length && S.trip.gps[0].t < cut) S.trip.gps.shift();
}

async function toggleTrip() {
  if (S.trip.active) {
    removeEventListener('devicemotion', onMotion); if (S.trip.watch != null) navigator.geolocation.clearWatch(S.trip.watch);
    S.trip.active = false; $('#trip-toggle').textContent = 'Activar'; $('#trip-state').textContent = 'Modo viaje desactivado.'; return;
  }
  try { if (typeof DeviceMotionEvent?.requestPermission === 'function') await DeviceMotionEvent.requestPermission(); } catch { /* iOS rechazado */ }
  addEventListener('devicemotion', onMotion);
  if (navigator.geolocation) S.trip.watch = navigator.geolocation.watchPosition(onGps, () => {}, { enableHighAccuracy: true, maximumAge: 1000 });
  S.trip.train = $('#trip-train').value.trim() || null; S.trip.coach = $('#trip-coach').value.trim() || null;
  S.trip.active = true; $('#trip-toggle').textContent = 'Desactivar';
  $('#trip-state').textContent = `Vigilando${S.trip.train ? ' ' + S.trip.train : ''}${S.trip.coach ? ', coche ' + S.trip.coach : ''}. Funciona sin red; mantén la app abierta.`;
}

async function evaluateCrash() {
  const det = detectCrash({ motion: S.trip.motion, gps: S.trip.gps });
  const pol = crashResponsePolicy(det);
  if (!pol.prompt) { S.trip.pending = false; return det; }
  showCrashPrompt(det, pol); return det;
}

function showCrashPrompt(det, pol) {
  const box = $('#crash'); box.hidden = false;
  $('#crash-why').textContent = det.reasons.join(' · ');
  $('#crash-opts').innerHTML = pol.options.map(([k, label]) => `<button data-st="${k}">${label}</button>`).join('');
  let left = window.SENDA_TEST.countdownS ?? pol.countdownS; $('#crash-count').textContent = left;
  if (navigator.vibrate) navigator.vibrate([400, 200, 400, 200, 400]);
  const finish = (status) => { clearInterval(timer); box.hidden = true; S.trip.pending = false; sendIncident(det, status).catch((e) => toast(e.message)); };
  const timer = setInterval(() => { left--; $('#crash-count').textContent = left; if (left <= 0) finish(pol.onTimeout); }, 1000);
  $('#crash-opts').onclick = (e) => { const b = e.target.closest('[data-st]'); if (b) finish(b.dataset.st); };
}

async function sendIncident(det, status) {
  const last = S.trip.gps[S.trip.gps.length - 1] ?? {};
  const before = S.trip.gps.filter((f) => det.at == null || f.t <= det.at).pop() ?? last;
  const report = buildIncidentReport({ reporterId: S.me.publicIdentity.fingerprint, detection: det, status, at: now() / 1000,
    position: { lat: last.lat ?? S.pos?.lat ?? 0, lon: last.lon ?? S.pos?.lon ?? 0, accuracyM: last.accuracy, headingDeg: before.heading ?? null, speedBeforeMs: before.speed ?? null },
    trip: { train: S.trip.train, coach: S.trip.coach }, nearbyInjured: +$('#crash-near').value || 0 });
  const body = INCIDENT_PREFIX + JSON.stringify(report); // compacto: el receptor lo muestra legible
  const urgent = status !== 'OK' && status !== 'HELPING_OTHERS';
  for (const c of S.contacts) await putOwn((await sealToContact({ sender: S.me, contact: c, body, priority: urgent ? 0 : 3, ttlS: 3 * 86400, now: now(), kind: urgent ? 'SOS' : 'HUMAN_STATUS' })).envelope, c, 16);
  S.lastIncident = report; await persist(); render(); ECHO.pulse('incident');
  toast(urgent ? 'Aviso de accidente cifrado para tus contactos. Eco autónomo activo.' : 'Aviso «estoy bien» preparado para tu familia.', 6000);
  if (urgent) show('transfer');
  return report;
}

/* ---------------- render ---------------- */
function renderChats() {
  const conv = S.contacts.map((c) => {
    const msgs = [...S.inbox.filter((m) => m.fromFp ? m.fromFp === c.fingerprint : m.from === c.name).map((m) => ({ ...m, dir: 'in' })),
      ...S.sent.filter((m) => m.toFp === c.fingerprint).map((m) => ({ ...m, dir: 'out' }))].sort((a, b) => a.at - b.at);
    return { c, msgs, last: msgs.at(-1) };
  }).sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0));
  const hhmm = (t) => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  $('#chats').innerHTML = conv.map(({ c, last }) => `<li data-chat="${esc(c.fingerprint)}"><span class="av">${esc((c.name || '?').slice(0, 1).toUpperCase())}</span><span class="t"><b>${esc(c.name)}</b><small>${last ? esc((last.dir === 'out' ? 'Tú: ' : '') + last.body) : 'Sin mensajes todavía'}</small></span>${last ? `<time>${hhmm(last.at)}</time>` : ''}</li>`).join('')
    || '<li class="fine">Aún no tienes contactos SENDA. Intercambiad tarjetas en «Contactos» o invita a alguien.</li>';
  const open = S.chat && conv.find((x) => x.c.fingerprint === S.chat);
  $('#chat-list').hidden = !!open; $('#chat-thread').hidden = !open;
  if (!open) return;
  $('#thread-name').textContent = open.c.name; $('#to').value = open.c.fingerprint;
  const carried = new Set(S.store.list().map((i) => i.id));
  const delivered = new Set(S.store.summary().receipts); // recibos verificados criptográficamente (el destinatario abrió el sobre)
  $('#bubbles').innerHTML = open.msgs.map((m) => `<li class="${m.dir}${m.kind === 'SOS' ? ' sos' : ''}">${m.img ? `<img class="bimg" src="${esc(m.img)}" alt="Foto adjunta">` : ''}${esc(m.body)}<span class="meta">${hhmm(m.at)}${m.dir === 'out' ? (delivered.has(m.id) ? ' · ✓✓ entregado' : carried.has(m.id) ? ' · ✓ en camino' : ' · salió de este móvil') : ` · vía ${esc(m.via ?? '')}`}${m.forwardSecrecy === 'EPOCH' ? ' · 🔒 reforzado' : m.forwardSecrecy === 'NONE' ? ' · 🔐 cifrado' : ''}</span></li>`).join('')
    || '<li class="in">Escribe el primer mensaje. Viaja cifrado: solo lo abre su destinatario.</li>';
}

function renderEcho() {
  const listEl = $('#echo-rings'), stEl = $('#echo-status'), cv = $('#echo-radar');
  if (!listEl || !ECHO) return;
  const snap = ECHO.snapshot();
  const badgeLabel = { ACTIVO: 'ACTIVO', EN_GUARDIA: 'EN GUARDIA', DISPONIBLE: 'LISTO', NO_DISPONIBLE: 'INACTIVO' };
  listEl.innerHTML = snap.rings.map((r) => `<li class="st-${esc(r.state)}"><div class="rh"><b>${esc(r.shortLabel)}</b><span class="rb">${esc(badgeLabel[r.state] ?? r.state)}</span></div><div class="rd">${esc(r.detail)}</div></li>`).join('');
  if (stEl) {
    const carryN = S.store?.count() ?? 0;
    const rcptN = S.store?.listReceiptWraps?.().length ?? 0;
    stEl.textContent = `${snap.running ? 'Eco autónomo activo' : 'Eco autónomo pausado'} · ${carryN} sobre(s) en custodia · ${rcptN} recibo(s) ciego(s) · último hito: ${snap.stats.lastEvent}. Geometría nominal de protocolo salvo RSSI medido.`;
  }
  if (cv && cv.getContext) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = 260, h = 200;
    if (cv.width !== w * dpr || cv.height !== h * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2 + 4;
    const radii = [22, 44, 68, 90];
    for (let i = 3; i >= 0; i--) {
      const r = snap.rings[i];
      const col = r.state === 'ACTIVO' ? '#30d158' : r.state === 'EN_GUARDIA' ? '#ff9f0a' : 'rgba(235,235,245,0.24)';
      g.beginPath();
      g.arc(cx, cy, radii[i], 0, Math.PI * 2);
      g.strokeStyle = col;
      g.lineWidth = r.state === 'ACTIVO' ? 2.2 : 1.2;
      g.stroke();
      if (r.state === 'ACTIVO') {
        g.fillStyle = 'rgba(48,209,88,0.06)';
        g.fill();
      }
      g.fillStyle = 'rgba(235,235,245,0.72)';
      g.font = '600 10px -apple-system, system-ui, sans-serif';
      g.fillText(`A${i}`, cx + 4, cy - radii[i] + 11);
    }
    g.beginPath();
    g.arc(cx, cy, 5, 0, Math.PI * 2);
    g.fillStyle = snap.running ? '#0a84ff' : '#8e8e93';
    g.fill();
  }
}

function render() {
  if (!S.me) return;
  if ($('#net-servers') && document.activeElement?.id?.startsWith('net-') !== true) { $('#net-servers').value = S.net?.servers ?? ''; $('#net-public').checked = S.net?.publicExtra !== false; NOSTR.paint(); }
  renderChats();
  renderEcho();
  NEXUS?.renderNexus();
  $('#me-name').textContent = S.name; $('#me-fp').textContent = S.me.publicIdentity.fingerprint;
  $('#st-inbox').textContent = S.inbox.length; $('#st-carry').textContent = S.store.count(); $('#st-contacts').textContent = S.contacts.length;
  $('#contact-list').innerHTML = S.contacts.map((c) => `<li><b>${esc(c.name)}</b>${verifiedFor(c) ? ' <span class="ok">✔ verificado en persona</span>' : ''}<div class="meta">${c.epochBundle ? '🔒 protección reforzada activa' : 'protección reforzada: se activa sola al recibir su próximo mensaje'} · añadido por ${esc(c.addedVia ?? '')}</div><button type="button" data-verify="${esc(c.fingerprint)}">${verifiedFor(c) ? 'Ver número de seguridad' : 'Verificar'}</button><div class="safety" data-safety="${esc(c.fingerprint)}" hidden></div></li>`).join('') || '<li class="fine">Sin contactos. Intercambiad tarjetas por sonido o código.</li>';
  $('#to').innerHTML = S.contacts.map((c) => `<option value="${c.fingerprint}">${esc(c.name)}</option>`).join('');
  $('#inbox').innerHTML = S.inbox.map((m) => `<li class="${m.kind === 'SOS' ? 'is-sos' : ''}"><b>${esc(m.from)}</b> <span class="meta">${m.kind} · vía ${esc(m.via)} · ${new Date(m.at).toLocaleString()}</span><div>${esc(m.body)}</div></li>`).join('') || '<li class="fine">Nada todavía.</li>';
  $('#carry').innerHTML = S.store.list().map((i) => `<li><span class="meta">para ${esc(nameOf(i.to))} · prioridad ${i.priority} · ${i.kind} · copias ${i.copies} · caduca ${new Date(i.expiresAt).toLocaleDateString()}</span></li>`).join('') || '<li class="fine">Nada en tránsito.</li>';
  const act = relayActivation({ zones: S.zones, position: S.pos ?? { lat: 0, lon: 0 }, consent: S.consent, now: now() });
  $('#relay-state').textContent = { OFF: 'Fuera de zona declarada', STANDBY: 'En espera', RELAY_ACTIVE: 'Relé ACTIVO' }[act.mode] + ' — ' + act.reason;
  $('#relay-consent').checked = !!S.consent?.relayInDeclaredZones;
  if ($('#gateway-mode')) $('#gateway-mode').checked = !!S.gatewayMode;
  if ($('#gateway-state')) $('#gateway-state').textContent = S.gatewayMode ? 'Pasarela voluntaria ACTIVA: con Internet, el relé te entrega la última copia sin borrarla.' : 'Pasarela voluntaria desactivada.';
  const incidents = S.inbox.filter((m) => m.incident).map((m) => m.incident);
  $('#incidents').textContent = incidents.length ? emergencyBrief(fuseIncidentReports(incidents)) || `${incidents.length} informe(s); hacen falta 2 por emplazamiento para fusionar.` : 'Sin informes.';
  CO.renderCoord();
  $('#zones').innerHTML = S.zones.slice(0, 20).map((z) => `<li><b>${esc(z.event)}</b><div class="meta">${z.provider} · radio ${z.circle.radiusKm} km (modelo) · hasta ${new Date(z.expiresAt).toLocaleString()}</div></li>`).join('') || '<li class="fine">Sin zonas guardadas.</li>';
}

function netBadge() {
  const on = navigator.onLine; const el = $('#net');
  el.textContent = on ? 'con red' : 'SIN RED'; el.className = 'pill ' + (on ? 'ok' : 'off');
}

/* ---------------- arranque ---------------- */
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (b) { ACTIONS[b.dataset.act]?.().catch((err) => toast(err.message)); }
  const t = e.target.closest('[data-tab]'); if (t) show(t.dataset.tab);
});
$('#send').addEventListener('click', () => sendMessage().catch((e) => toast(e.message)));
$('#sos').addEventListener('click', () => sos().catch((e) => toast(e.message)));
$('#trip-toggle').addEventListener('click', () => toggleTrip().catch((e) => toast(e.message)));
$('#relay-consent').addEventListener('change', async (e) => { S.consent = createConsentProfile({ ...(S.consent ?? { termsVersion: 'senda-campo-1' }), acceptedAt: new Date().toISOString(), relayInDeclaredZones: e.target.checked }); await persist(); render(); });
$('#gateway-mode')?.addEventListener('change', async (e) => { S.gatewayMode = e.target.checked; await persist(); render(); });
for (const id of ['#card-file', '#bundle-file']) $(id).addEventListener('change', async (e) => { for (const f of e.target.files) await receiveText(await f.text(), 'archivo').catch((err) => toast(err.message)); e.target.value = ''; });
addEventListener('online', netBadge); addEventListener('offline', netBadge); netBadge();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/senda-sw.js', { scope: '/senda' }).then(() => navigator.serviceWorker.ready).then(() => { $('#sw').textContent = 'instalada offline'; $('#sw').className = 'pill ok'; })
    .catch(() => { $('#sw').textContent = 'sin modo offline'; $('#sw').className = 'pill off'; });
}

/* Coordinación (residente / coordinador / relé) */
const CO = initCoordination({ S, kv, $, toast, persist, render: () => render(), esc, ask, copy, receiveEnvelope: (e, v) => receiveEnvelope(e, v), log: (e) => logEv(e) });
/* Consola física multimodal (Luz QR Fuente, Destello Manchester, USB-OTG / WebSerial KISS LoRa a 0 €) */
const NEXUS = initMultimodalNexus({ S, $, toast, esc, outgoing, receiveBytes: (b, v) => receiveBytes(b, v), receiveText: (t, v) => receiveText(t, v), log: (e) => logEv(e) });
/* Red SENDA (Nostr): carga diferida. Hasta que llega, NOSTR es un sustituto inerte; los mensajes esperan en el almacén. */
let NOSTR = { start() {}, flush() {}, sendReceipt() {}, paint() {}, contactsChanged() {}, status: () => [], pullForPeers: async () => ({ fetched: 0, events: [] }), active: () => false, async configure() { toast('La red aún se está cargando'); } };
/* Eco autónomo multicircunferencia: une malla BLE, bus local, pasarelas abiertas y troncales cegadas. */
const ECHO = createEchoController({
  getIdentity: () => S.me,
  getContacts: () => S.contacts,
  getStore: () => S.store,
  onEnvelope: (e, v) => receiveEnvelope(e, v),
  onBroadcast: async (b, v) => { await CO.handleBroadcast(b, v); await persist(); render(); },
  onReceiptVerified: async () => { await persist(); render(); },
  onStateChange: () => { if (S.me) renderEcho(); },
  log: (e) => logEv(e),
  bleBridge: {
    isSupported: hasBle,
    isOpen: () => !!window.SendaNative?.p2pOpen?.(),
    start: () => window.SendaNative?.p2pStart?.(),
    setBeacon: (b64str) => window.SendaNative?.p2pBeacon?.(b64str),
    send: (b64str) => window.SendaNative?.p2pSend?.(b64str),
    probe: () => window.SendaNative?.p2pProbe?.(),
  },
  getNostr: () => NOSTR,
  syncRelays: (opts) => CO.syncRelay(opts),
  isRelayConfigured: () => !!S.relayUrl,
  isOnline: () => navigator.onLine !== false,
  isAudioListening: () => !!S.listening,
});
addEventListener('online', () => { if (S.me && S.echoAuto) ECHO.pulse('online'); });
function startNetLater() {
  const go = async () => {
    try {
      const { initNostr } = await import('./nostr-link.mjs');
      NOSTR = initNostr({ S, kv, $, toast, receiveEnvelope: (e, v) => receiveEnvelope(e, v), log: (e) => logEv(e), render: () => render() });
      await NOSTR.start(); render();
      if (S.echoAuto) ECHO.pulse('nostr-ready');
    } catch { /* sin red SENDA: siguen Bluetooth, SMS, sonido, archivo y relé */ }
  };
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 2000 }); else setTimeout(go, 300);
}

/* Ganchos para pruebas automáticas (sin efecto para el usuario). */
Object.assign(window.SENDA_TEST, {
  ready: boot(),
  echo: () => ECHO,
  receiveText: (t) => receiveText(t, 'prueba'),
  ingestSamples: async (arr, sr) => { const r = decodeSamples(Float32Array.from(arr), sr); if (!r) throw new Error('sin trama'); await receiveBytes(r.payload, 'sonido'); return r.payload.length; },
  myCard: () => 'SENDA:' + b64(packContact(S.me.publicIdentity, S.name)),
  exportBundle: () => exportBundleFile(S.store, { now: now() }),
  emitTop: () => ACTIONS.emit(),
  countdownS: null,
  tripFeed: async ({ motion, gps, train = null, coach = null }) => { S.trip = { ...S.trip, active: true, motion, gps, train, coach, pending: true }; return evaluateCrash(); },
  lastIncident: () => S.lastIncident ?? null,
  alertCountdownS: null,
  co: () => CO,
  lastResponse: () => S.lastResponse ?? null,
  quick: (st) => quickStatus(st),
  log: () => S.log ?? [],
  inbox: () => S.inbox,
});


/* ---------------- fotos y registro de pruebas ---------------- */
/** Guarda un sobre propio con su evento exterior ya preparado (sin red): quien llegue antes a Internet lo publica tal cual. */
/** «Verificado» solo vale para las claves con las que se comprobó: si cambian, deja de estarlo. */
const keyStamp = (c) => `${c.signPub.x}.${c.boxPub.x}`;
const verifiedFor = (c) => !!c.verified && c.verified.keys === keyStamp(c);

/** Número de seguridad: se compara en persona o por voz; si coincide, nadie se puso en medio al intercambiar tarjetas. */
document.addEventListener('click', async (e) => {
  const fp = e.target.closest?.('[data-verify]')?.dataset.verify; if (!fp) return;
  const c = S.contacts.find((x) => x.fingerprint === fp); const box = document.querySelector(`[data-safety="${CSS.escape(fp)}"]`); if (!c || !box) return;
  box.hidden = !box.hidden; if (box.hidden) return;
  box.innerHTML = '<p class="fine">Calculando…</p>';
  const n = await safetyNumber(S.me.publicIdentity, c);
  box.innerHTML = `<p class="fine">Comparad este número en persona o por llamada. Es el mismo en los dos móviles. Si coincide, nadie ha podido ponerse en medio.</p>
    <p class="safety-num" aria-label="Número de seguridad: ${n.spoken}">${n.groups.map((g) => `<span>${g}</span>`).join(' ')}</p>
    ${verifiedFor(c) ? `<p class="fine">Verificado el ${new Date(c.verified.at).toLocaleString()}.</p>` : '<div class="row"><button type="button" data-verify-ok>Coincide: marcar como verificado</button><button type="button" data-verify-bad>No coincide</button></div>'}`;
  box.querySelector('[data-verify-ok]')?.addEventListener('click', async () => { c.verified = { at: now(), keys: keyStamp(c) }; logEv({ ev: 'CONTACTO_VERIFICADO', name: c.name }); await persist(); render(); toast(`${c.name} verificado en persona`); });
  box.querySelector('[data-verify-bad]')?.addEventListener('click', () => { logEv({ ev: 'NUMERO_NO_COINCIDE', name: c.name }); toast('No envíes nada sensible: borra este contacto e intercambiad las tarjetas de nuevo, en persona.', 6000); });
});

/** Reparte mi lote de claves de época (cifrado, por la propia red) a los contactos indicados. */
async function shareEpochBundle(contacts = S.contacts) {
  if (!S.efs || !contacts.length) return;
  const text = await S.efs.bundleMessage();
  for (const c of contacts) {
    const r = await sealToContact({ sender: S.me, contact: c, body: text, priority: 5, ttlS: 3 * 86400, now: now(), kind: 'COORDINATION' });
    await putOwn(r.envelope, c, 8);
    c.epochBundleSentAt = now();
  }
  logEv({ ev: 'LOTE_EPOCAS_ENVIADO', contacts: contacts.length, epochs: S.efs.ring.epochs().length });
}

/** Lote de épocas recibido: se verifica contra la identidad FIJADA del contacto antes de usarlo. */
async function onEpochBundle(m, env, via) {
  const sender = S.contacts.find((c) => c.signPub.x === m.from.x && c.signPub.y === m.from.y);
  if (!sender) { logEv({ ev: 'LOTE_EPOCAS_RECHAZADO', reason: 'CONTACTO_DESCONOCIDO', via }); return toast('Lote de claves de un desconocido: ignorado'); }
  const v = await acceptBundleMessage(m.body, sender);
  if (!v.ok) { logEv({ ev: 'LOTE_EPOCAS_RECHAZADO', reason: v.reason, via }); return toast(`Lote de claves de ${sender.name} rechazado (${v.reason})`); }
  sender.epochBundle = v.bundle;
  await S.store.acceptReceipt({ ...m.receipt, own: true }, { now: now() });
  logEv({ ev: 'LOTE_EPOCAS_RECIBIDO', from: sender.name, epochs: v.bundle.entries.length, via });
  await persist(); render();
  return toast(`Protección reforzada activada con ${sender.name}`);
}

async function putOwn(env, contact, copies) {
  let wrap = null; try { const { prewrap } = await import('./core/nostr-mailbox.mjs'); wrap = await prewrap({ identity: S.me, contact, envelope: env, nowMs: now() }); } catch { /* sin evento exterior: viaja igual por las demás vías */ }
  return S.store.put(env, { now: now(), copies, wrap });
}
function logEv(e) { (S.log ??= []).push({ t: now(), ...e }); if (S.log.length > 3000) S.log.shift(); }
async function toDataUrl(image) { const blob = new Blob([image.bytes], { type: image.mime }); return await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); }); }
/** Foto → WebP (o JPEG si el móvil no sabe WebP) de ≤ 12 KB, bajando tamaño y calidad hasta que quepa. */
async function compressImage(file) {
  const bmp = await createImageBitmap(file), c = document.createElement('canvas');
  for (const [side, q] of [[480, 0.55], [400, 0.5], [320, 0.45], [256, 0.4], [200, 0.35], [160, 0.3]]) {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height)); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    for (const mime of ['image/webp', 'image/jpeg']) {
      const blob = await new Promise((ok) => c.toBlob(ok, mime, q)); if (!blob || blob.type !== mime) continue;
      if (blob.size <= MAX_IMAGE_BYTES) return { mime, bytes: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height };
      break;
    }
  }
  throw new Error('No se pudo dejar la foto en 12 KB');
}
$('#attach-file')?.addEventListener('change', async (e) => {
  const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
  try { const im = await compressImage(f); im.url = await toDataUrl(im); S.pendingImg = im; $('#attach-img').src = im.url; $('#attach-info').textContent = `${im.w}×${im.h} · ${(im.bytes.length / 1024).toFixed(1)} KB cifrados`; $('#attach-preview').hidden = false; }
  catch (err) { toast(err.message); }
});
$('#body')?.addEventListener('input', () => { const n = [...$('#body').value].length; $('#body-count').textContent = `${n}/${MAX_TEXT_CHARS}`; $('#body-count').classList.toggle('over', n > MAX_TEXT_CHARS); });
