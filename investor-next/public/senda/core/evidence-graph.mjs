// @ts-check
/**
 * SENDA · Grafo de evidencia: ¿por qué creemos algo, con cuántas fuentes independientes y quién lo contradice?
 *
 * Plataformas de análisis como Palantir Gotham organizan entidades, relaciones y documentos en una
 * ontología. Lo que aquí se añade es explicabilidad verificable: cada afirmación (sujeto, predicado,
 * objeto) se apoya en observaciones; cada observación tiene un linaje (de qué fuente original viene).
 * Dos observaciones que comparten raíz NO son independientes (una agencia que copia a otra). Con eso:
 *  - support(afirmación): número de raíces independientes y una JUSTIFICACIÓN MÍNIMA (una observación
 *    por raíz), al estilo de los sistemas de mantenimiento de la verdad (ATMS, de Kleer, 1986).
 *  - Contradicciones: mismo sujeto y predicado funcional con objetos distintos; se muestran las dos
 *    versiones con su apoyo, sin elegir ganador.
 *  - Estado: CONFIRMED_INDEPENDENT (≥ k raíces, k lo fija el comité), SINGLE_ROOT o CONTESTED.
 * No hay perfiles de personas: las entidades son lugares, infraestructuras, eventos y fuentes.
 */

/** @param {{functionalPredicates:string[], confirmRoots:number}} p */
export function createEvidenceGraph({ functionalPredicates, confirmRoots }) {
  if (!Array.isArray(functionalPredicates)) throw new TypeError('functionalPredicates requerido');
  if (!(Number.isInteger(confirmRoots) && confirmRoots >= 1)) throw new RangeError('confirmRoots (lo fija el comité) requerido');
  const functional = new Set(functionalPredicates);
  const parentOf = new Map(); // fuente → fuente de la que copia
  const obs = []; // {id, source, subject, predicate, object, atMs}

  const rootOf = (s) => { const seen = new Set(); while (parentOf.has(s) && !seen.has(s)) { seen.add(s); s = parentOf.get(s); } return s; };
  const claimKey = (s, p, o) => `${s}\u0001${p}\u0001${o}`;

  return {
    /** Declarar que `source` reproduce información de `upstream` (linaje). */
    derives(source, upstream) { if (source === upstream) throw new RangeError('una fuente no deriva de sí misma'); parentOf.set(source, upstream); },
    observe(o) {
      for (const k of ['id', 'source', 'subject', 'predicate', 'object']) if (o?.[k] == null) throw new TypeError(`observación sin ${k}`);
      obs.push({ ...o });
    },
    support(subject, predicate, object) {
      const mine = obs.filter((o) => claimKey(o.subject, o.predicate, o.object) === claimKey(subject, predicate, object));
      const byRoot = new Map();
      for (const o of mine) { const r = rootOf(o.source); if (!byRoot.has(r)) byRoot.set(r, o); }
      return { independentRoots: byRoot.size, minimalJustification: [...byRoot.values()].map((o) => o.id), observations: mine.length, roots: [...byRoot.keys()] };
    },
    assess(subject, predicate) {
      const objects = [...new Set(obs.filter((o) => o.subject === subject && o.predicate === predicate).map((o) => o.object))];
      const versions = objects.map((obj) => ({ object: obj, ...this.support(subject, predicate, obj) })).sort((a, b) => b.independentRoots - a.independentRoots);
      const contested = functional.has(predicate) && versions.length > 1;
      const top = versions[0];
      const status = !top ? 'NO_DATA' : contested ? 'CONTESTED' : top.independentRoots >= confirmRoots ? 'CONFIRMED_INDEPENDENT' : 'SINGLE_ROOT';
      return { subject, predicate, status, versions, committeeReview: ['Número de raíces independientes para dar por confirmado', 'Qué predicados son funcionales (un solo valor verdadero)'] };
    },
  };
}
