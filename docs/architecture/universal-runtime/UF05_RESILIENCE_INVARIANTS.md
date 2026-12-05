# UF-05 · Invariantes de resiliencia y auditoría de manipulación

**Fecha:** 2026-12-05 · **Base:** UF-04 (PR #172).

## Qué se implementa

`resilience-invariants.mjs` audita el estado real persistido:

| Invariante | Comprueba |
|---|---|
| `JOURNAL_INTEGRITY` | secuencia y cadena SHA-256 del journal |
| `DELIVERY_REQUIRES_RECEIPT` | DELIVERED exige recibo `delivered=true` del objeto correcto |
| `DELIVERED_TERMINAL` | no hay segmentos/checkpoints/retrocesos tras DELIVERED |
| `NO_EXPIRED_REVIVAL` | un EXPIRED no vuelve a estado activo ni se entrega |
| `TTL_ENFORCED` | ningún objeto activo fuera de TTL |
| `RECEIPT_COHERENCE` | estado ↔ `delivered` ↔ `objectId` |
| `FEDERATION_FRESHNESS` | sobres vigentes, tipados, sin auto-origen |
| `CONTACT_PLAN_COHERENCE` | ventanas, continuidad y llegada del plan temporal |

Además, la cola endurece transiciones:

- `markDelivered()` es idempotente: no duplica la transición.
- Rechaza recibos de otro `objectId`, estados no `DELIVERED` y objetos `EXPIRED`/`DROPPED`.
- Tras `DELIVERED` solo se admite añadir un recibo adicional (p. ej. autoridad DTN), nunca mutar estado.
- `checkpoint`, `markSegment`, `defer`, `markFailed` y `drop` fallan sobre estados terminales.

## Laboratorio de propiedades

`packages/senda/scripts/resilience-lab.mjs`:

- 40 semillas deterministas × 60 pasos = 1.629 operaciones reales.
- 210 caídas inyectadas con reapertura del journal.
- 771 rechazos esperados de invariantes.
- Auditoría en cada paso; 0 semillas fallidas.
- Casos de manipulación detectados: recibo de otro objeto, corrupción del journal, revivir EXPIRED, mutar DELIVERED.

Evidencia: `evidence/universal-runtime/resilience-invariants-2026-12-05.json`.
Base: `FORMAL_PROPERTY_LAB_SOFTWARE_EXECUTION`.

## Qué NO se afirma

- No es una prueba formal completa del sistema. Es una exploración acotada y determinista sobre el
  código real.
- No cubre hardware, corrupción de memoria, red hostil, PKI ni ataques de canal lateral.
- No demuestra propiedades no declaradas.
- El backend SQLite WAL real requiere Node ≥ 22.5; en Node 20 se usa journal fsync.

## Límites recalculados

| Límite anterior | Estado UF-05 |
|---|---|
| «La cola es en memoria» | durable con fsync/SQLite y recuperación de cola rota |
| «Cualquier `delivered:true` cuenta» | recibo canónico + invariantes + rechazo de PUBACK |
| «No hay garantías matemáticas» | invariantes ejecutables + laboratorio de propiedades acotado |
| «No se detecta manipulación» | auditoría de cadena, recibos, TTL y reviviscencias |
| «Sin federación» | sobres federados frescos y auditables |

Siguen siendo límites reales: prueba formal completa, PKI/firmas, hardware físico, campo y red hostil.
