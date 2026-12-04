// @ts-check
/**
 * SENDA · COSE_Sign1 (RFC 9052 §4.2 y §4.4) sobre CBOR determinista.
 *
 *   COSE_Sign1 = 18([protected: bstr .cbor header_map, unprotected: header_map, payload: bstr, signature: bstr])
 *   Sig_structure = ["Signature1", body_protected, external_aad, payload]   (RFC 9052 §4.4)
 *
 * Algoritmos (registro IANA «COSE Algorithms»): EdDSA = −8 (Ed25519) y ES256 = −7 (ECDSA P-256 + SHA-256,
 * firma r‖s de 64 bytes, RFC 9053 §2.1). Firma y verificación con WebCrypto.
 *
 * Política de verificación (estricta, decidida aquí y documentada en audit/PROTOCOL_CBOR_COSE.md):
 *   - `alg` (etiqueta 1) DEBE ir en la cabecera protegida; si va en la no protegida, se rechaza.
 *   - El `alg` de la cabecera debe coincidir con el algoritmo de la clave que devuelve `resolveKey`:
 *     se evita la confusión de algoritmos.
 *   - `crit` (etiqueta 2) con etiquetas que el verificador no entiende → rechazo (RFC 9052 §3.1).
 *   - Etiquetas repetidas entre cabecera protegida y no protegida → rechazo (RFC 9052 §3).
 *   - Todo el objeto se decodifica con el decodificador estricto: una codificación no determinista se rechaza
 *     antes de comprobar la firma.
 * Oráculos: ejemplo C.2.1 de RFC 9052 (ES256) y vectores 1–3 de RFC 8032 §7.1 (Ed25519).
 */
import { encode, decode, Tagged, CborError } from './cbor-det.mjs';

export const COSE_ALG = Object.freeze({ EdDSA: -8, ES256: -7 });
export const COSE_SIGN1_TAG = 18;
const subtle = globalThis.crypto.subtle;
const ALG_PARAMS = {
  [-8]: { sign: { name: 'Ed25519' }, keyName: 'Ed25519' },
  [-7]: { sign: { name: 'ECDSA', hash: 'SHA-256' }, keyName: 'ECDSA' },
};

function sigStructure(protectedBytes, externalAad, payload) {
  return encode(['Signature1', protectedBytes, externalAad, payload]);
}

/**
 * @param {{protectedHeader: Map<number, any>, unprotectedHeader?: Map<number, any>, payload: Uint8Array,
 *          externalAad?: Uint8Array, key: CryptoKey}} a
 * @returns {Promise<Uint8Array>} COSE_Sign1 etiquetado (tag 18)
 */
export async function signSign1({ protectedHeader, unprotectedHeader = new Map(), payload, externalAad = new Uint8Array(0), key }) {
  const alg = protectedHeader.get(1);
  const prm = ALG_PARAMS[alg];
  if (!prm) throw new RangeError('alg protegido obligatorio: −8 (EdDSA) o −7 (ES256)');
  if (key.algorithm.name !== prm.keyName) throw new RangeError('la clave no corresponde al alg declarado');
  for (const k of unprotectedHeader.keys()) if (protectedHeader.has(k)) throw new RangeError(`etiqueta ${k} repetida en ambas cabeceras`);
  const pb = encode(protectedHeader);
  const sig = new Uint8Array(await subtle.sign(prm.sign, key, sigStructure(pb, externalAad, payload).slice()));
  return encode(new Tagged(COSE_SIGN1_TAG, [pb, unprotectedHeader, payload, sig]));
}

/**
 * @param {Uint8Array} bytes
 * @param {{resolveKey: (q:{kid:any, alg:number, protectedHeader:Map<any,any>}) => Promise<CryptoKey|null>|CryptoKey|null,
 *          externalAad?: Uint8Array, understoodCrit?: number[], requireTag?: boolean}} o
 * @returns {Promise<{ok:true, protectedHeader:Map<any,any>, unprotectedHeader:Map<any,any>, payload:Uint8Array, kid:any}
 *                  |{ok:false, reason:string}>}
 */
export async function verifySign1(bytes, { resolveKey, externalAad = new Uint8Array(0), understoodCrit = [], requireTag = true }) {
  let top;
  try { top = decode(bytes, { allowedTags: [COSE_SIGN1_TAG], maxDepth: 8 }); } catch (e) { return { ok: false, reason: `CBOR_${e instanceof CborError ? e.code : 'ERROR'}` }; }
  if (top instanceof Tagged) { if (top.tag !== COSE_SIGN1_TAG) return { ok: false, reason: 'TAG' }; top = top.value; }
  else if (requireTag) return { ok: false, reason: 'TAG_MISSING' };
  if (!Array.isArray(top) || top.length !== 4) return { ok: false, reason: 'STRUCTURE' };
  const [pb, uh, payload, sig] = top;
  if (!(pb instanceof Uint8Array) || !(uh instanceof Map) || !(payload instanceof Uint8Array) || !(sig instanceof Uint8Array)) return { ok: false, reason: 'STRUCTURE' };
  let ph;
  try { ph = pb.length ? decode(pb, { maxDepth: 4 }) : new Map(); } catch (e) { return { ok: false, reason: `PROTECTED_${e instanceof CborError ? e.code : 'ERROR'}` }; }
  if (!(ph instanceof Map)) return { ok: false, reason: 'PROTECTED_NOT_MAP' };
  for (const k of uh.keys()) if (ph.has(k)) return { ok: false, reason: 'DUP_LABEL' };
  if (uh.has(1)) return { ok: false, reason: 'ALG_UNPROTECTED' };
  const alg = ph.get(1), prm = ALG_PARAMS[alg];
  if (!prm) return { ok: false, reason: 'ALG_UNSUPPORTED' };
  if (ph.has(2)) {
    const crit = ph.get(2);
    if (!Array.isArray(crit) || !crit.length || crit.some((c) => !understoodCrit.includes(c) || !ph.has(c))) return { ok: false, reason: 'CRIT' };
  }
  const kid = ph.has(4) ? ph.get(4) : uh.get(4);
  const key = await resolveKey({ kid, alg, protectedHeader: ph });
  if (!key) return { ok: false, reason: 'UNKNOWN_KID' };
  if (key.algorithm.name !== prm.keyName) return { ok: false, reason: 'ALG_KEY_MISMATCH' };
  const good = await subtle.verify(prm.sign, key, sig.slice(), sigStructure(pb, externalAad, payload).slice());
  if (!good) return { ok: false, reason: 'BAD_SIGNATURE' };
  return { ok: true, protectedHeader: ph, unprotectedHeader: uh, payload, kid };
}
