# Protocolo SendaBundle v1: CBOR determinista y COSE_Sign1

**Fecha:** 03-12-2026 · **Estado:** implementado y probado. Pendiente de las decisiones del fundador listadas en `COMPLIANCE_MATRIX.md` §4.
**Base:** todo lo que hay aquí está en el código del repo o en la fuente citada. Las cifras de tamaño las calcula el código; no son medidas de campo.

## 1. Código y pruebas

| Pieza | Archivo | Pruebas | Oráculo externo |
|---|---|---|---|
| BLAKE2b (RFC 7693), salida 1–64 B, con clave | `packages/senda/src/blake2b.mjs` | `tests/crypto-base.test.mjs` | Apéndice A de RFC 7693 (BLAKE2b-512 de «abc») y 9 valores de CPython `hashlib` |
| CBOR determinista con decodificador estricto | `src/cbor-det.mjs` | `tests/crypto-base.test.mjs` | 38 vectores del apéndice A de RFC 8949 (codificar y decodificar) |
| COSE_Sign1 (EdDSA −8, ES256 −7) | `src/cose-sign1.mjs` | `tests/crypto-base.test.mjs` | Ejemplo C.2.1 de RFC 9052 (98 B, ES256) y TEST 1–3 de RFC 8032 §7.1 (Ed25519) |
| Esquema SendaBundle y payloads | `src/senda-bundle.mjs` | `tests/senda-bundle.test.mjs` | CDDL de la Especificación Maestra §2 |
| Lector CAP 1.2 sin XXE | `src/cap-xml.mjs` | `tests/audit-aud.test.mjs` (AUD-01) | Espacio de nombres OASIS CAP 1.2 (texto de la norma **no releído** en esta sesión) |

## 2. Perfil CBOR (RFC 8949 §4.2.1)

- **Tipos admitidos:**
  - enteros hasta 64 bits;
  - byte strings;
  - text strings con UTF-8 válido;
  - arrays;
  - maps con claves entero o texto;
  - `false`, `true` y `null`;
  - tags, solo si quien decodifica los permite (COSE usa el 18).
- **Fuera del perfil** (se rechaza): floats, `undefined`, otros valores simples y longitudes indefinidas.
- **Reglas exigidas al codificar y al decodificar:**
  - argumento en su forma más corta;
  - claves de map ordenadas por los bytes de su codificación;
  - sin claves duplicadas;
  - sin bytes sobrantes.
- **Límites de recursos del decodificador** (configurables, no son parámetros del protocolo):
  - profundidad 16;
  - 65 536 elementos por array o map;
  - ninguna longitud declarada puede superar el búfer. Así una cabecera falsa no reserva memoria.
- **Propiedad comprobada:** decodificar y volver a codificar da los mismos bytes en 300 estructuras aleatorias generadas con la semilla 20261203.

## 3. COSE_Sign1: política de verificación

- `Sig_structure = ["Signature1", protected, external_aad, payload]` (RFC 9052 §4.4).
- `alg` va obligatoriamente en la cabecera protegida. Si aparece en la no protegida, el resultado es `ALG_UNPROTECTED`.
- El `alg` de la cabecera debe ser el de la clave. Si no lo es, el resultado es `ALG_KEY_MISMATCH`; así se evita la confusión de algoritmos.
- `crit` con etiquetas desconocidas da `CRIT` (RFC 9052 §3.1).
- Una etiqueta presente en las dos cabeceras da `DUP_LABEL` (RFC 9052 §3).
- Toda codificación no determinista se rechaza **antes** de comprobar la firma.

## 4. SendaBundle v1

```
SendaBundle   = [1, bundle_type, TransportMeta, [protected, unprotected, payload, signature(64)]]
TransportMeta = [hop_count ≤ 32, ttl_remaining_sec (≤ 2^32−1), ephemeral_sender_id (8 B), route_bloom (16 B)]
kid           = BLAKE2b-64(clave pública Ed25519 en bruto)
```

Payloads con su esquema CDDL comprobado: `CapCanonicalPayload` (tipo 2), `RsShardPayload` (tipo 3) y `CrlPayload` (tipo 1).
- `NODE_BEACON_EPHEMERAL` (tipo 4) **no tiene esquema de payload en la especificación**. El parser lo marca como `NO_ESPECIFICADO_EN_LA_ESPEC` y la máquina de estados lo descarta.

### 4.1 Desviaciones respecto al texto de la especificación (todas por seguridad o por norma)

| # | Texto de la especificación | Problema | Implementado | Prueba |
|---|---|---|---|---|
| D1 | Cabecera protegida con etiquetas 10, 11, 12 y 13 | Ya registradas en IANA «COSE Header Parameters» (consultado el 03-12-2026): 10 = kid context, 11 = Countersignature v2, 12 = Countersignature0 v2, 13 = kcwt | Dos perfiles y **quien llama elige uno**: `SPEC_LITERAL` (el texto tal cual) o `PRIVATE_USE` (−65537…−65540, rango de uso privado) | `senda-bundle.test.mjs`: ambos perfiles, y no son intercambiables |
| D2 | `kid` en la cabecera protegida y en la no protegida | RFC 9052 §3 prohíbe repetir una etiqueta | `kid` solo en la protegida; la no protegida debe ir vacía | `UNPROTECTED_NOT_EMPTY` |
| D3 | `version` y `bundle_type` fuera de la firma | Un relevo puede cambiar el tipo | `external_aad = CBOR([version, bundle_type])`; el formato no cambia | Cambiar 3 → 4 da `BAD_SIGNATURE` |
| D4 | `trust_tier` lo declara el firmante | Un relé comunitario podría declararse autoridad | Debe coincidir con el nivel que el anillo local asigna a ese kid | `TIER_MISMATCH` |
| D5 | CRL firmada por la Root Key | El texto no dice cómo se distingue la raíz | Entrada del anillo con `role: 'ROOT'`; si no, `CRL_NOT_ROOT` | `senda-bundle.test.mjs` |
| D6 | `rs_k`, `rs_m` de 1 byte | RS sobre GF(256) exige k + m ≤ 255 | `RS_KM` si se supera | `senda-bundle.test.mjs` |

## 5. Lector CAP 1.2 (`cap-xml.mjs`)

- **Sin parser XML del sistema.** Se rechazan DOCTYPE, ENTITY, instrucciones de proceso y entidades con nombre que no sean las 5 predefinidas. También se rechazan etiquetas mal anidadas y raíces múltiples. Hay límites de tamaño (64 KiB) y de profundidad (12).
- **Valores que el CDDL no puede representar** se rechazan con un motivo explícito, en lugar de inventar una equivalencia:
  - `Unknown` en severity, urgency o certainty;
  - `Very Likely` en certainty.
- Si hay varios `<info>` con severidad distinta, el resultado es `CAP_INFO_INCONSISTENT`.
- `references` se convierte al `msg_id` del CDDL. Una referencia a otro `sender` no cabe en el esquema, así que se rechaza.
- **Zstd** (`cap_xml_zstd`): el compresor se inyecta.
  - Node 22.23.5 trae `zlib.zstdCompressSync`, y la prueba hace la ida y vuelta.
  - En el navegador, Zstd nativo **no verificado**.
  - La especificación no fija el nivel de compresión.
- **Pendiente:** cuantificar `<polygon>` y `<circle>` en geohash. La especificación no fija ni la precisión ni el algoritmo. Hoy solo viajan los `<geocode>`.

## 6. Tamaños (calculados por el código, alerta de prueba mínima)

| Objeto | Bytes |
|---|---|
| `CapCanonicalPayload` de prueba | 72 |
| SendaBundle CAP completo con ese payload | 225 (153 B de sobre: firma de 64 B, cabeceras y TransportMeta) |
| Un `RS_SHARD_BLOCK` (k = 8, m = 4) de ese mismo bundle | 224 |

**Consecuencia:** con firma por fragmento, trocear un objeto pequeño multiplica el tamaño (12 fragmentos de 224 B para un objeto de 225 B).
- La alternativa ya existe en el repo: `shard-commit.mjs`. Firma una sola vez un manifiesto con raíz de Merkle, y cada fragmento lleva su ruta de ⌈log2 n⌉·16 B.
- Usarla en lugar de la firma por fragmento es una decisión pendiente (`COMPLIANCE_MATRIX.md` §4).

— Asistente de Orquestación Senior (sesión de Claude Code), 03-12-2026
