# ADR-0004 · Persistencia durable local ≠ replicación distribuida

**Estado:** aceptada (UF-03). **Fecha:** 2026-12-05.

## Contexto

UF-02 tenía una cola en memoria. Al reiniciar el proceso se perdían objetos, checkpoints y recibos.
El repositorio ya disponía de `dtn-durable-store.mjs` (SQLite WAL con sellos SHA-256), pero no estaba
conectado al runtime de propagación.

Además, el entorno de ejecución local (Node 20) no expone `node:sqlite`; en Node ≥ 22.5 sí. Necesitamos
una persistencia local verificable en ambos casos sin fingir SQLite.

## Decisión

1. Introducir una cola **event-sourced** (`propagation-durable-queue.mjs`) con operaciones selladas y
   encadenadas por SHA-256.
2. Ofrecer dos backends:
   - `SQLITE_WAL_DURABLE` con `node:sqlite` cuando está disponible;
   - `FILE_JOURNAL_DURABLE` append-only con `fsync` por operación como fallback portable.
3. `openDurablePropagationStore({backend:'auto'})` declara el backend real en `kind`. No degrada en
   silencio ni etiqueta un fichero NDJSON como SQLite.
4. La cola persiste: ENQUEUE, CHECKPOINT (objeto+nodo+protocolo), SEGMENT, RECEIPT, RETRY, DELIVERED,
   EXPIRED, FAILED y DROPPED.
5. `DELIVERED` solo se registra con un recibo cuyo `delivered === true`.
6. Los snapshots exponen `durability.localDurable: true` y `distributedReplication: false`.

## Consecuencias

- Recuperación tras cierre/reapertura y tras subproceso terminado abruptamente (probada).
- Reanudación desde el último nodo/protocolo alcanzado (checkpoint), no desde el origen.
- TTL, reintentos con backoff, deduplicación por `(objectId,targetId)` y priorización.
- La durabilidad distribuida sigue **no resuelta**; no se anuncia.
- La reejecución de un tramo interrumpido depende de idempotencia en el extremo remoto.

## Alternativas descartadas

- Usar solo SQLite: no ejecutable en Node 20 y bloquearía pruebas y CI.
- Usar solo el journal de fichero: válido, pero pierde la integración con el store WAL existente.
- Declarar durabilidad distribuida por tener una base local: falso y prohibido por `CLAUDE.md`.
