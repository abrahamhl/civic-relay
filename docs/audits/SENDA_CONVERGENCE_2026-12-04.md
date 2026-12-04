# SENDA · Auditoría de convergencia 2026-12-04

**Rama:** `feat/convergence-event-fabric-20261204`
**Base:** `master@abd2a6bc2a112bf18c4147c274755c7bc0bd4067`
**Entorno de verificación:** Node.js 22.23.5, pnpm 9.12.3.

---

## A. Qué se descubrió

1. **PR #150** está en borrador, conflictiva, con 84 archivos, 8 990 líneas y más de 49 commits
   por detrás de `master`. Su bloque P0/P1 (transporte, DTN WAL, sandbox y Device Assist) ya fue
   superado por #160 y está en `master` vía #162.
2. PR #150 contiene trabajo valioso no integrado: CBOR determinista, COSE_Sign1, BLAKE2b,
   SendaBundle v1, CAP XML seguro, camino ajeno, división criptográfica de clave, fountain/RLNC y matemática RF.
3. El núcleo ya tenía `evidence-graph`, `intel-core`, `coordination-detector`, `message-trace` y
   `delivery-state`, pero **no había un contrato de evento común** ni una cadena que conectara una
   anomalía de transporte con la confianza y la evidencia situacional.
4. La medición inicial del Ojo en producción devolvía `X-Frame-Options: DENY`; una segunda medición
   el 2026-12-04, tras el despliegue de `abd2a6bc`, devuelve `SAMEORIGIN` y `frame-ancestors 'self'`.
   Evidencia: `evidence/web/production-headers-2026-12-04-post-fix.json`.
5. El sandbox OSINT es aislamiento de disponibilidad, no una frontera de seguridad nativa.

## B. Qué se cambió

- Se portó de PR #150 la base criptográfica y el contenedor firmado: `cbor-det.mjs`, `cose-sign1.mjs`,
  `blake2b.mjs`, `senda-bundle.mjs`, con sus tests.
- Se creó el Event Fabric v1.
- Se creó el motor de confianza y evidencia.
- Se creó la inteligencia de anomalías cross-module.
- Se añadió una demo reproducible y evidencia JSON.
- Se sincronizó el núcleo a la copia web offline.
- Se añadieron arquitectura, roadmap, threat model, matrices, limitaciones, evidencia y ADRs.

## C. Qué se implementó y en qué archivos

| Archivo | Función |
|---|---|
| `packages/senda/src/event-fabric.mjs` | Contrato `senda.event/v1`, id determinista, sello SHA-256, validación |
| `packages/senda/src/trust-evidence-engine.mjs` | Integridad, autenticidad, fiabilidad, corroboración, conflictos |
| `packages/senda/src/anomaly-intelligence.mjs` | Transporte → evento → confianza/evidencia → resumen de operador |
| `packages/senda/src/cbor-det.mjs` | CBOR determinista estricto |
| `packages/senda/src/cose-sign1.mjs` | COSE_Sign1 (EdDSA/ES256) |
| `packages/senda/src/blake2b.mjs` | BLAKE2b |
| `packages/senda/src/senda-bundle.mjs` | SendaBundle v1 |
| `packages/senda/tests/event-fabric.test.mjs` | Contrato, id, sello, validación |
| `packages/senda/tests/trust-evidence-engine.test.mjs` | Separación de dimensiones y estados |
| `packages/senda/tests/anomaly-intelligence.test.mjs` | Escenarios B, C, D, F y G |
| `packages/senda/tests/crypto-base.test.mjs` | Vectores criptográficos |
| `packages/senda/tests/senda-bundle.test.mjs` | Contenedor firmado |
| `scripts/convergence/demo-incident-anomaly.mjs` | Demo reproducible |
| `evidence/convergence/anomaly-correlation-2026-12-04.json` | Evidencia de la demo |
| `docs/architecture/convergence/*` | Arquitectura, roadmap, threat model, matrices, limitaciones, ADRs |

## D. Módulos que quedan realmente conectados

| Origen | Destino | Interfaz |
|---|---|---|
| `hop-authenticated-bundle` | `anomaly-intelligence` | `verifyAuthenticatedShardPacket` → `anomalyFromVerification` |
| `anomaly-intelligence` | `event-fabric` | `createAnomalyEvent` → `createEvent` |
| `event-fabric` | `trust-evidence-engine` | `assessEvent` |
| `evidence-graph` | `anomaly-intelligence` | `createEvidenceGraph` + `assess` |
| `coordination-detector` | `anomaly-intelligence` | `detectCoordination` |
| `dtn-durable-store` | `anomaly-intelligence` | Señales de replay/equivocación (mapeo documentado) |

## E. Innovación lograda y por qué importa

Una anomalía real de transporte (`BAD_SHARD_MERKLE_PROOF`) se convierte en un evento auditables,
baja la confianza de la fuente afectada, cruza su observación con una versión contradictoria y
produce un resumen de operador que preserva ambas versiones y exige revisión humana.

No se limita a mostrar un error: conecta comunicaciones, evidencia, confianza y situación, y evita
dos errores peligrosos: borrar la observación incómoda o convertir una anomalía en una acusación.

## F. Comandos y resultados reales

| Comando | Resultado |
|---|---|
| `pnpm type-check` | OK (10/10) |
| `pnpm build` | OK |
| `pnpm --filter @senda/core test` | 1 671 tests: 1 669 pass, 2 skipped, 0 fail |
| `node --test` (5 suites nuevas/portadas) | 41/41 |
| `node --test packages/senda/tests/web-parity.test.mjs` | 2/2 |
| `node scripts/claims-lint.mjs` | 0 sobreafirmaciones |
| `node scripts/convergence/demo-incident-anomaly.mjs` | 1 anomalía, 2 observaciones preservadas, 1 incidente contestado |

Evidencia: `evidence/convergence/anomaly-correlation-2026-12-04.json`.

## G. Hallazgos de seguridad y riesgos no resueltos

- El sandbox OSINT no es una frontera de seguridad nativa.
- Los sellos SHA-256 del DTN detectan corrupción, no impiden a un atacante con escritura directa
  recalcularlos.
- No hay PKI institucional real.
- La propagación de revocaciones entre nodos es local.
- La confianza de una fuente es una valoración Admiralty, no una probabilidad calibrada.
- La anomalía de transporte no demuestra malicia.
- Producción del Ojo pendiente de despliegue.

## H. Qué sigue simulado, experimental o no validado

- Transporte E2E: software sobre loopback; no radio ni hardware.
- Device Assist: simulación; sin app nativa.
- Sandbox OSINT: software; sin aislamiento de proceso nativo.
- SendaBundle/CBOR/COSE: probado en software; sin integración de red real.
- Enrutamiento adaptativo contextual: no conectado al Event Fabric en este ciclo.
- Validación de campo e institucional: no realizada.

## I. Estado de PR #150

- Sigue abierta, en borrador y conflictiva.
- Se portaron CBOR/COSE/BLAKE2b/SendaBundle con tests.
- No se portaron `device-assist.mjs` ni `osint-sandbox.mjs` (superados).
- No se portaron `dtn-state`, `shard-commit`, `foreign-path`, `secret-split`, `lt-fountain`,
  `rlnc`, `rf-fisher`, `arrival-bounds`, `deadline-curve` ni `cap-xml`; quedan documentados como
  candidatos.
- La rama y sus commits se conservan.

## J. Commits y ramas

- Rama: `feat/convergence-event-fabric-20261204`.
- Diseño: `docs/architecture/convergence/ADR-0001..0004`.
- Commits: ver `git log --oneline master..HEAD`.

## K. CI y enlaces

- PR de este ciclo: se enlaza en el informe final.
- CI debe ejecutar `build (22.x/24.x)`, `senda`, `senda-adversarial`, `senda-pci`, `coverage`,
  `canonical-gate`, `investor-next` y las pruebas de navegador.

## L. Tres tareas de mayor valor

1. Conectar el Event Fabric a SendaBundle y probar el ciclo completo de evidencia.
2. Exponer `operatorSummary` en una consola de operador con estados de carga, vacío, degradado y error.
3. Ensayo de dos procesos separados con SQLite en disco y recuperación tras interrupción.

## M. Evaluación de preparación para financiación

- **Fortaleza demostrable:** arquitectura de convergencia con contratos versionados, separación de
  integridad/autenticidad/confianza, cadena de anomalías reproducible, transporte autenticado y DTN
  WAL con tests.
- **Debilidad principal:** cero validación física, de radio o institucional; PR #150 sin reconciliar;
  UI de convergencia pendiente.
- **Mensaje honesto:** hay una base de ingeniería verificable y diferenciada, no una plataforma
  operativa certificada.
