// Experimento declarado (basis SIMULATION): exposición a una alerta retirada según la política de difusión.
// Escenario: parámetros elegidos para ilustrar, SIN fuente de campo. Cambiarlos cambia las cifras.
import { writeFileSync, mkdirSync } from 'node:fs';
import { randomContacts, simulateAlertRace, foremostArrival, POLICIES } from '../src/offline-alert-sim.mjs';
const SCENARIO = { n: 200, horizonMin: 480, contactsPerNodePerHour: 2, capacity: 1, background: 10, alertTtlMin: 240, retractionAtMin: 20, runs: 100, label: 'ESCENARIO_DECLARADO_SIN_FUENTE_DE_CAMPO' };
const agg = {};
for (const policy of Object.values(POLICIES)) agg[policy] = { stale: [], nodes: [], optimalR: 0, lat: [], before: [] };
for (let seed = 1; seed <= SCENARIO.runs; seed++) {
  const contacts = randomContacts({ n: SCENARIO.n, horizonMin: SCENARIO.horizonMin, contactsPerNodePerHour: SCENARIO.contactsPerNodePerHour, seed });
  const best = foremostArrival(SCENARIO.n, contacts, 1, SCENARIO.retractionAtMin);
  for (const policy of Object.values(POLICIES)) {
    const r = simulateAlertRace({ n: SCENARIO.n, contacts, horizonMin: SCENARIO.horizonMin, alert: { source: 0, atMin: 0, ttlMin: SCENARIO.alertTtlMin }, retraction: { source: 1, atMin: SCENARIO.retractionAtMin }, background: { count: SCENARIO.background, seed }, capacity: SCENARIO.capacity, policy });
    agg[policy].stale.push(r.staleNodeMinutes); agg[policy].nodes.push(r.nodesEverStale); agg[policy].lat.push(r.alertMeanLatencyMin ?? NaN); agg[policy].before.push(r.reachedAlertBeforeRetraction);
    if (r.retractionArrival.every((t, i) => t === best[i])) agg[policy].optimalR++;
  }
}
// Experimento 2: retirada sembrada desde k puntos (política SENDA). Predicción del modelo SI logístico:
// el retraso de la retirada se reduce ≈ ln(k)/β, con β = contactos por móvil y hora.
const seeds = {};
for (const k of [1, 5, 20]) {
  const st = [], half = [];
  for (let seed = 1; seed <= SCENARIO.runs; seed++) {
    const contacts = randomContacts({ n: SCENARIO.n, horizonMin: SCENARIO.horizonMin, contactsPerNodePerHour: SCENARIO.contactsPerNodePerHour, seed });
    const sources = Array.from({ length: k }, (_, i) => 1 + i * Math.floor((SCENARIO.n - 1) / k));
    const r = simulateAlertRace({ n: SCENARIO.n, contacts, horizonMin: SCENARIO.horizonMin, alert: { source: 0, atMin: 0, ttlMin: SCENARIO.alertTtlMin }, retraction: { sources, atMin: SCENARIO.retractionAtMin }, background: { count: SCENARIO.background, seed }, capacity: SCENARIO.capacity, policy: POLICIES.PRIORITY_TOMBSTONE });
    st.push(r.staleNodeMinutes);
    const arr = r.retractionArrival.filter(Number.isFinite).sort((a, b) => a - b);
    half.push(arr.length >= SCENARIO.n / 2 ? arr[Math.floor(SCENARIO.n / 2) - 1] - SCENARIO.retractionAtMin : NaN);
  }
  seeds[k] = { staleNodeMinutesMean: +(st.reduce((a, b) => a + b, 0) / st.length).toFixed(1), minutesToHalfPopulationMean: +(half.filter(Number.isFinite).reduce((a, b) => a + b, 0) / half.filter(Number.isFinite).length).toFixed(1) };
}
const beta = SCENARIO.contactsPerNodePerHour / 60;
// Modelo SI logístico con mezcla homogénea: t½(k) = (1/β)·ln((N−k)/k). Es una aproximación de campo medio:
// con una sola semilla el arranque es estocástico y tarda más (conocido en epidemias).
const prediction = Object.fromEntries([1, 5, 20].map((k) => [`halfPopulationMin_k${k}`, +(Math.log((SCENARIO.n - k) / k) / beta).toFixed(1)]));
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const out = { basis: 'SIMULATION', generatedAt: new Date().toISOString(), scenario: SCENARIO, results: {}, retractionSeeds: { measuredInSimulation: seeds, logisticPrediction: prediction, measuredSavedMin_k5_vs_k1: +(seeds[1].minutesToHalfPopulationMean - seeds[5].minutesToHalfPopulationMean).toFixed(1), measuredSavedMin_k20_vs_k1: +(seeds[1].minutesToHalfPopulationMean - seeds[20].minutesToHalfPopulationMean).toFixed(1) } };
for (const [k, v] of Object.entries(agg)) out.results[k] = { staleNodeMinutesMean: +mean(v.stale).toFixed(1), staleNodeMinutesP90: +q(v.stale, 0.9).toFixed(1), nodesEverStaleMean: +mean(v.nodes).toFixed(1), runsWithOptimalRetraction: `${v.optimalR}/${SCENARIO.runs}`, alertMeanLatencyMin: +mean(v.lat).toFixed(1), reachedAlertBeforeRetractionMean: +mean(v.before).toFixed(1) };
mkdirSync(new URL('../../../evidence/senda/', import.meta.url), { recursive: true });
writeFileSync(new URL('../../../evidence/senda/offline-alert-race.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify({ results: out.results, retractionSeeds: out.retractionSeeds }, null, 2));
