/**
 * SENDA · Número de seguridad entre dos contactos (verificación humana del cifrado de extremo a extremo).
 *
 * El cifrado protege el contenido, pero si alguien sustituye la tarjeta de contacto durante el intercambio
 * (QR, archivo, SMS) podría ponerse en medio. Comparar en persona o por voz un número derivado de las claves
 * de AMBOS lo detecta: si una sola clave cambia, el número cambia.
 *
 * Construcción (misma idea que el «safety number» de Signal, no es una primitiva nueva):
 *   código(id) = SHA-256 iterado 5200 veces sobre (versión ‖ claveFirma ‖ claveCaja) → 30 dígitos (6 grupos de 5)
 *   número(A,B) = código(menor) ‖ código(mayor)   → 60 dígitos, IGUAL en los dos móviles.
 * Las iteraciones encarecen buscar a fuerza bruta una identidad cuyo código coincida en parte.
 */
import { unb64 } from './b64.mjs';

const subtle = globalThis.crypto.subtle;
const VERSION = 0x01;
export const SAFETY_ITERATIONS = 5200;

async function identityCode(pub, iterations) {
  const key = new Uint8Array([VERSION, ...unb64(pub.signPub.x), ...unb64(pub.signPub.y), ...unb64(pub.boxPub.x), ...unb64(pub.boxPub.y)]);
  let h = key;
  for (let i = 0; i < iterations; i++) h = new Uint8Array(await subtle.digest('SHA-256', new Uint8Array([...h, ...key])));
  const groups = [];
  for (let g = 0; g < 6; g++) {
    // 5 bytes → entero de 40 bits → 5 dígitos (mod 100000)
    let n = 0;
    for (let k = 0; k < 5; k++) n = n * 256 + h[g * 5 + k];
    groups.push(String(n % 100000).padStart(5, '0'));
  }
  return groups;
}

/** Número de seguridad de 60 dígitos (12 grupos de 5) compartido por A y B. */
export async function safetyNumber(pubA, pubB, { iterations = SAFETY_ITERATIONS } = {}) {
  for (const p of [pubA, pubB]) if (!p?.signPub?.x || !p?.boxPub?.x) throw new TypeError('identidad pública incompleta');
  const [ca, cb] = await Promise.all([identityCode(pubA, iterations), identityCode(pubB, iterations)]);
  const [first, second] = ca.join('') <= cb.join('') ? [ca, cb] : [cb, ca];
  const groups = [...first, ...second];
  return { groups, text: groups.join(' '), spoken: groups.map((g) => g.split('').join(' ')).join(' · ') };
}
