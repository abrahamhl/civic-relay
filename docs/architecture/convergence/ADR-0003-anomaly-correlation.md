# ADR-0003 · Correlación de anomalías entre comunicaciones, evidencia y situación

**Estado:** aceptado
**Fecha:** 2026-12-04

## Contexto

La verificación de transporte ya detecta fallos criptográficos, pero esos fallos quedaban aislados
en la capa de comunicaciones. La consola no sabía que una fuente estaba afectada, y la evidencia no
registraba la anomalía.

## Decisión

Crear `packages/senda/src/anomaly-intelligence.mjs` con la cadena:

1. `verifyAuthenticatedShardPacket` produce un motivo de fallo.
2. `anomalyFromVerification` lo tipa y le asigna severidad.
3. `createAnomalyEvent` lo convierte en evento sellado del Event Fabric.
4. `correlateSituationalAnomalies` lo cruza con observaciones del mismo incidente.
5. `evidence-graph` detecta versiones contradictorias y raíces independientes.
6. `trust-evidence-engine` baja la confianza de la fuente afectada.
7. Se emite un `operatorSummary` con flags y acción recomendada.

## Consecuencias

- La anomalía es visible y auditable.
- No se borra ni se invalida automáticamente la observación.
- La decisión sigue siendo humana.
- La demo reproducible es `scripts/convergence/demo-incident-anomaly.mjs`.

## Límites

- La anomalía no demuestra malicia.
- El mapeo cubre los motivos actuales de transporte; ampliarlo exige tests.
- La vista de operador que consume el resumen aún no está conectada.
