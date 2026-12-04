# ADR-0004 · Integración selectiva de PR #150

**Estado:** aceptado
**Fecha:** 2026-12-04

## Contexto

PR #150 está en borrador, marcada como conflictiva, con 84 archivos y 8 990 líneas, y más de 49
commits por detrás de `master`. Su bloque P0/P1 ya fue descompuesto y superado por #160/#162.

## Decisión

No fusionar PR #150 en bloque. Estrategia:

1. Mantener la rama y sus commits recuperables.
2. Portar solo piezas autocontenidas y probadas: `cbor-det`, `cose-sign1`, `blake2b`, `senda-bundle`.
3. Añadir tests de las piezas portadas.
4. Documentar el resto como candidato, con motivo.
5. No portar `device-assist.mjs` ni `osint-sandbox.mjs`: `master` ya tiene versiones más estrictas.
6. No portar `dtn-state`/`shard-commit` sin resolver solapamientos.

## Consecuencias

- Se conserva el trabajo valioso sin arrastrar conflictos.
- La divergencia queda documentada y acotada.
- Cada pieza pendiente requiere su propia PR y auditoría.
- La PR #150 sigue abierta; no se ha cerrado sin explicación.

## Criterio para retomar una pieza

- Dependencias resueltas contra `master`.
- Tests propios en verde.
- Límites declarados.
- Sin duplicar una capacidad ya integrada.
