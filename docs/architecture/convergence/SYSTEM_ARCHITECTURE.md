# SENDA · Arquitectura de convergencia

**Versión:** 2026-12-04
**Estado:** implementación parcial verificada por código y tests; madurez operativa no acreditada.
**Base de código verificada:** `master` + este cambio (ver PR enlazada al final).

## 1. Principio

SENDA no es una colección de pantallas ni un CRUD de emergencias. Es una infraestructura de
coordinación distribuida que debe conservar información útil cuando la conectividad convencional
se degrada. La convergencia busca que las capas se refuercen entre sí:

1. Resiliencia distribuida.
2. Información verificable.
3. Comunicación adaptativa.
4. Inteligencia contextual.
5. Coordinación autorizada por humanos.

## 2. Capas lógicas

```text
┌──────────────────────────────────────────────────────────────────┐
│ E. Coordinación y decisión (operador humano autorizado)         │
│    priorización · recursos · contexto · recomendaciones         │
└───────────────▲──────────────────────────────────────────────────┘
                │ resúmenes explicables + incertidumbre
┌───────────────┴──────────────────────────────────────────────────┐
│ D. Conciencia situacional                                        │
│    observaciones · conflictos · procedencia · frescura          │
└───────────────▲──────────────────────────────────────────────────┘
                │ eventos del Event Fabric
┌───────────────┴──────────────────────────────────────────────────┐
│ C. Comunicación adaptativa                                       │
│    DTN · fragmentación · WAL · reintentos · rutas · acuses      │
└───────────────▲──────────────────────────────────────────────────┘
                │ señales de verificación, custodia y anomalías
┌───────────────┴──────────────────────────────────────────────────┐
│ B. Motor de confianza y evidencia                                │
│    integridad ≠ autenticidad ≠ fiabilidad ≠ confianza factual    │
└───────────────▲──────────────────────────────────────────────────┘
                │ evento versionado con procedencia e integridad
┌───────────────┴──────────────────────────────────────────────────┐
│ A. Event Fabric                                                  │
│    contrato común · id determinista · expiración · clasificación│
└──────────────────────────────────────────────────────────────────┘
```

## 3. Event Fabric

Archivo: `packages/senda/src/event-fabric.mjs`
Esquema: `senda.event/v1`.

Campos obligatorios: `eventId`, `type`, `eventClass`, `originSubsystem`, `source`, `observedAtMs`,
`receivedAtMs`, `geography`, `confidence`, `confidenceBasis`, `provenance`, `integrity`,
`expiresAtMs`, `classification`, `authorization`, `payload`, `status`.

Clases: `RAW_OBSERVATION`, `DERIVED`, `PREDICTION`, `HUMAN_REPORT`, `INDEPENDENT_CORROBORATION`.

Reglas duras:

- Un evento nuevo solo puede nacer en `RAW` o `INTEGRITY_VERIFIED`.
- `confidence` no es verdad; debe explicarse en `confidenceBasis`.
- `integrity` describe el sobre, no la veracidad.
- `eventId` es determinista sobre el contenido canónico (JSON con claves ordenadas).
- El sello SHA-256 se recalcula con `verifyEventDigest`; la identidad se recalcula con `verifyEventId`.
- `expiresAtMs` es obligatorio.

## 4. Motor de confianza y evidencia

Archivo: `packages/senda/src/trust-evidence-engine.mjs`.

Entrada: evento + evidencia + perfil de fuente + conflictos + anomalías + eventos corroborantes.

Salida separada:

| Dimensión | Qué responde | Qué NO responde |
|---|---|---|
| `integrity` | ¿El sobre conserva su sello/firma? | ¿Es cierto el contenido? |
| `authenticity` | ¿La firma corresponde a la fuente declarada? | ¿La fuente dice la verdad? |
| `sourceReliability` | ¿Qué fiabilidad/credibilidad Admiralty declara? | ¿Hay corroboración independiente? |
| `factualConfidence` | ¿Qué confianza factual se puede sostener? | ¿Es una certeza? |
| `conflicts` | ¿Qué versiones contradictorias existen? | ¿Cuál gana? (no se elige sola) |

Estados: `RAW`, `INTEGRITY_VERIFIED`, `AUTHENTIC_UNVERIFIED`, `CORROBORATED`, `CONTESTED`,
`SOURCE_ANOMALY`, `INTEGRITY_FAILED`, `REVOKED`, `EXPIRED`, `REFUTED`, `INVALID_EVENT`.

Una firma válida con una sola raíz no produce `CORROBORATED`. Dos fuentes que copian del mismo
origen producen `ECHO_CHAMBER`, no corroboración.

## 5. Inteligencia de anomalías y correlación

Archivo: `packages/senda/src/anomaly-intelligence.mjs`.

Flujo implementado:

1. La verificación de transporte produce un fallo (`BAD_SHARD_MERKLE_PROOF`, `HOP_TTL_INFLATION...`, etc.).
2. `anomalyFromVerification` lo traduce a una anomalía tipada con severidad.
3. `createAnomalyEvent` la convierte en un evento `TRANSPORT_ANOMALY` sellado con SHA-256.
4. `correlateSituationalAnomalies` cruza la anomalía con observaciones de un mismo incidente.
5. El grafo de evidencia (`evidence-graph.mjs`) detecta versiones contradictorias y raíces independientes.
6. El motor de confianza baja la confianza de la fuente afectada sin borrar su observación.
7. Se produce un `operatorSummary` con fuentes afectadas, incidentes contestados, flags y acción recomendada.

Esto implementa la dirección de innovación «cross-module anomaly intelligence» con una cadena
verificable, no con una simulación de interfaz.

## 6. Comunicación adaptativa

Módulos ya presentes en `master`:

- `hop-authenticated-bundle.mjs`: firma de origen, Merkle por fragmento, cadena de custodia por salto,
  TTL monotónico, anti-replay lógico, recibo firmado del destinatario.
- `dtn-durable-store.mjs`: SQLite WAL real en Node ≥22, sellos SHA-256 por fila, reloj monotónico,
  equivocación, revocaciones, cuota y recuperación tras reinicio.
- `osint-worker-sandbox.mjs`: aislamiento de disponibilidad, no frontera de seguridad.
- `device-assist-guard.mjs`: cuatro candados, consentimiento firmado y separación de permisos del SO.
- `erasure.mjs`, `courier.mjs`, `envelope.mjs`, `bearers.mjs`: fragmentación, custodia y canales.

La integración con el Event Fabric se hace por señales de verificación y almacenamiento; no se
presenta ningún canal de radio como operativo si no lo está.

## 7. Protocolo binario portado de PR #150

Archivos: `cbor-det.mjs`, `cose-sign1.mjs`, `blake2b.mjs`, `senda-bundle.mjs` y sus tests.

Aportan un contenedor determinista (CBOR), firma COSE_Sign1 (EdDSA/ES256) y `SendaBundle v1` para
continuidad de evidencia entre redes. No se afirma interoperabilidad con sistemas externos que no
se hayan probado.

## 8. Entradas de ejecución

- Núcleo Node/browser: `packages/senda/src/index.mjs`.
- Copia web offline: `investor-next/public/senda/core/` (sincronizada con `sync-web`).
- Arnés E2E: `scripts/e2e/senda-transport-dtn-e2e.mjs`.
- Demo de convergencia: `scripts/convergence/demo-incident-anomaly.mjs`.
- Evidencia: `evidence/e2e/`, `evidence/convergence/`, `evidence/browser-release/`.

## 9. Lo que NO es

- No es un sistema certificado.
- No es una app nativa Android/iOS terminada.
- No es una red de radio validada en campo.
- No es un sustituto automático de la autoridad humana.
- No convierte una firma en una verdad.

## 10. Referencias internas

- `docs/architecture/convergence/INNOVATION_ROADMAP.md`
- `docs/architecture/convergence/THREAT_MODEL.md`
- `docs/architecture/convergence/INTEGRATION_MATRIX.md`
- `docs/architecture/convergence/VALIDATION_MATRIX.md`
- `docs/architecture/convergence/TECHNICAL_LIMITATIONS.md`
- `docs/architecture/convergence/TEST_EVIDENCE.md`
- `docs/architecture/convergence/ADR-0001-event-fabric.md`
- `docs/architecture/convergence/ADR-0002-trust-evidence-separation.md`
- `docs/architecture/convergence/ADR-0003-anomaly-correlation.md`
- `docs/architecture/convergence/ADR-0004-pr150-selective-integration.md`
