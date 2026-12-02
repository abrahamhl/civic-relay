// @ts-check
/**
 * SENDA · Garantía condicional de entrega sin cobertura: flujo máximo en grafo temporal.
 *
 * Un móvil limpio (sin SIM, sin Wi-Fi de infraestructura) no puede entregar a distancia por sí solo.
 * Lo que SÍ se puede demostrar es esto: dado un PLAN DE CONTACTOS declarado (BLE, Wi-Fi Direct,
 * QR, sonido, una mula humana, un coche, un Punto SENDA), existe una ruta de almacenar-y-reenviar
 * que entrega M bytes antes del plazo si y solo si el flujo máximo del grafo temporal es ≥ M.
 *
 * Construcción (red de tiempo expandido):
 *  - Un vértice por (nodo, instante).
 *  - Aristas de espera (u, t) → (u, t+1) con capacidad infinita: el móvil guarda el mensaje.
 *  - Arista de contacto (u, inicio) → (v, fin) con capacidad del contacto: el mensaje se transfiere.
 *  - Fuente = (origen, inicio); sumidero = (destino, plazo).
 *
 * Teorema (max-flow min-cut en el grafo temporal): el flujo máximo es la cantidad máxima de bytes
 * entregables antes del plazo bajo el plan; un corte mínimo es un certificado de por qué no se puede
 * entregar más. Las capacidades son enteras; el flujo es integral.
 *
 * LÍMITE HONESTO: esto no garantiza que los contactos ocurran. Garantiza la entrega CONDICIONADA a
 * que el plan declarado se cumpla, con almacenamiento ilimitado y sin fallos. Sin ningún contacto,
 * el flujo es 0 y no hay entrega posible. No se promete cobertura ni milagros.
 */

const INF = 1e15;
const EPS = 1e-9;

function assertNumber(name, v) {
  if (!Number.isFinite(v)) throw new TypeError(`${name} debe ser un número finito`);
}
function assertPositive(name, v) {
  if (!Number.isFinite(v) || v <= 0) throw new RangeError(`${name} debe ser > 0`);
}
function assertTime(name, v) {
  if (!Number.isFinite(v)) throw new TypeError(`${name} debe ser un instante numérico`);
}

function assertPlan({ nodes, contacts, source, sink, startTime, deadline }) {
  if (!Array.isArray(nodes) || nodes.length === 0) throw new TypeError('nodes debe ser un array no vacío');
  if (!Array.isArray(contacts)) throw new TypeError('contacts debe ser un array');
  if (!nodes.includes(source)) throw new Error(`source ${source} no está en nodes`);
  if (!nodes.includes(sink)) throw new Error(`sink ${sink} no está en nodes`);
  assertTime('startTime', startTime); assertTime('deadline', deadline);
  if (!(deadline > startTime)) throw new RangeError('deadline debe ser > startTime');
  for (const [i, c] of contacts.entries()) {
    if (!c || !nodes.includes(c.from) || !nodes.includes(c.to)) throw new Error(`contacts[${i}] tiene from/to fuera de nodes`);
    assertTime(`contacts[${i}].tStart`, c.tStart); assertTime(`contacts[${i}].tEnd`, c.tEnd);
    if (!(c.tEnd >= c.tStart)) throw new RangeError(`contacts[${i}] tEnd < tStart`);
    assertPositive(`contacts[${i}].capacity`, c.capacity);
    if (c.energyPerByte !== undefined && (!Number.isFinite(c.energyPerByte) || c.energyPerByte < 0)) throw new RangeError(`contacts[${i}].energyPerByte debe ser ≥ 0`);
  }
}

function createDinic(n) {
  const g = Array.from({ length: n }, () => []);
  const edges = [];
  function addEdge(from, to, cap, meta = {}, cost = 0) {
    const a = { from, to, rev: g[to].length, cap, origCap: cap, meta, forward: true, cost };
    const b = { from: to, to: from, rev: g[from].length, cap: 0, origCap: 0, meta, forward: false, cost: -cost };
    g[from].push(a); g[to].push(b); edges.push(a);
    return a;
  }
  let level = new Int32Array(n), it = new Int32Array(n);
  function bfs(s, t) {
    level = new Int32Array(n).fill(-1); level[s] = 0;
    const q = [s];
    for (let head = 0; head < q.length; head++) {
      const v = q[head];
      for (const e of g[v]) if (e.cap > EPS && level[e.to] < 0) { level[e.to] = level[v] + 1; q.push(e.to); }
    }
    return level[t] >= 0;
  }
  function dfs(v, t, f) {
    if (v === t) return f;
    for (; it[v] < g[v].length; it[v]++) {
      const e = g[v][it[v]];
      if (e.cap > EPS && level[e.to] === level[v] + 1) {
        const d = dfs(e.to, t, Math.min(f, e.cap));
        if (d > EPS) { e.cap -= d; g[e.to][e.rev].cap += d; return d; }
      }
    }
    return 0;
  }
  function maxFlow(s, t) {
    let flow = 0;
    while (bfs(s, t)) {
      it = new Int32Array(n);
      for (;;) {
        const d = dfs(s, t, INF);
        if (d <= EPS) break;
        flow += d;
      }
    }
    return flow;
  }
  function reachableFrom(s) {
    const seen = new Uint8Array(n); seen[s] = 1; const q = [s];
    for (let head = 0; head < q.length; head++) {
      const v = q[head];
      for (const e of g[v]) if (e.cap > EPS && !seen[e.to]) { seen[e.to] = 1; q.push(e.to); }
    }
    return seen;
  }
  /** Flujo máximo con coste lineal y presupuesto. Coste 0 = sin restricción energética. */
  function minCostMaxFlow(s, t, budget) {
    let flow = 0, energy = 0;
    const nLocal = n;
    for (let guard = 0; guard < nLocal * 4 + edges.length + 8; guard++) {
      const dist = new Float64Array(nLocal).fill(Infinity);
      const inq = new Uint8Array(nLocal);
      const prev = new Int32Array(nLocal).fill(-1);
      const prevEdge = new Array(nLocal).fill(null);
      dist[s] = 0;
      const q = [s]; inq[s] = 1;
      for (let head = 0; head < q.length; head++) {
        const v = q[head]; inq[v] = 0;
        for (const e of g[v]) {
          if (e.cap <= EPS) continue;
          const nd = dist[v] + e.cost;
          if (nd + EPS < dist[e.to]) {
            dist[e.to] = nd; prev[e.to] = v; prevEdge[e.to] = e;
            if (!inq[e.to]) { q.push(e.to); inq[e.to] = 1; }
          }
        }
      }
      if (!Number.isFinite(dist[t])) break;
      let amount = Infinity;
      for (let v = t; v !== s; v = prev[v]) { const e = prevEdge[v]; if (!e) { amount = 0; break; } amount = Math.min(amount, e.cap); }
      if (!(amount > EPS)) break;
      const pathCost = dist[t];
      if (pathCost > EPS && energy + amount * pathCost > budget + EPS) {
        const partial = Math.floor((budget - energy) / pathCost);
        if (partial <= 0) break;
        for (let v = t; v !== s; v = prev[v]) { const e = prevEdge[v]; e.cap -= partial; g[e.to][e.rev].cap += partial; }
        flow += partial; energy += partial * pathCost;
        break;
      }
      for (let v = t; v !== s; v = prev[v]) { const e = prevEdge[v]; e.cap -= amount; g[e.to][e.rev].cap += amount; }
      flow += amount; energy += amount * pathCost;
    }
    return { flow, energy };
  }
  return { g, edges, addEdge, maxFlow, reachableFrom, minCostMaxFlow };
}

function extractFlowPaths(din, s, t) {
  const flowLeft = new Map();
  for (const e of din.edges) {
    if (!e.forward || e.origCap <= 0) continue;
    const f = e.origCap - e.cap;
    if (f > 1e-9) flowLeft.set(e, f);
  }
  const paths = [];
  for (let guard = 0; guard < din.edges.length + 8; guard++) {
    const path = [], seen = new Set();
    const dfs = (v) => {
      if (v === t) return true;
      if (seen.has(v)) return false;
      seen.add(v);
      for (const e of din.g[v]) {
        if (!e.forward || (flowLeft.get(e) ?? 0) <= 1e-9) continue;
        path.push(e);
        if (dfs(e.to)) return true;
        path.pop();
      }
      return false;
    };
    if (!dfs(s)) break;
    let amount = Infinity;
    for (const e of path) amount = Math.min(amount, flowLeft.get(e) ?? 0);
    if (!Number.isFinite(amount) || amount <= 1e-9) break;
    for (const e of path) flowLeft.set(e, (flowLeft.get(e) ?? 0) - amount);
    const contacts = path
      .filter((e) => e.meta.kind === 'contact')
      .map((e) => ({
        id: e.meta.contact.id ?? `${e.meta.contact.from}->${e.meta.contact.to}`,
        from: e.meta.contact.from, to: e.meta.contact.to,
        tStart: e.meta.contact.tStart, tEnd: e.meta.contact.tEnd,
        capacity: e.meta.contact.capacity,
      }));
    if (contacts.length) paths.push({ amount, contacts });
  }
  return paths;
}

/**
 * Flujo máximo en un plan de contactos con almacenamiento.
 * @param {{nodes:string[], contacts:Array<{from:string,to:string,tStart:number,tEnd:number,capacity:number,id?:string}>, source:string, sink:string, startTime:number, deadline:number, messageBytes?:number, withSchedule?:boolean}} plan
 */
export function temporalMaxFlow({ nodes, contacts, source, sink, startTime, deadline, messageBytes, withSchedule = false }) {
  assertPlan({ nodes, contacts, source, sink, startTime, deadline });
  if (messageBytes !== undefined) assertPositive('messageBytes', messageBytes);
  if (source === sink) {
    return {
      flow: messageBytes ?? 0, minCutCapacity: 0, minCut: [], feasible: true,
      sourceEqualsSink: true, source, sink, startTime, deadline,
      model: 'STORE_AND_FORWARD_UNLIMITED_STORAGE_NO_FAILURES',
      guarantee: 'CONDITIONAL_ON_DECLARED_CONTACT_PLAN',
      note: 'source = sink: el mensaje ya está en el destino; no hay contacto que probar.',
    };
  }

  const active = [];
  for (const c of contacts) {
    if (c.tEnd <= startTime || c.tStart > deadline || c.tEnd > deadline) continue;
    const fromTime = Math.max(c.tStart, startTime);
    if (fromTime > c.tEnd) continue;
    if (c.from === c.to) continue;
    active.push({ ...c, fromTime });
  }
  const timeSet = new Set([startTime, deadline]);
  for (const c of active) { timeSet.add(c.fromTime); timeSet.add(c.tEnd); }
  const times = [...timeSet].sort((a, b) => a - b);
  const ti = new Map(times.map((t, i) => [t, i]));
  const nodeIndex = new Map(nodes.map((n, i) => [n, i]));
  const T = times.length, N = nodes.length;
  const vid = (node, time) => nodeIndex.get(node) * T + ti.get(time);
  const din = createDinic(N * T);

  for (let n = 0; n < N; n++) {
    for (let t = 0; t + 1 < T; t++) {
      din.addEdge(n * T + t, n * T + t + 1, INF, { kind: 'storage', node: nodes[n], t: times[t], next: times[t + 1] });
    }
  }
  for (const c of active) {
    din.addEdge(vid(c.from, c.fromTime), vid(c.to, c.tEnd), c.capacity, { kind: 'contact', contact: c });
  }

  const s = vid(source, startTime), t = vid(sink, deadline);
  const flow = din.maxFlow(s, t);
  const reach = din.reachableFrom(s);
  const paths = withSchedule ? extractFlowPaths(din, s, t) : undefined;
  const minCut = din.edges
    .filter((e) => e.meta.kind === 'contact' && reach[e.from] && !reach[e.to] && e.origCap > EPS)
    .map((e) => ({
      id: e.meta.contact.id ?? `${e.meta.contact.from}->${e.meta.contact.to}`,
      from: e.meta.contact.from, to: e.meta.contact.to,
      tStart: e.meta.contact.tStart, tEnd: e.meta.contact.tEnd,
      capacity: e.meta.contact.capacity,
    }));
  const minCutCapacity = minCut.reduce((a, c) => a + c.capacity, 0);
  const feasible = messageBytes === undefined ? flow > EPS : flow + EPS >= messageBytes;
  return {
    flow,
    minCutCapacity,
    minCut,
    feasible,
    messageBytes: messageBytes ?? null,
    source, sink, startTime, deadline,
    contactsEvaluated: active.length,
    contactsTotal: contacts.length,
    times,
    ...(withSchedule ? { paths } : {}),
    model: 'STORE_AND_FORWARD_UNLIMITED_STORAGE_NO_FAILURES',
    guarantee: 'CONDITIONAL_ON_DECLARED_CONTACT_PLAN',
    note: feasible
      ? 'Existe una ruta de contactos con capacidad suficiente bajo el plan declarado.'
      : 'No hay capacidad suficiente antes del plazo bajo el plan declarado; el corte mínimo muestra el cuello de botella.',
  };
}

/**
 * Flujo máximo con presupuesto de energía. `energyPerByte` es el coste lineal de cada contacto;
 * las aristas de espera cuestan 0. Devuelve el flujo máximo que cabe en el presupuesto.
 * No es una medición de vatios: es un modelo de coste declarado por el escenario.
 * @param {{nodes:string[], contacts:Array<{from:string,to:string,tStart:number,tEnd:number,capacity:number,id?:string,energyPerByte?:number}>, source:string, sink:string, startTime:number, deadline:number, messageBytes?:number, energyBudget:number}} plan
 */
export function temporalEnergyFlow({ nodes, contacts, source, sink, startTime, deadline, messageBytes, energyBudget }) {
  assertPlan({ nodes, contacts, source, sink, startTime, deadline });
  if (messageBytes !== undefined) assertPositive('messageBytes', messageBytes);
  if (!(energyBudget === Infinity || (Number.isFinite(energyBudget) && energyBudget >= 0))) throw new RangeError('energyBudget debe ser ≥ 0 o Infinity');
  if (source === sink) {
    return { flow: messageBytes ?? 0, capacityFlow: messageBytes ?? 0, energySpent: 0, energyBudget, limiting: 'CAPACITY', feasible: true, sourceEqualsSink: true, model: 'STORE_AND_FORWARD_ENERGY_PER_BYTE', guarantee: 'CONDITIONAL_ON_DECLARED_CONTACT_PLAN_AND_ENERGY' };
  }
  const active = [];
  for (const c of contacts) {
    if (c.tEnd <= startTime || c.tStart > deadline || c.tEnd > deadline) continue;
    const fromTime = Math.max(c.tStart, startTime);
    if (fromTime > c.tEnd || c.from === c.to) continue;
    active.push({ ...c, fromTime });
  }
  const timeSet = new Set([startTime, deadline]);
  for (const c of active) { timeSet.add(c.fromTime); timeSet.add(c.tEnd); }
  const times = [...timeSet].sort((a, b) => a - b);
  const ti = new Map(times.map((t, i) => [t, i]));
  const nodeIndex = new Map(nodes.map((n, i) => [n, i]));
  const T = times.length, N = nodes.length;
  const vid = (node, time) => nodeIndex.get(node) * T + ti.get(time);
  const din = createDinic(N * T);
  for (let n = 0; n < N; n++) for (let t = 0; t + 1 < T; t++) din.addEdge(n * T + t, n * T + t + 1, INF, { kind: 'storage' }, 0);
  for (const c of active) din.addEdge(vid(c.from, c.fromTime), vid(c.to, c.tEnd), c.capacity, { kind: 'contact', contact: c }, c.energyPerByte ?? 0);
  const s = vid(source, startTime), t = vid(sink, deadline);
  const { flow, energy } = din.minCostMaxFlow(s, t, energyBudget);
  const capacityFlow = temporalMaxFlow({ nodes, contacts, source, sink, startTime, deadline }).flow;
  const limiting = capacityFlow <= EPS ? 'NO_PATH' : flow + EPS < capacityFlow ? 'ENERGY_BUDGET' : 'CAPACITY';
  return {
    flow, capacityFlow, energySpent: energy, energyBudget, limiting,
    feasible: messageBytes === undefined ? flow > EPS : flow + EPS >= messageBytes,
    messageBytes: messageBytes ?? null,
    source, sink, startTime, deadline, contactsEvaluated: active.length,
    model: 'STORE_AND_FORWARD_ENERGY_PER_BYTE',
    guarantee: 'CONDITIONAL_ON_DECLARED_CONTACT_PLAN_AND_ENERGY',
    note: limiting === 'ENERGY_BUDGET'
      ? 'El presupuesto de energía limita el flujo; no se inventa energía infinita.'
      : limiting === 'NO_PATH'
        ? 'No hay camino bajo el plan; el presupuesto no crea contactos.'
        : 'La capacidad de los contactos limita el flujo.',
  };
}

/** Devuelve solo el certificado de imposibilidad o el flujo, para usar en UI/evidencia. */
export function temporalFeasibility(plan) {
  const r = temporalMaxFlow(plan);
  return {
    feasible: r.feasible,
    flow: r.flow,
    minCutCapacity: r.minCutCapacity,
    minCut: r.minCut,
    guarantee: r.guarantee,
    model: r.model,
    note: r.note,
  };
}
