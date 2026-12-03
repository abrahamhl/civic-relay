// Id efímero para AUD-07: 8 bytes aleatorios por (relé, época). No se deriva de la clave del relé, así que no la revela.
const cache = new Map();
export async function epochTagFor(epoch, relay) {
  const k = `${epoch}`; // una época por salto en la prueba
  if (!cache.has(relay)) cache.set(relay, new Map());
  const m = cache.get(relay);
  if (!m.has(k)) m.set(k, crypto.getRandomValues(new Uint8Array(8)));
  return m.get(k);
}
