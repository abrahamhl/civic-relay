# ADR-0002 · Separación entre integridad, autenticidad y confianza factual

**Estado:** aceptado
**Fecha:** 2026-12-04

## Contexto

En sistemas de emergencia es fácil confundir «el mensaje está firmado» con «el mensaje es verdad».
También es fácil confundir «la fuente es fiable» con «hay corroboración independiente».

## Decisión

`packages/senda/src/trust-evidence-engine.mjs` devuelve dimensiones separadas:

- `integrity`: sello/hash del sobre;
- `authenticity`: firma ligada a la fuente declarada;
- `sourceReliability`: valoración Admiralty;
- `factualConfidence`: confianza explicable;
- `conflicts`: versiones contradictorias preservadas;
- `flags`: cámara de eco, anomalía, revocación, caducidad.

Reglas:

- `HIGH` exige integridad verificada, autenticidad verificada, fuente fuerte y ≥2 raíces independientes.
- Una firma válida con una sola raíz produce `AUTHENTIC_UNVERIFIED`.
- Una fuente revocada produce `REVOKED` aunque la firma sea válida.
- Una contradicción produce `CONTESTED`; no se elige ganador.
- Una anomalía de transporte baja la confianza, pero no borra la observación.

## Consecuencias

- La consola debe mostrar las dimensiones por separado.
- No se puede usar un único booleano `verified` para decidir publicación.
- Los tests deben cubrir cada dimensión y sus combinaciones.
