// Simulador DTN de la Especificación Maestra (pasos 3): SIMULACIÓN DECLARADA, no medida de campo.
// Usa los nodos reales de dtn-state.mjs (firma Ed25519, CBOR determinista, CRL, cuotas). Todo lo que no
// viene de la especificación es un PARÁMETRO DE ESCENARIO y se escribe en el informe junto al resultado.
import { STATE } from '../src/dtn-state.mjs';
import { decode } from '../src/cbor-det.mjs';
import { SEED, rng, issuer, ring, node, capBundle, crlBundle, shardBundles, T0 } from './_senda-fixtures.mjs';

const C = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; };
/** P(recibir ≥ k de n) con pérdida independiente p (binomial exacta). */
export const rsAnalytic = (k, n, p) => { let s = 0; for (let j = k; j <= n; j++) s += C(n, j) * (1 - p) ** j * p ** (n - j); return s; };

/** Canal de Gilbert-Elliott: estado bueno (sin pérdida) / malo (pérdida total). Parámetros de escenario. */
export function gilbertElliott(r, { pGB, pBG }) {
  let bad = r() < pGB / (pGB + pBG); // arranque en la distribución estacionaria
  return () => { const lost = bad; bad = bad ? r() >= pBG : r() < pGB; return lost; };
}

/** A · enlace con fragmentos RS: Monte Carlo frente a la binomial exacta, y comprobación con nodos reales. */
export async function linkRs({ k, m, losses, trials, realTrials, burst }) {
  const r = rng(SEED), n = k + m, out = [];
  const a = await issuer(1);
  const inner = await capBundle(a, { msgId: 'RS', areaGeohash: Array.from({ length: 30 }, (_, i) => `g${i}`) });
  const shards = await shardBundles(a, inner, k, m);
  const runReal = async (lostFn) => {
    let ok = 0;
    for (let t = 0; t < realTrials; t++) {
      const { n: nd } = node(ring(a));
      for (let i = 0; i < n; i++) if (!lostFn()) await nd.ingest(shards[i]);
      if (nd.active().length === 1) ok++;
    }
    return ok / realTrials;
  };
  for (const p of losses) {
    let ok = 0; for (let t = 0; t < trials; t++) { let got = 0; for (let i = 0; i < n; i++) if (r() >= p) got++; if (got >= k) ok++; }
    out.push({ channel: 'UNIFORME', p, monteCarlo: ok / trials, analytic: rsAnalytic(k, n, p), realNodes: await runReal(() => r() < p) });
  }
  if (burst) {
    const mean = burst.pGB / (burst.pGB + burst.pBG);
    let ok = 0; for (let t = 0; t < trials; t++) { const ch = gilbertElliott(r, burst); let got = 0; for (let i = 0; i < n; i++) if (!ch()) got++; if (got >= k) ok++; }
    const ch2 = () => gilbertElliott(r, burst);
    let real = 0; for (let t = 0; t < realTrials; t++) { const ch = ch2(); const { n: nd } = node(ring(a)); for (let i = 0; i < n; i++) if (!ch()) await nd.ingest(shards[i]); if (nd.active().length === 1) real++; }
    out.push({ channel: 'RAFAGAS_GILBERT_ELLIOTT', meanLoss: mean, meanBurstLen: 1 / burst.pBG, params: burst, monteCarlo: ok / trials, uniformSameMeanAnalytic: rsAnalytic(k, n, mean), realNodes: real / realTrials });
  }
  return { k, m, trials, realTrials, rows: out };
}

/**
 * B · red epidémica: N nodos, en cada ronda cada nodo contacta con un par al azar con probabilidad q; cada bundle
 * transferido se pierde con probabilidad p (o según Gilbert-Elliott). Opcional: partición en dos mitades
 * durante [from, to) y alerta falsa firmada con una clave robada + CRL en la otra mitad.
 */
export async function epidemic({ nodes, rounds, q, p, burst, roundSec, partition, seed = SEED }) {
  const r = rng(seed);
  const root = await issuer(1, 'ROOT'), auth = await issuer(1), stolen = await issuer(1);
  const kr = ring(root, auth, stolen);
  const N = Array.from({ length: nodes }, () => node(kr, { t: T0 }));
  const half = (i) => (i < nodes / 2 ? 0 : 1);
  const chan = burst ? Array.from({ length: nodes * nodes }, () => gilbertElliott(r, burst)) : null;
  const lost = (i, j) => (chan ? chan[i * nodes + j]() : r() < p);
  const real = await capBundle(auth, { msgId: 'REAL' }, { issuedAt: T0, expiresAt: T0 + rounds * roundSec * 2 });
  await N[0].n.ingest(real);
  let fake = null, crl = null;
  const series = [];
  let bytesSent = 0, transfers = 0, lostCount = 0;
  for (let t = 0; t < rounds; t++) {
    for (const x of N) x.clock.t = T0 + t * roundSec;
    if (partition && t === partition.injectFakeAt) {
      fake = await capBundle(stolen, { msgId: 'FALSA' }, { issuedAt: T0 + t * roundSec, expiresAt: T0 + rounds * roundSec * 2 });
      await N[nodes - 1].n.ingest(fake);
    }
    if (partition && t === partition.crlAt) {
      crl = await crlBundle(root, 1, [{ kid: stolen.kid, revokedFrom: T0 + partition.compromiseRound * roundSec, reason: 1 }], { issuedAt: T0 + t * roundSec });
      await N[0].n.ingest(crl);
    }
    const isolated = partition && t >= partition.from && t < partition.to;
    const queues = await Promise.all(N.map((x) => x.n.forwardQueue({ ephemeralSenderId: crypto.getRandomValues(new Uint8Array(8)), routeBloomAdd: (b) => b })));
    for (let i = 0; i < nodes; i++) {
      if (r() >= q) continue;
      let j = Math.floor(r() * (nodes - 1)); if (j >= i) j++;
      if (isolated && half(i) !== half(j)) continue;
      for (const b of queues[i]) { transfers++; bytesSent += b.length; if (lost(i, j)) lostCount++; else await N[j].n.ingest(b); }
    }
    const st = (id) => N.map((x) => x.n.record(`urn:test:auth\n${id}`)?.state ?? null);
    const realS = st('REAL'), fakeS = st('FALSA');
    series.push({ round: t, real: realS.filter((s) => s === STATE.ACTIVE_VALIDATED).length, fakeActive: fakeS.filter((s) => s === STATE.ACTIVE_VALIDATED).length, fakeRevoked: fakeS.filter((s) => s === STATE.REVOKED).length, crl: N.filter((x) => x.n.crlSeq >= 1).length });
  }
  const first = (f) => { const e = series.find(f); return e ? e.round : null; };
  return {
    nodes, rounds, q, p: burst ? null : p, burst: burst ?? null, roundSec, partition: partition ?? null,
    roundAllReal: first((s) => s.real === nodes), roundHalfReal: first((s) => s.real >= nodes / 2),
    roundAllCrl: partition ? first((s) => s.crl === nodes) : null,
    roundNoFakeActive: partition ? first((s) => s.round > (partition.injectFakeAt ?? 0) && s.fakeActive === 0 && s.crl === nodes) : null,
    maxFakeActive: Math.max(...series.map((s) => s.fakeActive)),
    transfers, lostTransfers: lostCount, bytesSent, series,
  };
}
