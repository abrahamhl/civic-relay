// @ts-check
/**
 * SENDA · Bucle cerrado de entrega con plazo y AUDITOR DE PROMESAS.
 *
 * Une piezas que ya existían por separado y añade la que faltaba:
 *  1. deadline-redundancy.mjs: DP exacto (poda FSD) que reparte fragmentos k-de-n entre vías para
 *     maximizar P(≥k antes del plazo).
 *  2. delivery-assurance.mjs: posterior Beta-Binomial de cada vía y su cuantil inferior creíble.
 *  3. courier.mjs: acuses SNA1 (entrega demostrada) y pérdidas por hueco (pérdida demostrada).
 *  4. NUEVO: cada plan es una PROMESA («llegará antes de T con probabilidad ≥ p»). Se registra, se
 *     resuelve con lo que pasó y se audita con Wilson + binomial exacto (calibration-stats.mjs). Si el
 *     sistema promete más de lo que cumple (infracobertura significativa), se vuelve más conservador
 *     SOLO (sube la credibilidad del cuantil) y lo deja escrito. Es la defensa contra la falsa
 *     seguridad: no basta con calcular bien, hay que comprobar que lo calculado se cumple.
 *
 * Reglas de evidencia: solo cuentan un acuse autenticado (éxito) y una pérdida demostrada por hueco o
 * plazo vencido con acuse posterior (fallo). «Sin acuse todavía» no es un fallo: no se cuenta.
 */
import { minBudgetForTarget } from './deadline-redundancy.mjs';
import { posteriorReliability } from './delivery-assurance.mjs';
import { coverageReport } from './calibration-stats.mjs';

export const EVIDENCE = Object.freeze({ AUTHENTICATED_ACK: 'AUTHENTICATED_ACK', GAP_LOSS: 'GAP_LOSS' });
/** Escalera de credibilidad: cada infracobertura demostrada sube un peldaño (cuantil más bajo). */
export const CREDIBILITY_LADDER = Object.freeze([0.8, 0.9, 0.95, 0.99, 0.999]);

function req(v, name, pred) {
  if (!pred(v)) throw new RangeError(`parámetro requerido y válido: ${name}`);
  return v;
}

/**
 * @param {{paths:{id:string, p0:number, latencyMs:number}[], priorStrength:number, k:number,
 *   deadlineMs:number, target:number, failureModel:'INDEPENDENT_SHARDS'|'CORRELATED_PATH_OUTAGE',
 *   startCredibilityIndex?:number, auditEvery:number}} p
 *   p0: valor de planificación DECLARADO por vía (se corrige con los acuses).
 */
export function createAssuranceLoop(p) {
  const paths = req(p.paths, 'paths', (v) => Array.isArray(v) && v.length > 0 && v.every((x) => x.id && x.p0 > 0 && x.p0 < 1 && Number.isFinite(x.latencyMs)));
  const priorStrength = req(p.priorStrength, 'priorStrength (pseudo-observaciones del valor declarado)', (v) => Number.isFinite(v) && v > 0);
  const k = req(p.k, 'k', (v) => Number.isInteger(v) && v >= 1);
  const deadlineMs = req(p.deadlineMs, 'deadlineMs', (v) => Number.isFinite(v) && v > 0);
  const target = req(p.target, 'target', (v) => Number.isFinite(v) && v > 0 && v < 1);
  const failureModel = req(p.failureModel, 'failureModel', (v) => v === 'INDEPENDENT_SHARDS' || v === 'CORRELATED_PATH_OUTAGE');
  const auditEvery = req(p.auditEvery, 'auditEvery', (v) => Number.isInteger(v) && v >= 10);
  let level = p.startCredibilityIndex ?? 1;
  const stats = new Map(paths.map((x) => [x.id, { s: 0, f: 0 }]));
  const promises = new Map();
  const log = [];
  let resolvedSinceAudit = 0;

  function observe(pathId, evidence) {
    const st = stats.get(pathId);
    if (!st) return { ok: false, reason: 'UNKNOWN_PATH' };
    if (evidence === EVIDENCE.AUTHENTICATED_ACK) st.s++;
    else if (evidence === EVIDENCE.GAP_LOSS) st.f++;
    else return { ok: false, reason: 'EVIDENCE_NOT_ACCEPTED' }; // p. ej. «sin acuse todavía»
    return { ok: true };
  }

  function beliefs() {
    const cred = CREDIBILITY_LADDER[level];
    return paths.map((x) => {
      const st = stats.get(x.id);
      const post = posteriorReliability({ p0: x.p0, successes: st.s, failures: st.f, priorStrength, credibility: cred });
      return { id: x.id, latencyMs: x.latencyMs, mean: post.mean, lower: post.lower, observations: post.observations };
    });
  }

  /** Plan con el cuantil inferior creíble (no con la media) y presupuesto mínimo para el objetivo. */
  function plan() {
    const b = beliefs();
    const r = minBudgetForTarget({ paths: b.map((x) => ({ id: x.id, successProbability: x.lower, latencyMs: x.latencyMs })), k, target, deadlineMs, failureModel });
    return { ...r, credibility: CREDIBILITY_LADDER[level], plannedWith: 'LOWER_CREDIBLE_QUANTILE', beliefs: b };
  }

  function promise(messageId, promisedProbability) {
    req(promisedProbability, 'promisedProbability', (v) => Number.isFinite(v) && v >= 0 && v <= 1);
    promises.set(messageId, { promisedProbability, outcome: null });
  }

  /** Se resuelve SOLO con evidencia: entregado antes del plazo (acuse) o no (plazo vencido). */
  function resolve(messageId, deliveredByDeadline) {
    const pr = promises.get(messageId);
    if (!pr || pr.outcome !== null) return { ok: false };
    pr.outcome = !!deliveredByDeadline;
    resolvedSinceAudit++;
    if (resolvedSinceAudit >= auditEvery) { resolvedSinceAudit = 0; return { ok: true, audit: audit() }; }
    return { ok: true };
  }

  function audit() {
    const done = [...promises.values()].filter((x) => x.outcome !== null);
    if (done.length < 1) return { verdict: 'SIN_DATOS' };
    const kept = done.filter((x) => x.outcome).length;
    const promised = done.reduce((a, x) => a + x.promisedProbability, 0) / done.length;
    const rep = coverageReport(kept, done.length, Math.min(0.999, Math.max(0.001, promised)));
    let action = 'NONE';
    if (rep.verdict === 'INFRACOBERTURA' && level < CREDIBILITY_LADDER.length - 1) {
      level++;
      action = `MORE_CONSERVATIVE: credibilidad ${CREDIBILITY_LADDER[level - 1]} → ${CREDIBILITY_LADDER[level]}`;
      promises.clear(); // nueva etapa: se audita la política nueva por separado
    }
    const entry = { atResolved: done.length, promisedMean: +promised.toFixed(3), report: rep, action };
    log.push(entry);
    return entry;
  }

  return { observe, plan, promise, resolve, audit, beliefs, get credibility() { return CREDIBILITY_LADDER[level]; }, get auditLog() { return log; } };
}
