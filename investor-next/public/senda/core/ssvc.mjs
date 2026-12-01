/**
 * SENDA · SSVC (Stakeholder-Specific Vulnerability Categorization) con el árbol OFICIAL de CISA (Coordinator v2.0.3),
 * copiado de CERT/CC (data/ssvc/cisa_coordinator_2_0_3.csv, procedencia y SHA-256 en data/ssvc/PROCEDENCIA.json).
 *
 * Entradas del árbol: Exploitation (none · public poc · active), Automatable (yes · no), Technical Impact (partial ·
 * total), Mission and Well-Being Impact (low · medium · high). Salidas: track · track* · attend · act.
 * Veracidad: EPSS (FIRST) NO forma parte del árbol de CISA; se informa como contexto, nunca se mezcla en la decisión.
 * «active» se apoya en evidencia: el catálogo CISA KEV (Known Exploited Vulnerabilities). Sin una entrada, no hay
 * decisión: se devuelve SIN_DECIDIR con lo que falta (no se rellena nada por defecto).
 */
export const SSVC_TABLE_SOURCE = 'CERTCC/SSVC data/csv/cisa/cisa_coordinator_2_0_3.csv (sha256 b8ab4ac8…478d)';
export const CISA_TABLE = Object.freeze([
  ['none', 'no', 'partial', 'low', 'track'],
  ['none', 'no', 'partial', 'medium', 'track'],
  ['none', 'no', 'partial', 'high', 'track'],
  ['none', 'no', 'total', 'low', 'track'],
  ['none', 'no', 'total', 'medium', 'track'],
  ['none', 'no', 'total', 'high', 'track*'],
  ['none', 'yes', 'partial', 'low', 'track'],
  ['none', 'yes', 'partial', 'medium', 'track'],
  ['none', 'yes', 'partial', 'high', 'attend'],
  ['none', 'yes', 'total', 'low', 'track'],
  ['none', 'yes', 'total', 'medium', 'track'],
  ['none', 'yes', 'total', 'high', 'attend'],
  ['public poc', 'no', 'partial', 'low', 'track'],
  ['public poc', 'no', 'partial', 'medium', 'track'],
  ['public poc', 'no', 'partial', 'high', 'track*'],
  ['public poc', 'no', 'total', 'low', 'track'],
  ['public poc', 'no', 'total', 'medium', 'track*'],
  ['public poc', 'no', 'total', 'high', 'attend'],
  ['public poc', 'yes', 'partial', 'low', 'track'],
  ['public poc', 'yes', 'partial', 'medium', 'track'],
  ['public poc', 'yes', 'partial', 'high', 'attend'],
  ['public poc', 'yes', 'total', 'low', 'track'],
  ['public poc', 'yes', 'total', 'medium', 'track*'],
  ['public poc', 'yes', 'total', 'high', 'attend'],
  ['active', 'no', 'partial', 'low', 'track'],
  ['active', 'no', 'partial', 'medium', 'track'],
  ['active', 'no', 'partial', 'high', 'attend'],
  ['active', 'no', 'total', 'low', 'track'],
  ['active', 'no', 'total', 'medium', 'attend'],
  ['active', 'no', 'total', 'high', 'act'],
  ['active', 'yes', 'partial', 'low', 'attend'],
  ['active', 'yes', 'partial', 'medium', 'attend'],
  ['active', 'yes', 'partial', 'high', 'act'],
  ['active', 'yes', 'total', 'low', 'attend'],
  ['active', 'yes', 'total', 'medium', 'act'],
  ['active', 'yes', 'total', 'high', 'act'],
]);
const DOM = { exploitation: ['none', 'public poc', 'active'], automatable: ['no', 'yes'], technicalImpact: ['partial', 'total'], missionWellbeing: ['low', 'medium', 'high'] };

/** Decisión SSVC. Cada entrada lleva su base («KEV», «declarado por …») para que el informe diga de dónde sale. */
export function ssvcDecide(inputs) {
  const missing = Object.keys(DOM).filter((k) => !DOM[k].includes(inputs?.[k]));
  if (missing.length) return { decision: 'SIN_DECIDIR', missing, table: SSVC_TABLE_SOURCE };
  const i = CISA_TABLE.findIndex((r) => r[0] === inputs.exploitation && r[1] === inputs.automatable && r[2] === inputs.technicalImpact && r[3] === inputs.missionWellbeing);
  return { decision: CISA_TABLE[i][4], row: i, table: SSVC_TABLE_SOURCE };
}

/** Explotación según evidencia: KEV → active; PoC pública declarada → public poc; si no, none (con su base). */
export function exploitationFrom({ cve, kevCves, publicPoc = false }) {
  if (cve && kevCves?.has?.(cve)) return { value: 'active', basis: 'CISA_KEV' };
  if (publicPoc) return { value: 'public poc', basis: 'POC_PUBLICA_DECLARADA' };
  return { value: 'none', basis: kevCves ? 'NO_ESTA_EN_KEV' : 'KEV_NO_CONSULTADO' };
}
