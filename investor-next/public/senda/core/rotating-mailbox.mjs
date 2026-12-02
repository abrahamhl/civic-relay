// @ts-check
/**
 * SENDA · Buzones que rotan: encaminar sin revelar quién habla con quién.
 *
 * Bloqueo real: para que un desconocido lleve tu mensaje, tiene que saber a quién va. Una etiqueta de
 * destino fija permite a cualquier relé seguir a una familia durante días.
 *
 * Reinterpretación: la etiqueta de buzón cambia en cada época y se deriva de la clave de la pareja:
 * buzón(e) = HMAC-SHA-256(k_pareja, "mbx" ‖ e)[0..8]. Los dos lados lo calculan sin hablar; un relé ve
 * etiquetas que cambian y no puede enlazarlas sin la clave (HMAC como función pseudoaleatoria).
 * Tolerancia de reloj: el receptor acepta la época actual y las adyacentes (± ventana declarada).
 *
 * Garantías (tests/rotating-mailbox.test.mjs): los dos lados coinciden en cada época; épocas distintas
 * dan etiquetas distintas; sin la clave, las etiquetas son indistinguibles de ruido (χ²).
 */
const te = new TextEncoder();

export async function mailboxTag(pairHmacKey, epoch) {
  if (!Number.isInteger(epoch) || epoch < 0) throw new RangeError('época entera ≥ 0');
  const msg = new Uint8Array(11); msg.set(te.encode('mbx'), 0); new DataView(msg.buffer).setBigUint64(3, BigInt(epoch));
  return new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', pairHmacKey, msg)).subarray(0, 8);
}

export const epochOf = (timeMs, epochMs) => {
  if (!(epochMs > 0)) throw new RangeError('epochMs (duración de época declarada) requerido');
  return Math.floor(timeMs / epochMs);
};

/** Etiquetas que el receptor escucha: época actual ± window (desfase de reloj tolerado). */
export async function acceptedTags(pairHmacKey, timeMs, { epochMs, window }) {
  if (!Number.isInteger(window) || window < 0) throw new RangeError('window entero ≥ 0 requerido');
  const e = epochOf(timeMs, epochMs), out = [];
  for (let d = -window; d <= window; d++) if (e + d >= 0) out.push({ epoch: e + d, tag: await mailboxTag(pairHmacKey, e + d) });
  return out;
}
