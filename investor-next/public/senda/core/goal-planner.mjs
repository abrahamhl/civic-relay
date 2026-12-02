// @ts-check
/**
 * SENDA · Planificador de objetivos: declara QUÉ quieres conseguir y el sistema dice CÓMO, con qué módulo
 * y si es factible, a partir de fórmulas ya validadas en este repositorio.
 *
 * Objetivos soportados (cada uno invierte una relación ya comprobada contra simulación o prueba):
 *  - ALERT_REACH: que una alerta (o su retirada) llegue a una fracción f de N móviles en T minutos.
 *      Modelo SI logístico con k semillas: t(f, k) = (1/β)·ln( f(N−k) / (k(1−f)) ). Se busca el k mínimo.
 *      Validado en offline-alert-sim (t½ predicho 159/110/66 frente a 175/113/66 simulado).
 *  - DELIVER: que un mensaje k-de-n llegue antes del plazo con probabilidad ≥ p → DP exacto de
 *      deadline-redundancy con el cuantil inferior creíble de cada vía (assurance-loop).
 *  - BATTERY: aguantar H horas sin cargar → máximo ciclo de escucha (rendezvous.dutyForTarget).
 *  - COUNT_MISSING: error relativo objetivo del censo → registros del boceto: m = (1,04/ε)².
 * Toda salida declara supuestos y si el objetivo es FEASIBLE, INFEASIBLE (con el motivo) o NEEDS_DATA.
 * Ningún parámetro físico tiene valor por defecto: los declara quien pide el objetivo.
 */
import { minBudgetForTarget } from './deadline-redundancy.mjs';
import { dutyForTarget } from './rendezvous.mjs';
import { randomContacts, simulateAlertRace, POLICIES } from './offline-alert-sim.mjs';

function req(v, name, pred) {
  if (!pred(v)) throw new RangeError(`parámetro requerido y válido: ${name}`);
  return v;
}

/** Tiempo (min) del modelo SI logístico para alcanzar la fracción f con k semillas. */
export function siTimeToFraction({ N, k, f, contactsPerNodePerHour }) {
  const beta = contactsPerNodePerHour / 60;
  if (k / N >= f) return 0;
  return Math.log((f * (N - k)) / (k * (1 - f))) / beta;
}

/**
 * El modelo de campo medio da el k de partida; después el plan se COMPRUEBA por Monte Carlo con el
 * simulador (offline-alert-sim) y k sube hasta que el objetivo se cumple en al menos `confidence` de las
 * trazas simuladas. Motivo medido: el k del modelo solo cumplía en 22/40 trazas (el modelo predice la
 * media, no el caso desfavorable). El resultado es una SIMULACIÓN declarada, no una garantía de campo.
 */
export function planAlertReach({ N, fraction, withinMin, contactsPerNodePerHour, maxSeeds, confidence, simRuns, seedBase = 1000 }) {
  req(N, 'N', (v) => Number.isInteger(v) && v >= 2);
  req(fraction, 'fraction', (v) => v > 0 && v < 1);
  req(withinMin, 'withinMin', (v) => v > 0);
  req(contactsPerNodePerHour, 'contactsPerNodePerHour (declarado o medido)', (v) => v > 0);
  req(maxSeeds, 'maxSeeds (puntos de siembra disponibles)', (v) => Number.isInteger(v) && v >= 1);
  req(confidence, 'confidence (fracción de escenarios que deben cumplir)', (v) => v > 0 && v < 1);
  req(simRuns, 'simRuns', (v) => Number.isInteger(v) && v >= 10);
  const assumptions = ['Contactos de Poisson homogéneos con la tasa declarada (escenario, no medida)', 'Tráfico de seguridad con prioridad (G3)', `Plan comprobado en ${simRuns} simulaciones: es SIMULACIÓN, no garantía de campo`];
  let k0 = null;
  for (let k = 1; k <= Math.min(maxSeeds, N); k++) if (siTimeToFraction({ N, k, f: fraction, contactsPerNodePerHour }) <= withinMin) { k0 = k; break; }
  if (k0 == null) {
    const best = siTimeToFraction({ N, k: Math.min(maxSeeds, N), f: fraction, contactsPerNodePerHour });
    return { goal: 'ALERT_REACH', status: 'INFEASIBLE', reason: `Ni el modelo optimista llega: ${best.toFixed(0)} min > ${withinMin} min con ${maxSeeds} puntos`, seeds: null, module: 'offline-alert (OAL1)', assumptions };
  }
  const need = Math.ceil(fraction * N);
  const successRate = (k) => {
    let ok = 0;
    for (let r = 0; r < simRuns; r++) {
      const contacts = randomContacts({ n: N, horizonMin: withinMin, contactsPerNodePerHour, seed: seedBase + r });
      const sources = Array.from({ length: k }, (_, i) => Math.floor((i * N) / k));
      const res = simulateAlertRace({ n: N, contacts, horizonMin: withinMin, alert: { source: 0, atMin: 0, ttlMin: 360 }, retraction: { sources, atMin: 0 }, background: { count: 0, seed: r }, capacity: 1, policy: POLICIES.PRIORITY_TOMBSTONE });
      if (res.retractionArrival.filter((t) => t <= withinMin).length >= need) ok++;
    }
    return ok / simRuns;
  };
  for (let k = k0; k <= Math.min(maxSeeds, N); k++) {
    const rate = successRate(k);
    if (rate >= confidence) return { goal: 'ALERT_REACH', status: 'FEASIBLE', seeds: k, modelSeeds: k0, simulatedSuccess: +rate.toFixed(3), predictedMin: +siTimeToFraction({ N, k, f: fraction, contactsPerNodePerHour }).toFixed(1), module: 'offline-alert (OAL1) + siembra en k puntos', assumptions };
  }
  return { goal: 'ALERT_REACH', status: 'INFEASIBLE', reason: `Con ${maxSeeds} puntos no se alcanza la confianza ${confidence} en simulación`, seeds: null, modelSeeds: k0, module: 'offline-alert (OAL1)', assumptions };
}

/** @param {{paths:{id:string, successLower:number, latencyMs:number}[], k:number, deadlineMs:number, probability:number}} p */
export function planDeliver({ paths, k, deadlineMs, probability }) {
  req(paths, 'paths (con cuantil inferior creíble de cada vía)', (v) => Array.isArray(v) && v.length > 0 && v.every((x) => x.successLower > 0 && x.successLower < 1));
  const r = /** @type {any} */ (minBudgetForTarget({ paths: paths.map((x) => ({ id: x.id, successProbability: x.successLower, latencyMs: x.latencyMs })), k, target: probability, deadlineMs }));
  return r.feasible
    ? { goal: 'DELIVER', status: 'FEASIBLE', fragments: r.minBudget, perPath: r.counts.filter((c) => c.count > 0).map((c) => ({ id: c.id, count: c.count })), promised: +r.probability.toFixed(4), module: 'deadline-redundancy + assurance-loop', assumptions: ['Probabilidades = cuantil inferior creíble (auditor de promesas)', 'Fallos independientes por fragmento'] }
    : { goal: 'DELIVER', status: 'INFEASIBLE', reason: 'Ningún reparto alcanza la probabilidad pedida antes del plazo con las vías disponibles', module: 'deadline-redundancy', assumptions: [] };
}

export function planBattery({ targetHours, batteryWh, baseW, listenW }) {
  if ([batteryWh, baseW, listenW].some((v) => v == null)) return { goal: 'BATTERY', status: 'NEEDS_DATA', reason: 'Faltan consumos medidos del móvil (batería, reposo, escucha): no se inventan', module: 'rendezvous' };
  const d = dutyForTarget({ batteryWh, baseW, listenW, txJoulesPerHour: 0, targetHours });
  return d == null
    ? { goal: 'BATTERY', status: 'INFEASIBLE', reason: 'Ni sin escuchar se llega a esas horas', module: 'rendezvous' }
    : { goal: 'BATTERY', status: 'FEASIBLE', dutyCycle: +d.toFixed(4), module: 'rendezvous (citas a ciegas)', assumptions: ['Consumos declarados por quien pide el objetivo', 'Sin emitir'] };
}

export function planCountMissing({ relativeError }) {
  req(relativeError, 'relativeError', (v) => v > 0 && v < 1);
  const m = 2 ** Math.ceil(Math.log2((1.04 / relativeError) ** 2));
  return { goal: 'COUNT_MISSING', status: 'FEASIBLE', registers: m, sketchBytes: m, module: 'welfare-census (con este tamaño) + capture-recapture',
    assumptions: ['Error del recuento simple: 1,04/√m', 'Para «los que faltan» el error es mayor: la intersección amplifica el ruido (medido: ±45 % con 256 B)'] };
}

/** Entrada única: objetivo declarativo → plan. */
export function planGoal(goal) {
  switch (goal?.type) {
    case 'ALERT_REACH': return planAlertReach(goal);
    case 'DELIVER': return planDeliver(goal);
    case 'BATTERY': return planBattery(goal);
    case 'COUNT_MISSING': return planCountMissing(goal);
    default: return { status: 'UNSUPPORTED_GOAL', supported: ['ALERT_REACH', 'DELIVER', 'BATTERY', 'COUNT_MISSING'] };
  }
}
