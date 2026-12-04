# SENDA · Integration Matrix

**Fecha:** 2026-12-04
**Base:** `master` + rama de convergencia 2026-12-04.
**PR #150:** abierta, en borrador y conflictiva; no se fusiona en bloque.

## 1. PR #150 · auditoría de módulos

| Módulo de PR #150 | Tipo | Estado en `master` | Decisión |
|---|---|---|---|
| `device-assist.mjs` | Autorización/consentimiento | Superado por `device-assist-guard.mjs` (#160) | No portar; conservar como referencia histórica |
| `osint-sandbox.mjs` | Parser aislado | Superado por `osint-worker-sandbox.mjs` (#160) | No portar |
| Transporte por salto | Criptografía/DTN | `hop-authenticated-bundle.mjs` (#160) | Ya integrado |
| DTN SQLite WAL | Persistencia | `dtn-durable-store.mjs` (#160) | Ya integrado |
| `cbor-det.mjs` | CBOR determinista | **Portado en este ciclo** | Integrado con tests |
| `cose-sign1.mjs` | COSE_Sign1 | **Portado en este ciclo** | Integrado con tests |
| `blake2b.mjs` | Hash BLAKE2b | **Portado en este ciclo** | Integrado con tests |
| `senda-bundle.mjs` | Contenedor firmado v1 | **Portado en este ciclo** | Integrado con tests |
| `cap-xml.mjs` | Lector CAP 1.2 seguro | No portado | Candidato; depende de `senda-bundle` y de un test enfocado |
| `foreign-path.mjs` | Entrega por canal ajeno | No portado | Candidato de alto valor; requiere auditoría y pruebas propias |
| `secret-split.mjs` | División criptográfica de clave | No portado | Candidato |
| `shard-commit.mjs` | Merkle de fragmentos | No portado | Solapa con Merkle de `hop-authenticated-bundle`; evaluar unificación |
| `dtn-state.mjs` | Máquina de estados DTN | No portado | Solapa con `delivery-state.mjs` y `dtn-durable-store.mjs` |
| `lt-fountain.mjs`, `rlnc.mjs` | Fragmentación avanzada | No portado | Candidatos de investigación |
| `rf-fisher.mjs`, `arrival-bounds.mjs`, `deadline-curve.mjs` | Matemática de RF/tiempo | No portado | Candidatos; requieren datos y validación |
| `device-assist` UI `/senda/asistencia` | Frontend | No portado | Superado por el guard de `master`; no publicar simulación como capacidad operativa |
| Tests `crypto-base`, `senda-bundle` | Pruebas | **Portados** | Integrados |

## 2. Matriz de conexión real (código)

| Origen | Destino | Interfaz | Estado |
|---|---|---|---|
| `hop-authenticated-bundle` | `anomaly-intelligence` | `verifyAuthenticatedShardPacket` → `anomalyFromVerification` | Implementado en tests y demo |
| `anomaly-intelligence` | `event-fabric` | `createAnomalyEvent` → `createEvent` | Implementado |
| `event-fabric` | `trust-evidence-engine` | `assessEvent(event, ctx)` | Implementado |
| `evidence-graph` | `anomaly-intelligence` | `createEvidenceGraph` / `assess` | Implementado |
| `coordination-detector` | `anomaly-intelligence` | `detectCoordination` | Implementado |
| `dtn-durable-store` | `anomaly-intelligence` | Señales `REPLAY_DETECTED` / `EQUIVOCATION_REJECTED` (mapeo documentado) | Parcial; el E2E usa el almacén real |
| `device-assist-guard` | Event Fabric | No conectado todavía | Pendiente |
| `senda-bundle` | Event Fabric | No conectado todavía | Pendiente (hito 1) |
| `event-fabric` | UI de operador | `eventToOperatorView` / `operatorSummary` | Backend listo; vista pendiente |

## 3. Reglas de integración

1. Ningún módulo se fusiona solo por compilar: debe tener test y límites declarados.
2. No se presenta un mock como capacidad operativa.
3. No se mezclan estados: integridad, autenticidad, fiabilidad y confianza factual son campos distintos.
4. Una contradicción se preserva; no se resuelve por mayoría.
5. La autoridad final es humana.
6. PR #150 no se fusiona en bloque; se porta por piezas con tests.

## 4. Estado de la divergencia de PR #150

- Merge-base antiguo; ~49 commits por detrás de `master`.
- 84 archivos y 8 990 líneas; conflicto declarado por GitHub.
- Su bloque P0/P1 ya está en `master` por #160/#162.
- Este ciclo porta la base criptográfica y el contenedor firmado, y deja el resto documentado.
- La rama y sus commits se conservan; no se ha borrado nada.
