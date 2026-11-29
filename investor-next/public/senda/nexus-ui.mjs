/**
 * SENDA Campo · Consola de Transcodificación Física Multimodal a 0 € (`nexus-ui.mjs`).
 *
 * Conecta el motor matemático `core/multimodal-nexus.mjs` y `core/physical-transcoders.mjs` con el hardware real
 * disponible en móviles Android, Chromebooks y ordenadores sin coste ni servidores propios:
 *   1. Luz (QR Fuente sin retorno `SOPT1:…` con `/senda/vendor/qrcode-generator-1.4.4.js` + cámara `jsqr-1.4.0.js`).
 *   2. Luz nocturna / distancia corta (pulsos diferenciales Manchester OOK en pantalla).
 *   3. Radio externa LoRa / RNode / TNC por cable (KISS `0xC0` sobre `SendaNative.usb*` en Android USB-OTG o
 *      `navigator.serial` WebSerial en Chromebook/PC), respetando el ciclo de trabajo europeo EU868 (ETSI EN 300 220).
 */
import { b64, unb64 } from './core/b64.mjs';
import { packEnvelope } from './core/envelope.mjs';
import { encodeShards, packShard, createReassembler } from './core/erasure.mjs';
import {
  createOpticalFountainEncoder,
  createOpticalFountainDecoder,
  encodeOpticalManchester,
  encodeKissFrame,
  createKissStreamDecoder,
  loraTimeOnAirMs,
  createEu868DutyCycleGate,
} from './core/physical-transcoders.mjs';
import { planOmnichannelConnection, EXAMPLE_MULTIMODAL_BLACKOUT } from './core/multimodal-nexus.mjs';

const loadedScripts = {};
function loadVendorScript(src) {
  return (loadedScripts[src] ??= new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.onload = () => resolve();
    el.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
    document.head.appendChild(el);
  }));
}

export function initMultimodalNexus({ S, $, toast, esc, outgoing, receiveBytes, receiveText, log }) {
  let optEmitTimer = null;
  let camStream = null;
  let camScanning = false;
  let serialPort = null;
  let serialReader = null;
  let androidUsbActive = false;

  const kissDecoder = createKissStreamDecoder({ withCrc16: true });
  const shardReassembler = createReassembler();
  const eu868Gate = createEu868DutyCycleGate({ maxDutyFraction: 0.10, windowMs: 3_600_000 });

  const hasAndroidUsb = () => typeof window.SendaNative?.usbList === 'function';
  const hasWebSerial = () => typeof navigator !== 'undefined' && 'serial' in navigator;

  // Encadenamos la escucha USB-OTG de Android sin romper otros módulos.
  const prevUsbHook = window.sendaUsbSerial;
  window.sendaUsbSerial = (chunkB64) => {
    prevUsbHook?.(chunkB64);
    if (!androidUsbActive || typeof chunkB64 !== 'string') return;
    try { handleIncomingSerialBytes(unb64(chunkB64), 'USB-OTG-KISS'); } catch { /* */ }
  };

  function handleIncomingSerialBytes(chunk, viaLabel) {
    const frames = kissDecoder.push(chunk);
    for (const f of frames) {
      const rebuilt = shardReassembler.add(f.data, viaLabel);
      if (rebuilt?.data) {
        log?.({ ev: 'REENSAMBLADO_KISS', via: viaLabel, bytes: rebuilt.data.length });
        receiveBytes(rebuilt.data, viaLabel).catch((e) => toast(e.message));
      } else {
        const pend = shardReassembler.pending()[0];
        const stEl = $('#kiss-status');
        if (stEl && pend) stEl.textContent = `Recibiendo por ${viaLabel}: ${pend.have}/${pend.need} fragmentos Reed-Solomon…`;
      }
    }
  }

  function stopOpticalEmit() {
    if (optEmitTimer !== null) {
      clearInterval(optEmitTimer);
      optEmitTimer = null;
    }
    const box = $('#opt-stage');
    if (box) { box.hidden = true; box.style.background = ''; box.innerHTML = ''; }
  }

  function stopOpticalCamera() {
    camScanning = false;
    if (camStream) {
      camStream.getTracks().forEach((t) => t.stop());
      camStream = null;
    }
    const wrap = $('#opt-cam-wrap');
    if (wrap) wrap.hidden = true;
  }

  async function emitOpticalFountain() {
    if (optEmitTimer !== null) {
      stopOpticalEmit();
      $('#opt-status').textContent = 'Emisión óptica detenida.';
      return;
    }
    const items = outgoing();
    if (!items.length) return toast('No hay sobres pendientes para emitir por luz');
    const env = S.store.get(items[0].id);
    const packed = packEnvelope(env);
    await loadVendorScript('/senda/vendor/qrcode-generator-1.4.4.js');

    const fountain = createOpticalFountainEncoder(packed, { maxShardBytes: 88 });
    const stage = $('#opt-stage');
    stage.hidden = false;
    let shown = 0;

    const paintNext = () => {
      const frameText = fountain.nextFrame();
      const qr = window.qrcode(0, 'L');
      qr.addData(frameText);
      qr.make();
      stage.innerHTML = qr.createSvgTag({ cellSize: 5, margin: 3, scalable: true });
      shown++;
      $('#opt-status').textContent = `Emitiendo carrusel óptico sin retorno: k=${fountain.k} necesarios (${packed.length} B cifrados · fotograma #${shown}). Apunta con la cámara del otro dispositivo.`;
    };
    paintNext();
    optEmitTimer = setInterval(paintNext, 220);
    log?.({ ev: 'ENVIADO', via: 'LUZ_QR_FUENTE', ids: [items[0].id], bytes: packed.length, k: fountain.k });
  }

  async function emitOpticalManchesterPulse() {
    if (optEmitTimer !== null) {
      stopOpticalEmit();
      $('#opt-status').textContent = 'Destello óptico detenido.';
      return;
    }
    const items = outgoing();
    if (!items.length) return toast('No hay sobres pendientes para emitir por destello');
    const env = S.store.get(items[0].id);
    const packed = packEnvelope(env);
    if (packed.length > 512) return toast('Sobre > 512 B (p. ej. con foto): usa «Emitir QR Fuente» para alta capacidad óptica');

    const chips = encodeOpticalManchester(packed);
    const stage = $('#opt-stage');
    stage.hidden = false;
    stage.innerHTML = '<div class="opt-flash-hint">Pulso diferencial Manchester 50 % balanceado</div>';
    let idx = 0;
    $('#opt-status').textContent = `Emitiendo ${chips.length} chips luminosos Manchester (${packed.length} B)…`;
    optEmitTimer = setInterval(() => {
      if (idx >= chips.length) {
        stopOpticalEmit();
        $('#opt-status').textContent = 'Ráfaga luminosa Manchester completada.';
        return;
      }
      const hi = chips[idx++] === 1;
      stage.style.background = hi ? '#ffffff' : '#05090c';
      stage.style.color = hi ? '#05090c' : '#ebebf5';
    }, 45);
    log?.({ ev: 'ENVIADO', via: 'LUZ_MANCHESTER', ids: [items[0].id], bytes: packed.length, chips: chips.length });
  }

  async function scanOpticalCamera() {
    if (camScanning) {
      stopOpticalCamera();
      $('#opt-status').textContent = 'Cámara óptica cerrada.';
      return;
    }
    try {
      await loadVendorScript('/senda/vendor/jsqr-1.4.0.js');
      camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch (err) {
      return toast('No se pudo abrir la cámara: ' + (err.message || err.name));
    }
    const wrap = $('#opt-cam-wrap'), video = $('#opt-video');
    wrap.hidden = false;
    video.srcObject = camStream;
    await video.play();
    camScanning = true;

    const decoder = createOpticalFountainDecoder();
    const cv = document.createElement('canvas');
    const cx = cv.getContext('2d', { willReadFrequently: true });
    $('#opt-status').textContent = 'Cámara activa: apunta al carrusel QR Fuente o a cualquier código SENDA…';

    const loop = async () => {
      if (!camScanning) return;
      if (video.videoWidth > 0) {
        const w = Math.min(video.videoWidth, 640);
        const h = Math.round(video.videoHeight * (w / video.videoWidth));
        cv.width = w; cv.height = h;
        cx.drawImage(video, 0, 0, w, h);
        const hit = window.jsQR(cx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
        if (hit?.data) {
          if (hit.data.startsWith('SOPT1:')) {
            const res = decoder.pushFrame(hit.data);
            if (res.ok && !res.complete) {
              $('#opt-status').textContent = `Capturando puente óptico: ${res.have} de ${res.need} fragmentos únicos…`;
            } else if (res.ok && res.complete) {
              stopOpticalCamera();
              $('#opt-status').textContent = `Reconstruido por luz (${res.need}/${res.need} fragmentos, CRC-16 + SHA-256 verificados).`;
              await receiveBytes(res.data, 'LUZ_QR_FUENTE');
              return;
            }
          } else if (hit.data.startsWith('SENDA:') || hit.data.trim().startsWith('{')) {
            stopOpticalCamera();
            $('#opt-status').textContent = 'Código SENDA leído por cámara.';
            await receiveText(hit.data, 'LUZ_QR');
            return;
          }
        }
      }
      if (camScanning) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  async function connectKissHardware() {
    const stEl = $('#kiss-status');
    if (hasAndroidUsb()) {
      let list = [];
      try { list = JSON.parse(window.SendaNative.usbList() || '[]'); } catch { list = []; }
      if (!list.length) return toast('Conecta un nodo LoRa / RNode / ESP32 por cable USB-OTG');
      const ok = window.SendaNative.usbOpen(list[0].deviceId);
      androidUsbActive = !!ok;
      if (stEl) stEl.textContent = ok ? `Conectado por USB-OTG (${list[0].name || list[0].driver}) · KISS 0xC0 activo` : 'Esperando permiso USB de Android…';
      renderNexus();
      return;
    }
    if (hasWebSerial()) {
      if (serialPort) {
        try { await serialReader?.cancel(); await serialPort.close(); } catch { /* */ }
        serialPort = null; serialReader = null;
        if (stEl) stEl.textContent = 'Puerto serie cerrado.';
        renderNexus();
        return;
      }
      try {
        // @ts-ignore WebSerial en navegadores Chromium / Chromebook
        serialPort = await navigator.serial.requestPort();
        await serialPort.open({ baudRate: 115200 });
        if (stEl) stEl.textContent = 'WebSerial conectado (115200 8N1) · escuchando tramas KISS LoRa / TNC…';
        renderNexus();
        (async () => {
          while (serialPort?.readable) {
            serialReader = serialPort.readable.getReader();
            try {
              while (true) {
                const { value, done } = await serialReader.read();
                if (done) break;
                if (value) handleIncomingSerialBytes(value, 'WEBSERIAL-KISS');
              }
            } catch { break; }
            finally { serialReader.releaseLock(); serialReader = null; }
          }
        })();
      } catch (err) {
        serialPort = null;
        toast('WebSerial no abierto: ' + (err.message || err.name));
      }
      return;
    }
    toast('Para radio LoRa/TNC por cable usa SENDA en Android (USB-OTG) o Chrome/Chromebook (WebSerial)');
  }

  async function sendKissLoRa() {
    if (!androidUsbActive && !serialPort?.writable) {
      return toast('Conecta primero el transceptor USB-OTG o WebSerial («Conectar USB / LoRa»)');
    }
    const items = outgoing();
    if (!items.length) return toast('No hay sobres pendientes para enviar por LoRa/KISS');
    const env = S.store.get(items[0].id);
    const packed = packEnvelope(env);

    // Fragmentación Reed-Solomon k-de-n adaptada a MTU LoRa ≤ 200 B con 2 fragmentos de paridad extra.
    const k = Math.max(1, Math.ceil(packed.length / 160));
    const n = Math.min(255, k + 2);
    const enc = encodeShards(packed, k, n);
    const gid = unb64(env.header.id).subarray(0, 8);
    const frames = enc.shards.map((data, index) => encodeKissFrame(packShard({ id: gid, k, n, len: packed.length, index, data })));
    const totalAirMs = frames.reduce((acc, f) => acc + loraTimeOnAirMs({ payloadBytes: Math.min(240, f.length) }), 0);

    const duty = eu868Gate.check(totalAirMs, Date.now());
    if (!duty.allowed) {
      return toast(`Límite legal EU868 alcanzado: espera ${Math.ceil(duty.waitMs / 1000)} s para respetar el ciclo del 10 %`);
    }

    if (androidUsbActive) {
      for (const f of frames) {
        if (!window.SendaNative.usbWrite(b64(f))) return toast('Fallo al escribir trama KISS en USB-OTG');
      }
    } else if (serialPort?.writable) {
      const writer = serialPort.writable.getWriter();
      try {
        for (const f of frames) await writer.write(f);
      } finally {
        writer.releaseLock();
      }
    }
    eu868Gate.commit(totalAirMs, Date.now());
    const stEl = $('#kiss-status');
    if (stEl) stEl.textContent = `Enviadas ${frames.length} tramas KISS (${k}-de-${n} Reed-Solomon · ~${Math.round(totalAirMs)} ms en aire EU868).`;
    log?.({ ev: 'ENVIADO', via: 'LORA_KISS', ids: [items[0].id], bytes: packed.length, frames: frames.length, airtimeMs: Math.round(totalAirMs) });
    toast(`Emitido por KISS/LoRa (${k} de ${n} fragmentos bastan)`);
  }

  function renderNexus() {
    const outEl = $('#nexus-plan');
    if (!outEl || !S.me) return;
    const topItem = outgoing()[0];
    const payloadLen = topItem ? packEnvelope(S.store.get(topItem.id)).length : 324;

    // Construimos candidatos reales presentes en este dispositivo con priors declarados explícitamente como hipótesis.
    const candidates = [
      { id: 'luz-qr-fuente', modality: 'OPTICAL_QR_FOUNTAIN', consent: true, p: 0.88, latencyS: 5, maxFrames: 2 },
      { id: 'sonido-mfsk16', modality: 'AUDIO_MFSK16', consent: true, p: 0.80, latencyS: 29, maxFrames: 2 },
    ];
    if (typeof window.SendaNative?.p2pSend === 'function') {
      candidates.push({ id: 'ble-gatt-cercano', modality: 'BLE_GATT_ECHO', consent: true, p: 0.78, latencyS: 10, maxFrames: 2 });
    }
    if (androidUsbActive || serialPort) {
      candidates.push({ id: 'usb-kiss-lora868', modality: 'LORA_KISS_EU868', consent: true, p: 0.85, latencyS: 16, maxFrames: 2, dutyGate: eu868Gate });
    }
    if (navigator.onLine !== false) {
      candidates.push({ id: 'troncal-nostr-cegada', modality: 'OPEN_WIFI_BLIND_NOSTR', consent: true, p: 0.90, latencyS: 2, maxFrames: 2 });
    }

    const plan = planOmnichannelConnection({
      payloadBytes: payloadLen,
      candidates,
      hazardStates: EXAMPLE_MULTIMODAL_BLACKOUT.hazardStates,
      maxCostEUR: 0,
      basis: 'HIPOTESIS_PLANIFICACION_DISPOSITIVO',
    });

    const legsHtml = plan.allocation.map((a) => `<li><b>${esc(a.bridgeId)}</b> · ${esc(a.medium)} (${a.shards} frag. · dominio <code>${esc(a.failureDomain)}</code>)</li>`).join('');
    outEl.innerHTML = `<div class="fine"><b>Plan óptimo a ${plan.costEUR.toFixed(2)} €</b> (${plan.k}-de-${plan.n} Reed-Solomon · ${plan.orthogonalDomainsUsed} leyes físicas independientes · P<sub>corr</sub>=${(plan.pCorrelated * 100).toFixed(1)} % en escenario de apagón declarado · ganancia sobre vía única +${(plan.multimodalGain * 100).toFixed(1)} pp · cert <code>${plan.certificateSha256.slice(0, 12)}…</code>):</div><ul class="list" style="margin-top:6px">${legsHtml}</ul>`;
  }

  return {
    emitOpticalFountain,
    emitOpticalManchesterPulse,
    scanOpticalCamera,
    connectKissHardware,
    sendKissLoRa,
    renderNexus,
    stopAll() { stopOpticalEmit(); stopOpticalCamera(); },
  };
}
