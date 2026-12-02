/**
 * SENDA · Secreto hacia delante por épocas sin servidor (EFS) para la red DTN.
 *
 * Problema: el sobre v2 (envelope.mjs) cifra contra la clave ESTÁTICA del receptor. En DTN los sobres
 * cifrados permanecen días en mulas y relés; si un día se compromete esa clave, se descifra TODO lo
 * guardado. Además la cabecera lleva siempre la misma huella del receptor: un relé enlaza sus mensajes.
 *
 * Construcción (solo WebCrypto estándar; ninguna primitiva nueva):
 *  1. El receptor genera pares ECDH P-256 INDEPENDIENTES por época (no derivados de una semilla).
 *  2. Publica a sus contactos un LOTE firmado (ECDSA P-256 de su identidad) con las claves públicas de
 *     las próximas épocas. El lote viaja cifrado por la propia red (no es público).
 *  3. El emisor sella con el sobre v2 contra la clave de la época en curso; `header.to` pasa a ser la
 *     ETIQUETA de época = 16 B de SHA-256(clave pública de época): seudónimo de ruta rotatorio.
 *  4. El receptor BORRA la clave privada de la época e cuando now > (e+1)·T + TTL_max.
 *
 * Garantía (comprobada en pruebas): un sobre sellado en la época e no es descifrable tras un compromiso
 * total del receptor en un instante x > (e+1)·T + TTL_max, una vez ejecutada la purga.
 * Límites declarados: el borrado depende del almacenamiento (sin borrado seguro garantizado en flash);
 * sin lote vigente no hay EFS (el emisor lo sabe: NO_FRESH_EPOCH_KEY) y puede usar v2 declarándolo;
 * no hay seguridad post-compromiso dentro de las épocas ya publicadas; la firma del emisor sigue siendo
 * no repudiable (como en v2).
 *
 * Originalidad (sin exagerar): primitivas, preclaves firmadas (Signal) y rotación por periodos (BTP de
 * Briar) son conocidas. La aportación es la composición sin servidor sobre DTN multicamino con TTL, con
 * ventana de exposición cerrada y verificable, y seudónimos de ruta por época.
 */
import { b64, unb64 } from './b64.mjs';
import { sealMessage, openMessage, fingerprint, MAX_TTL_S } from './envelope.mjs';

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
export const EPOCH_BUNDLE_SCHEMA = 'senda-epoch-bundle/1';

export const epochOf = (t, epochMs) => Math.floor(t / epochMs);
/** Instante a partir del cual la clave de la época e ya no debe existir. */
export const deletionTimeOf = (e, epochMs, maxTtlS = MAX_TTL_S) => (e + 1) * epochMs + maxTtlS * 1000;

const canonicalBundle = (b) => enc.encode(JSON.stringify([b.schema, b.ownerSignPub.x, b.ownerSignPub.y, b.epochMs, b.maxTtlS, b.entries.map((x) => [x.e, x.x, x.y])]));

/**
 * Anillo de claves de época del RECEPTOR. Guarda claves privadas por época y las purga.
 * @param {{identity:object, epochMs?:number, ahead?:number, maxTtlS?:number, now:number}} o
 */
export async function createEpochKeyring({ identity, epochMs = 86_400_000, ahead = 14, maxTtlS = MAX_TTL_S, now, generate = true }) {
  if (!Number.isSafeInteger(epochMs) || epochMs < 60_000) throw new RangeError('epochMs ≥ 60 s');
  if (!Number.isSafeInteger(ahead) || ahead < 1 || ahead > 120) throw new RangeError('ahead 1..120');
  if (!Number.isFinite(now)) throw new TypeError('now obligatorio');
  const keys = new Map(); // e → { e, pub:{x,y}, tag, privateKey }
  const ring = {
    epochMs, maxTtlS, identity,
    async refill(t, n = ahead) {
      const e0 = epochOf(t, epochMs);
      for (let e = e0; e < e0 + n; e++) {
        if (keys.has(e) || t >= deletionTimeOf(e, epochMs, maxTtlS)) continue;
        const kp = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
        const j = await subtle.exportKey('jwk', kp.publicKey);
        const pub = { kty: 'EC', crv: 'P-256', x: j.x, y: j.y };
        keys.set(e, { e, pub, tag: await fingerprint(pub), privateKey: kp.privateKey });
      }
      return this;
    },
    /** Borra las claves privadas cuya ventana terminó. Devuelve las épocas purgadas. */
    prune(t) {
      const gone = [];
      for (const [e, k] of keys) if (t >= deletionTimeOf(e, epochMs, maxTtlS)) { k.privateKey = null; keys.delete(e); gone.push(e); }
      return gone.sort((a, b) => a - b);
    },
    epochs: () => [...keys.keys()].sort((a, b) => a - b),
    /** Exporta claves PRIVADAS vigentes para guardarlas en el dispositivo (purgar antes). */
    async exportPrivate() {
      const out = [];
      for (const k of [...keys.values()].sort((a, b) => a.e - b.e)) out.push({ e: k.e, d: await subtle.exportKey('jwk', k.privateKey) });
      return out;
    },
    /** Restaura claves guardadas; descarta las que ya debieron borrarse en `t`. */
    async importPrivate(list, t) {
      for (const it of Array.isArray(list) ? list : []) {
        if (!Number.isSafeInteger(it?.e) || keys.has(it.e) || t >= deletionTimeOf(it.e, epochMs, maxTtlS)) continue;
        const privateKey = await subtle.importKey('jwk', it.d, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
        const pub = { kty: 'EC', crv: 'P-256', x: it.d.x, y: it.d.y };
        keys.set(it.e, { e: it.e, pub, tag: await fingerprint(pub), privateKey });
      }
      return this;
    },
    tags: () => [...keys.values()].map((k) => k.tag),
    /** Lote firmado con las claves PÚBLICAS de las épocas vigentes (para enviar a los contactos). */
    async exportBundle() {
      const b = { schema: EPOCH_BUNDLE_SCHEMA, ownerSignPub: identity.publicIdentity.signPub, ownerBoxFingerprint: identity.publicIdentity.fingerprint,
        epochMs, maxTtlS, entries: [...keys.values()].sort((a, b2) => a.e - b2.e).map((k) => ({ e: k.e, x: k.pub.x, y: k.pub.y })) };
      const sig = await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, identity.sign.privateKey, canonicalBundle(b));
      return { ...b, sig: b64(new Uint8Array(sig)) };
    },
    /** Abre un sobre dirigido a una etiqueta de época propia. */
    async open(envelope, { now: t, expectedSender = null } = {}) {
      const k = [...keys.values()].find((x) => x.tag === envelope?.header?.to);
      if (!k || !k.privateKey) throw new Error('EPOCH_KEY_UNAVAILABLE');
      const recipient = { publicIdentity: { fingerprint: k.tag }, box: { privateKey: k.privateKey } };
      const out = await openMessage({ recipient, envelope, now: t, expectedSender });
      return { ...out, epoch: k.e, forwardSecrecy: 'EPOCH' };
    },
  };
  // generate:false permite restaurar claves guardadas ANTES de generar (si no, la restaurada se perdería).
  return generate ? ring.refill(now) : ring;
}

/**
 * Verifica un lote recibido contra la identidad del contacto (fijada al emparejar por QR).
 * Fail-closed: firma, propietario, forma de las claves y coherencia de parámetros.
 */
export async function verifyEpochBundle(bundle, contact) {
  const fail = (reason) => ({ ok: false, reason });
  if (!bundle || bundle.schema !== EPOCH_BUNDLE_SCHEMA) return fail('BAD_SCHEMA');
  const signPub = contact?.publicIdentity?.signPub ?? contact?.signPub;
  if (!signPub || bundle.ownerSignPub?.x !== signPub.x || bundle.ownerSignPub?.y !== signPub.y) return fail('OWNER_MISMATCH');
  if (!Number.isSafeInteger(bundle.epochMs) || bundle.epochMs < 60_000) return fail('BAD_EPOCH_MS');
  if (!Number.isSafeInteger(bundle.maxTtlS) || bundle.maxTtlS < 1 || bundle.maxTtlS > MAX_TTL_S) return fail('BAD_MAX_TTL');
  if (!Array.isArray(bundle.entries) || !bundle.entries.length || bundle.entries.length > 120) return fail('BAD_ENTRIES');
  const seen = new Set();
  for (const x of bundle.entries) {
    if (!Number.isSafeInteger(x?.e) || seen.has(x.e) || typeof x.x !== 'string' || typeof x.y !== 'string') return fail('BAD_ENTRY');
    seen.add(x.e);
    try { await subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: x.x, y: x.y, ext: true }, { name: 'ECDH', namedCurve: 'P-256' }, false, []); }
    catch { return fail('BAD_EPOCH_KEY'); }
  }
  let ok = false;
  try {
    const k = await subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: signPub.x, y: signPub.y, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    ok = await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, unb64(bundle.sig), canonicalBundle(bundle));
  } catch { ok = false; }
  return ok ? { ok: true, bundle } : fail('BAD_SIGNATURE');
}

/**
 * EMISOR: sella con la clave de la época en curso de un lote YA verificado. Sin entrada vigente
 * → NO_FRESH_EPOCH_KEY (nunca degrada en silencio a la clave estática). El TTL no puede superar el del lote.
 */
export async function sealForEpoch({ sender, verifiedBundle, body, priority, ttlS, now, kind = 'PERSONAL' }) {
  if (ttlS > verifiedBundle.maxTtlS) throw new RangeError('TTL_EXCEEDS_BUNDLE_WINDOW');
  const e = epochOf(now, verifiedBundle.epochMs);
  const entry = verifiedBundle.entries.find((x) => x.e === e);
  if (!entry) throw new Error('NO_FRESH_EPOCH_KEY');
  const boxPub = { kty: 'EC', crv: 'P-256', x: entry.x, y: entry.y };
  const recipient = { boxPub, fingerprint: await fingerprint(boxPub) };
  const envelope = await sealMessage({ sender, recipient, body, priority, ttlS, now, kind });
  return { envelope, epoch: e, forwardSecrecy: 'EPOCH', exposureEndsAt: deletionTimeOf(e, verifiedBundle.epochMs, verifiedBundle.maxTtlS) };
}
