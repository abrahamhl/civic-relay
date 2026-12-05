# UF-09 · Router oportunista interdominio semánticamente consciente

**Fecha:** 2026-12-05 · **Base:** UF-08 · **Estado:** prototipo ejecutable.

## Qué une

`packages/senda/src/interdomain-opportunistic-router.mjs` compone cuatro motores existentes en
una sola decisión, **sin duplicarlos**:

| Motor existente | Uso en UF-09 |
|---|---|
| `cross-domain-federation.mjs` | Validación de sobres `ROUTE_OPPORTUNITY`, tipo y caducidad. |
| `opportunistic-contact-graph.mjs` | Grafo temporal y llegada más temprana con store-carry-forward. |
| `semantic-survivability-router.mjs` | Campos requeridos, presupuesto de pérdida, evidencia y recursos. |
| `failure-domain-cuts.mjs` | Vía el router semántico: cortes SRLG declarados N-1/N-2. |

El router acepta también `minFieldPreservation`, por lo que integra la semántica probabilística
de UF-08 cuando el escenario declara `fieldPreservation`.

## API

```js
planInterdomainOpportunisticRoute({
  origin: { nodeId, domainId },
  target: { nodeId, domainId },
  opportunities,        // sobres federados ROUTE_OPPORTUNITY
  contacts,             // contactos con ventana temporal
  requiredFields, deadlineMs, maxLossRatio, linkPolicy,
  requiredSurvivingPaths, permissionsDeclared,
  minFieldPreservation, minRiskConfidence, now,
})
```

Salida: `senda.interdomain-opportunistic-plan/v1` con plan seleccionado (contactos, dominios,
llegada, pérdida semántica, supervivencia N-1/N-2, evidencia), alternativas, rechazos y explicación.

## Rechazos explícitos

- `INVALID_ENVELOPE`, `WRONG_ENVELOPE_TYPE`, `OPPORTUNITY_EXPIRED`.
- `SOURCE_DOMAIN_MISMATCH`, `TARGET_DOMAIN_MISMATCH`.
- `MISSING_DECLARED_LINKS` (sin enlaces no se afirma SRLG).
- `OPPORTUNITY_MISSES_DEADLINE`.
- `NO_TEMPORAL_PATH` (contacto fuera de ventana o plazo).
- `REQUIRED_FIELDS_NOT_PRESERVED`, `SURVIVABILITY_N-1_NOT_MET`, `SURVIVABILITY_N-2_NOT_MET`.
- Con UF-08 activo: `SEMANTIC_RISK:<campo>:<motivo>`.

## Escenarios reproducibles

`node packages/senda/scripts/verify-uf09.mjs` →
`evidence/universal-runtime/uf09-interdomain-router-2026-12-05.json`.

| Escenario | Resultado |
|---|---|
| Ruta válida (mula + ventana satelital, 2 dominios, N-1) | Plan viable, llegada `NOW+900000 ms`, 2 contactos |
| Oportunidad caducada | Rechazada |
| Contacto fuera de ventana | Sin plan |
| Pérdida de campo requerido | Rechazada |
| Dominio SRLG común | Corte N-1, sin plan |

Pruebas: `packages/senda/tests/interdomain-opportunistic-router.test.mjs` (8).

## Límites

- Base `DECLARED_MODEL`: contactos, dominios, latencias y campos los aporta el escenario.
- No hay red externa, satélite, vehículo ni medición de campo. Un loopback/software no es Internet.
- La independencia SRLG es declarada; no se infiere de la topología real.
- No hay autoridad central ni consenso global: cada dominio aporta oportunidades.
- No es una entrega; es un plan determinista bajo modelo.
- La llegada temporal y la semántica se combinan, pero no se simula congestión ni pérdida física.
