// @ts-check
/**
 * SENDA · Traza de un mensaje: «¿dónde está mi mensaje?», contestado solo con pruebas.
 *
 * Une piezas existentes en una línea de tiempo honesta:
 *  - custody-receipt.mjs: recibos de custodia FIRMADOS por cada portador (ya verificados por quien llama).
 *  - courier.mjs: acuse SNA1 del destinatario (entrega) y pérdida demostrada por hueco.
 *  - route-class.mjs: la clase de la ruta es la de su eslabón más débil.
 * Estados, por orden: PREPARADO → EN_CUSTODIA (n portadores, último en t) → ENTREGADO | PERDIDO.
 * Reglas: ENTREGADO solo con acuse verificado; PERDIDO solo con evidencia positiva; sin evidencia nueva
 * se dice «sin noticias desde t» en vez de inventar un estado. Los portadores se muestran por su huella
 * truncada (seudónimo), nunca por nombre: la traza sirve para saber del mensaje, no de las personas.
 */

/**
 * @param {{createdAtMs:number,
 *   custody:{carrierFingerprint:string, atMs:number, verified:boolean}[],
 *   ack?:{atMs:number, verified:boolean}|null,
 *   lostEvidence?:{atMs:number, kind:'SACK_GAP'|'DEADLINE_WITH_LATER_ACK'}|null,
 *   nowMs:number, deadlineMs?:number|null}} m
 */
export function traceMessage(m) {
  if (!Number.isFinite(m?.createdAtMs) || !Number.isFinite(m?.nowMs)) throw new TypeError('createdAtMs y nowMs requeridos');
  const events = [{ atMs: m.createdAtMs, state: 'PREPARADO', detail: 'Cifrado y listo en tu móvil' }];
  const rejected = (m.custody ?? []).filter((c) => !c.verified).length;
  const hops = (m.custody ?? []).filter((c) => c.verified).sort((a, b) => a.atMs - b.atMs);
  hops.forEach((c, i) => events.push({ atMs: c.atMs, state: 'EN_CUSTODIA', detail: `Portador ${i + 1} (${c.carrierFingerprint.slice(0, 8)}…) firmó que lo lleva` }));
  let state = hops.length ? 'EN_CUSTODIA' : 'PREPARADO';
  if (m.ack?.verified) { events.push({ atMs: m.ack.atMs, state: 'ENTREGADO', detail: 'El móvil del destinatario lo abrió y lo acusó (✓✓)' }); state = 'ENTREGADO'; }
  else if (m.lostEvidence) { events.push({ atMs: m.lostEvidence.atMs, state: 'PERDIDO', detail: m.lostEvidence.kind === 'SACK_GAP' ? 'Llegó un mensaje posterior y este no: se perdió' : 'Venció el plazo y llegó uno posterior' }); state = 'PERDIDO'; }
  const last = events.at(-1).atMs;
  const silentMin = Math.round((m.nowMs - last) / 60000);
  const overdue = m.deadlineMs != null && state !== 'ENTREGADO' && m.nowMs > m.deadlineMs;
  return {
    state, events,
    summary: state === 'ENTREGADO' ? 'Entregado y confirmado'
      : state === 'PERDIDO' ? 'Se perdió por el camino: reenvíalo'
        : `${state === 'EN_CUSTODIA' ? `En manos de ${hops.length} portador(es)` : 'Aún en tu móvil'} · sin noticias desde hace ${silentMin} min${overdue ? ' · plazo vencido' : ''}`,
    unverifiedCustodyIgnored: rejected,
  };
}
