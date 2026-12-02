// Cinco bloqueos de la descentralización sin red: cada garantía contra un oráculo o un adversario.
// Los escenarios (claves, horas, cargas) son inventados para probar; la criptografía es WebCrypto real.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeniorityBuffer } from '../src/seniority-buffer.mjs';
import { witnessInterval, marzullo } from '../src/witness-clock.mjs';
import { emptySketch, add, merge, estimate, pseudonym, M } from '../src/welfare-census.mjs';
import { mailboxTag, acceptedTags, epochOf } from '../src/rotating-mailbox.mjs';
import { createSurvivalRelay } from '../src/survival-relay.mjs';

let s0 = 12345; const rnd = () => ((s0 = (s0 * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const H = 3600e3;

/* ── 1 · Antigüedad como moneda ── */
test('S1/S2: 1000 claves falsas con 10 000 mensajes no desplazan a las familias veteranas', () => {
  const B = 200, buf = createSeniorityBuffer({ capacity: B, newKeyFraction: 0.2, seniorityMs: 24 * H });
  const families = Array.from({ length: 8 }, (_, i) => `fam${i}`);
  for (const k of families) buf.observeKey(k, 0); // vistas en encuentros reales días antes
  const now = 72 * H;
  for (const k of families) for (let j = 0; j < 15; j++) buf.offer({ id: `${k}-${j}`, key: k }, now);
  for (let j = 0; j < 10000; j++) { const k = `sybil${j % 1000}`; buf.observeKey(k, now); buf.offer({ id: `s${j}`, key: k }, now); }
  const st = buf.stats();
  assert.ok(st.newUsed <= Math.floor(0.2 * B), `S1: nuevas ocupan ${st.newUsed}`);
  const minShare = Math.floor((B - Math.floor(0.2 * B)) / families.length);
  for (const k of families) assert.ok((st.perKeySenior[k] ?? 0) >= Math.min(15, minShare), `S2: ${k}`);
  assert.throws(() => createSeniorityBuffer({ capacity: 10, newKeyFraction: 0.2 }), /seniorityMs/);
});

test('contraprueba: un almacén FIFO sin antigüedad pierde todos los mensajes de las familias', () => {
  const B = 200, fifo = [];
  for (let i = 0; i < 8; i++) for (let j = 0; j < 15; j++) fifo.push(`fam${i}`);
  for (let j = 0; j < 10000; j++) { fifo.push('sybil'); if (fifo.length > B) fifo.shift(); }
  assert.equal(fifo.filter((k) => k.startsWith('fam')).length, 0);
});

test('S2 aleatorio: con cualquier mezcla, ninguna veterana baja de su parte justa (300 ensayos)', () => {
  for (let t = 0; t < 300; t++) {
    const B = 20 + Math.floor(rnd() * 80), f = 0.1 + rnd() * 0.5, buf = createSeniorityBuffer({ capacity: B, newKeyFraction: f, seniorityMs: 10 });
    const S = 1 + Math.floor(rnd() * 6), demand = {};
    for (let i = 0; i < S; i++) buf.observeKey(`v${i}`, 0);
    const ops = [];
    for (let i = 0; i < S; i++) { demand[`v${i}`] = 1 + Math.floor(rnd() * 30); for (let j = 0; j < demand[`v${i}`]; j++) ops.push(`v${i}`); }
    for (let j = 0; j < Math.floor(rnd() * 500); j++) ops.push(`x${Math.floor(rnd() * 50)}`);
    ops.sort(() => rnd() - 0.5);
    ops.forEach((k, j) => { if (k.startsWith('x')) buf.observeKey(k, 100); buf.offer({ id: `m${j}`, key: k }, 100); });
    const st = buf.stats(), share = Math.floor(st.capOld / S);
    assert.ok(st.newUsed <= st.capNew);
    for (let i = 0; i < S; i++) assert.ok((st.perKeySenior[`v${i}`] ?? 0) >= Math.min(demand[`v${i}`], share), `ensayo ${t}`);
  }
});

/* ── 2 · Reloj de testigos ── */
test('W1: con ≤ f mentirosos la hora real está en el intervalo (oráculo por barrido, 500 ensayos)', () => {
  for (let t = 0; t < 500; t++) {
    const truth = 1e9 + rnd() * 1e6, n = 3 + Math.floor(rnd() * 6), f = Math.floor((n - 1) / 2);
    const iv = [];
    for (let i = 0; i < n; i++) {
      if (i < f) { const c = truth + (rnd() - 0.5) * 1e7; iv.push({ lo: c - 50, hi: c + 50 }); } // mentiroso
      else { const u = 10 + rnd() * 200, c = truth + (rnd() - 0.5) * u; iv.push({ lo: c - u, hi: c + u }); }
    }
    const r = marzullo(iv, f);
    if (r.status === 'OK') assert.ok(truth >= r.lo && truth <= r.hi, `ensayo ${t}`);
    // oráculo: la región con ≥ n−f intervalos existe porque los n−f honestos contienen la verdad
    assert.equal(r.status, 'OK');
  }
});

test('W2: sin quórum no se inventa una hora; witnessInterval exige incertidumbre declarada', () => {
  assert.equal(marzullo([{ lo: 0, hi: 1 }, { lo: 10, hi: 11 }, { lo: 20, hi: 21 }], 1).status, 'NO_QUORUM');
  assert.throws(() => witnessInterval({ claimedMs: 0, heardAtLocalMs: 0, nowLocalMs: 1, skewMs: 0 }), /driftPpm/);
  const w = witnessInterval({ claimedMs: 1000, heardAtLocalMs: 0, nowLocalMs: 3600e3, skewMs: 200, driftPpm: 50 });
  assert.equal(w.hi - w.lo, 2 * (200 + 180));
});

/* ── 3 · Censo «Estoy bien» ── */
const idBytes = (i) => new TextEncoder().encode(`persona-${i}`);
test('H1: la fusión es idempotente, conmutativa y asociativa', () => {
  const a = emptySketch(), b = emptySketch(), c = emptySketch();
  for (let i = 0; i < 300; i++) add(a, idBytes(i));
  for (let i = 200; i < 600; i++) add(b, idBytes(i));
  for (let i = 500; i < 900; i++) add(c, idBytes(i));
  assert.deepEqual(merge(a, a), a);
  assert.deepEqual(merge(a, b), merge(b, a));
  assert.deepEqual(merge(merge(a, b), c), merge(a, merge(b, c)));
});

test('H1: el mismo «estoy bien» llegado por 10 caminos no cuenta doble', () => {
  const paths = Array.from({ length: 10 }, () => emptySketch());
  for (let i = 0; i < 500; i++) for (const p of paths) if (rnd() < 0.7) add(p, idBytes(i));
  const once = emptySketch(); for (let i = 0; i < 500; i++) add(once, idBytes(i));
  const all = paths.reduce((x, y) => merge(x, y));
  const e = estimate(all).estimate;
  assert.ok(e <= estimate(once).estimate * 1.0001 && e >= 400, `estimado ${e}`);
});

test('H2: error relativo dentro de lo teórico (200 ensayos, 1000 personas)', () => {
  let within = 0;
  for (let t = 0; t < 200; t++) {
    const s = emptySketch();
    for (let i = 0; i < 1000; i++) add(s, new TextEncoder().encode(`t${t}-p${i}`));
    if (Math.abs(estimate(s).estimate - 1000) / 1000 <= 2 * 1.04 / Math.sqrt(M)) within++;
  }
  assert.ok(within >= 180, `${within}/200 dentro de ±2σ`);
});

test('H3: el boceto recibe un seudónimo HMAC, no el identificador', async () => {
  const k = await crypto.subtle.importKey('raw', new Uint8Array(32).fill(3), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const p = await pseudonym(k, idBytes(1));
  assert.equal(p.length, 16);
  assert.notDeepEqual([...p], [...idBytes(1)].slice(0, 16));
});

/* ── 4 · Buzones que rotan ── */
test('buzones: mismos en los dos lados, distintos por época, tolerancia de reloj declarada', async () => {
  const raw = new Uint8Array(32).fill(5);
  const kA = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const kB = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  assert.deepEqual(await mailboxTag(kA, 7), await mailboxTag(kB, 7));
  assert.notDeepEqual(await mailboxTag(kA, 7), await mailboxTag(kA, 8));
  const t = 10 * 600e3 + 5;
  const acc = await acceptedTags(kB, t, { epochMs: 600e3, window: 1 });
  assert.deepEqual(acc.map((x) => x.epoch), [9, 10, 11]);
  assert.throws(() => epochOf(0, 0), /epochMs/);
  // sin la clave: los bytes de las etiquetas son ~uniformes (χ² sobre 2000 épocas × 8 B, 255 g.l.)
  const c = new Array(256).fill(0);
  for (let e = 0; e < 2000; e++) for (const b of await mailboxTag(kA, e)) c[b]++;
  const exp = 16000 / 256, chi = c.reduce((s, x) => s + (x - exp) ** 2 / exp, 0);
  assert.ok(chi < 330, `χ²=${chi.toFixed(1)}`); // percentil 99,9 de χ²(255) ≈ 330
});

/* ── 5 · Relé con suelo de supervivencia ── */
test('invariante: hacer de relé nunca baja de la reserva para pedir ayuda (2000 cargas)', () => {
  for (let t = 0; t < 2000; t++) {
    const r = createSurvivalRelay({ energyJ: 1000 + rnd() * 50000, sosCostJ: 5 + rnd() * 20, sosReserveCount: 1 + Math.floor(rnd() * 10), idleW: rnd() * 0.05, horizonH: 1 + rnd() * 72 });
    for (let c = 0; c < 20; c++) {
      const q = Array.from({ length: Math.floor(rnd() * 30) }, (_, i) => ({ id: `${c}-${i}`, fromKey: `k${Math.floor(rnd() * 5)}`, kind: rnd() < 0.2 ? 'SAFETY' : 'MESSAGE', costJ: 1 + rnd() * 400 }));
      const before = r.energyJ;
      r.selectForContact(q);
      assert.ok(r.energyJ >= Math.min(before, r.reserveJ) - 1e-9, `ensayo ${t}: ${r.energyJ} < min(${before}, ${r.reserveJ})`);
    }
    // la petición propia sigue siendo posible si había energía para ella al empezar
    if (r.reserveJ <= r.energyJ) assert.equal(r.sendOwnSos().ok, true);
  }
});

test('prioridad: seguridad, luego reciprocidad demostrada, luego el resto; sin costes declarados no arranca', () => {
  const r = createSurvivalRelay({ energyJ: 1000, sosCostJ: 10, sosReserveCount: 10, idleW: 0, horizonH: 1 });
  r.creditReciprocity('vecina');
  const out = r.selectForContact([
    { id: 'otro', fromKey: 'x', kind: 'MESSAGE', costJ: 400 },
    { id: 'recip', fromKey: 'vecina', kind: 'MESSAGE', costJ: 400 },
    { id: 'retirada', fromKey: 'x', kind: 'SAFETY', costJ: 400 },
  ]);
  assert.deepEqual(out.sent.map((s) => s.id), ['retirada', 'recip']);
  assert.equal(out.skipped[0].reason, 'WOULD_BREACH_SURVIVAL_RESERVE');
  assert.throws(() => createSurvivalRelay({ energyJ: 1, sosReserveCount: 1, idleW: 0, horizonH: 1 }), /sosCostJ/);
});

test('contraprueba: con la misma cola, el relé ingenuo se come la reserva y el de supervivencia no', () => {
  const queue = Array.from({ length: 5 }, (_, i) => ({ id: `m${i}`, fromKey: 'x', kind: 'MESSAGE', costJ: 300 }));
  let naive = 1000; for (const m of queue) if (naive >= m.costJ) naive -= m.costJ; // reenvía mientras haya energía
  const r = createSurvivalRelay({ energyJ: 1000, sosCostJ: 20, sosReserveCount: 10, idleW: 0, horizonH: 1 }); // reserva 200 J
  r.selectForContact(queue);
  assert.ok(naive < r.reserveJ, `ingenuo deja ${naive} J < reserva ${r.reserveJ} J`);
  assert.ok(r.energyJ >= r.reserveJ, `supervivencia deja ${r.energyJ} J`);
});
