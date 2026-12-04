# SENDA · Innovation Roadmap

**Fecha:** 2026-12-04
**Regla:** una dirección solo se marca como implementada si existe código, test y evidencia reproducible.

## Direcciones de innovación

| # | Dirección | Estado en este ciclo | Evidencia | Siguiente paso |
|---|---|---|---|---|
| 1 | Continuidad de evidencia entre redes | **Parcial**: contenedor SendaBundle v1 (CBOR determinista + COSE_Sign1) portado desde PR #150, con tests | `packages/senda/src/senda-bundle.mjs`, `cbor-det.mjs`, `cose-sign1.mjs`, `blake2b.mjs`, tests `crypto-base` y `senda-bundle` | Mapear el Event Fabric a un payload de bundle y probar el ciclo entre dos transportes |
| 2 | Verificación cooperativa de incidentes | **Parcial**: motor de confianza con raíces independientes, cámara de eco y contradicciones | `trust-evidence-engine.mjs`, `evidence-graph.mjs`, `tests/trust-evidence-engine.test.mjs` | Añadir observaciones reales de varios dispositivos y medir correlación |
| 3 | Enrutamiento adaptativo al contexto | **No implementado en este ciclo**; existe `adaptive-router.mjs` previo | `packages/senda/src/adaptive-router.mjs` | Conectar urgencia/geografía/recursos al Event Fabric |
| 4 | Inteligencia local resiliente | **Parcial**: el Event Fabric y el motor de confianza funcionan sin red; el sandbox OSINT está en `master` | `event-fabric.mjs`, `trust-evidence-engine.mjs`, `osint-worker-sandbox.mjs` | Definir claramente recomendaciones locales vs información institucional |
| 5 | Coordinación offline con evidencia preservada | **Parcial**: DTN SQLite WAL + recibos firmados + E2E loopback | `dtn-durable-store.mjs`, `hop-authenticated-bundle.mjs`, `scripts/e2e/senda-transport-dtn-e2e.mjs` | Ensayo con dos procesos y almacenamiento físico |
| 6 | Inteligencia de anomalías entre módulos | **Implementado en software**: transporte → evento → confianza/evidencia → resumen de operador | `anomaly-intelligence.mjs`, `tests/anomaly-intelligence.test.mjs`, `evidence/convergence/anomaly-correlation-2026-12-04.json` | Llevar el resumen a la consola de operador y añadir más fuentes |

## Innovación concreta de este ciclo

**Cadena de anomalía cross-module:**

```text
verifyAuthenticatedShardPacket() → BAD_SHARD_MERKLE_PROOF
        │
        ▼
anomalyFromVerification() → MERKLE_MISMATCH (severidad CRITICAL)
        │
        ▼
createAnomalyEvent() → evento TRANSPORT_ANOMALY sellado (SHA-256)
        │
        ▼
correlateSituationalAnomalies()
   ├─ grafo de evidencia: raíces independientes y contradicciones
   ├─ motor de confianza: baja confianza de la fuente afectada
   └─ resumen de operador: fuentes afectadas, incidentes contestados, acción recomendada
```

Por qué importa: une comunicaciones, evidencia, confianza y conciencia situacional sin borrar datos
ni convertir una anomalía en una acusación. Es una capacidad que no aparece en un CRUD de incidentes
ni en un panel de mapas aislado.

## Lo que no se afirma

- No se afirma que la arquitectura sea irreplicable ni patentable.
- No se afirma que el enrutamiento adaptativo esté conectado al Event Fabric en este ciclo.
- No se afirma validación física, de radio ni institucional.
- No se afirma que el contenedor SendaBundle sea interoperable con terceros sin pruebas.

## Próximos tres hitos de innovación

1. **Evento ↔ bundle**: transportar un evento firmado dentro de SendaBundle y verificar el ciclo completo.
2. **Consola de anomalías**: exponer `operatorSummary` en una vista de operador con estados de carga,
   vacío, degradado y error; sin datos inventados.
3. **Ensayo de dos dispositivos**: medir la cadena real con dos procesos separados y almacenamiento
   persistente, incluyendo caída y recuperación.
