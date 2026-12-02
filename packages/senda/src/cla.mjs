// @ts-check
/**
 * SENDA · B06 — Contrato común de la Convergence Layer (CLA).
 *
 * Un adaptador de transporte declara qué soporta, qué está disponible ahora, qué peer
 * ha verificado y hasta dónde ha llegado un fragmento. El contrato impide tres mentiras
 * frecuentes:
 *   1. "soportado" presentado como "disponible";
 *   2. "aceptado por el driver" presentado como "entregado";
 *   3. un adaptador que devuelve `remoteConfirmed: true` sin acuse del destino.
 *
 * `send()` es a nivel de salto. No descuenta copias DTN: la reserva/commit sigue en
 * `bundle.mjs` (`reserveFor`/`commit`/`rollback`) y el acuse remoto en `delivery-state.mjs`.
 */

export const BEARER_STATES = Object.freeze([
  'SUPPORTED', 'AVAILABLE', 'PEER_DISCOVERED', 'PEER_VERIFIED', 'LINK_CONNECTED',
  'DRIVER_ACCEPTED', 'FRAGMENT_VALIDATED', 'CUSTODY_PERSISTED', 'CUSTODY_CONFIRMED',
  'REASSEMBLED', 'APP_DELIVERED', 'REMOTE_CONFIRMED',
]);

export const BEARER_STATE_RANK = Object.freeze(Object.fromEntries(BEARER_STATES.map((s, i) => [s, i])));

export const BEARER_FLAGS = Object.freeze([
  'supported', 'available', 'peerDiscovered', 'peerVerified', 'linkConnected',
  'driverAccepted', 'fragmentValidated', 'custodyPersisted', 'custodyConfirmed',
  'reassembled', 'appDelivered', 'remoteAckVerified',
]);

export const AVAILABILITY = Object.freeze(['AVAILABLE', 'UNAVAILABLE', 'PERMISSION_REQUIRED', 'HARDWARE_ABSENT', 'UNVERIFIED']);

const EPISTEMIC = Object.freeze(['VERIFIED_LIVE', 'OBSERVED_RECENT', 'OBSERVED_STALE', 'SIMULATED_MODEL', 'UNVERIFIED', 'UNKNOWN']);
const SELECTABLE = new Set(['VERIFIED_LIVE', 'OBSERVED_RECENT']);

const isNonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;
const isPos = (v) => Number.isFinite(v) && v > 0;
const isNonNeg = (v) => Number.isFinite(v) && v >= 0;

export class ClaContractError extends Error {
  constructor(code, message) {
    super(message ? `${code}: ${message}` : code);
    this.name = 'ClaContractError';
    this.code = code;
  }
}

/**
 * Deriva el estado real del portador a partir de flags booleanos.
 * Si un flag tardío está activo sin sus prerrequisitos, se marca `consistent:false`
 * y NO se promociona el estado (fallo seguro).
 *
 * @param {Record<string, boolean>} flags
 * @returns {{state:string, rank:number, consistent:boolean, missing:string[], remoteConfirmed:boolean}}
 */
export function deriveBearerState(flags = {}) {
  if (!flags || typeof flags !== 'object' || Array.isArray(flags)) throw new ClaContractError('BAD_FLAGS');
  const missing = [];
  let last = -1;
  let inconsistent = false;
  for (let i = 0; i < BEARER_FLAGS.length; i++) {
    if (flags[BEARER_FLAGS[i]] !== true) { missing.push(BEARER_FLAGS[i]); continue; }
    const prevMissing = [];
    for (let j = 0; j < i; j++) if (flags[BEARER_FLAGS[j]] !== true) prevMissing.push(BEARER_FLAGS[j]);
    if (prevMissing.length) {
      // Flag activo con prerrequisitos falsos: no se promociona y se marca inconsistente.
      inconsistent = true;
      continue;
    }
    last = i;
  }
  const state = last < 0 ? 'NONE' : BEARER_STATES[last];
  return {
    state,
    rank: last,
    consistent: !inconsistent,
    missing,
    remoteConfirmed: state === 'REMOTE_CONFIRMED' && flags.remoteAckVerified === true,
  };
}

function normalizeCapabilities(raw, id) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ClaContractError('BAD_CAPABILITIES', `${id}: capabilities requeridas`);
  const c = raw;
  if (!isPos(c.maxPayloadBytes)) throw new ClaContractError('BAD_MAX_PAYLOAD', `${id}: maxPayloadBytes > 0 requerido`);
  if (!isPos(c.mtuBytes) || c.mtuBytes > c.maxPayloadBytes) throw new ClaContractError('BAD_MTU', `${id}: mtuBytes en (0, maxPayloadBytes]`);
  if (!isPos(c.rateBps)) throw new ClaContractError('BAD_RATE', `${id}: rateBps > 0 requerido`);
  if (!isNonNeg(c.latencyMs)) throw new ClaContractError('BAD_LATENCY', `${id}: latencyMs >= 0 requerido`);
  if (!isNonNeg(c.energy)) throw new ClaContractError('BAD_ENERGY', `${id}: energy >= 0 requerido`);
  if (typeof c.supported !== 'boolean') throw new ClaContractError('BAD_SUPPORTED', `${id}: supported booleano requerido`);
  if (!AVAILABILITY.includes(c.availability)) throw new ClaContractError('BAD_AVAILABILITY', `${id}: availability inválida`);
  if (!EPISTEMIC.includes(c.epistemicClass)) throw new ClaContractError('BAD_EPISTEMIC', `${id}: epistemicClass inválida`);
  return Object.freeze({
    maxPayloadBytes: c.maxPayloadBytes,
    mtuBytes: c.mtuBytes,
    rateBps: c.rateBps,
    latencyMs: c.latencyMs,
    energy: c.energy,
    supported: c.supported,
    availability: c.availability,
    epistemicClass: c.epistemicClass,
    encryptionAllowed: c.encryptionAllowed !== false,
    requiresUserTap: c.requiresUserTap === true,
    note: typeof c.note === 'string' ? c.note : '',
  });
}

/**
 * Envuelve una implementación de transporte con validación de contrato.
 * Los métodos ausentes fallan cerrado (nunca simulan éxito).
 *
 * @param {{id:string, kind?:string, capabilities:object, probe?:Function, send?:Function}} impl
 */
export function createTransportAdapter(impl) {
  if (!impl || typeof impl !== 'object') throw new ClaContractError('BAD_IMPL');
  if (!isNonEmpty(impl.id) || impl.id.length > 64) throw new ClaContractError('BAD_ID', 'id requerido (<=64)');
  const id = impl.id;
  const capabilities = normalizeCapabilities(impl.capabilities, id);
  if (impl.probe != null && typeof impl.probe !== 'function') throw new ClaContractError('BAD_PROBE', `${id}: probe debe ser función`);
  if (impl.send != null && typeof impl.send !== 'function') throw new ClaContractError('BAD_SEND', `${id}: send debe ser función`);

  return Object.freeze({
    id,
    kind: isNonEmpty(impl.kind) ? impl.kind : 'GENERIC',
    capabilities: () => capabilities,

    /** Sonda real. Sin implementación: disponible=false (no se inventa cobertura). */
    async probe(context = {}) {
      if (!impl.probe) return { available: false, reason: 'NO_PROBE_IMPLEMENTED', epistemicClass: 'UNVERIFIED' };
      try {
        const r = await impl.probe(context);
        if (!r || typeof r !== 'object' || typeof r.available !== 'boolean') {
          return { available: false, reason: 'PROBE_RESULT_MALFORMED', epistemicClass: 'UNVERIFIED' };
        }
        return {
          available: r.available === true,
          reason: typeof r.reason === 'string' ? r.reason : null,
          epistemicClass: EPISTEMIC.includes(r.epistemicClass) ? r.epistemicClass : 'UNVERIFIED',
          observedAt: Number.isFinite(r.observedAt) ? r.observedAt : null,
          peerVerified: r.peerVerified === true,
          linkConnected: r.linkConnected === true,
          latencyMs: Number.isFinite(r.latencyMs) ? r.latencyMs : undefined,
          energy: Number.isFinite(r.energy) ? r.energy : undefined,
          rateBps: Number.isFinite(r.rateBps) ? r.rateBps : undefined,
        };
      } catch (err) {
        return { available: false, reason: 'PROBE_THREW', error: err instanceof Error ? err.message : String(err), epistemicClass: 'UNVERIFIED' };
      }
    },

    /**
     * Envía un fragmento por UN salto. Nunca confirma entrega remota.
     * Devuelve `{ok, reason, acceptedByDriver, fragmentId}`.
     */
    async send(fragment, context = {}) {
      if (!impl.send) return { ok: false, reason: 'NOT_IMPLEMENTED', acceptedByDriver: false };
      if (!fragment || typeof fragment !== 'object') return { ok: false, reason: 'BAD_FRAGMENT', acceptedByDriver: false };
      if (Number.isFinite(fragment.bytes) && fragment.bytes > capabilities.maxPayloadBytes) {
        return { ok: false, reason: 'PAYLOAD_TOO_LARGE', acceptedByDriver: false };
      }
      if (fragment.requiresEncryption === true && capabilities.encryptionAllowed === false) {
        return { ok: false, reason: 'ENCRYPTION_NOT_ALLOWED_ON_BEARER', acceptedByDriver: false };
      }
      let r;
      try { r = await impl.send(fragment, context); } catch (err) {
        return { ok: false, reason: 'SEND_THREW', error: err instanceof Error ? err.message : String(err), acceptedByDriver: false };
      }
      if (!r || typeof r !== 'object' || typeof r.ok !== 'boolean') {
        return { ok: false, reason: 'SEND_RESULT_MALFORMED', acceptedByDriver: false };
      }
      if (r.remoteConfirmed === true || r.delivered === true) {
        return { ok: false, reason: 'ADAPTER_MAY_NOT_CLAIM_REMOTE_DELIVERY', acceptedByDriver: false };
      }
      return {
        ok: r.ok === true,
        reason: r.ok === true ? null : (typeof r.reason === 'string' ? r.reason : 'SEND_FAILED'),
        acceptedByDriver: r.acceptedByDriver === true,
        fragmentId: typeof r.fragmentId === 'string' ? r.fragmentId : null,
      };
    },

    describe() {
      return {
        id, kind: isNonEmpty(impl.kind) ? impl.kind : 'GENERIC',
        supported: capabilities.supported,
        availability: capabilities.availability,
        epistemicClass: capabilities.epistemicClass,
        maxPayloadBytes: capabilities.maxPayloadBytes,
        mtuBytes: capabilities.mtuBytes,
        requiresUserTap: capabilities.requiresUserTap,
      };
    },
  });
}

export function createAdapterRegistry() {
  const map = new Map();
  return {
    register(adapter) {
      if (!adapter || !isNonEmpty(adapter.id) || typeof adapter.capabilities !== 'function') throw new ClaContractError('BAD_ADAPTER');
      if (map.has(adapter.id)) throw new ClaContractError('DUPLICATE_ADAPTER', adapter.id);
      map.set(adapter.id, adapter);
      return adapter;
    },
    get(id) { return map.get(id) ?? null; },
    list() { return [...map.values()]; },
    size() { return map.size; },
  };
}

/**
 * Sondea adaptadores en paralelo. Un error de una sonda no afecta a las demás.
 * @param {Array<ReturnType<typeof createTransportAdapter>>} adapters
 */
export async function probeAvailability(adapters, { now = Date.now() } = {}) {
  if (!Array.isArray(adapters)) throw new ClaContractError('BAD_ADAPTER_LIST');
  const results = await Promise.all(adapters.map(async (a) => {
    if (!a || typeof a.probe !== 'function') return { id: a?.id ?? null, available: false, reason: 'BAD_ADAPTER', epistemicClass: 'UNVERIFIED' };
    const p = await a.probe({ now });
    return { id: a.id, ...p };
  }));
  return results;
}

/**
 * Selecciona adaptadores para un mensaje. Reglas:
 *  - tamaño <= maxPayloadBytes;
 *  - disponible AHORA (probe.available === true), no solo soportado;
 *  - si la política exige epistémica verificable, solo VERIFIED_LIVE/OBSERVED_RECENT;
 *  - si exige peer/enlace, deben estar verificados;
 *  - si el mensaje requiere cifrado, no se usa un portador que lo prohíba.
 *
 * @param {{bytes:number, requiresEncryption?:boolean}} message
 * @param {{requireVerifiedEpistemic?:boolean, requirePeerVerified?:boolean, requireLinkConnected?:boolean,
 *          forbiddenKinds?:string[], prefer?:'latency'|'energy'|'reliability'|'mtu'}} policy
 * @param {Array<{adapter:any, probe:any}>} candidates
 */
export function selectAdapters(message, policy = {}, candidates = []) {
  if (!message || !isPos(message.bytes)) throw new ClaContractError('BAD_MESSAGE_SIZE');
  if (!Array.isArray(candidates)) throw new ClaContractError('BAD_CANDIDATES');
  const forbidden = new Set(Array.isArray(policy.forbiddenKinds) ? policy.forbiddenKinds : []);
  const selected = [], rejected = [];
  for (const c of candidates) {
    const adapter = c?.adapter ?? c;
    const probe = c?.probe ?? null;
    const id = adapter?.id ?? null;
    const cap = typeof adapter?.capabilities === 'function' ? adapter.capabilities() : null;
    const reason = (() => {
      if (!cap) return 'BAD_ADAPTER';
      if (forbidden.has(adapter.kind)) return 'KIND_FORBIDDEN';
      if (message.bytes > cap.maxPayloadBytes) return 'PAYLOAD_TOO_LARGE';
      if (message.requiresEncryption === true && cap.encryptionAllowed === false) return 'ENCRYPTION_NOT_ALLOWED_ON_BEARER';
      if (!probe || probe.available !== true) return 'NOT_AVAILABLE_NOW';
      if (policy.requireVerifiedEpistemic === true && !SELECTABLE.has(probe.epistemicClass)) return `EPISTEMIC_${probe.epistemicClass ?? 'UNVERIFIED'}`;
      if (policy.requirePeerVerified === true && probe.peerVerified !== true) return 'PEER_NOT_VERIFIED';
      if (policy.requireLinkConnected === true && probe.linkConnected !== true) return 'LINK_NOT_CONNECTED';
      return null;
    })();
    if (reason) { rejected.push({ id, reason }); continue; }
    selected.push({
      id, adapter, probe,
      score: {
        latencyMs: Number.isFinite(probe.latencyMs) ? probe.latencyMs : cap.latencyMs,
        energy: Number.isFinite(probe.energy) ? probe.energy : cap.energy,
        rateBps: Number.isFinite(probe.rateBps) ? probe.rateBps : cap.rateBps,
        maxPayloadBytes: cap.maxPayloadBytes,
        epistemicRank: { VERIFIED_LIVE: 5, OBSERVED_RECENT: 4, OBSERVED_STALE: 3, SIMULATED_MODEL: 2, UNVERIFIED: 1, UNKNOWN: 0 }[probe.epistemicClass] ?? 0,
      },
    });
  }
  const prefer = policy.prefer ?? 'reliability';
  selected.sort((a, b) => {
    if (prefer === 'latency') return a.score.latencyMs - b.score.latencyMs || b.score.epistemicRank - a.score.epistemicRank;
    if (prefer === 'energy') return a.score.energy - b.score.energy || b.score.epistemicRank - a.score.epistemicRank;
    if (prefer === 'mtu') return b.score.maxPayloadBytes - a.score.maxPayloadBytes || b.score.epistemicRank - a.score.epistemicRank;
    return b.score.epistemicRank - a.score.epistemicRank || a.score.latencyMs - b.score.latencyMs;
  });
  return { selected, rejected };
}

/**
 * Capacidades de referencia. `supported` describe la plataforma, NO que esté disponible.
 * Cualquier adaptador construido sin `probe` real se queda en `UNVERIFIED` y no se selecciona.
 */
export const REFERENCE_CAPABILITIES = Object.freeze({
  acoustic: Object.freeze({ maxPayloadBytes: 512, mtuBytes: 512, rateBps: 40, latencyMs: 1500, energy: 1, supported: true, availability: 'UNVERIFIED', epistemicClass: 'UNVERIFIED', encryptionAllowed: true, requiresUserTap: false, note: 'Módem acústico; el altavoz/micrófono real no se ha sondeado aquí.' }),
  qr: Object.freeze({ maxPayloadBytes: 2048, mtuBytes: 2048, rateBps: 400, latencyMs: 4000, energy: 0, supported: true, availability: 'UNVERIFIED', epistemicClass: 'UNVERIFIED', encryptionAllowed: true, requiresUserTap: true, note: 'QR óptico; requiere cámara/pantalla y gesto del usuario.' }),
  file: Object.freeze({ maxPayloadBytes: 64 * 1024 * 1024, mtuBytes: 64 * 1024, rateBps: 50 * 1024 * 1024, latencyMs: 50, energy: 0, supported: true, availability: 'UNVERIFIED', epistemicClass: 'UNVERIFIED', encryptionAllowed: true, requiresUserTap: true, note: 'Intercambio por archivo/almacenamiento; no es un enlace de radio.' }),
  'relay-ip': Object.freeze({ maxPayloadBytes: 4 * 1024 * 1024, mtuBytes: 64 * 1024, rateBps: 5 * 1024 * 1024, latencyMs: 250, energy: 0, supported: true, availability: 'UNVERIFIED', epistemicClass: 'UNVERIFIED', encryptionAllowed: true, requiresUserTap: false, note: 'Relé IP; exige Internet en algún punto del tramo.' }),
  nostr: Object.freeze({ maxPayloadBytes: 256 * 1024, mtuBytes: 32 * 1024, rateBps: 1024 * 1024, latencyMs: 2000, energy: 0, supported: true, availability: 'UNVERIFIED', epistemicClass: 'UNVERIFIED', encryptionAllowed: true, requiresUserTap: false, note: 'Troncal Nostr; exige Internet y relés públicos o propios.' }),
  'ble-bridge': Object.freeze({ maxPayloadBytes: 64 * 1024, mtuBytes: 512, rateBps: 100 * 1024, latencyMs: 400, energy: 1, supported: true, availability: 'UNVERIFIED', epistemicClass: 'UNVERIFIED', encryptionAllowed: true, requiresUserTap: true, note: 'Puente BLE Android; no validado en dos dispositivos físicos en esta sesión.' }),
});

/**
 * Construye los adaptadores de referencia. Los que reciben implementación real se envuelven;
 * los que no, quedan con probe/send ausentes: fallo cerrado, nunca éxito inventado.
 *
 * @param {Record<string, {probe?:Function, send?:Function, capabilities?:object, kind?:string}>} [impls]
 */
export function createReferenceAdapters(impls = {}) {
  const out = {};
  for (const [id, base] of Object.entries(REFERENCE_CAPABILITIES)) {
    const impl = impls[id] ?? {};
    out[id] = createTransportAdapter({
      id,
      kind: impl.kind,
      capabilities: impl.capabilities ? { ...base, ...impl.capabilities } : base,
      probe: impl.probe,
      send: impl.send,
    });
  }
  return out;
}
