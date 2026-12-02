/**
 * Antigüedad de una instantánea de evidencia (auditoría P2-5). Una instantánea nunca es un feed en vivo:
 * la interfaz debe decir cuánto tiempo tiene. Sin fecha válida → UNKNOWN, nunca «reciente».
 */
export function snapshotFreshness(generatedAtUTC, nowMs = Date.now(), { staleAfterDays = 7 } = {}) {
  const t = typeof generatedAtUTC === 'string' ? Date.parse(generatedAtUTC) : NaN;
  if (!Number.isFinite(t)) return { state: 'UNKNOWN', ageDays: null, label: 'Instantánea sin fecha verificable: trátala como antigua.' };
  const ageDays = Math.max(0, Math.floor((nowMs - t) / 86_400_000));
  const state = ageDays > staleAfterDays ? 'STALE' : 'SNAPSHOT';
  const when = ageDays === 0 ? 'de hoy' : ageDays === 1 ? 'de hace 1 día' : `de hace ${ageDays} días`;
  return { state, ageDays, label: `Instantánea ${when} (${new Date(t).toISOString().slice(0, 10)}): no es un dato en vivo${state === 'STALE' ? '; puede estar desactualizada' : ''}.` };
}

/** Props de teclado para filas seleccionables (Enter/Espacio = clic). */
export function selectableRowProps(onSelect, selected) {
  return {
    tabIndex: 0,
    role: 'button',
    'aria-pressed': Boolean(selected),
    onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); } },
  };
}
