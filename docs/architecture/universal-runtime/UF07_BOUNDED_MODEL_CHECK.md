# UF-07 · Model checker acotado del protocolo cola + recibos

**Fecha:** 2026-12-05 · **Base:** UF-06 (PR #174) · **Estado:** prototipo ejecutable.

## Qué es

`packages/senda/src/protocol-model-checker.mjs` implementa un explorador explícito de estados
(`exploreProtocol`) sobre un **modelo abstracto** del protocolo de cola durable y recibos:

- Estados: `ABSENT`, `QUEUED`, `IN_TRANSIT`, `DEFERRED`, `DELIVERED`, `EXPIRED`, `DROPPED`, `FAILED`.
- Operaciones: `enqueue`, `checkpoint`, `segment`, `receipt`, `deliver`, `defer`, `fail`, `expire`,
  `drop`, `crash`, `recover`, `duplicate_deliver`, `wrong_object_receipt`.
- Búsqueda BFS determinista de todas las interleavings hasta `maxSteps` y `maxObjects`.
- Deduplicación por estado canónico y reconstrucción de un contraejemplo reproducible.

API:

```js
exploreProtocol({ maxSteps = 6, maxObjects = 2, objectLifetimes = [], mutations = [] })
// -> { schema, basis: 'BOUNDED_MODEL_CHECK', bounds, statesExplored, transitions,
//      violations, counterexample, invariantsChecked, note }
```

## Invariantes comprobados

| Invariante | Significado en el modelo |
|---|---|
| `DELIVERY_REQUIRES_RECEIPT` | `DELIVERED` exige recibo `delivered=true` del mismo objeto. |
| `DELIVERED_TERMINAL` | Tras `DELIVERED` no hay cambios de estado. |
| `NO_EXPIRED_REVIVAL` | Un `EXPIRED` no vuelve a estado activo ni se reutiliza. |
| `TTL_ENFORCED` | No se entrega ni se mantiene activo un objeto fuera de su vida declarada. |
| `RECEIPT_COHERENCE` | Todo recibo enlazado pertenece al objeto y es coherente estado/`delivered`. |
| `NO_DOUBLE_DELIVERED` | No hay dos transiciones de estado a `DELIVERED`. |
| `RECOVERY_PRESERVES_STATE` | `recover` no inventa ni revive estado. |

## Mutaciones de prueba (no son corrección)

Se ejecutan transiciones deliberadamente inseguras para demostrar que el checker las detecta
(`ALLOW_FOREIGN_RECEIPT`, `ALLOW_EXPIRED_REVIVAL`, `ALLOW_DOUBLE_DELIVERED`,
`ALLOW_TERMINAL_MUTATION`, `SKIP_RECEIPT`, `RECOVER_INVENTS_STATE`, `DISABLE_TTL`,
`ALLOW_REENQUEUE_TERMINAL`). Sirven como **pruebas negativas del verificador**, nunca como
afirmación de que el sistema real es correcto.

## Resultado reproducible

`node packages/senda/scripts/verify-uf07.mjs` escribe
`evidence/universal-runtime/bounded-model-check-2026-12-05.json`.

| Escenario | Resultado |
|---|---|
| Modelo seguro (7 pasos, 2 objetos, vida `[4, null]`) | 6.126 estados, 19.322 transiciones, **0 violaciones** |
| 7 mutaciones inseguras | Las 7 detectadas con contraejemplo |

Pruebas: `packages/senda/tests/protocol-model-checker.test.mjs` (11).

## Correspondencia modelo ↔ implementación (manual, no probada)

| Modelo | Implementación real (`propagation-durable-queue.mjs`) |
|---|---|
| `enqueue` | `enqueue()` con dedupe por `objectId\|targetId` |
| `checkpoint` / `segment` | `checkpoint()` / `markSegment()` |
| `receipt` / `deliver` | `RECEIPT` + `markDelivered()` con recibo canónico |
| `defer` / `fail` / `drop` | `defer()` / `markFailed()` / `drop()` |
| `expire` / TTL | `expire()` y `expiresAtMs` |
| `crash` / `recover` | cierre y `recover()` sobre journal fsync/SQLite |
| `duplicate_deliver` | `markDelivered()` idempotente |
| `wrong_object_receipt` | rechazo de recibo con `objectId` distinto |

Esta tabla es una correspondencia **declarada y revisada a mano**; el checker no ejecuta el código
real ni demuestra refinamiento (refinement) entre modelo e implementación.

## Límites explícitos

- Es `BOUNDED_MODEL_CHECK`, **no** una prueba formal completa ni TLA+/Alloy.
- Fuera de `maxSteps`/`maxObjects` no se afirma nada.
- No modela memoria, corrupción de disco, red hostil, concurrencia real, latencia ni PKI.
- Un resultado sin violaciones significa «no se encontró violación bajo el modelo y la cota».
- La equivalencia modelo↔código no está verificada por herramienta; requiere revisión humana.

## Evidencia

- `evidence/universal-runtime/bounded-model-check-2026-12-05.json`
- Script: `packages/senda/scripts/verify-uf07.mjs`
- Pruebas: `packages/senda/tests/protocol-model-checker.test.mjs`
