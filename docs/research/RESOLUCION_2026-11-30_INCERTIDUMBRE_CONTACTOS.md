# SENDA · Resolución de I+D · 2026-11-30

## Incertidumbre de contactos: de «hay camino» a «probabilidad de entrega»

**Estado:** teorema/procedimiento exacto bajo un modelo declarado + Monte Carlo con intervalo de confianza + escenarios reproducibles. **No hay calibración de campo ni certificación.**
**Código:** `packages/senda/src/contact-uncertainty.mjs` · **Pruebas:** `packages/senda/tests/contact-uncertainty.test.mjs` (7/7)
**Experimento:** `scripts/research-contact-uncertainty.mjs` · **Evidencia:** `evidence/research/latest-uncertainty.json`

---

## 0. El problema

El flujo temporal (`temporal-flow.mjs`) demuestra una garantía **condicional**: si el plan de contactos se cumple, hay entrega si y solo si el flujo máximo es ≥ M. Pero en el mundo real los contactos **no están garantizados**:

- una pasarela puede no estar disponible;
- Internet de un vecino puede caer;
- una torre o un operador puede fallar;
- una mula puede no viajar;
- la federación entre relés puede degradarse.

Preguntar «¿hay camino?» no basta para un comprador. La pregunta correcta es:

> **¿Cuál es la probabilidad de entregar M bytes antes del plazo, dado un modelo de disponibilidad de contactos?**

Este trabajo responde con un modelo explícito, no con una promesa.

---

## 1. Modelo

Cada contacto `c` tiene:

- `probability p ∈ [0,1]`: probabilidad de que el contacto ocurra;
- `failureGroup` opcional: contactos del mismo grupo caen juntos (misma torre, mismo operador, misma ruta);
- sin `failureGroup`, cada contacto es independiente.

Los grupos son independientes entre sí. Cada escenario activa los contactos de los grupos que «están arriba» y evalúa el flujo máximo con `temporal-flow.mjs` (o `temporalEnergyFlow` si hay `energyBudget`). La entrega se cuenta si el flujo ≥ `messageBytes`.

**Límite honesto:** `p` es un parámetro de escenario. Si no está calibrado con trazas reales, la probabilidad resultante es tan buena como esa suposición. El código no convierte una suposición en una medición.

---

## 2. Procedimiento exacto

Sea `G` el número de grupos de fallo. Para cada subconjunto `S ⊆ {1..G}` de grupos activos:

```
P(S) = ∏_{i∈S} p_i · ∏_{j∉S} (1 − p_j)
f(S) = flujo máximo con los contactos de S
```

Entonces:

```
P(entrega) = Σ_{S: f(S) ≥ M} P(S)
```

**Proposición.** La enumeración de los `2^G` subconjuntos calcula exactamente `P(entrega)` bajo el modelo, porque los grupos son independientes y cada escenario se evalúa con el flujo exacto.

**Complejidad.** `O(2^G · coste(flujo))`. Para `G ≤ 14` es inmediato en los planes de SENDA; por encima, se usa Monte Carlo.

**Distribución.** Además de la probabilidad de entrega, el procedimiento devuelve la distribución del flujo (media, p05, p50, p95). Eso permite ver si el plan entrega «casi siempre» o solo «a veces».

---

## 3. Monte Carlo con intervalo

Con muchos grupos, se muestrean grupos activos con un PRNG determinista (semilla), se evalúa el flujo y se estima:

```
P̂ = entregas / muestras
```

Se devuelve un intervalo de Wilson al 95 %. El estimador es insesgado bajo el modelo; el intervalo no corrige un modelo equivocado. La semilla queda en la evidencia para reproducir.

---

## 4. Resultados del escenario NL↔SE

Plan: móvil NL → pasarela → relé NL ⇄ relé SE → pasarela → móvil SE; 8 KB; plazo 24 h. Las `p` son **supuestos de escenario**, no medidas.

| Escenario | P(entrega 8 KB) | Lectura |
|---|---:|---|
| Pasarela, alta disponibilidad (p 0,95–0,99) | **87,57 %** | Todo va bien; sigue sin ser una garantía |
| Pasarela, base (p 0,80–0,99) | **57,18 %** | Un enlace BLE al 80 % pesa mucho |
| Pasarela, correlacionada (grupo NL-INTERNET al 70 %) | **52,67 %** | El fallo compartido baja la probabilidad |
| Pasarela, baja disponibilidad (p 0,50–0,90) | **14,40 %** | Si las pasarelas fallan, el plan no basta |
| Mula (p 0,70 × 0,80) | **56,00 %** | Sin red, pero depende de que la mula viaje |
| Sin contactos | **0,00 %** | No hay entrega; no se finge |
| Monte Carlo vs exacto | **57,83 % vs 57,18 %** (IC 57,14–58,51) | Coincide con el exacto bajo el modelo |

Lectura para un comprador: **la diferencia entre 87 % y 14 % no es el código, es la disponibilidad real de las pasarelas**. Por eso el siguiente paso no es «más demo», es **calibrar p con campo** y exigir evidencia a cualquier proveedor que prometa un porcentaje.

---

## 5. Por qué es avanzado y por qué importa

- Convierte una garantía condicional en una **probabilidad explícita y auditable**, con supuestos a la vista.
- Distingue **fallo independiente** de **fallo correlacionado** (una torre, un operador, una ruta); el segundo es el que suele tumbar las promesas.
- Acepta **presupuesto de energía** por escenario (`energyBudget`), enlazando con `temporalEnergyFlow`.
- Da una distribución, no solo un número; un plan puede tener buena media y mala cola.
- Permite comparar arquitecturas: más pasarelas, una mula, un relé extra, o cambiar la p de un enlace.
- Es defendible ante un organismo: cada número va con su `p` y su semilla; no hay una caja negra.

Para defensa europea y protección civil, esto es la diferencia entre «tenemos un camino» y «tenemos una probabilidad declarada, con su incertidumbre y su plan de calibración».

---

## 6. Límites

- **`p` sin calibrar:** son supuestos de escenario. Sin trazas de pasarelas y mulas reales, la probabilidad es un modelo, no una medición.
- **Correlación simplificada:** grupos que caen juntos; la realidad puede tener correlación parcial.
- **Sin adversario:** no se modela jamming, suplantación ni colusión; las balizas firmadas y la custodia cubren otra capa.
- **Energía opcional:** el motor acepta `energyBudget`, pero los J/byte no están medidos.
- **Sin campo:** no hay validación con dos Android, mula ni WAN.
- **Sin certificación ni revisión independiente.**

---

## 7. Reproducir

```bash
node --test packages/senda/tests/contact-uncertainty.test.mjs
node scripts/research-contact-uncertainty.mjs
cat evidence/research/latest-uncertainty.json
```

La evidencia incluye `source.commit`, `worktreeDirty`, semilla, escenarios, intervalos y límites. No se presenta como medición de campo.

---

## 8. Siguiente paso financiable

1. Medir disponibilidad real de pasarelas y mulas en un piloto (n, intervalos).
2. Sustituir las `p` de escenario por las medidas; publicar la brecha modelo-realidad.
3. Integrar la probabilidad en la UI de entrega y en el parte CAP Exercise, sin ticks falsos.
4. Revisión independiente del modelo y de los datos de calibración.
5. Combinar con `temporalEnergyFlow` y con la custodia firmada para una garantía condicional completa.
