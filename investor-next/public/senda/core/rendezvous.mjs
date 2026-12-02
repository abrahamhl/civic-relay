// @ts-check
/**
 * SENDA · Citas a ciegas: que un móvil sin red ni cobertura siga siendo útil durante DÍAS.
 *
 * Problema: escuchar todo el rato (Bluetooth, micrófono, LoRa) agota la batería en horas; no escuchar
 * convierte el móvil en un pisapapeles. Solución en dos capas:
 *
 *  1. Pareja/familia (calendario secreto). De la clave de la pareja se deriva con HMAC-SHA-256 un hueco
 *     de escucha por cada ventana de W huecos. Los dos móviles calculan EL MISMO calendario sin hablar:
 *       · Encuentro garantizado: latencia ≤ 2·W huecos desde cualquier instante (el hueco de la ventana
 *         actual o el de la siguiente), si el desfase de reloj cabe en el margen de guarda.
 *       · Consumo ≈ (hueco + 2·guarda) / (W · hueco).
 *       · Quien no tiene la clave no puede predecir cuándo escucha el móvil (HMAC como PRF): adivina
 *         con probabilidad 1/W por ventana. Es la idea de TRANSEC (seguridad de la transmisión en
 *         radios militares) aplicada al tiempo de escucha de una familia; no es un invento de cifrado.
 *  2. Desconocidos (relés, alertas oficiales): Disco (Dutta y Culler, SenSys 2008) con dos primos por
 *     móvil. Por el teorema chino del resto, dos móviles con primos distintos p≠q coinciden en un
 *     hueco en ≤ p·q huecos, sea cual sea el desfase. Se comprueba por fuerza bruta en las pruebas.
 *
 * Sin valores por defecto para lo físico: duración del hueco, deriva del reloj y consumos en vatios los
 * declara quien llama (o se miden en el móvil). Este módulo no inventa miliamperios.
 */

const subtle = globalThis.crypto.subtle;
const te = new TextEncoder();

function req(v, name, pred) {
  if (!pred(v)) throw new RangeError(`parámetro requerido y válido: ${name}`);
  return v;
}

/* ───────────────────────── 1. Calendario secreto de la pareja ───────────────────────── */

/**
 * Clave de citas a partir del emparejamiento ECDH ya existente (courier.mjs), con su propia etiqueta
 * HKDF: no reutiliza la clave de cifrado de mensajes.
 */
export async function deriveRendezvousKey(mine, peerPublicJwk) {
  const peer = await subtle.importKey('jwk', peerPublicJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const bits = await subtle.deriveBits({ name: 'ECDH', public: peer }, mine.privateKey, 256);
  const ids = [JSON.stringify([mine.publicJwk.x, mine.publicJwk.y]), JSON.stringify([peerPublicJwk.x, peerPublicJwk.y])].sort();
  const salt = new Uint8Array(await subtle.digest('SHA-256', te.encode(ids.join('|'))));
  const hk = await subtle.importKey('raw', bits, 'HKDF', false, ['deriveBits']);
  const raw = await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: te.encode('senda-rendezvous/v1') }, hk, 256);
  return importRendezvousKey(new Uint8Array(raw));
}

export async function importRendezvousKey(raw32) {
  if (!(raw32 instanceof Uint8Array) || raw32.length !== 32) throw new TypeError('clave de 32 B requerida');
  return subtle.importKey('raw', new Uint8Array(raw32), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); // copia defensiva
}

/** Desplazamiento del hueco activo dentro de la ventana `w` (PRF): HMAC(k, "rdv"‖w) mod W, sin sesgo. */
export async function slotOffset(key, w, W) {
  req(W, 'W', (v) => Number.isInteger(v) && v >= 2 && v <= 65536);
  const msg = new Uint8Array(11); msg.set(te.encode('rdv'), 0); new DataView(msg.buffer).setBigUint64(3, BigInt(w));
  let ctr = 0;
  for (;;) {
    // muestreo por rechazo: evita el sesgo de módulo
    const m2 = new Uint8Array(12); m2.set(msg); m2[11] = ctr++;
    const h = new DataView(await subtle.sign('HMAC', key, m2));
    const x = h.getUint32(0);
    const limit = Math.floor(0x100000000 / W) * W;
    if (x < limit) return x % W;
  }
}

/**
 * Plan de citas de la pareja.
 * @param {{key:CryptoKey, slotMs:number, W:number, driftPpm:number, initialSkewMs:number}} p
 *   driftPpm: deriva del reloj declarada (o medida); initialSkewMs: desfase al último ajuste de hora.
 */
export function createPairSchedule({ key, slotMs, W, driftPpm, initialSkewMs }) {
  req(slotMs, 'slotMs', (v) => Number.isFinite(v) && v > 0);
  req(W, 'W', (v) => Number.isInteger(v) && v >= 2);
  req(driftPpm, 'driftPpm (declarada o medida)', (v) => Number.isFinite(v) && v >= 0);
  req(initialSkewMs, 'initialSkewMs', (v) => Number.isFinite(v) && v >= 0);
  const windowMs = slotMs * W;
  /** Guarda: desfase inicial + deriva relativa de LOS DOS relojes desde el último ajuste. */
  const guardMs = (sinceSyncMs) => initialSkewMs + 2 * driftPpm * 1e-6 * sinceSyncMs;
  return {
    windowMs, slotMs, W, guardMs,
    /** Intervalo de escucha [ini, fin) en la ventana w, con su guarda. */
    async listenInterval(w, sinceSyncMs) {
      const off = await slotOffset(key, w, W);
      const g = guardMs(sinceSyncMs);
      const start = w * windowMs + off * slotMs;
      return { start: start - g, end: start + slotMs + g, slotStart: start };
    },
    /** Próxima cita a partir de t (garantía: ≤ 2·ventana). */
    async nextMeeting(tMs, sinceSyncMs) {
      const w = Math.floor(tMs / windowMs);
      for (const ww of [w, w + 1]) {
        const iv = await this.listenInterval(ww, sinceSyncMs);
        if (iv.end > tMs) return { ...iv, waitMs: Math.max(0, iv.start - tMs) };
      }
      throw new Error('inalcanzable: siempre hay cita en la ventana actual o la siguiente');
    },
    /** Fracción del tiempo escuchando (≤ 1). */
    dutyCycle(sinceSyncMs) { return Math.min(1, (slotMs + 2 * guardMs(sinceSyncMs)) / windowMs); },
    /** Cuánto tiempo sin ajustar la hora aguanta la garantía con una guarda máxima `maxGuardMs`. */
    maxTimeWithoutSyncMs(maxGuardMs) { return driftPpm > 0 ? Math.max(0, (maxGuardMs - initialSkewMs) / (2 * driftPpm * 1e-6)) : Infinity; },
  };
}

/* ───────────────────────── 2. Descubrimiento de desconocidos (Disco) ───────────────────────── */

export function isPrime(n) {
  if (!Number.isInteger(n) || n < 2) return false;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return true;
}

/** Dos primos distintos cercanos que dan un ciclo de trabajo ≈ `duty` (1/p + 1/q ≈ duty). */
export function discoPrimesForDuty(duty) {
  req(duty, 'duty', (v) => Number.isFinite(v) && v > 0 && v < 1);
  const target = 2 / duty;
  let p = Math.max(2, Math.floor(target)); while (!isPrime(p)) p--;
  let q = p + 1; while (!isPrime(q)) q++;
  return { p: Math.max(2, p), q, duty: 1 / Math.max(2, p) + 1 / q };
}

/** ¿Escucha el móvil en el hueco s? (desfase propio φ, primos p y q) */
export const discoAwake = (s, phi, p, q) => ((s - phi) % p + p) % p === 0 || ((s - phi) % q + q) % q === 0;

/**
 * Cota del peor caso de latencia entre dos móviles Disco, en huecos: el menor producto de dos primos
 * DISTINTOS, uno de cada móvil (teorema chino del resto). Null si no hay pareja de primos distintos.
 */
export function discoWorstCaseSlots(a, b) {
  let best = Infinity;
  for (const x of [a.p, a.q]) for (const y of [b.p, b.q]) if (x !== y) best = Math.min(best, x * y);
  return Number.isFinite(best) ? best : null;
}

/* ───────────────────────── 3. Batería ───────────────────────── */

/**
 * Autonomía en horas. Todos los consumos los declara quien llama (medidos en SU móvil).
 * @param {{batteryWh:number, baseW:number, listenW:number, duty:number, txJoulesPerHour:number}} p
 */
export function autonomyHours({ batteryWh, baseW, listenW, duty, txJoulesPerHour }) {
  req(batteryWh, 'batteryWh', (v) => Number.isFinite(v) && v > 0);
  req(baseW, 'baseW (consumo en reposo medido)', (v) => Number.isFinite(v) && v >= 0);
  req(listenW, 'listenW (consumo escuchando medido)', (v) => Number.isFinite(v) && v >= 0);
  req(duty, 'duty', (v) => Number.isFinite(v) && v >= 0 && v <= 1);
  req(txJoulesPerHour, 'txJoulesPerHour', (v) => Number.isFinite(v) && v >= 0);
  const watts = baseW + listenW * duty + txJoulesPerHour / 3600;
  return watts > 0 ? batteryWh / watts : Infinity;
}

/** Mayor ciclo de trabajo que aún llega a `targetHours` (null si ni escuchando 0 se llega). */
export function dutyForTarget({ batteryWh, baseW, listenW, txJoulesPerHour, targetHours }) {
  req(targetHours, 'targetHours', (v) => Number.isFinite(v) && v > 0);
  const budgetW = batteryWh / targetHours - baseW - txJoulesPerHour / 3600;
  if (budgetW < 0) return null;
  return listenW > 0 ? Math.min(1, budgetW / listenW) : 1;
}

/* ───────────────────────── 4. Qué puede hacer este móvil sin red ───────────────────────── */

/**
 * Capacidades reales del móvil sin Internet, cobertura ni SIM, cada una con su requisito. Nada se
 * marca como disponible si falta lo que necesita. «Pisapapeles» solo si no queda ninguna.
 * @param {{ble:boolean, mic:boolean, speaker:boolean, camera:boolean, loraModule:boolean,
 *   storageFreeMB:number, anchoredIssuers:number, pairedContacts:number, batteryPct:number}} d
 */
export function offlineCapabilities(d) {
  for (const k of ['ble', 'mic', 'speaker', 'camera', 'loraModule']) req(d[k], k, (v) => typeof v === 'boolean');
  req(d.storageFreeMB, 'storageFreeMB', (v) => Number.isFinite(v) && v >= 0);
  req(d.anchoredIssuers, 'anchoredIssuers', (v) => Number.isInteger(v) && v >= 0);
  req(d.pairedContacts, 'pairedContacts', (v) => Number.isInteger(v) && v >= 0);
  req(d.batteryPct, 'batteryPct', (v) => Number.isFinite(v) && v >= 0 && v <= 100);
  const radios = [d.ble && 'Bluetooth', d.mic && d.speaker && 'sonido', d.camera && 'QR', d.loraModule && 'LoRa'].filter(Boolean);
  const inbound = [d.ble && 'Bluetooth', d.mic && 'sonido', d.camera && 'QR', d.loraModule && 'LoRa'].filter(Boolean);
  const outbound = [d.ble && 'Bluetooth', d.speaker && 'sonido', 'QR en pantalla', d.loraModule && 'LoRa'].filter(Boolean);
  const cap = (id, ok, how, missing) => ({ id, available: ok, how: ok ? how : null, missing: ok ? null : missing });
  const caps = [
    cap('RECEIVE_OFFICIAL_ALERTS', inbound.length > 0 && d.anchoredIssuers > 0, `Recibe y comprueba alertas oficiales por ${inbound.join(', ')}`,
      d.anchoredIssuers === 0 ? 'Ninguna clave de organismo anclada: hay que cargarlas antes de la emergencia' : 'Sin vía de entrada (Bluetooth, micrófono o cámara)'),
    cap('ASK_FOR_HELP', outbound.length > 0, `Emite una petición de ayuda firmada por ${outbound.join(', ')} (llega a quien esté cerca y la lleve)`, 'Sin vía de salida'),
    cap('RELAY', radios.length > 0 && d.batteryPct >= 5, `Reenvía alertas y retiradas verificadas a quien se cruce (${radios.join(', ')})`, d.batteryPct < 5 ? 'Batería por debajo del 5 %: se reserva para pedir ayuda' : 'Sin radio utilizable'),
    cap('CARRY', d.storageFreeMB >= 1, 'Guarda y lleva mensajes cifrados de otros hasta un lugar con red', 'Sin espacio libre'),
    cap('WAIT_FOR_FAMILY', d.pairedContacts > 0 && radios.length > 0, `Escucha solo en las citas secretas con ${d.pairedContacts} contacto(s): días de batería en vez de horas`, d.pairedContacts === 0 ? 'Sin contactos emparejados (se emparejan antes, con QR)' : 'Sin radio utilizable'),
  ];
  return { capabilities: caps, paperweight: caps.every((c) => !c.available), basis: 'DECLARED_DEVICE_STATE' };
}
