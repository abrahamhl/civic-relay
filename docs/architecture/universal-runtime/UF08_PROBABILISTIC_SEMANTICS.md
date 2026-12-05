# UF-08 · Semántica probabilística declarada

**Fecha:** 2026-12-05 · **Base:** UF-07 (PR de UF-07) · **Estado:** prototipo ejecutable.

## Qué añade

UF-06 trataba los campos como booleanos (preservado/perdido). UF-08 añade
`packages/senda/src/semantic-risk.mjs`:

- Por transformación: `pPreserve(field)`, `lowerBound`, `confidence` y `basis`.
- Por ruta: producto de preservación por campo requerido, pérdida esperada agregada
  (media de `1 - p`), cota inferior conservadora y confianza mínima.
- Rechazo si la cota inferior de preservación < `minPreservation`.

Formato aceptado por transformación:

```js
{
  fromProtocol: 'HTTP', toProtocol: 'MQTT',
  fieldsPreserved: ['status'], fieldsLost: [],
  fieldPreservation: {
    status: { pPreserve: 0.99, lowerBound: 0.97, confidence: 0.9, basis: 'DECLARED_SCENARIO' }
  }
}
```

También se acepta `pPreserve: { status: 0.99 }` como atajo del punto estimado, pero sin
`lowerBound` la decisión falla en cerrado.

## Reglas epistémicas

- **No se inventan distribuciones ni intervalos.** La cota inferior de la ruta es el producto de
  las cotas inferiores declaradas por transformación.
- **Sin datos no hay probabilidad.** Falta de campo, de cota o de `basis` ⇒ rechazo
  (`MISSING_FIELD_DATA`, `MISSING_LOWER_BOUND`, `MISSING_BASIS`).
- **Composición declarada.** El producto asume independencia entre transformaciones
  (`INDEPENDENCE_DECLARED`); no es una inferencia estadística ni un intervalo de confianza.
- **Confianza conservadora.** La confianza de la ruta es el mínimo de las confianzas declaradas;
  si falta alguna, es `null` y solo se exige cuando `minConfidence` se declara.
- Un `lowerBound > pPreserve` es inválido (`LOWER_BOUND_ABOVE_POINT_ESTIMATE`).

## Integración con UF-06

`chooseSemanticSurvivableRoute` acepta dos parámetros opcionales y **no cambia** su
comportamiento por defecto:

- `minFieldPreservation` (`null` por defecto): activa la evaluación probabilística.
- `minRiskConfidence` (`null` por defecto): exige confianza mínima.

Cuando se activa, cada ruta expone `semanticRisk` y las rutas que no superan la cota se rechazan
con razones `SEMANTIC_RISK:<campo>:<motivo>`. La ordenación desempata por mayor cota inferior.

## Pruebas y evidencia

- `packages/senda/tests/semantic-risk.test.mjs` (12): aceptación, cota inferior, campo sin datos,
  falta de `basis`, cota inválida, confianza y ambos modos del router.
- `node packages/senda/scripts/verify-uf08.mjs` →
  `evidence/universal-runtime/uf08-semantic-risk-2026-12-05.json`.
- Base de evidencia: `DECLARED_SCENARIO`.

## Límites

- Probabilidades y cotas son **declaradas**; no se miden ni se infieren de telemetría.
- No hay validación del contenido real de los campos ni de la red.
- La independencia entre transformaciones es una suposición declarada, no verificada.
- No sustituye autorización de operador, PKI ni prueba de campo.
- La preservación booleana de UF-06 sigue siendo necesaria para el perfil determinista; UF-08 la
  complementa, no la reemplaza.
