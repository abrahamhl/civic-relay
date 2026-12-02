/**
 * SENDA · Sesión EFS para la app: conecta el secreto hacia delante por épocas (epoch-keys.mjs) con los
 * contactos, la persistencia y el reparto de lotes, sin servidor.
 *
 * - Envío: si el contacto tiene un lote de épocas VERIFICADO con clave para la época actual → EFS;
 *   si no → sobre v2 estático, devolviendo `forwardSecrecy: 'NONE'` para que la interfaz lo diga.
 * - Recepción: un sobre es para mí si va a mi huella estática (v2) o a una de mis etiquetas de época.
 * - Lotes: se envían a cada contacto como mensaje COORDINATION cifrado (prefijo BUNDLE_PREFIX); al
 *   recibirlo se verifica contra la identidad FIJADA del contacto (emparejamiento por QR) y se guarda.
 * - Persistencia: el anillo se purga ANTES de serializar; nunca se guarda una clave caducada.
 *   Límite declarado: la protección en reposo es la misma que la de la identidad en el dispositivo.
 */
import { sealMessage, openMessage, MAX_TTL_S } from './envelope.mjs';
import { createEpochKeyring, verifyEpochBundle, sealForEpoch, epochOf } from './epoch-keys.mjs';

export const BUNDLE_PREFIX = 'SENDA-EPOCH-BUNDLE ';

export async function createEfsSession({ identity, now, epochMs = 86_400_000, ahead = 14, maxTtlS = 7 * 86400, saved = null }) {
  if (saved && (saved.epochMs !== epochMs || saved.maxTtlS !== maxTtlS)) saved = null; // parámetros cambiados: claves nuevas
  const ring = await createEpochKeyring({ identity, epochMs, ahead, maxTtlS, now, generate: false });
  if (saved?.keys) await ring.importPrivate(saved.keys, now);
  ring.prune(now);
  await ring.refill(now, ahead);
  return {
    ring,
    async serialize(t) { ring.prune(t); return { epochMs, maxTtlS, keys: await ring.exportPrivate() }; },
    /** Purga y rellena; true si el conjunto de épocas cambió (hay que repartir el lote nuevo). */
    async tick(t) { const before = ring.epochs().join(','); ring.prune(t); await ring.refill(t, ahead); return ring.epochs().join(',') !== before; },
    bundleMessage: async () => BUNDLE_PREFIX + JSON.stringify(await ring.exportBundle()),
    isForMe: (envelope) => envelope?.header?.to === identity.publicIdentity.fingerprint || ring.tags().includes(envelope?.header?.to),
    async open(envelope, { now: t, expectedSender = null } = {}) {
      if (envelope?.header?.to === identity.publicIdentity.fingerprint) {
        return { ...(await openMessage({ recipient: identity, envelope, now: t, expectedSender })), forwardSecrecy: 'NONE' };
      }
      return ring.open(envelope, { now: t, expectedSender });
    },
  };
}

/** Recibe un lote (texto de un mensaje ya abierto y firmado) y lo verifica contra el contacto fijado. */
export async function acceptBundleMessage(text, contact) {
  if (typeof text !== 'string' || !text.startsWith(BUNDLE_PREFIX)) return { ok: false, reason: 'NOT_A_BUNDLE' };
  let bundle; try { bundle = JSON.parse(text.slice(BUNDLE_PREFIX.length)); } catch { return { ok: false, reason: 'BAD_JSON' }; }
  return verifyEpochBundle(bundle, contact);
}

/** Envía a un contacto: EFS si su lote verificado cubre la época actual; si no, v2 declarado. */
export async function sealToContact({ sender, contact, body, priority, ttlS, now, kind = 'PERSONAL' }) {
  const b = contact?.epochBundle;
  if (b && ttlS <= b.maxTtlS && b.entries?.some((x) => x.e === epochOf(now, b.epochMs))) {
    const r = await sealForEpoch({ sender, verifiedBundle: b, body, priority, ttlS, now, kind });
    return { envelope: r.envelope, forwardSecrecy: 'EPOCH', exposureEndsAt: r.exposureEndsAt };
  }
  const envelope = await sealMessage({ sender, recipient: contact, body, priority, ttlS: Math.min(ttlS, MAX_TTL_S), now, kind });
  return { envelope, forwardSecrecy: 'NONE', reason: b ? 'BUNDLE_EXPIRED_OR_TTL' : 'NO_BUNDLE_YET' };
}
