# SENDA · Validation Matrix

**Fecha:** 2026-12-04
**Regla:** cada celda se apoya en un artefacto ejecutable o se deja como no acreditada.

## 1. Matriz de madurez por capacidad

Leyenda: S = sí, P = parcial, N = no, — = no aplica.

| Capacidad | Implementada | Test automático | Integración real | Hardware | Validación independiente | Madurez operativa | TRL software |
|---|---|---|---|---|---|---|---|
| Event Fabric v1 | S | S | P (anomalías) | — | N | N | 4 |
| Trust & Evidence Engine | S | S | P (anomalías + grafo) | — | N | N | 4 |
| Anomaly Intelligence | S | S | S (transporte real → evento) | — | N | N | 4 |
| Transporte por salto | S | S | S (E2E loopback) | N | N | N | 4 |
| DTN SQLite WAL | S | S | S (reinicio y corrupción) | N | N | N | 4 |
| SendaBundle / CBOR / COSE | S | S | N | — | N | N | 3 |
| Sandbox OSINT Worker | S | S | P | N | N | N | 3 |
| Device Assist Guard | S | S | N (simulación) | N | N | N | 3 |
| Ojo same-origin (repo) | S | S | S (Chromium loopback + HTTP producción) | N | N | N (móvil físico pendiente) | 4 |
| Coordinación y recomendaciones | P | P | N | — | N | N | 2 |
| Enrutamiento adaptativo contextual | P | P | N | — | N | N | 3 |
| Validación de campo | N | N | N | N | N | N | 1 |
| Integración institucional | N | N | N | — | N | N | 1 |

## 2. Tipos de prueba y qué demuestran

| Tipo | Qué demuestra | Qué NO demuestra |
|---|---|---|
| Unitario | Contratos, validaciones, casos límite | Comportamiento en red real |
| Integración loopback | Interacción entre módulos y sockets | Radio, satélite, teléfonos físicos |
| E2E de transporte/DTN | Ciclo A→relé→B con SQLite WAL | Campo, hardware, operadores humanos |
| Chromium loopback | Renderizado y política de framing | Despliegue real en Vercel |
| Simulación | Hipótesis y modelos | Medición física |
| Prueba de campo | Comportamiento en condiciones reales | **No realizada** |

## 3. Evidencia por capacidad

| Capacidad | Evidencia |
|---|---|
| Event Fabric | `packages/senda/tests/event-fabric.test.mjs` |
| Trust & Evidence | `packages/senda/tests/trust-evidence-engine.test.mjs` |
| Anomaly Intelligence | `packages/senda/tests/anomaly-intelligence.test.mjs`, `evidence/convergence/anomaly-correlation-2026-12-04.json` |
| Transporte + DTN | `packages/senda/tests/p0-hop-dtn-sandbox-assist.test.mjs`, `evidence/e2e/transport-dtn-2026-12-04.json` |
| SendaBundle/CBOR/COSE | `packages/senda/tests/crypto-base.test.mjs`, `packages/senda/tests/senda-bundle.test.mjs` |
| Ojo same-origin | `evidence/browser-release/senda-eye-embed-browser.json` y capturas |
| Producción pre-fix | `evidence/web/production-headers-2026-12-04.json` |
| Producción post-fix | `evidence/web/production-headers-2026-12-04-post-fix.json` |

## 4. TRL por subsistema

- Event Fabric, Trust Engine, Anomaly Intelligence, transporte y DTN: **TRL 4** (validación en laboratorio software).
- SendaBundle/CBOR/COSE: **TRL 3** (pruebas criptográficas, sin integración de red real).
- Sandbox OSINT y Device Assist: **TRL 3** (software probado, sin dispositivo ni SO real).
- Validación de campo e institucional: **TRL 1** (no realizada).

No se asigna un TRL único a toda la plataforma.

## 5. Próximas validaciones físicas

1. Dos teléfonos reales, sin red, con mensaje firmado y recibo.
2. Relé en un proceso separado con SQLite en disco y corte de energía.
3. Radio autorizada o gateway legal, con permisos y límites verificados.
4. Ensayo con un organismo y datos simulados declarados como ejercicio.
