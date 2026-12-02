// Ancla de confianza de las alertas en ESTE dispositivo (auditoría P1-4, continuación).
//
// Modelo declarado: «confianza en el primer uso» (TOFU). La primera vez que el móvil ve el JWKS
// del servidor lo guarda; después solo verifica con lo guardado y NO acepta claves nuevas en
// silencio: una alerta firmada con una clave que no estaba anclada sale como «no comprobada».
// Límite honesto: si el servidor ya estaba comprometido en ese primer uso, el ancla también.
// El camino robusto es fijar el JWKS por otro canal (QR del organismo, instalación); ver
// apps/senda-live/scripts/verify-alert.mjs para la verificación sin red.
import { verifyAlert } from '../../../shared/alert-verify.mjs';
import { api } from '../api/client';

const KEY = 'senda.alertJwks.v1';

export type AlertCheck = { status: 'VERIFIED' | 'INVALID' | 'UNKNOWN_KEY' | 'NO_SIGNATURE' | 'UNAVAILABLE'; reasons: string[]; anchoredAt?: string };

type Pinned = { jwks: { keys: any[] }; anchoredAt: string };

function readPinned(): Pinned | null {
  try {
    const raw = localStorage.getItem(KEY);
    const p = raw ? JSON.parse(raw) : null;
    return p && Array.isArray(p.jwks?.keys) ? p : null;
  } catch {
    return null;
  }
}

export async function loadAlertAnchor(): Promise<Pinned | null> {
  const pinned = readPinned();
  if (pinned) return pinned;
  try {
    const jwks = await api.getAlertKeys();
    if (!Array.isArray(jwks?.keys) || jwks.keys.length === 0) return null;
    const fresh = { jwks, anchoredAt: new Date().toISOString() };
    try { localStorage.setItem(KEY, JSON.stringify(fresh)); } catch { /* sin almacenamiento: se usa solo en memoria */ }
    return fresh;
  } catch {
    return null;
  }
}

export async function checkAlert(alert: any, anchor: Pinned | null): Promise<AlertCheck> {
  if (!anchor) return { status: 'UNAVAILABLE', reasons: ['NO_ANCHOR'] };
  try {
    const r = await verifyAlert(alert, { jwks: anchor.jwks });
    return { status: r.status, reasons: r.reasons, anchoredAt: anchor.anchoredAt };
  } catch {
    return { status: 'UNAVAILABLE', reasons: ['WEBCRYPTO_UNAVAILABLE'] };
  }
}

export const ALERT_CHECK_LABEL: Record<AlertCheck['status'], { text: string; tone: 'ok' | 'warn' | 'bad' }> = {
  VERIFIED: { text: 'Firma comprobada en este dispositivo', tone: 'ok' },
  UNKNOWN_KEY: { text: 'Firmada con una clave nueva que este dispositivo no tenía anclada: no comprobada', tone: 'warn' },
  INVALID: { text: 'Firma NO válida: el texto o la zona pueden estar alterados. Confirma por el 112 o fuentes oficiales', tone: 'bad' },
  NO_SIGNATURE: { text: 'Sin firma: no se puede comprobar el origen', tone: 'bad' },
  UNAVAILABLE: { text: 'No se pudo comprobar la firma en este dispositivo', tone: 'warn' },
};
