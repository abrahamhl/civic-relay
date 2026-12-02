// @ts-check
/**
 * SENDA · Simulador de la carrera alerta ↔ retirada en difusión de móvil a móvil (OAL1).
 * basis: 'SIMULATION'. Nada de lo que devuelve es una medida de campo.
 *
 * Sirve para dos cosas:
 *  1. Poner a prueba G3 (offline-alert.mjs): con prioridad de retirada, la retirada llega a cada móvil
 *     en el instante del viaje más temprano (foremost journey) del grafo temporal de contactos, que se
 *     calcula aquí de forma independiente.
 *  2. Comparar, sobre la MISMA traza de contactos, la exposición a una alerta ya retirada con tres
 *     políticas: ingenua (FIFO, sin lápida), FIFO con lápida y prioridad + lápida (SENDA).
 *
 * Sin valores por defecto: el número de móviles, la tasa de contactos, la capacidad por contacto y la
 * carga de otras alertas son el ESCENARIO y los declara quien simula.
 */

export const POLICIES = Object.freeze({
  NAIVE_FIFO: 'NAIVE_FIFO',             // difusión ingenua: orden de llegada, el que tiene la retirada sigue pasando la alerta
  FIFO_TOMBSTONE: 'FIFO_TOMBSTONE',     // lápida pero sin prioridad
  ALERTS_FIRST_TOMBSTONE: 'ALERTS_FIRST_TOMBSTONE', // control: alertas por delante del resto, pero alerta y retirada en orden de llegada
  PRIORITY_TOMBSTONE: 'PRIORITY_TOMBSTONE', // SENDA: lápida + retirada primero, luego alertas
});

function req(v, name, pred) {
  if (!pred(v)) throw new RangeError(`parámetro de escenario requerido y válido: ${name}`);
  return v;
}

/** Generador determinista (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Traza de contactos aleatoria (proceso de Poisson homogéneo por móvil, pareja uniforme).
 * Es un ESCENARIO declarado, no un modelo de movilidad validado.
 */
export function randomContacts({ n, horizonMin, contactsPerNodePerHour, seed }) {
  req(n, 'n', (v) => Number.isInteger(v) && v >= 2);
  req(horizonMin, 'horizonMin', (v) => Number.isFinite(v) && v > 0);
  req(contactsPerNodePerHour, 'contactsPerNodePerHour', (v) => Number.isFinite(v) && v > 0);
  req(seed, 'seed', Number.isInteger);
  const r = rng(seed);
  const ratePerMin = (n * contactsPerNodePerHour) / 2 / 60; // cada contacto implica a dos móviles
  const out = [];
  let t = 0;
  for (;;) {
    t += -Math.log(1 - r()) / ratePerMin;
    if (t > horizonMin) break;
    const a = Math.floor(r() * n); let b = Math.floor(r() * (n - 1)); if (b >= a) b++;
    out.push({ t, a, b });
  }
  return out;
}

/** Instante del viaje más temprano desde `source` (inyectado en `atMin`) a cada móvil. */
export function foremostArrival(n, contacts, source, atMin) {
  const arr = new Array(n).fill(Infinity);
  for (const s0 of Array.isArray(source) ? source : [source]) arr[s0] = atMin;
  for (const c of contacts) {
    if (c.t < atMin) continue;
    if (arr[c.a] <= c.t && arr[c.b] > c.t) arr[c.b] = c.t;
    else if (arr[c.b] <= c.t && arr[c.a] > c.t) arr[c.a] = c.t;
  }
  return arr;
}

/**
 * @param {{n:number, contacts:{t:number,a:number,b:number}[], horizonMin:number,
 *   alert:{source:number, atMin:number, ttlMin:number}, retraction:{source?:number, sources?:number[], atMin:number},
 *   background:{count:number, seed:number}, capacity:number, policy:string}} p
 */
export function simulateAlertRace(p) {
  const n = req(p.n, 'n', (v) => Number.isInteger(v) && v >= 2);
  const capacity = req(p.capacity, 'capacity', (v) => Number.isInteger(v) && v >= 1);
  const horizon = req(p.horizonMin, 'horizonMin', (v) => Number.isFinite(v) && v > 0);
  req(p.policy, 'policy', (v) => Object.values(POLICIES).includes(v));
  req(p.background?.count, 'background.count', (v) => Number.isInteger(v) && v >= 0);
  const { alert, retraction } = p;
  req(alert?.ttlMin, 'alert.ttlMin', (v) => Number.isFinite(v) && v > 0);
  req(retraction?.atMin, 'retraction.atMin', (v) => Number.isFinite(v) && v >= alert.atMin);

  const tombstone = p.policy !== POLICIES.NAIVE_FIFO;
  const priority = p.policy === POLICIES.PRIORITY_TOMBSTONE;
  const alertsFirst = p.policy === POLICIES.ALERTS_FIRST_TOMBSTONE;
  const r = rng(p.background.seed ?? 1);
  // Mensajes: 'A' alerta, 'R' retirada, 'B0..' otras alertas que compiten por la capacidad del contacto.
  /** @type {Map<string, number>[]} mensaje → instante de llegada */
  const has = Array.from({ length: n }, () => new Map());
  const pending = [
    { id: 'A', node: alert.source, t: alert.atMin },
    // Varias fuentes de retirada (vehículos, sirenas con pasarela, puntos de reparto): palanca analítica ln(k)/β.
    ...(Array.isArray(retraction.sources) ? retraction.sources : [retraction.source]).map((node) => ({ id: 'R', node, t: retraction.atMin })),
    ...Array.from({ length: p.background.count }, (_, i) => ({ id: `B${i}`, node: Math.floor(r() * n), t: 0 })),
  ].sort((x, y) => x.t - y.t);
  const expiresA = alert.atMin + alert.ttlMin;
  const rank = (id) => (id === 'R' ? 3 : id === 'A' ? 2 : 1);
  const accepts = (node, id) => !(tombstone && id === 'A' && has[node].has('R'));
  /** Primera llegada de A a cada móvil (A puede borrarse después por la lápida). */
  const firstA = new Array(n).fill(Infinity);
  const put = (node, id, t) => {
    if (has[node].has(id)) return;
    has[node].set(id, t);
    if (id === 'A' && firstA[node] === Infinity) firstA[node] = t;
  };

  function inject(upTo) {
    while (pending.length && pending[0].t <= upTo) {
      const m = pending.shift();
      if (accepts(m.node, m.id)) put(m.node, m.id, m.t);
    }
  }
  function send(from, to, t) {
    const items = [...has[from].entries()]
      .filter(([id]) => !has[to].has(id))
      .filter(([id]) => !(id === 'A' && t >= expiresA))
      .filter(([id]) => !(tombstone && id === 'A' && has[from].has('R'))); // G2: quien tiene la retirada no pasa la alerta
    const coarse = (id) => (id === 'R' || id === 'A' ? 2 : 1);
    items.sort(priority ? (x, y) => rank(y[0]) - rank(x[0]) || x[1] - y[1]
      : alertsFirst ? (x, y) => coarse(y[0]) - coarse(x[0]) || x[1] - y[1]
        : (x, y) => x[1] - y[1]);
    return items.slice(0, capacity).map(([id]) => id);
  }
  for (const c of p.contacts) {
    if (c.t > horizon) break;
    inject(c.t);
    const ab = send(c.a, c.b, c.t), ba = send(c.b, c.a, c.t);
    for (const id of ab) if (accepts(c.b, id)) put(c.b, id, c.t);
    for (const id of ba) if (accepts(c.a, id)) put(c.a, id, c.t);
    if (tombstone) for (const x of [c.a, c.b]) if (has[x].has('R')) has[x].delete('A');
  }
  inject(horizon);

  // Exposición: minutos en que un móvil muestra la alerta como vigente DESPUÉS de emitida la retirada.
  let staleMin = 0, staleNodes = 0, reachedA = 0, reachedR = 0, latencySum = 0, reachedBeforeR = 0;
  const rArrival = [];
  for (let v = 0; v < n; v++) {
    const tA = firstA[v], tR = has[v].get('R') ?? Infinity;
    rArrival.push(tR);
    if (Number.isFinite(tA)) { reachedA++; latencySum += tA - alert.atMin; if (tA < retraction.atMin) reachedBeforeR++; }
    if (Number.isFinite(tR)) reachedR++;
    if (!Number.isFinite(tA)) continue;
    const start = Math.max(tA, retraction.atMin);
    const end = Math.min(tR, expiresA, horizon);
    if (end > start) { staleMin += end - start; staleNodes++; }
  }
  return {
    basis: 'SIMULATION',
    policy: p.policy,
    staleNodeMinutes: +staleMin.toFixed(3),
    nodesEverStale: staleNodes,
    reachedAlert: reachedA,
    reachedRetraction: reachedR,
    // Beneficio: con qué rapidez llega la alerta (mientras era válida) y a cuántos antes de retirarse.
    alertMeanLatencyMin: reachedA ? +(latencySum / reachedA).toFixed(2) : null,
    reachedAlertBeforeRetraction: reachedBeforeR,
    retractionArrival: rArrival,
    alertArrival: firstA.slice(),
    worstCaseStaleBoundMin: alert.ttlMin, // G4: cota determinista por móvil
  };
}
