# RFC-0001 · SVBE (SENDA Verifiable Bearer Envelope) v1

**Estado:** implementado y probado en host (`packages/senda/src/svbe.mjs`, 5/5 pruebas).
**No es** un protocolo de cifrado ni de autenticación. Es un marco de bytes para transportar una cabecera mínima y una carga ya cifrada por canales cortos (SMS, LoRa, acústico, QR).
**Autenticidad:** sigue dependiendo del sobre v2 de `envelope.mjs` (ECDSA P-256 + ECDH + HKDF + AES-256-GCM). SVBE no la sustituye.
**Límite:** el CRC-32 detecta corrupción accidental; no resiste a un adversario. La validación SVBE no prueba entrega, ni autoría, ni que el destino exista.

## 1. Formato

Cabecera fija de 54 bytes, big-endian, seguida de la carga y un CRC-32 de 4 bytes.

| Offset | Bytes | Campo | Regla |
|---:|---:|---|---|
| 0 | 4 | magic | ASCII `SVB1` |
| 4 | 1 | versión | `1` |
| 5 | 1 | flags | bit0 cifrado, bit1 requiere ACK |
| 6 | 1 | kind | índice de `KINDS` de `envelope.mjs` |
| 7 | 1 | prioridad | `0..9` |
| 8 | 4 | TTL segundos | u32 |
| 12 | 6 | `createdAt` ms | u48; rechaza futuro > 5 min |
| 18 | 16 | `messageId` | 16 B base64url sin relleno |
| 34 | 16 | destinatario | 16 B base64url sin relleno |
| 50 | 4 | longitud de carga | u32 |
| 54 | n | carga | bytes ya cifrados |
| 54+n | 4 | CRC-32 | sobre cabecera + carga |

La codificación es determinista: el mismo objeto produce los mismos bytes.

## 2. API

- `validateSvbe(obj, {now})` → `{ok, reason?}`; no lanza.
- `encodeSvbe(obj)` → `Uint8Array`; lanza con código si la forma es inválida.
- `decodeSvbe(bytes)` → `{ok, value|reason}`; nunca lanza con bytes arbitrarios.
- `validateSvbeOrEnvelopeV2(obj)` → acepta un sobre v2 real y lo describe como `format:'ENVELOPE_V2'` sin reescribirlo.

## 3. Códigos de error

`MALFORMED_SVBE`, `BAD_VERSION`, `BAD_KIND`, `BAD_PRIORITY`, `TTL_TOO_LONG`, `BAD_CREATED_AT`, `CREATED_IN_FUTURE`, `BAD_MESSAGE_ID`, `BAD_RECIPIENT`, `BAD_FLAGS`, `BAD_BASE64`, `BAD_PAYLOAD_TYPE`, `PAYLOAD_TOO_LARGE`, `BAD_INPUT_TYPE`, `TRUNCATED`, `TOO_LARGE`, `BAD_MAGIC`, `BAD_LENGTH`, `BAD_CRC`, `DECODE_THREW`.

## 4. Compatibilidad

- No modifica `envelope.mjs`.
- Un sobre v2 se valida con `validateEnvelopeShape` y se mapea a una descripción de solo lectura.
- SVBE no se usa todavía en el cable de producción; los adaptadores CLA pueden adoptarlo cuando se pruebe en hardware.

## 5. Qué falta para reclamar algo más

- Prueba en dos dispositivos reales por SMS/LoRa/acústico.
- Medición de bytes reales por canal y de tasa de corrupción.
- Decisión de si el CRC-32 basta o se sustituye por un MAC truncado cuando el canal no tenga ya AEAD.
