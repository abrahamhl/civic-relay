// @ts-check
/**
 * SENDA · Máquina de Estados de Asistencia al Dispositivo con 4 Candados (`device-assist-guard.mjs`)
 *
 * Corrige el tratamiento monolítico de `device-assist.mjs` en la PR #150 (Mandato §4.E y §6):
 *  1. Interruptor de seguridad inamovible en compilaciones públicas:
 *     `PUBLIC_DEVICE_ASSIST_ENABLED = false` (coherente con `REMOTE_COMMANDS_PUBLIC_ENABLED = false`
 *     en `AGENTS.md`). Ninguna solicitud remota puede ejecutarse en abierto.
 *  2. Candado 1 (Compuerta institucional): exige contexto explícito de laboratorio/piloto autorizado;
 *     en modo público falla cerrado con `PUBLIC_ASSIST_DISABLED`.
 *  3. Candado 2 (Política firmada por el titular): firmada con ECDSA P-256 por `ownerKid`, con
 *     `policyVersion` estrictamente monotónica (impide ataques de rollback a una política antigua),
 *     lista cerrada de acciones permitidas, autoridades autorizadas y ventana de expiración.
 *  4. Candado 3 (Orden firmada por autoridad acreditada y no revocada): firmada con ECDSA P-256 por
 *     `authorityKid`, vinculada a `incidentId`, con `requestSeq` anti-replay y TTL corto (<= 900 s).
 *  5. Candado 4 (Separación honesta entre estado software y permisos físicos de Android/iOS):
 *     el software NUNCA finge haber encendido radios ni sirenas si el sistema operativo móvil exige
 *     permiso o gesto en primer plano. Si falta un puente nativo verificado con permiso concedido,
 *     el estado se detiene en `'AWAITING_OS_PERMISSION_OR_GESTURE'` con
 *     `hardwareExecutionBasis: 'NOT_EXECUTED_OS_GATE_REQUIRED'`.
 *  6. Registro de auditoría inmutable encadenado por SHA-256 y revocación inmediata por el titular.
 */

import { b64, unb64 } from './b64.mjs';
import { importVerifyKey } from './hop-authenticated-bundle.mjs';

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
const ECDSA_ALG = { name: 'ECDSA', hash: 'SHA-256' };

/** Interruptor de seguridad innegociable: desactivado en despliegues públicos. */
export const PUBLIC_DEVICE_ASSIST_ENABLED = false;

export const ALLOWED_ASSIST_ACTIONS = Object.freeze([
  'AUDIBLE_SIREN_BEACON',
  'SCREEN_SOS_FLASH',
  'ENABLE_LOCAL_BLE_ADVERTISING',
  'QUEUE_OFFLINE_STATUS_PING',
]);

/** Acciones que en Android/iOS requieren permiso explícito del SO o gesto del usuario en primer plano. */
const ACTIONS_REQUIRING_NATIVE_OS_GATE = new Set([
  'AUDIBLE_SIREN_BEACON',
  'ENABLE_LOCAL_BLE_ADVERTISING',
]);

/** @param {Uint8Array} bytes */
const toHex = (bytes) => Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('');

/** @param {string} text */
async function sha256Hex(text) {
  const buf = await subtle.digest('SHA-256', enc.encode(text));
  return toHex(new Uint8Array(buf));
}

function canonicalPolicyBytes(p) {
  return enc.encode(
    JSON.stringify([
      'SENDA-ASSIST-POLICY-v1',
      p.deviceId,
      p.ownerKid,
      p.policyVersion,
      p.issuedAtSec,
      p.expiresAtSec,
      [...p.allowedActions].sort(),
      [...p.allowedAuthorityKids].sort(),
    ]),
  );
}

function canonicalRequestBytes(r) {
  return enc.encode(
    JSON.stringify([
      'SENDA-ASSIST-REQ-v1',
      r.requestId,
      r.deviceId,
      r.authorityKid,
      r.incidentId,
      r.action,
      r.requestSeq,
      r.issuedAtSec,
      r.expiresAtSec,
    ]),
  );
}

/**
 * Firma una política de consentimiento previo del titular del dispositivo.
 *
 * @param {{
 *   deviceId: string,
 *   owner: { kid:string, privateKey:CryptoKey },
 *   policyVersion: number,
 *   issuedAtSec: number,
 *   expiresAtSec: number,
 *   allowedActions: string[],
 *   allowedAuthorityKids: string[]
 * }} p
 */
export async function signOwnerAssistPolicy(p) {
  if (!p?.deviceId || typeof p.deviceId !== 'string') throw new RangeError('deviceId requerido');
  if (!Number.isSafeInteger(p.policyVersion) || p.policyVersion < 1) {
    throw new RangeError('policyVersion entero >= 1 requerido');
  }
  if (!Number.isSafeInteger(p.issuedAtSec) || !Number.isSafeInteger(p.expiresAtSec) || p.expiresAtSec <= p.issuedAtSec) {
    throw new RangeError('ventana temporal de política inválida');
  }
  for (const act of p.allowedActions) {
    if (!ALLOWED_ASSIST_ACTIONS.includes(act)) throw new RangeError(`Acción no soportada: ${act}`);
  }
  const record = {
    version: 1,
    deviceId: p.deviceId,
    ownerKid: p.owner.kid,
    policyVersion: p.policyVersion,
    issuedAtSec: p.issuedAtSec,
    expiresAtSec: p.expiresAtSec,
    allowedActions: [...new Set(p.allowedActions)],
    allowedAuthorityKids: [...new Set(p.allowedAuthorityKids)],
  };
  const sig = new Uint8Array(await subtle.sign(ECDSA_ALG, p.owner.privateKey, canonicalPolicyBytes(record)));
  return Object.freeze({ ...record, sigB64: b64(sig) });
}

/**
 * Firma una solicitud de asistencia emitida por una autoridad de protección civil acreditada.
 *
 * @param {{
 *   requestId?: string,
 *   deviceId: string,
 *   authority: { kid:string, privateKey:CryptoKey },
 *   incidentId: string,
 *   action: string,
 *   requestSeq: number,
 *   issuedAtSec: number,
 *   ttlSec?: number
 * }} r
 */
export async function signAuthorityAssistRequest(r) {
  const ttlSec = r.ttlSec ?? 300;
  if (!Number.isSafeInteger(ttlSec) || ttlSec < 1 || ttlSec > 900) {
    throw new RangeError('ttlSec de asistencia debe estar en 1..900 s');
  }
  if (!ALLOWED_ASSIST_ACTIONS.includes(r.action)) {
    throw new RangeError(`Acción no permitida: ${r.action}`);
  }
  if (!Number.isSafeInteger(r.requestSeq) || r.requestSeq < 1) {
    throw new RangeError('requestSeq entero >= 1 requerido');
  }
  const requestId = r.requestId ?? toHex(globalThis.crypto.getRandomValues(new Uint8Array(12)));
  const record = {
    version: 1,
    requestId,
    deviceId: r.deviceId,
    authorityKid: r.authority.kid,
    incidentId: r.incidentId,
    action: r.action,
    requestSeq: r.requestSeq,
    issuedAtSec: r.issuedAtSec,
    expiresAtSec: r.issuedAtSec + ttlSec,
  };
  const sig = new Uint8Array(await subtle.sign(ECDSA_ALG, r.authority.privateKey, canonicalRequestBytes(record)));
  return Object.freeze({ ...record, sigB64: b64(sig) });
}

/**
 * Crea el guardián con estado de Device Assist para un dispositivo concreto.
 *
 * @param {{
 *   deviceId: string,
 *   ownerPublicKey?: CryptoKey,
 *   ownerPublicJwk?: any,
 *   ownerKid: string,
 *   authorityKeyring: Map<string, { publicKey?:CryptoKey, publicJwk?:any, revokedFromSec?:number }>,
 *   institutionalSandboxEnabled?: boolean
 * }} cfg
 */
export function createDeviceAssistGuard(cfg) {
  if (!cfg?.deviceId || !cfg?.ownerKid) throw new TypeError('deviceId y ownerKid requeridos');

  let highestPolicyVersion = 0;
  /** @type {any | null} */
  let activePolicy = null;
  let emergencyRevokedByOwner = false;
  /** @type {Map<string, number>} */
  const highestSeqByAuthority = new Map();
  /** @type {Array<{seq:number, atSec:number, event:string, state:string, detail:string, prevHashHex:string, entryHashHex:string}>} */
  const auditChain = [];

  async function recordAudit(atSec, event, state, detail) {
    const prevHashHex = auditChain.length > 0 ? auditChain[auditChain.length - 1].entryHashHex : '0'.repeat(64);
    const seq = auditChain.length + 1;
    const entryHashHex = await sha256Hex(`ASSIST_AUDIT|${seq}|${atSec}|${event}|${state}|${detail}|${prevHashHex}`);
    const entry = Object.freeze({ seq, atSec, event, state, detail, prevHashHex, entryHashHex });
    auditChain.push(entry);
    return entry;
  }

  return {
    deviceId: cfg.deviceId,

    /**
     * Instala o actualiza la política firmada por el titular, exigiendo versión estrictamente creciente.
     * @param {any} signedPolicy
     * @param {number} nowSec
     */
    async installOwnerPolicy(signedPolicy, nowSec) {
      if (!signedPolicy || signedPolicy.deviceId !== cfg.deviceId || signedPolicy.ownerKid !== cfg.ownerKid) {
        await recordAudit(nowSec, 'POLICY_REJECTED', 'LOCKED', 'DEVICE_OR_OWNER_MISMATCH');
        return { ok: false, reason: 'DEVICE_OR_OWNER_MISMATCH' };
      }
      if (signedPolicy.policyVersion <= highestPolicyVersion) {
        await recordAudit(nowSec, 'POLICY_ROLLBACK_BLOCKED', 'LOCKED', `v=${signedPolicy.policyVersion}<=max=${highestPolicyVersion}`);
        return { ok: false, reason: 'POLICY_VERSION_ROLLBACK' };
      }
      if (nowSec >= signedPolicy.expiresAtSec) {
        await recordAudit(nowSec, 'POLICY_EXPIRED', 'LOCKED', `now=${nowSec}`);
        return { ok: false, reason: 'POLICY_ALREADY_EXPIRED' };
      }
      const ownerKey =
        cfg.ownerPublicKey ?? (await importVerifyKey(cfg.ownerPublicJwk, cfg.ownerKid)).key;
      const valid = await subtle.verify(
        ECDSA_ALG,
        ownerKey,
        unb64(signedPolicy.sigB64),
        canonicalPolicyBytes(signedPolicy),
      );
      if (!valid) {
        await recordAudit(nowSec, 'POLICY_BAD_SIGNATURE', 'LOCKED', 'INVALID_OWNER_SIG');
        return { ok: false, reason: 'BAD_OWNER_POLICY_SIGNATURE' };
      }
      highestPolicyVersion = signedPolicy.policyVersion;
      activePolicy = signedPolicy;
      emergencyRevokedByOwner = false;
      await recordAudit(nowSec, 'POLICY_INSTALLED', 'POLICY_ARMED', `v=${highestPolicyVersion}`);
      return { ok: true, policyVersion: highestPolicyVersion };
    },

    /** Botón físico/local de revocación inmediata por el titular del dispositivo. */
    async revokeAllByOwner(nowSec, reason = 'OWNER_MANUAL_REVOCATION') {
      emergencyRevokedByOwner = true;
      activePolicy = null;
      await recordAudit(nowSec, 'OWNER_EMERGENCY_REVOKE', 'REVOKED_LOCKED', reason);
      return { ok: true, state: 'REVOKED_LOCKED' };
    },

    /**
     * Evalúa los 4 candados sobre una solicitud remota de asistencia.
     *
     * @param {any} request
     * @param {{
     *   nowSec: number,
     *   osRuntimeContext?: {
     *     platform: 'WEB_PWA' | 'ANDROID_NATIVE' | 'IOS_NATIVE' | 'NODE_TEST',
     *     osPermissionGranted?: boolean,
     *     userForegroundGestureConfirmed?: boolean,
     *     hardwareBridgeVerified?: boolean
     *   }
     * }} ctx
     */
    async evaluateAssistRequest(request, ctx) {
      const nowSec = ctx.nowSec;
      const osCtx = ctx.osRuntimeContext ?? { platform: 'WEB_PWA' };

      // CANDADO 1: Interruptor público desactivado salvo entorno institucional explícito
      if (!PUBLIC_DEVICE_ASSIST_ENABLED && cfg.institutionalSandboxEnabled !== true) {
        await recordAudit(nowSec, 'ASSIST_BLOCKED_LOCK1', 'DENIED_PUBLIC_SWITCH_OFF', request?.action ?? 'UNKNOWN');
        return Object.freeze({
          ok: false,
          state: 'DENIED_PUBLIC_SWITCH_OFF',
          failedLock: 1,
          reason: 'PUBLIC_DEVICE_ASSIST_DISABLED',
          hardwareExecutionBasis: 'NOT_EXECUTED',
        });
      }

      // CANDADO 2: Política activa y no revocada del propietario
      if (emergencyRevokedByOwner || !activePolicy) {
        await recordAudit(nowSec, 'ASSIST_BLOCKED_LOCK2', 'DENIED_NO_OWNER_POLICY', request?.action ?? 'UNKNOWN');
        return Object.freeze({
          ok: false,
          state: 'DENIED_NO_OWNER_POLICY',
          failedLock: 2,
          reason: emergencyRevokedByOwner ? 'OWNER_REVOKED' : 'NO_ACTIVE_POLICY',
          hardwareExecutionBasis: 'NOT_EXECUTED',
        });
      }
      if (nowSec >= activePolicy.expiresAtSec) {
        await recordAudit(nowSec, 'ASSIST_BLOCKED_LOCK2', 'DENIED_POLICY_EXPIRED', `v=${activePolicy.policyVersion}`);
        return Object.freeze({
          ok: false,
          state: 'DENIED_POLICY_EXPIRED',
          failedLock: 2,
          reason: 'OWNER_POLICY_EXPIRED',
          hardwareExecutionBasis: 'NOT_EXECUTED',
        });
      }
      if (!activePolicy.allowedActions.includes(request?.action)) {
        await recordAudit(nowSec, 'ASSIST_BLOCKED_LOCK2', 'DENIED_ACTION_OUT_OF_SCOPE', String(request?.action));
        return Object.freeze({
          ok: false,
          state: 'DENIED_ACTION_OUT_OF_SCOPE',
          failedLock: 2,
          reason: 'ACTION_NOT_IN_OWNER_POLICY',
          hardwareExecutionBasis: 'NOT_EXECUTED',
        });
      }
      if (!activePolicy.allowedAuthorityKids.includes(request?.authorityKid)) {
        await recordAudit(nowSec, 'ASSIST_BLOCKED_LOCK2', 'DENIED_AUTHORITY_NOT_TRUSTED_BY_OWNER', String(request?.authorityKid));
        return Object.freeze({
          ok: false,
          state: 'DENIED_AUTHORITY_NOT_TRUSTED_BY_OWNER',
          failedLock: 2,
          reason: 'AUTHORITY_NOT_IN_OWNER_POLICY',
          hardwareExecutionBasis: 'NOT_EXECUTED',
        });
      }

      // CANDADO 3: Firma criptográfica de autoridad institucional, vigencia, CRL y anti-replay
      if (!request || request.deviceId !== cfg.deviceId || nowSec > request.expiresAtSec || request.issuedAtSec > nowSec + 30) {
        await recordAudit(nowSec, 'ASSIST_BLOCKED_LOCK3', 'DENIED_INVALID_REQUEST_WINDOW', String(request?.requestId));
        return Object.freeze({
          ok: false,
          state: 'DENIED_INVALID_REQUEST_WINDOW',
          failedLock: 3,
          reason: 'REQUEST_DEVICE_OR_TTL_INVALID',
          hardwareExecutionBasis: 'NOT_EXECUTED',
        });
      }
      const authEntry = cfg.authorityKeyring.get(request.authorityKid);
      if (!authEntry) {
        await recordAudit(nowSec, 'ASSIST_BLOCKED_LOCK3', 'DENIED_UNKNOWN_AUTHORITY', request.authorityKid);
        return Object.freeze({
          ok: false,
          state: 'DENIED_UNKNOWN_AUTHORITY',
          failedLock: 3,
          reason: 'UNKNOWN_AUTHORITY_KEY',
          hardwareExecutionBasis: 'NOT_EXECUTED',
        });
      }
      if (Number.isFinite(authEntry.revokedFromSec) && request.issuedAtSec >= authEntry.revokedFromSec) {
        await recordAudit(nowSec, 'ASSIST_BLOCKED_LOCK3', 'DENIED_REVOKED_AUTHORITY', request.authorityKid);
        return Object.freeze({
          ok: false,
          state: 'DENIED_REVOKED_AUTHORITY',
          failedLock: 3,
          reason: 'AUTHORITY_KEY_REVOKED',
          hardwareExecutionBasis: 'NOT_EXECUTED',
        });
      }
      const prevSeq = highestSeqByAuthority.get(request.authorityKid) ?? 0;
      if (request.requestSeq <= prevSeq) {
        await recordAudit(nowSec, 'ASSIST_BLOCKED_LOCK3', 'DENIED_REPLAY_SEQ', `seq=${request.requestSeq}<=prev=${prevSeq}`);
        return Object.freeze({
          ok: false,
          state: 'DENIED_REPLAY_SEQ',
          failedLock: 3,
          reason: 'REPLAY_OR_OUT_OF_ORDER_SEQ',
          hardwareExecutionBasis: 'NOT_EXECUTED',
        });
      }
      const authKey =
        authEntry.publicKey ?? (await importVerifyKey(authEntry.publicJwk, request.authorityKid)).key;
      const validReqSig = await subtle.verify(
        ECDSA_ALG,
        authKey,
        unb64(request.sigB64),
        canonicalRequestBytes(request),
      );
      if (!validReqSig) {
        await recordAudit(nowSec, 'ASSIST_BLOCKED_LOCK3', 'DENIED_BAD_AUTHORITY_SIG', request.requestId);
        return Object.freeze({
          ok: false,
          state: 'DENIED_BAD_AUTHORITY_SIG',
          failedLock: 3,
          reason: 'BAD_AUTHORITY_SIGNATURE',
          hardwareExecutionBasis: 'NOT_EXECUTED',
        });
      }

      // Avanza contador anti-replay tras verificar firma auténtica
      highestSeqByAuthority.set(request.authorityKid, request.requestSeq);

      // CANDADO 4: Compuerta real del Sistema Operativo móvil (Android / iOS / PWA)
      const needsNativeGate = ACTIONS_REQUIRING_NATIVE_OS_GATE.has(request.action);
      const hasVerifiedNativePermission =
        (osCtx.platform === 'ANDROID_NATIVE' || osCtx.platform === 'IOS_NATIVE') &&
        osCtx.hardwareBridgeVerified === true &&
        osCtx.osPermissionGranted === true &&
        (osCtx.platform !== 'IOS_NATIVE' || osCtx.userForegroundGestureConfirmed === true);

      if (needsNativeGate && !hasVerifiedNativePermission) {
        await recordAudit(
          nowSec,
          'ASSIST_GATED_LOCK4_OS',
          'AWAITING_OS_PERMISSION_OR_GESTURE',
          `${osCtx.platform}:${request.action}`,
        );
        return Object.freeze({
          ok: true,
          cryptoLocksVerified: true,
          state: 'AWAITING_OS_PERMISSION_OR_GESTURE',
          pendingLock: 4,
          reason: 'OS_PERMISSION_OR_FOREGROUND_GESTURE_REQUIRED',
          deploymentGate: 'INSTITUTIONAL_SANDBOX_ONLY',
          hardwareExecutionBasis: 'NOT_EXECUTED_OS_GATE_REQUIRED',
        });
      }

      await recordAudit(
        nowSec,
        'ASSIST_AUTHORIZED',
        'AUTHORIZED_FOR_DISPATCH',
        `${osCtx.platform}:${request.action}:inc=${request.incidentId}`,
      );
      return Object.freeze({
        ok: true,
        cryptoLocksVerified: true,
        state: 'AUTHORIZED_FOR_DISPATCH',
        deploymentGate: 'INSTITUTIONAL_SANDBOX_ONLY',
        hardwareExecutionBasis: hasVerifiedNativePermission
          ? 'NATIVE_BRIDGE_READY_NOT_TESTED_PHYSICALLY'
          : 'SOFTWARE_ONLY_ACTION',
      });
    },

    /** Verifica la integridad criptográfica completa de la cadena de auditoría local. */
    async verifyAuditChain() {
      let prev = '0'.repeat(64);
      for (let i = 0; i < auditChain.length; i++) {
        const e = auditChain[i];
        const expected = await sha256Hex(
          `ASSIST_AUDIT|${e.seq}|${e.atSec}|${e.event}|${e.state}|${e.detail}|${prev}`,
        );
        if (e.seq !== i + 1 || e.prevHashHex !== prev || e.entryHashHex !== expected) {
          return { ok: false, corruptedAtSeq: i + 1 };
        }
        prev = e.entryHashHex;
      }
      return { ok: true, entries: auditChain.length, headHashHex: prev };
    },

    getAuditLog() {
      return [...auditChain];
    },
  };
}
