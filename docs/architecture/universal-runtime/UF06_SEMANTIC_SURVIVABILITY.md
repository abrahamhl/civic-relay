# UF-06 · Presupuesto semántico + supervivencia declarada

**Fecha:** 2026-12-05 · **Base:** UF-05 (PR #173).

## Qué une

`semantic-survivability-router.mjs` combina en una sola decisión:

- campos preservados/perdidos por las transformaciones (`information-object`, `capability-model`),
- dominios de fallo compartidos y cortes N-1/N-2 (`failure-domain-cuts`),
- ventanas temporales de enlace (`propagation-intelligence.temporalAvailability`),
- latencia/coste/energía/probabilidad/evidencia de las rutas del planificador.

## Decisión

1. Calcula el perfil semántico: preservados, perdidos, desconocidos, ratio de pérdida.
2. Rechaza si faltan campos requeridos o se supera `maxLossRatio`.
3. Construye el inventario declarado de SRLG y evalúa cortes N-1/N-2 con `enumerateDeclaredFailureCuts`.
4. Rechaza rutas fuera de ventana temporal, plazo, coste o energía.
5. Ordena por: completitud semántica → menor pérdida → supervivencia del conjunto → diversidad de dominios → evidencia → probabilidad → latencia → coste → energía → clave.
6. Devuelve `senda.semantic-survivability-decision/v1` con candidatos, rechazos, cortes y explicación.

## Evidencia

- `evidence/universal-runtime/uf06-semantic-survivability-2026-12-05.json`
- Pruebas: `semantic-survivability-router.test.mjs` (6).
- Script: `verify-uf06.mjs`.

## Límites

- Modelo determinista sobre topología/campos **declarados**; no mide red ni campo.
- Supervivencia sobre inventario declarado y hasta 2 fallos; no infiere independencia real.
- Los endpoints redundantes por ruta son una suposición declarada del escenario.
- No sustituye autorización de operador ni prueba física.
