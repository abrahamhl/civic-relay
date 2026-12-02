// @ts-check
/**
 * SENDA · Antigüedad como moneda: inundación con identidades falsas, con DAÑO ACOTADO.
 *
 * Bloqueo real: sin una autoridad, impedir identidades falsas (Sybil) es imposible (Douceur, «The
 * Sybil Attack», IPTPS 2002). En una red de móvil a móvil, quien quiera tumbarla crea mil claves y
 * llena el almacén de cada relé: los mensajes de las familias se pierden.
 *
 * Reinterpretación: no intentamos saber quién es real; acotamos lo que puede ocupar quien acaba de
 * aparecer. Cada relé recuerda cuándo vio por primera vez cada clave (en un encuentro verificado:
 * eso lo hace quien llama). Las claves vistas hace menos de Δ son «nuevas» y comparten una partición
 * de f·B mensajes; las «veteranas» comparten el resto. Dentro de cada partición, reparto max-min: al
 * llenarse se desaloja el mensaje más antiguo de la clave que más ocupa.
 *
 * Garantías (tests/seniority-buffer.test.mjs, con adversario de 1000 claves):
 *  S1 Claves nuevas, sean cuantas sean, ocupan ≤ ⌊f·B⌋.
 *  S2 Toda clave veterana con demanda d conserva ≥ min(d, ⌊(B−⌊f·B⌋)/S⌋) mensajes (S veteranas activas).
 * Lo que NO hace: frenar a un atacante paciente que siembra claves con encuentros reales durante Δ
 * antes del ataque. Su coste pasa a ser tiempo y presencia física; esa es la reinterpretación.
 */

function req(v, name, pred) {
  if (!pred(v)) throw new RangeError(`parámetro requerido y válido: ${name}`);
  return v;
}

/** @param {{capacity:number, newKeyFraction:number, seniorityMs:number}} p */
export function createSeniorityBuffer({ capacity, newKeyFraction, seniorityMs }) {
  const B = req(capacity, 'capacity', (v) => Number.isInteger(v) && v >= 2);
  const f = req(newKeyFraction, 'newKeyFraction', (v) => Number.isFinite(v) && v > 0 && v < 1);
  const delta = req(seniorityMs, 'seniorityMs (Δ declarado)', (v) => Number.isFinite(v) && v > 0);
  const capNew = Math.max(1, Math.floor(f * B)), capOld = B - capNew;
  const firstSeen = new Map();
  /** partición → clave → [mensajes en orden de llegada] */
  const parts = { NEW: new Map(), SENIOR: new Map() };
  const size = (part) => [...parts[part].values()].reduce((a, l) => a + l.length, 0);

  /** Registrar una clave vista en un encuentro VERIFICADO (firma comprobada por quien llama). */
  function observeKey(key, atMs) {
    if (!firstSeen.has(key) || firstSeen.get(key) > atMs) firstSeen.set(key, atMs);
  }
  const isSenior = (key, nowMs) => firstSeen.has(key) && nowMs - firstSeen.get(key) >= delta;

  /** @returns {{accepted:boolean, partition:string, evicted?:string, reason?:string}} */
  function offer({ id, key }, nowMs) {
    const part = isSenior(key, nowMs) ? 'SENIOR' : 'NEW';
    const cap = part === 'SENIOR' ? capOld : capNew;
    const map = parts[part];
    const mine = map.get(key) ?? [];
    if (size(part) < cap) { mine.push(id); map.set(key, mine); return { accepted: true, partition: part }; }
    // lleno: max-min. Se desaloja de la clave que más ocupa, si ocupa estrictamente más que yo tras entrar.
    let heavy = null, heavyLen = -1;
    for (const [k, l] of map) if (l.length > heavyLen) { heavy = k; heavyLen = l.length; }
    if (heavyLen <= mine.length) return { accepted: false, partition: part, reason: 'FAIR_SHARE_REACHED' };
    const victim = map.get(heavy).shift();
    if (!map.get(heavy).length) map.delete(heavy);
    mine.push(id); map.set(key, mine);
    return { accepted: true, partition: part, evicted: victim };
  }

  function stats() {
    const per = (part) => Object.fromEntries([...parts[part]].map(([k, l]) => [k, l.length]));
    return { capacity: B, capNew, capOld, newUsed: size('NEW'), seniorUsed: size('SENIOR'), perKeyNew: per('NEW'), perKeySenior: per('SENIOR') };
  }
  return { observeKey, offer, stats, isSenior };
}
