# UF-05 · Frontera de resiliencia formal y unificación de conceptos

**Estado:** investigación + prototipo ejecutable. **Fecha:** 2026-12-05.

## Recalcular límites sin autoengaño

Un límite es legítimo solo si es físico, económico o de gobernanza. Si es solo «no lo hemos intentado»,
debe convertirse en hipótesis ejecutable. UF-05 reclasifica:

- **Antes:** «los recibos no son garantía». **Ahora:** contrato canónico + invariantes + auditoría.
- **Antes:** «no hay prueba de que el journal sobreviva». **Ahora:** truncado+fsync probado con caída real.
- **Antes:** «la federación no tiene garantías». **Ahora:** frescura, tipo, recibo y auto-origen auditados.
- **Antes:** «los planes temporales no se comprueban». **Ahora:** coherencia de ventanas y llegada auditada.

Lo que sigue siendo límite real: PKI, hardware, campo, red hostil, verificación formal completa.

## Unificación de conceptos aparentemente no hilados

1. **Journal + cola + recibos + federación + contactos** comparten una misma noción de invariante y
   auditoría. No son módulos aislados: son estados de un mismo sistema de evidencia.
2. **TTL + entrega + terminalidad**: la entrega es un estado terminal con prueba; el TTL no puede
   revivir. Esto conecta cola, recibos y trust.
3. **Caída + manipulación**: un journal con hash válido pero contenido ajeno se detecta por
   invariantes de objeto, no solo por hash. La integridad criptográfica no basta; hace falta
   coherencia semántica.
4. **Federación + frescura**: una oportunidad de ruta caducada no puede sostener una decisión.
   La federación hereda la disciplina epistémica de `route-class`.

## Hipótesis nuevas (no validadas)

- **H1 — Presupuesto semántico:** modelar la pérdida de transformación como un recurso y enrutar
  bajo un presupuesto de campos preservados. Unificaría `information-object`, `propagation-planner`
  y `resilience-invariants`.
- **H2 — Cortes de fallo + contactos temporales:** calcular supervivencia inter-dominio bajo fallos
  correlacionados y ventanas temporales. Unificaría `failure-domain-cuts`, `cross-layer-survivability`
  y `opportunistic-contact-graph`.
- **H3 — Recibos sin PKI pero con atestación múltiple:** varios dominios independientes atestiguan
  una entrega; la confianza es la intersección, no una autoridad central. Requiere análisis Sybil.
- **H4 — Verificación formal ligera:** modelar la cola y los recibos en TLA+/Alloy o un model checker
  explícito y probar invariantes para todas las interleavings acotadas.
- **H5 — Resiliencia como contrato de operador:** exponer invariantes y violaciones en la UI, con
  cuarentena automática y auditoría reproducible.

## Comparación con alternativas

| Enfoque | Garantía | Límite |
|---|---|---|
| Hash chain / Merkle log | integridad de registro | no coherencia semántica ni entrega |
| Blockchain | consenso y auditoría | coste/gobernanza; no resuelve capacidades físicas |
| TLA+/Alloy | verificación de modelo | requiere especificación y abstracción |
| Property-based testing | evidencia empírica acotada | no prueba universal |
| Este laboratorio | invariantes reales + caos + manipulación | acotado, no formal completo |

## Próximo paso

Convertir H1/H2 en prototipos ejecutables y H4 en un modelo formal acotado. Mantener la regla:
ninguna afirmación de garantía sin evidencia reproducible o prueba explícita.
