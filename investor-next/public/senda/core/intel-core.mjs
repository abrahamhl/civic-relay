/**
 * SENDA · Núcleo de inteligencia y verificación epistémica (adaptación del handoff «Zelda», 2026-12-01).
 *
 * Una sola columna vertebral para TODO lo que SENDA afirma (avisos de tráfico, emisores de radio, hallazgos de fuentes
 * públicas, vulnerabilidades): declaraciones inmutables con procedencia → gate de verificación sin cámara de eco →
 * análisis de hipótesis rivales (ACH) → compuerta de abogado del diablo. Sin dependencias (corre en Node y navegador).
 *
 * Estándares: Código del Almirantazgo / OTAN 6×6 (fiabilidad de la fuente A–F y credibilidad del dato 1–6 por
 * SEPARADO, FM 2-22.3 ap. B); ACH de Richards J. Heuer (1999): se ordena por INCONSISTENCIA, no por confirmación;
 * modelo de declaraciones al estilo FollowTheMoney (OCCRP). Reutiliza el grafo de dependencias de source-evidence.
 */
export const RELIABILITY = Object.freeze({ A: 'Completamente fiable', B: 'Normalmente fiable', C: 'Bastante fiable', D: 'Normalmente no fiable', E: 'No fiable', F: 'No se puede juzgar' });
export const CREDIBILITY = Object.freeze({ 1: 'Confirmado por otras fuentes', 2: 'Probablemente cierto', 3: 'Posiblemente cierto', 4: 'Dudoso', 5: 'Improbable', 6: 'No se puede juzgar' });
export const STATUS = Object.freeze(['RAW', 'VERIFIED_PRIMARY', 'CORROBORATED', 'HYPOTHESIS', 'REFUTED']);

const enc = new TextEncoder();
async function sha256Hex(s) { const b = await globalThis.crypto.subtle.digest('SHA-256', enc.encode(s)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); }

/**
 * Declaración inmutable. El id es determinista sobre (fuente, entidad, propiedad, valor): re-ejecutar una recolección
 * no duplica ni infla la corroboración. La valoración Almirantazgo es obligatoria y se guarda en dos campos.
 */
export async function makeStatement({ caseId, entityId, schemaType, property, value, source, admiralty, status = 'RAW', validFrom = null, validTo = null }) {
  if (!entityId || !property || value == null) throw new Error('makeStatement: faltan entidad, propiedad o valor');
  if (!source?.adapter || !source?.retrievedAt) throw new Error('makeStatement: la fuente necesita adapter y retrievedAt');
  if (!RELIABILITY[admiralty?.sourceReliability] || !CREDIBILITY[admiralty?.infoCredibility]) throw new Error('makeStatement: valoración Almirantazgo A–F / 1–6 obligatoria');
  if (!STATUS.includes(status)) throw new Error(`makeStatement: estado ${status} no válido`);
  const statementId = await sha256Hex(`${source.canonicalOrigin ?? source.uri ?? source.adapter}|${entityId}|${property}|${JSON.stringify(value)}`);
  return Object.freeze({ statementId, caseId: caseId ?? null, entityId, schemaType: schemaType ?? null, property, value, source: Object.freeze({ ...source }), admiralty: Object.freeze({ ...admiralty }), status, validFrom, validTo });
}

/** Une declaraciones por id: la repetida solo actualiza lastSeen (idempotencia). */
export function upsertStatements(store, stmts, now) {
  for (const s of stmts) { const prev = store.get(s.statementId); store.set(s.statementId, prev ? { ...prev, lastSeen: now } : { ...s, firstSeen: now, lastSeen: now }); }
  return store;
}

/**
 * Gate de verificación multifuente. Un hecho pasa a:
 *  - VERIFIED_PRIMARY si hay un artefacto primario reproducible (hash) de una fuente A o B;
 *  - CORROBORATED si hay ≥ 2 fuentes INDEPENDIENTES (tras agrupar por origen canónico y por dependencia declarada)
 *    con fiabilidad A–C y credibilidad 1–3.
 * Si no, se queda como estaba y se explica por qué. `dependsOn(a, b)` permite reutilizar el grafo de dependencias.
 */
export function verificationGate(stmts, { dependsOn = () => false } = {}) {
  const good = stmts.filter((s) => s.status !== 'REFUTED');
  const primary = good.find((s) => s.source.artifactSha256 && ['A', 'B'].includes(s.admiralty.sourceReliability));
  // Grupos independientes: mismo origen canónico o dependencia declarada → misma raíz (falsa corroboración evitada).
  const strong = good.filter((s) => ['A', 'B', 'C'].includes(s.admiralty.sourceReliability) && +s.admiralty.infoCredibility <= 3);
  const groups = [];
  for (const s of strong) {
    const key = s.source.canonicalOrigin ?? s.source.uri ?? s.source.adapter;
    const g = groups.find((x) => x.keys.some((k) => k === key || dependsOn(k, key) || dependsOn(key, s.source.adapter)));
    if (g) { g.keys.push(key); g.stmts.push(s.statementId); } else groups.push({ keys: [key], stmts: [s.statementId] });
  }
  const echo = groups.filter((g) => g.stmts.length > 1).map((g) => g.keys);
  if (primary) return { status: 'VERIFIED_PRIMARY', by: primary.statementId, independentSources: groups.length, echo };
  if (groups.length >= 2) return { status: 'CORROBORATED', independentSources: groups.length, echo };
  return { status: good.length ? good[0].status : 'RAW', independentSources: groups.length, echo, why: groups.length === 1 && strong.length > 1 ? 'varias fuentes pero un solo origen (cámara de eco)' : 'falta una segunda fuente independiente o un artefacto primario' };
}

const W = { HIGH: 2, MEDIUM: 1, LOW: 0.5 };
/**
 * ACH (Heuer): matriz evidencia × hipótesis con C (consistente), I (inconsistente), N (neutra / no aplica).
 * Gana la hipótesis con MENOS inconsistencias ponderadas por diagnosticidad. Sensibilidad: se retira cada fila y se
 * mira si cambia la ganadora (evidencia de la que depende la conclusión).
 */
export function achEvaluate({ hypotheses, rows }) {
  if (!(hypotheses?.length >= 2)) throw new Error('ACH: hacen falta al menos 2 hipótesis rivales');
  const score = (rs) => hypotheses.map((h) => ({ id: h.id, label: h.label, inconsistencies: rs.filter((r) => r.ratings[h.id] === 'I').length, weighted: rs.reduce((a, r) => a + (r.ratings[h.id] === 'I' ? (W[r.diagnosticity] ?? 1) : 0), 0) })).sort((a, b) => a.weighted - b.weighted || a.inconsistencies - b.inconsistencies);
  const ranking = score(rows), leader = ranking[0].id;
  const nonDiagnostic = rows.filter((r) => new Set(hypotheses.map((h) => r.ratings[h.id] ?? 'N')).size === 1).map((r) => r.statementId);
  const sensitive = rows.filter((_, i) => score(rows.filter((__, j) => j !== i))[0].id !== leader).map((r) => r.statementId);
  return { leader, ranking, tie: ranking.length > 1 && ranking[0].weighted === ranking[1].weighted, sensitiveTo: sensitive, nonDiagnostic };
}

/**
 * Compuerta de abogado del diablo: las N afirmaciones con peor relación evidencia/conclusión y qué falta para cerrarlas.
 * @param {Array<{id:string, text:string, gate:{status:string, independentSources:number}, stmts:any[]}>} claims
 */
export function redTeamGate(claims, { n = 3 } = {}) {
  const weakness = (c) => (c.gate.status === 'VERIFIED_PRIMARY' ? 0 : c.gate.status === 'CORROBORATED' ? 1 : 3) + (c.gate.independentSources < 2 ? 2 : 0) + (c.stmts.some((s) => +s.admiralty.infoCredibility >= 4) ? 1 : 0);
  return [...claims].sort((a, b) => weakness(b) - weakness(a)).slice(0, n).map((c) => ({
    id: c.id, text: c.text, weakness: weakness(c),
    gaps: [
      c.gate.independentSources < 2 && 'buscar una segunda fuente independiente (otro origen primario)',
      !c.stmts.some((s) => s.source.artifactSha256) && 'guardar un artefacto primario con hash (captura, fichero, registro)',
      c.gate.echo?.length && `las fuentes ${c.gate.echo.map((e) => e.join(' = ')).join('; ')} comparten origen`,
      c.stmts.some((s) => +s.admiralty.infoCredibility >= 4) && 'hay datos valorados como dudosos o peores',
    ].filter(Boolean),
    askAlternatives: 'Formula al menos 3 explicaciones alternativas y qué dato las descartaría.',
  }));
}

/**
 * Scope Guard: toda operación ACTIVA (escaneo, conexión, verificación) contra un objetivo exige lista blanca explícita.
 * Modo pasivo por defecto. Dominios: coincidencia por sufijo con frontera de etiqueta; IPv4: CIDR.
 */
export function createScopeGuard({ domains = [], cidrs = [], passiveOnly = true } = {}) {
  const ip2n = (ip) => ip.split('.').reduce((a, o) => (a << 8) + (+o & 255), 0) >>> 0;
  const nets = cidrs.map((c) => { const [ip, bits] = c.split('/'); const m = bits == null ? 0xffffffff : (bits === '0' ? 0 : (0xffffffff << (32 - +bits)) >>> 0); return { net: ip2n(ip) & m, m }; });
  const inScope = (target) => {
    const t = String(target).trim().toLowerCase().replace(/^https?:\/\//, '').split(/[/:]/)[0];
    if (/^\d+\.\d+\.\d+\.\d+$/.test(t)) return nets.some(({ net, m }) => (ip2n(t) & m) === net);
    return domains.some((d) => { d = d.toLowerCase().replace(/^\*\./, ''); return t === d || t.endsWith('.' + d); });
  };
  return {
    passiveOnly,
    check(target, { active = false } = {}) {
      if (active && passiveOnly) return { ok: false, code: 'ACTIVE_DISABLED', target };
      if (active && !inScope(target)) return { ok: false, code: 'SCOPE_VIOLATION', target };
      return { ok: true, target };
    },
  };
}
