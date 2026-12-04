// @ts-check
/**
 * SENDA · Transporte Autenticado por Salto, Fragmentos con Compromiso Merkle y TTL Monotónico
 * (`hop-authenticated-bundle.mjs`)
 *
 * Resuelve los hallazgos críticos P0 de integridad de transporte (Mandato §4.A y §6 / PR #150):
 *  1. Ningún `TransportMeta` sin firma (`hop_count`, `ttl`) se trata jamás como confiable:
 *     cualquier pista no firmada queda aislada bajo `metaTrust: 'UNAUTHENTICATED_DECLARATIVE'`.
 *  2. El emisor firma con estándares maduros WebCrypto (`ECDSA P-256 / SHA-256` o `Ed25519`)
 *     una cabecera inmutable que fija `issuedAtSec`, `expiresAtSec`, `originMaxTtlSec`,
 *     `originMaxHops`, `seq` monotónico y la raíz de un árbol de Merkle SHA-256 con separación
 *     de dominios (`0x00` hoja, `0x01` nodo interno) sobre los `n` fragmentos Reed-Solomon (`erasure.mjs`).
 *  3. Cada fragmento individual se verifica criptográficamente ANTES de entrar al búfer de reconstrucción
 *     (impidiendo envenenamiento de fragmentos, duplicados divergentes y agotamiento de memoria).
 *  4. Cada nodo intermedio añade un recibo de salto firmado (`HopAttestation`) encadenado por SHA-256:
 *     `hopIndex === prev + 1`, `hopIndex <= originMaxHops` y `remainingTtlSec` estrictamente no creciente
 *     y acotado por el techo firmado en origen (`expiresAtSec`). Ni reiniciar un relé ni manipular metadatos
 *     puede resucitar el TTL ni poner `hopCount` a cero sin invalidar la cadena.
 *  5. La confirmación de recepción extremo a extremo (`DeliveryConfirmation`) la firma exclusivamente
 *     la clave privada del destinatario previsto: un auto-ACK del emisor o de un relé intermedio falla cerrado.
 */

import { encodeShards, decodeShards } from './erasure.mjs';
import { b64, unb64 } from './b64.mjs';

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
const ECDSA_ALG = { name: 'ECDSA', hash: 'SHA-256' };
const ECDSA_KEY = { name: 'ECDSA', namedCurve: 'P-256' };

/** @param {Uint8Array} bytes */
const toHex = (bytes) => Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('');

/** @param {Uint8Array[]} parts */
function concatBytes(parts) {
  const len = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(len);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

/** @param {Uint8Array} u8 */
const asBuf = (u8) => /** @type {BufferSource} */ (u8);

/** @param {Uint8Array} data */
async function sha256(data) {
  return new Uint8Array(await subtle.digest('SHA-256', asBuf(data)));
}

/**
 * Genera un par de claves estándar ECDSA P-256 exportable con identificador `kid` determinista
 * (primeros 16 caracteres hex del SHA-256 de la clave pública canónica).
 * @param {{ role?: 'ORIGIN'|'RELAY'|'RECIPIENT'|'AUTHORITY', trustTier?: 1|2 }} [opts]
 */
export async function generateTransportNodeIdentity(opts = {}) {
  const kp = await subtle.generateKey(ECDSA_KEY, true, ['sign', 'verify']);
  const pubJwk = await subtle.exportKey('jwk', kp.publicKey);
  const canonicalPub = enc.encode(JSON.stringify([pubJwk.kty, pubJwk.crv, pubJwk.x, pubJwk.y]));
  const kid = toHex((await sha256(canonicalPub)).subarray(0, 8));
  return {
    kid,
    role: opts.role ?? 'ORIGIN',
    trustTier: opts.trustTier ?? 2,
    privateKey: kp.privateKey,
    publicKey: kp.publicKey,
    publicJwk: { kty: 'EC', crv: 'P-256', x: pubJwk.x, y: pubJwk.y },
  };
}

/**
 * Importa clave pública JWK ECDSA P-256 y verifica que su huella coincida con `expectedKid`.
 * @param {{ kty:string, crv:string, x?:string, y?:string }} pubJwk
 * @param {string} [expectedKid]
 */
export async function importVerifyKey(pubJwk, expectedKid) {
  if (!pubJwk || pubJwk.kty !== 'EC' || pubJwk.crv !== 'P-256' || !pubJwk.x || !pubJwk.y) {
    throw new TypeError('INVALID_PUBLIC_JWK');
  }
  const canonicalPub = enc.encode(JSON.stringify([pubJwk.kty, pubJwk.crv, pubJwk.x, pubJwk.y]));
  const computedKid = toHex((await sha256(canonicalPub)).subarray(0, 8));
  if (expectedKid && computedKid !== expectedKid) {
    throw new Error('KID_PUBLIC_KEY_MISMATCH');
  }
  const key = await subtle.importKey('jwk', pubJwk, ECDSA_KEY, false, ['verify']);
  return { kid: computedKid, key };
}

/**
 * Hoja de Merkle con separación de dominio `0x00` vinculada a `msgId`, `index` y `shardBytes`.
 * @param {string} msgId
 * @param {number} index
 * @param {Uint8Array} shardBytes
 */
async function merkleLeafHash(msgId, index, shardBytes) {
  const idxBuf = new Uint8Array([index & 0xff]);
  return sha256(concatBytes([new Uint8Array([0x00]), enc.encode(msgId), idxBuf, shardBytes]));
}

/**
 * Nodo interno de Merkle con separación de dominio `0x01`.
 * @param {Uint8Array} left
 * @param {Uint8Array} right
 */
async function merkleParentHash(left, right) {
  return sha256(concatBytes([new Uint8Array([0x01]), left, right]));
}

/**
 * Construye árbol de Merkle binario completo sobre `leaves` y devuelve raíz + pruebas por hoja.
 * @param {Uint8Array[]} leaves
 */
async function buildMerkleTree(leaves) {
  const count = leaves.length;
  /** @type {Uint8Array[][]} */
  const levels = [leaves.slice()];
  while (levels[levels.length - 1].length > 1) {
    const cur = levels[levels.length - 1];
    const next = [];
    for (let i = 0; i < cur.length; i += 2) {
      const left = cur[i];
      const right = i + 1 < cur.length ? cur[i + 1] : cur[i];
      next.push(await merkleParentHash(left, right));
    }
    levels.push(next);
  }
  const root = levels[levels.length - 1][0];
  const proofs = Array.from({ length: count }, (_, leafIdx) => {
    /** @type {Array<{side:'L'|'R', hashB64:string}>} */
    const steps = [];
    let idx = leafIdx;
    for (let lvl = 0; lvl < levels.length - 1; lvl++) {
      const row = levels[lvl];
      const isRight = idx % 2 === 1;
      const sibIdx = isRight ? idx - 1 : (idx + 1 < row.length ? idx + 1 : idx);
      steps.push({ side: isRight ? 'L' : 'R', hashB64: b64(row[sibIdx]) });
      idx = Math.floor(idx / 2);
    }
    return steps;
  });
  return { rootHex: toHex(root), proofs };
}

/**
 * Verifica la prueba de inclusión de Merkle de un fragmento contra `expectedRootHex`.
 * @param {string} msgId
 * @param {number} shardIndex
 * @param {Uint8Array} shardBytes
 * @param {Array<{side:'L'|'R', hashB64:string}>} proof
 * @param {string} expectedRootHex
 */
export async function verifyMerkleShardProof(msgId, shardIndex, shardBytes, proof, expectedRootHex) {
  if (!Array.isArray(proof) || proof.length > 8) return false;
  let cur = await merkleLeafHash(msgId, shardIndex, shardBytes);
  for (const step of proof) {
    if (!step || (step.side !== 'L' && step.side !== 'R') || typeof step.hashB64 !== 'string') return false;
    let sib;
    try {
      sib = unb64(step.hashB64);
    } catch {
      return false;
    }
    if (sib.length !== 32) return false;
    cur = step.side === 'L' ? await merkleParentHash(sib, cur) : await merkleParentHash(cur, sib);
  }
  return toHex(cur) === expectedRootHex;
}

/** Bytes canónicos firmados en origen para la cabecera inmutable. */
function canonicalHeaderBytes(h) {
  return enc.encode(
    JSON.stringify([
      'SENDA-AUTH-HDR-v1',
      h.version,
      h.msgId,
      h.senderKid,
      h.recipientKid,
      h.trustTier,
      h.issuedAtSec,
      h.expiresAtSec,
      h.originMaxTtlSec,
      h.originMaxHops,
      h.seq,
      h.k,
      h.n,
      h.payloadLen,
      h.payloadSha256Hex,
      h.merkleRootHex,
    ]),
  );
}

/** Bytes canónicos firmados por cada relé en la cadena de custodia por salto. */
function canonicalHopBytes(hop) {
  return enc.encode(
    JSON.stringify([
      'SENDA-HOP-ATTEST-v1',
      hop.msgId,
      hop.hopIndex,
      hop.prevChainHashHex,
      hop.relayKid,
      hop.observedAtSec,
      hop.remainingTtlSec,
    ]),
  );
}

/**
 * Fragmenta y autentica un mensaje en `n` paquetes de fragmentos verificables individualmente.
 *
 * @param {{
 *   msgId?: string,
 *   payloadBytes: Uint8Array,
 *   sender: { kid:string, privateKey:CryptoKey, trustTier?:1|2 },
 *   recipientKid: string,
 *   issuedAtSec: number,
 *   originMaxTtlSec: number,
 *   originMaxHops?: number,
 *   seq: number,
 *   k: number,
 *   n: number
 * }} p
 */
export async function createAuthenticatedShardPackets(p) {
  if (!(p?.payloadBytes instanceof Uint8Array) || p.payloadBytes.length === 0 || p.payloadBytes.length > 256 * 1024) {
    throw new RangeError('payloadBytes requerido (1..262144 bytes)');
  }
  if (!Number.isSafeInteger(p.issuedAtSec) || p.issuedAtSec <= 0) throw new RangeError('issuedAtSec inválido');
  if (!Number.isSafeInteger(p.originMaxTtlSec) || p.originMaxTtlSec <= 0 || p.originMaxTtlSec > 90 * 86400) {
    throw new RangeError('originMaxTtlSec inválido');
  }
  const originMaxHops = p.originMaxHops ?? 8;
  if (!Number.isSafeInteger(originMaxHops) || originMaxHops < 1 || originMaxHops > 32) {
    throw new RangeError('originMaxHops fuera de rango (1..32)');
  }
  if (!Number.isSafeInteger(p.seq) || p.seq < 0) throw new RangeError('seq entero >= 0 requerido');
  if (!p.recipientKid || typeof p.recipientKid !== 'string') throw new RangeError('recipientKid requerido');

  const msgId = p.msgId ?? toHex(globalThis.crypto.getRandomValues(new Uint8Array(16)));
  const encoded = encodeShards(p.payloadBytes, p.k, p.n);
  const payloadSha256Hex = toHex(await sha256(p.payloadBytes));
  const leaves = await Promise.all(encoded.shards.map((sh, i) => merkleLeafHash(msgId, i, sh)));
  const { rootHex, proofs } = await buildMerkleTree(leaves);

  const header = Object.freeze({
    version: 1,
    msgId,
    senderKid: p.sender.kid,
    recipientKid: p.recipientKid,
    trustTier: p.sender.trustTier ?? 2,
    issuedAtSec: p.issuedAtSec,
    expiresAtSec: p.issuedAtSec + p.originMaxTtlSec,
    originMaxTtlSec: p.originMaxTtlSec,
    originMaxHops,
    seq: p.seq,
    k: p.k,
    n: p.n,
    payloadLen: p.payloadBytes.length,
    payloadSha256Hex,
    merkleRootHex: rootHex,
  });

  const sigBytes = new Uint8Array(await subtle.sign(ECDSA_ALG, p.sender.privateKey, canonicalHeaderBytes(header)));
  const headerSigB64 = b64(sigBytes);
  const genesisChainHashHex = toHex(await sha256(sigBytes));

  const packets = encoded.shards.map((sh, idx) => ({
    header,
    headerSigB64,
    genesisChainHashHex,
    shardIndex: idx,
    shardDataB64: b64(sh),
    merkleProof: proofs[idx],
    hopChain: [],
    // Metadatos declarativos no firmados: aislados explícitamente como NO confiables
    declarativeMeta: { hopHint: 0, ttlHintSec: p.originMaxTtlSec },
  }));

  return { header, headerSigB64, genesisChainHashHex, packets };
}

/**
 * Verifica la cadena de recibos por salto (`hopChain`) contra el techo inmutable firmado en origen.
 * Si un atacante modifica `declarativeMeta` sin firma, `declarativeMetaTampered` lo señala y NUNCA
 * altera `verifiedHopCount` ni `effectiveExpiresAtSec`.
 *
 * @param {any} packet
 * @param {Map<string, {publicKey?:CryptoKey, publicJwk?:any, revokedFromSec?:number}>} relayKeyring
 */
export async function verifyHopCustodyChain(packet, relayKeyring) {
  const h = packet?.header;
  const sigBytes = unb64(packet.headerSigB64);
  let expectedPrevHashHex = toHex(await sha256(sigBytes));
  if (packet.genesisChainHashHex && packet.genesisChainHashHex !== expectedPrevHashHex) {
    return { ok: false, reason: 'GENESIS_CHAIN_HASH_MISMATCH' };
  }

  const chain = Array.isArray(packet.hopChain) ? packet.hopChain : [];
  if (chain.length > h.originMaxHops) {
    return { ok: false, reason: 'MAX_HOPS_EXCEEDED' };
  }

  let prevObservedAt = h.issuedAtSec;
  let prevRemainingTtl = h.originMaxTtlSec;

  for (let i = 0; i < chain.length; i++) {
    const hop = chain[i];
    if (!hop || hop.msgId !== h.msgId || hop.hopIndex !== i + 1) {
      return { ok: false, reason: 'HOP_SEQUENCE_BROKEN' };
    }
    if (hop.prevChainHashHex !== expectedPrevHashHex) {
      return { ok: false, reason: 'HOP_PREV_HASH_MISMATCH' };
    }
    if (!Number.isSafeInteger(hop.observedAtSec) || hop.observedAtSec < prevObservedAt) {
      return { ok: false, reason: 'HOP_CLOCK_NON_MONOTONIC' };
    }
    const elapsedSincePrev = hop.observedAtSec - prevObservedAt;
    const maxAllowedTtl = Math.max(0, prevRemainingTtl - elapsedSincePrev);
    if (!Number.isSafeInteger(hop.remainingTtlSec) || hop.remainingTtlSec <= 0 || hop.remainingTtlSec > maxAllowedTtl) {
      return { ok: false, reason: 'HOP_TTL_INFLATION_OR_EXHAUSTED' };
    }
    const relayEntry = relayKeyring.get(hop.relayKid);
    if (!relayEntry) {
      return { ok: false, reason: 'UNKNOWN_RELAY_KID' };
    }
    if (Number.isFinite(relayEntry.revokedFromSec) && hop.observedAtSec >= relayEntry.revokedFromSec) {
      return { ok: false, reason: 'REVOKED_RELAY_KID' };
    }
    const pubKey = relayEntry.publicKey ?? (await importVerifyKey(relayEntry.publicJwk, hop.relayKid)).key;
    const validSig = await subtle.verify(ECDSA_ALG, pubKey, unb64(hop.sigB64), canonicalHopBytes(hop));
    if (!validSig) {
      return { ok: false, reason: 'BAD_HOP_SIGNATURE' };
    }

    expectedPrevHashHex = toHex(await sha256(unb64(hop.sigB64)));
    prevObservedAt = hop.observedAtSec;
    prevRemainingTtl = hop.remainingTtlSec;
  }

  const originCeilingSec = Math.min(h.expiresAtSec, h.issuedAtSec + h.originMaxTtlSec);
  const hopCeilingSec = chain.length > 0 ? prevObservedAt + prevRemainingTtl : originCeilingSec;
  const effectiveExpiresAtSec = Math.min(originCeilingSec, hopCeilingSec);

  const decl = packet.declarativeMeta;
  const declarativeMismatch =
    Boolean(decl) &&
    (decl.hopHint !== chain.length || decl.ttlHintSec > prevRemainingTtl);

  return {
    ok: true,
    verifiedHopCount: chain.length,
    headChainHashHex: expectedPrevHashHex,
    remainingTtlSec: prevRemainingTtl,
    effectiveExpiresAtSec,
    declarativeMetaTrust: 'UNAUTHENTICATED_DECLARATIVE',
    declarativeMetaMismatchDetected: declarativeMismatch,
  };
}

/**
 * Añade un recibo criptográfico de salto (`HopAttestation`) al reenviar un paquete por un relé.
 * Rebaja monotónicamente el TTL restante y avanza `hopIndex` en +1.
 *
 * @param {any} packet
 * @param {{
 *   relay: { kid:string, privateKey:CryptoKey },
 *   observedAtSec: number,
 *   relayKeyring: Map<string, any>
 * }} opts
 */
export async function appendHopAttestation(packet, { relay, observedAtSec, relayKeyring }) {
  const check = await verifyHopCustodyChain(packet, relayKeyring);
  if (!check.ok) throw new Error(`CANNOT_FORWARD_INVALID_CHAIN:${check.reason}`);

  const h = packet.header;
  const nextHopIndex = check.verifiedHopCount + 1;
  if (nextHopIndex > h.originMaxHops) {
    return { forwarded: false, reason: 'HOP_LIMIT_REACHED' };
  }
  const chain = packet.hopChain ?? [];
  const prevTime = chain.length > 0 ? chain[chain.length - 1].observedAtSec : h.issuedAtSec;
  const effectiveNow = Math.max(prevTime, observedAtSec);
  const elapsed = effectiveNow - prevTime;
  const nextRemainingTtl = check.remainingTtlSec - elapsed;
  if (nextRemainingTtl <= 0 || effectiveNow >= check.effectiveExpiresAtSec) {
    return { forwarded: false, reason: 'TTL_EXPIRED_BEFORE_FORWARD' };
  }

  const hopRecord = {
    msgId: h.msgId,
    hopIndex: nextHopIndex,
    prevChainHashHex: check.headChainHashHex,
    relayKid: relay.kid,
    observedAtSec: effectiveNow,
    remainingTtlSec: nextRemainingTtl,
  };
  const sigBytes = new Uint8Array(await subtle.sign(ECDSA_ALG, relay.privateKey, canonicalHopBytes(hopRecord)));
  const signedHop = { ...hopRecord, sigB64: b64(sigBytes) };

  return {
    forwarded: true,
    packet: {
      ...structuredClone(packet),
      hopChain: [...chain, signedHop],
      declarativeMeta: { hopHint: nextHopIndex, ttlHintSec: nextRemainingTtl },
    },
  };
}

/**
 * Verifica íntegramente un paquete de fragmento: esquema, firma de origen, revocación, ventana temporal
 * monotónica, prueba de inclusión de Merkle y cadena autenticada de saltos.
 *
 * @param {any} packet
 * @param {{
 *   senderKeyring: Map<string, {publicKey?:CryptoKey, publicJwk?:any, trustTier?:1|2, revokedFromSec?:number}>,
 *   relayKeyring: Map<string, {publicKey?:CryptoKey, publicJwk?:any, revokedFromSec?:number}>,
 *   nowSec: number,
 *   maxFutureSkewSec: number,
 *   requireAuthenticatedHops?: boolean
 * }} ctx
 */
export async function verifyAuthenticatedShardPacket(packet, ctx) {
  if (!packet || typeof packet !== 'object' || !packet.header || typeof packet.headerSigB64 !== 'string') {
    return { ok: false, reason: 'MALFORMED_PACKET' };
  }
  const h = packet.header;
  if (h.version !== 1 || typeof h.msgId !== 'string' || h.msgId.length < 16) {
    return { ok: false, reason: 'INVALID_HEADER_FIELDS' };
  }
  if (!Number.isSafeInteger(h.k) || !Number.isSafeInteger(h.n) || h.k < 1 || h.n < h.k || h.n > 64) {
    return { ok: false, reason: 'INVALID_ERASURE_PARAMS' };
  }
  if (!Number.isSafeInteger(packet.shardIndex) || packet.shardIndex < 0 || packet.shardIndex >= h.n) {
    return { ok: false, reason: 'SHARD_INDEX_OUT_OF_RANGE' };
  }
  if (h.expiresAtSec <= h.issuedAtSec || h.expiresAtSec > h.issuedAtSec + h.originMaxTtlSec) {
    return { ok: false, reason: 'HEADER_TTL_CEILING_VIOLATED' };
  }
  if (h.issuedAtSec > ctx.nowSec + ctx.maxFutureSkewSec) {
    return { ok: false, reason: 'ISSUED_IN_FUTURE' };
  }

  const senderEntry = ctx.senderKeyring.get(h.senderKid);
  if (!senderEntry) return { ok: false, reason: 'UNKNOWN_SENDER_KID' };
  if (senderEntry.trustTier !== undefined && senderEntry.trustTier !== h.trustTier) {
    return { ok: false, reason: 'SENDER_TRUST_TIER_MISMATCH' };
  }
  if (Number.isFinite(senderEntry.revokedFromSec) && h.issuedAtSec >= senderEntry.revokedFromSec) {
    return { ok: false, reason: 'SENDER_REVOKED' };
  }

  let shardBytes;
  let sigBytes;
  try {
    shardBytes = unb64(packet.shardDataB64);
    sigBytes = unb64(packet.headerSigB64);
  } catch {
    return { ok: false, reason: 'INVALID_BASE64' };
  }

  const senderKey = senderEntry.publicKey ?? (await importVerifyKey(senderEntry.publicJwk, h.senderKid)).key;
  const headerValid = await subtle.verify(ECDSA_ALG, senderKey, sigBytes, canonicalHeaderBytes(h));
  if (!headerValid) return { ok: false, reason: 'BAD_ORIGIN_SIGNATURE' };

  const merkleOk = await verifyMerkleShardProof(h.msgId, packet.shardIndex, shardBytes, packet.merkleProof, h.merkleRootHex);
  if (!merkleOk) return { ok: false, reason: 'BAD_SHARD_MERKLE_PROOF' };

  const hopRes = await verifyHopCustodyChain(packet, ctx.relayKeyring);
  if (!hopRes.ok) return { ok: false, reason: hopRes.reason };

  if (ctx.requireAuthenticatedHops && hopRes.verifiedHopCount === 0) {
    return { ok: false, reason: 'MISSING_REQUIRED_HOP_ATTESTATION' };
  }
  if (ctx.nowSec > hopRes.effectiveExpiresAtSec) {
    return { ok: false, reason: 'PACKET_TTL_EXPIRED' };
  }

  return {
    ok: true,
    shardBytes,
    header: h,
    verifiedHopCount: hopRes.verifiedHopCount,
    effectiveExpiresAtSec: hopRes.effectiveExpiresAtSec,
    declarativeMetaTrust: hopRes.declarativeMetaTrust,
    declarativeMetaMismatchDetected: hopRes.declarativeMetaMismatchDetected,
  };
}

/**
 * Reconstruye y comprueba la integridad criptográfica completa (`SHA-256` del cuerpo + raíz de Merkle)
 * a partir de al menos `k` paquetes ya verificados del mismo `msgId`.
 *
 * @param {Array<{shardIndex:number, shardBytes:Uint8Array, header:any, verifiedHopCount?:number}>} verifiedShards
 */
export async function reconstructVerifiedPayload(verifiedShards) {
  if (!Array.isArray(verifiedShards) || verifiedShards.length === 0) {
    return { ok: false, reason: 'NO_SHARDS' };
  }
  const h = verifiedShards[0].header;
  const byIdx = new Map();
  let maxVerifiedHops = 0;

  for (const item of verifiedShards) {
    if (item.header.msgId !== h.msgId || item.header.merkleRootHex !== h.merkleRootHex) {
      return { ok: false, reason: 'MIXED_MESSAGE_SHARDS' };
    }
    if (byIdx.has(item.shardIndex)) {
      const prev = byIdx.get(item.shardIndex);
      if (prev.length !== item.shardBytes.length || prev.some((b, i) => b !== item.shardBytes[i])) {
        return { ok: false, reason: 'DIVERGENT_DUPLICATE_SHARD' };
      }
      continue;
    }
    byIdx.set(item.shardIndex, item.shardBytes);
    if ((item.verifiedHopCount ?? 0) > maxVerifiedHops) maxVerifiedHops = item.verifiedHopCount ?? 0;
  }

  if (byIdx.size < h.k) {
    return { ok: false, reason: 'INSUFFICIENT_SHARDS', have: byIdx.size, needed: h.k };
  }

  const received = [...byIdx.entries()].slice(0, h.k).map(([index, data]) => ({ index, data }));
  let payload;
  try {
    payload = decodeShards(received, { k: h.k, len: h.payloadLen });
  } catch {
    return { ok: false, reason: 'ERASURE_DECODE_FAILED' };
  }

  const digestHex = toHex(await sha256(payload));
  if (digestHex !== h.payloadSha256Hex) {
    return { ok: false, reason: 'PAYLOAD_SHA256_MISMATCH' };
  }

  return {
    ok: true,
    msgId: h.msgId,
    senderKid: h.senderKid,
    recipientKid: h.recipientKid,
    payloadBytes: payload,
    payloadSha256Hex: digestHex,
    merkleRootHex: h.merkleRootHex,
    verifiedHopCount: maxVerifiedHops,
  };
}

/** Bytes canónicos para recibo de entrega extremo a extremo firmado por el destinatario. */
function canonicalAckBytes(ack) {
  return enc.encode(
    JSON.stringify([
      'SENDA-E2E-DELIVERY-ACK-v1',
      ack.msgId,
      ack.payloadSha256Hex,
      ack.merkleRootHex,
      ack.senderKid,
      ack.recipientKid,
      ack.receivedAtSec,
      ack.verifiedHopCount,
    ]),
  );
}

/**
 * El destinatario B firma un recibo criptográfico tras reconstruir y verificar íntegramente el mensaje.
 * Prohíbe auto-ACK (`recipient.kid === senderKid`) salvo que `allowSelfLoopback` se pida explícitamente.
 *
 * @param {{
 *   reconstructed: { msgId:string, senderKid:string, recipientKid:string, payloadSha256Hex:string, merkleRootHex:string, verifiedHopCount:number },
 *   recipient: { kid:string, privateKey:CryptoKey },
 *   receivedAtSec: number,
 *   allowSelfLoopback?: boolean
 * }} p
 */
export async function createSignedDeliveryReceipt(p) {
  const r = p.reconstructed;
  if (p.recipient.kid !== r.recipientKid) {
    throw new Error('SIGNER_NOT_INTENDED_RECIPIENT');
  }
  if (!p.allowSelfLoopback && p.recipient.kid === r.senderKid) {
    throw new Error('SELF_ACK_PROHIBITED');
  }
  const ack = {
    version: 1,
    msgId: r.msgId,
    payloadSha256Hex: r.payloadSha256Hex,
    merkleRootHex: r.merkleRootHex,
    senderKid: r.senderKid,
    recipientKid: p.recipient.kid,
    receivedAtSec: p.receivedAtSec,
    verifiedHopCount: r.verifiedHopCount,
  };
  const sig = new Uint8Array(await subtle.sign(ECDSA_ALG, p.recipient.privateKey, canonicalAckBytes(ack)));
  return { ...ack, sigB64: b64(sig) };
}

/**
 * El emisor A verifica que la confirmación de entrega proviene criptográficamente del destinatario B
 * y corresponde exactamente al `msgId` y `payloadSha256Hex` emitidos (rechazando auto-ACK y ACK de relé).
 *
 * @param {any} receipt
 * @param {{
 *   expectedHeader: { msgId:string, senderKid:string, recipientKid:string, payloadSha256Hex:string, merkleRootHex:string },
 *   recipientPublicKey?: CryptoKey,
 *   recipientPublicJwk?: any,
 *   allowSelfLoopback?: boolean
 * }} opts
 */
export async function verifySignedDeliveryReceipt(receipt, opts) {
  const h = opts.expectedHeader;
  if (!receipt || receipt.version !== 1 || typeof receipt.sigB64 !== 'string') {
    return { ok: false, reason: 'MALFORMED_RECEIPT' };
  }
  if (
    receipt.msgId !== h.msgId ||
    receipt.payloadSha256Hex !== h.payloadSha256Hex ||
    receipt.merkleRootHex !== h.merkleRootHex ||
    receipt.senderKid !== h.senderKid ||
    receipt.recipientKid !== h.recipientKid
  ) {
    return { ok: false, reason: 'RECEIPT_BINDING_MISMATCH' };
  }
  if (!opts.allowSelfLoopback && receipt.recipientKid === h.senderKid) {
    return { ok: false, reason: 'SELF_ACK_PROHIBITED' };
  }
  const pubKey =
    opts.recipientPublicKey ?? (await importVerifyKey(opts.recipientPublicJwk, h.recipientKid)).key;
  const ok = await subtle.verify(ECDSA_ALG, pubKey, asBuf(unb64(receipt.sigB64)), asBuf(canonicalAckBytes(receipt)));
  return ok
    ? { ok: true, msgId: receipt.msgId, verifiedHopCount: receipt.verifiedHopCount, receivedAtSec: receipt.receivedAtSec }
    : { ok: false, reason: 'BAD_RECEIPT_SIGNATURE' };
}
