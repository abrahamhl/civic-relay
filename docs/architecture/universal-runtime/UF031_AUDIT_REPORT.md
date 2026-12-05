# UF-03.1 · Informe de corrección de fiabilidad

**Fecha:** 2026-12-05 · **Base:** PR #170 (`feat/UF-03-distributed-propagation-ecosystem`).

## Defectos corregidos

### P0 — Consistencia de journal ante caída

**Antes:** `createFileJournalStore()` descartaba cualquier línea no parseable, incluso en medio del
journal, y no truncaba ni hacía `fsync` del fichero. Una cola rota podía reutilizarse parcialmente.

**Ahora:**
- Lectura por bytes, localización del último `\n` y del último registro válido.
- Verificación de continuidad de `seq` y cadena SHA-256 de todos los registros completos.
- Cola rota final (sin `\n` o JSON incompleto al final) → `TORN_TAIL_TRUNCATED`: truncado al byte
  válido + `fsync` antes de aceptar anexos.
- Línea malformada en medio → `MALFORMED_MIDDLE_RECORD`; registro completo con hash/seq inválido →
  `ROW_HASH_MISMATCH`/`SEQ_GAP`/`CHAIN_PREV_MISMATCH`. Nunca se descarta en silencio.

**Evidencia:** `evidence/universal-runtime/journal-crash-consistency-2026-12-05.json`.
Incluye un subproceso que deja bytes JSON incompletos reales, recuperación, anexo posterior y
reapertura con los dos registros válidos.

### P0 — Contrato de recibo de entrega

**Antes:** los adaptadores aceptaban `{ok:true, delivered:true}` como entrega; MQTT podía confundir
un PUBACK con entrega; la identidad `{verified:true}` se trataba como verificada.

**Ahora:** `delivery-receipt.mjs` define `senda.delivery-receipt/v2` con:

- `receiptId`, `objectId`, `endpoint`, `status`, `deliveredAtMs`,
- `adapter {id, transportType}`, `executionScope`, `networkScope`,
- `evidenceProvenance`, `transfer {ok, verified, bytesSent}`.

Se rechazan: `delivered:true` sin recibo, recibo de otro objeto, estado inválido, cuerpo vacío o
arbitrario, y PUBACK de broker como entrega al extremo. Un 200 de CAP sin recibo es ACCEPTED, no
DELIVERED.

**Evidencia:** `evidence/universal-runtime/receipt-contract-2026-12-05.json` y
`packages/senda/tests/propagation-receipt-contract.test.mjs`.

### P1 — Identidad declarada vs verificada

`identity-claim.mjs` separa `IDENTITY_CLAIMED`, `IDENTITY_VERIFIED` e `IDENTITY_UNKNOWN`. Una
respuesta `{verified:true}` es una declaración. Solo un `verifier` de confianza configurado eleva a
`IDENTITY_VERIFIED`. No se ha introducido una PKI ni se afirma validación criptográfica inexistente.

### P1 — Coherencia DTN ↔ cola

`propagation-dtn-bridge.mjs` + ADR-0007. DTN posee payload/fragmentos y recibo criptográfico final;
la cola posee planificación, checkpoints, segmentos y recibos de transporte. Al encolar se guarda
solo `objectRef`; la hidratación y la recuperación de custodia huérfana están probadas.

## Pruebas añadidas

- Journal: cola rota real en subproceso, truncado+fsync, anexo y reapertura; corrupción en medio.
- Recibo: canónico válido, sin recibo, otro objeto, estado inválido, JSON vacío/arbitrario, transfer
  no verificado, PUBACK, handoff en proceso.
- Identidad: claim sin verificador, verificador acepta/rechaza, sin claim; adaptador HTTP.
- DTN/cola: referencia sin duplicar payload, recuperación de huérfanos, transición final criptográfica,
  interrupción antes de checkpoint/segmento/recibo/transición final.

## Resultado de regresión local (Node v20.19.2)

- Pruebas objetivo de propagación/evidencia/índice: **83/83 pasan**.
- Type-check del núcleo: **0 errores**.
- Las pruebas SQLite reales requieren `node:sqlite` (Node ≥ 22.5); en Node 20 se reporta
  `NODE_SQLITE_UNAVAILABLE`, no se simula SQLite.

## Límites restantes

- No hay replicación ni consenso distribuido.
- No hay PKI ni firmas de recibos; un extremo podría mentir con un recibo válido en forma.
- El verificador de identidad es una función inyectada; su calidad depende de quien la configure.
- El test double DTN no sustituye al backend SQLite real.
