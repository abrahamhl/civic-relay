# ADR-0001 · Event Fabric v1

**Estado:** aceptado
**Fecha:** 2026-12-04

## Contexto

Los módulos de SENDA producían datos con formatos distintos. El transporte, la evidencia, los
sensores y los informes humanos no compartían un contrato común, lo que impedía correlacionar y
explicar la confianza de forma uniforme.

## Decisión

Crear `packages/senda/src/event-fabric.mjs` con:

- esquema versionado `senda.event/v1`;
- identidad determinista SHA-256 sobre JSON canónico;
- sello de integridad SHA-256 opcional;
- campos obligatorios de procedencia, tiempo, geografía, confianza, expiración, clasificación y
  autorización;
- estados iniciales restringidos a `RAW` e `INTEGRITY_VERIFIED`.

## Consecuencias

- Los módulos pueden intercambiar un sobre común sin acoplarse a su dominio.
- Un evento nuevo no puede autodeclararse verificado.
- El estado de corroboración se asigna fuera del evento, en el motor de confianza.
- Añadir un campo obligatorio exige versionar el esquema y actualizar tests.

## Alternativas descartadas

- Usar directamente el formato de cada módulo: imposibilita la correlación uniforme.
- Reutilizar el sobre de `citizen-report`: mezcla dominio ciudadano con infraestructura.
- Firmar todo con una única clave: mezcla identidad, integridad y autorización.
