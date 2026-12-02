// QR de pantalla a cámara para SENDA (sin red, sin servidor).
// Bibliotecas incluidas en /senda/vendor (licencias en vendor/LICENSES.md); se cargan solo al usarlas.
// Nivel de corrección 'M' (~15 % de módulos recuperables): un poco más de margen que 'L' cuando se
// escanea una pantalla con reflejos, a cambio de un QR algo más denso.

const loaded = {};
const loadScript = (src) => (loaded[src] ??= new Promise((ok, ko) => {
  const el = document.createElement('script');
  el.src = src; el.onload = ok; el.onerror = () => ko(new Error('No se pudo cargar ' + src));
  document.head.appendChild(el);
}));

/** Dibuja `text` como QR (SVG escalable) dentro de `el`. */
export async function showQr(el, text, { ecc = 'M' } = {}) {
  await loadScript('/senda/vendor/qrcode-generator-1.4.4.js');
  const qr = window.qrcode(0, ecc); qr.addData(text); qr.make();
  el.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
  el.querySelector('svg')?.setAttribute('role', 'img');
  el.querySelector('svg')?.setAttribute('aria-label', 'Código QR');
}

/** Decodifica un QR a partir de píxeles RGBA (lo usa el escáner y las pruebas). */
export async function decodeRgba(data, w, h) {
  await loadScript('/senda/vendor/jsqr-1.4.0.js');
  return window.jsQR(data, w, h, { inversionAttempts: 'attemptBoth' })?.data ?? null;
}

/**
 * Abre la cámara trasera en `video` y llama a onText(texto) con el primer QR que acepte `accept`.
 * Devuelve una función para parar. Si no hay cámara, lanza (quien llama ofrece pegar el texto).
 */
export async function scanQr(video, { accept = () => true, onText, onStatus = () => {} }) {
  await loadScript('/senda/vendor/jsqr-1.4.0.js');
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  video.srcObject = stream; await video.play();
  let on = true;
  const stop = () => { on = false; stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  const tick = () => {
    if (!on) return;
    if (video.videoWidth) {
      const w = Math.min(video.videoWidth, 720), h = Math.round(video.videoHeight * (w / video.videoWidth));
      cv.width = w; cv.height = h; cx.drawImage(video, 0, 0, w, h);
      const text = window.jsQR(cx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'attemptBoth' })?.data;
      if (text) {
        if (accept(text)) { stop(); onText(text); return; }
        onStatus('Ese QR no es de SENDA.');
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return stop;
}
