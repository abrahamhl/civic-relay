// Verificación de alertas oficiales en el lado del RECEPTOR (auditoría P1-4, continuación).
//
// Funciona igual en Node ≥ 20 y en el navegador (solo WebCrypto, sin dependencias).
//
// Qué comprueba:
//   1. El `kid` de la alerta está en un JWKS que el receptor ya tiene (fijado de antemano o
//      guardado la primera vez). Descargar el JWKS del mismo servidor en cada consulta NO es un
//      ancla de confianza: un servidor comprometido firmaría y publicaría su propia clave.
//   2. El `kid` es la huella RFC 7638 de esa clave (no un nombre arbitrario).
//   3. El contenido firmado coincide con lo que se ENSEÑA (título, cuerpo, gravedad, zona…).
//      Sin esto, un relé podría cambiar el texto visible y la firma seguiría pasando.
//   4. La firma ECDSA P-256/SHA-256 (DER) es válida.
// Qué NO comprueba: el estado (retirada/caducada) no va firmado; se informa aparte como dato
// del servidor. Tampoco valida la credencial de la organización: eso lo hace el servidor con
// `verifyAuthority` y aquí solo se muestra.

const enc = new TextEncoder();
const subtle = () => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error('WebCrypto no disponible');
  return s;
};

/** Contenido canónico firmado de una alerta. Fuente única: el servidor lo importa de aquí. */
export function canonicalAlertPayload(a) {
  return JSON.stringify([a.id, a.orgId, a.credentialId, a.severity, a.urgency, a.title, a.body, a.bbox ?? null, a.eventId ?? null, a.issuedAt, a.expiresAt]);
}

/** Reconstruye el contenido firmado a partir de los campos que el usuario VE. */
export function canonicalFromDisplayed(alert) {
  return canonicalAlertPayload({
    id: alert?.id,
    orgId: alert?.provenance?.organization?.id,
    credentialId: alert?.provenance?.credential?.id,
    severity: alert?.severity,
    urgency: alert?.urgency,
    title: alert?.title,
    body: alert?.body,
    bbox: alert?.bbox ?? null,
    eventId: alert?.eventId ?? null,
    issuedAt: alert?.issuedAt,
    expiresAt: alert?.expiresAt,
  });
}

function b64urlToBytes(s) {
  const b64 = String(s).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function bytesToB64url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Huella RFC 7638 de una JWK EC pública. */
export async function jwkThumbprint(jwk) {
  const canon = JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y });
  return bytesToB64url(new Uint8Array(await subtle().digest('SHA-256', enc.encode(canon))));
}

/** ECDSA DER (SEQUENCE{INTEGER r, INTEGER s}) → r||s de 64 bytes que exige WebCrypto. */
export function derToP1363(der, size = 32) {
  const fail = () => { throw new Error('DER_INVALID'); };
  let i = 0;
  if (der[i++] !== 0x30) fail();
  let len = der[i++];
  if (len & 0x80) { const n = len & 0x7f; if (n !== 1) fail(); len = der[i++]; }
  if (len !== der.length - i) fail();
  const out = new Uint8Array(size * 2);
  for (let k = 0; k < 2; k++) {
    if (der[i++] !== 0x02) fail();
    const l = der[i++];
    if (!l || l > size + 1 || i + l > der.length) fail();
    let int = der.subarray(i, i + l);
    i += l;
    while (int.length > size && int[0] === 0) int = int.subarray(1);
    if (int.length > size) fail();
    out.set(int, k * size + (size - int.length));
  }
  if (i !== der.length) fail();
  return out;
}

/**
 * @param {any} alert  alerta tal como la devuelve /api/alerts
 * @param {{jwks:{keys:any[]}, now?:number}} opts  `jwks` es el ancla que el receptor ya tiene
 * @returns {Promise<{status:'VERIFIED'|'INVALID'|'UNKNOWN_KEY'|'NO_SIGNATURE', reasons:string[], kid:string|null, expired:boolean, serverStatus:string|null}>}
 */
export async function verifyAlert(alert, { jwks, now = Date.now() } = {}) {
  const sig = alert?.provenance?.signature;
  const raw = alert?.provenance?.serverSignature;
  const base = {
    kid: sig?.kid ?? null,
    expired: Number.isFinite(alert?.expiresAt) ? now >= alert.expiresAt : false,
    serverStatus: typeof alert?.status === 'string' ? alert.status : null,
  };
  if (!sig || typeof raw !== 'string' || !raw) return { ...base, status: 'NO_SIGNATURE', reasons: ['NO_SIGNATURE'] };
  if (sig.alg !== 'ECDSA_P256_SHA256_DER') return { ...base, status: 'INVALID', reasons: ['ALG_UNSUPPORTED'] };

  const jwk = Array.isArray(jwks?.keys) ? jwks.keys.find((k) => k && k.kid === sig.kid) : null;
  if (!jwk) return { ...base, status: 'UNKNOWN_KEY', reasons: ['KID_NOT_IN_PINNED_JWKS'] };

  const reasons = [];
  if (jwk.kty !== 'EC' || jwk.crv !== 'P-256') reasons.push('JWK_NOT_P256');
  else if ((await jwkThumbprint(jwk)) !== jwk.kid) reasons.push('KID_NOT_THUMBPRINT');

  const displayed = canonicalFromDisplayed(alert);
  if (typeof sig.signedPayload === 'string' && sig.signedPayload !== displayed) reasons.push('DISPLAY_MISMATCH');

  let ok = false;
  if (!reasons.includes('JWK_NOT_P256')) {
    try {
      const key = await subtle().importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      // Se verifica SIEMPRE sobre lo que se muestra, no sobre el `signedPayload` que trae la alerta.
      ok = await subtle().verify({ name: 'ECDSA', hash: 'SHA-256' }, key, derToP1363(b64urlToBytes(raw)), enc.encode(displayed));
    } catch {
      ok = false;
    }
  }
  if (!ok) reasons.push('SIGNATURE_INVALID');
  return { ...base, status: reasons.length ? 'INVALID' : 'VERIFIED', reasons };
}
