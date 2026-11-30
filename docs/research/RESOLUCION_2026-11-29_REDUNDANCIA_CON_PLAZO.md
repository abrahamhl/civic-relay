# SENDA · Resolución de I+D · 2026-11-29

## Redundancia con plazo para multi-portador: un DP exacto con poda FSD

**Estado:** teorema demostrado **condicional al modelo** + experimentos reproducibles con el código Reed-Solomon real. **No hay validación de campo, ni certificación, ni revisión independiente todavía.**

- Código: `packages/senda/src/deadline-redundancy.mjs`
- Pruebas: `packages/senda/tests/deadline-redundancy.test.mjs` (11/11)
- Experimento: `scripts/research-deadline-redundancy.mjs`
- Evidencia: `evidence/research/latest.json`

---

## 0. Resumen para dirección

Un mensaje se trocea con un código de borrado k-de-n (Reed-Solomon MDS). Cada fragmento puede viajar por un portador distinto: satélite NTN, LTE/5G, Bluetooth, módem acústico, SMS o una mula. Cada portador tiene una probabilidad de éxito y una latencia. La pregunta operable es:

> Con un presupuesto de n fragmentos y un plazo T, ¿cuántos fragmentos mando por cada portador para maximizar la probabilidad de reconstruir el mensaje antes de T?

Este trabajo aporta:

1. Un **DP exacto** que responde esa pregunta bajo dos modelos de fallo declarados, con **poda por dominancia estocástica de primer orden (FSD)**. La poda es segura porque la convolución preserva FSD; se demuestra que no elimina ningún óptimo.
2. Una **proposición estructural** para apagón correlacionado: capar cada portador en k fragmentos no cambia la probabilidad. Eso explica por qué repartir entre portadores robustos bate a apilar fragmentos en uno solo.
3. Un **contraejemplo** que demuestra que la probabilidad de ≥k éxitos **no es submodular**; por tanto, el greedy habitual **no hereda** la garantía (1−1/e). El DP exacto no es un lujo: es necesario.
4. **Experimentos reproducibles** con el código Reed-Solomon real: 400 instancias exactas frente a fuerza bruta (error máximo 2.22e-16) y 20.000 simulaciones Monte Carlo por modelo (0 errores de decodificación; predicción y empírico dentro de 4σ).

En el escenario de plazo de 2 s, con satélite NTN, LTE y BLE:

| Modelo | Exacto | Greedy | Uniforme |
|---|---:|---:|---:|
| Fragmentos independientes | **0.9712** | 0.9261 | 0.8546 |
| Apagón correlacionado por portador | **0.8650** | 0.4000 | 0.6760 |

La diferencia no es cosmética: en el modelo conservador, el greedy naive apila 7 fragmentos en BLE y obtiene 0.4000; el DP reparte 3 en satélite y 3 en LTE y obtiene 0.8650. Es la diferencia entre una promesa de marketing y una política que se puede auditar.

**Lo que NO se afirma:** que estos números sean los de una red real; que haya certificación, acuerdo con Motorola, Airbus o un organismo europeo; ni que el modelo cubra jamming dirigido, colusión o correlación parcial. Todo eso queda declarado en la sección 9.

---

## 1. El problema

Sea un mensaje codificado con un código MDS k-de-n: n fragmentos, cualesquiera k reconstruyen el mensaje. Hay m portadores elegibles. El portador i tiene:

- `q_i ∈ [0,1]`: probabilidad de que un fragmento suyo llegue (modelo independiente) o de que el portador no caiga (modelo correlacionado);
- `L_i ≥ 0`: latencia, en ms;
- `c_i ≥ 0`: número de fragmentos asignados, con `Σ c_i ≤ B` (presupuesto).

El plazo es `T`. Un portador con `L_i > T` queda excluido: no llega a tiempo. Sea `S` el conjunto aleatorio de fragmentos que llegan antes de T. El objetivo es:

```
max_{c_1..c_m, Σc_i ≤ B}  P( |S| ≥ k )
```

con dos modelos de fallo:

- **INDEPENDENT_SHARDS:** cada fragmento del portador i llega de forma independiente con probabilidad q_i. Modela reenvíos, entrelazado temporal o un código fountain sobre el mismo enlace.
- **CORRELATED_PATH_OUTAGE:** el portador i cae entero con probabilidad 1−q_i; si cae, no llega ninguno de sus c_i fragmentos. Modela un apagón de torre, una pérdida de satélite, un bloqueo de ruta o un jamming de banda.

El código de borrado real del repositorio es Reed-Solomon sistemático sobre GF(256), con matriz de Cauchy y decodificación MDS: cualquier subconjunto de k fragmentos reconstruye (`packages/senda/src/erasure.mjs`). El límite n ≤ 255 viene de GF(256).

---

## 2. Teorema: el DP con poda FSD es exacto

**Definición (FSD).** Para dos distribuciones de éxito `A` y `B` sobre `{0,1,…,k}` (con la masa de ≥k en la posición k), `A` domina a `B` en primer orden estocástico si, para todo umbral `t ∈ {1,…,k}`,

```
P(A ≥ t) ≥ P(B ≥ t).
```

**Lema 1 (la convolución preserva FSD).** Si `A` FSD-domina a `B` y `X` es una variable independiente no negativa, entonces `A + X` FSD-domina a `B + X`.

*Prueba.* Para cada umbral t, `P(A+X ≥ t) = Σ_x P(X=x) P(A ≥ t−x) ≥ Σ_x P(X=x) P(B ≥ t−x) = P(B+X ≥ t)`, porque cada término es una suma de probabilidades de cola y la desigualdad se mantiene término a término. ∎

**Lema 2 (poda segura).** En un estado del DP `(i, b)` —primeros i portadores, b fragmentos usados— si la distribución `A` FSD-domina a `B`, entonces `B` puede descartarse sin perder ningún óptimo.

*Prueba.* Cualquier extensión futura asigna los mismos fragmentos restantes a los portadores i+1..m. Por el Lema 1, la distribución final de `A` domina a la de `B`; en particular, la cola en k de `A` es ≥ la de `B`. Por tanto, ninguna extensión de `B` puede superar a la mejor extensión de `A`. ∎

**Teorema (exactitud).** El DP que, para cada `(i,b)`, conserva solo las distribuciones FSD-no dominadas y prueba todas las asignaciones `c_i ∈ {0,…,B−b}`, devuelve una asignación que maximiza `P(|S| ≥ k)` bajo el modelo de fallo declarado.

*Prueba.* Inducción sobre i. Para i=0 solo existe la distribución trivial. Supongamos que en el estado `(i,b)` la frontera conserva, para cada distribución alcanzable, una distribución que la domina (o ella misma). Al añadir el portador i+1 con c fragmentos, la convolución preserva la dominancia (Lema 1), así que la frontera del estado `(i+1,b+c)` domina a toda distribución alcanzable. Al final, para cada b, la mejor cola en k de la frontera es ≥ la de cualquier asignación descartada. El DP enumera todas las asignaciones; por tanto, el máximo final es el óptimo. ∎

**Complejidad.** El DP recorre m portadores, presupuestos b ≤ B y fronteras FSD de tamaño F, con vectores de longitud k+1. El coste es aproximadamente `O(m · B · F · B · k)`; F depende de la instancia. Si F supera el límite configurado, el código lanza `EXACT_LIMIT_EXCEEDED` en vez de aproximar en silencio. Para presupuestos pequeños (el caso de GF(256), n ≤ 255) es tratable.

**Corolario.** El mismo DP es exacto para `INDEPENDENT_SHARDS` y `CORRELATED_PATH_OUTAGE`; solo cambia la convolución (binomial truncada o apagón de portador).

---

## 3. Proposición: bajo apagón correlacionado, capar en k es exacto

**Proposición.** En el modelo `CORRELATED_PATH_OUTAGE`, si `c_i > k`, reemplazar `c_i` por `k` no cambia la probabilidad de `|S| ≥ k`.

*Prueba.* El portador i aporta `c_i` fragmentos si no cae y 0 si cae. Para cualquier conjunto de portadores que no caen, la suma `Σ c_j` supera k si y solo si la suma con `min(c_j,k)` supera k: si algún `c_j ≥ k`, ambos lados son ≥k; si todos son <k, `min(c_j,k)=c_j`. Por tanto, el evento es idéntico. ∎

**Consecuencia práctica.** Bajo apagón correlacionado, el presupuesto útil por portador es como mucho k; apilar más fragmentos en un portador no mejora nada. La política óptima reparte entre portadores con q_i alta hasta k por portador, y el resto no se usa. Esto explica el resultado del escenario: 3 satélite + 3 LTE (cada uno satura k=3) vencen a 7 en BLE.

El DP aplica esta cota: en el modelo correlacionado, el bucle de asignación por portador se limita a `min(B−b, k)`. La cota es exacta por la proposición, no una heurística.

---

## 4. Por qué el greedy no basta

La tentación es asignar cada fragmento al portador con mayor ganancia marginal. Si la función objetivo fuera monótona y submodular, el greedy tendría la garantía clásica (1−1/e) de Nemhauser–Wolsey–Fisher. **No lo es.**

**Contraejemplo (submodularidad).** k=2, dos portadores con q=1. Sea `f(c)` la probabilidad de ≥2 éxitos. Entonces:

```
f(0,0)=0, f(1,0)=0, f(0,1)=0, f(1,1)=1.
```

Al añadir el portador B, la ganancia marginal es 0 en el conjunto vacío y 1 después de añadir A. La ganancia marginal **crece**, así que `f` no es submodular. La garantía (1−1/e) no aplica.

**Brecha empírica.** En 1.000 instancias sintéticas pequeñas (m ∈ {3,4}, k ∈ {2,3}, B ≤ 7, q y latencias aleatorias con semilla fija), el greedy naive fue subóptimo en **787/1000 (78,7 %)**, con una brecha máxima de **0,9298** en probabilidad. El primer contraejemplo independiente: k=3, B=7, cuatro portadores; el exacto usa 7 en el portador más fiable (p=0,999435), el greedy reparte 2+5 y obtiene 0,988025.

**El caso que importa (correlacionado).** En el escenario de plazo, el greedy apila 7 en BLE (q=0,40) y obtiene 0,4000; el exacto reparte 3+3 entre satélite (q=0,55) y LTE (q=0,70) y obtiene 0,8650. Bajo apagón correlacionado, la intuición "más fragmentos al mismo portador" es falsa: si el portador cae, caen todos.

Conclusión: el greedy puede ser una heurística de arranque, pero no un argumento de fiabilidad. Para una promesa de plazo hay que resolver el problema exacto o declarar la aproximación.

---

## 5. Algoritmo

```
Entrada: paths (id, q_i, L_i), k, B, T, modelo
1. Excluir L_i > T o q_i = 0; si no queda ninguno → NO_PATH_WITHIN_DEADLINE.
2. Si B < k → BUDGET_BELOW_K.
3. Estado inicial: (0, b=0) con distribución [1,0,…,0].
4. Para cada portador elegible i:
     para cada estado (i,b) y cada c ∈ [0, B−b] (o [0, min(B−b,k)] si correlacionado):
       nueva distribución = convolución(actual, c, q_i, modelo)
       nuevo estado (i+1, b+c) con counts + [c]
     podar cada cubo por FSD (Lema 2)
5. Elegir la distribución con mayor cola en k; desempate: menos fragmentos, menor latencia máxima, orden lexicográfico.
6. Devolver counts por portador, probabilidad, latencia máxima, excluidos y método (EXACT_FSD_DP).
```

La implementación está en `packages/senda/src/deadline-redundancy.mjs`. Las pruebas cubren: binomial exacta, dos modelos, DP vs fuerza bruta (400 instancias), plazo, contraejemplo de submodularidad, cota k, integración con Reed-Solomon, presupuesto mínimo, frontera de plazos y validación de entradas.

---

## 6. Integración con el código real

`erasure.mjs` implementa Reed-Solomon sistemático k-de-n sobre GF(256) con matriz de Cauchy; cualquier k fragmentos reconstruyen. El asignador devuelve `n = Σ c_i`; `assignShards(counts)` reparte los n fragmentos entre portadores. El test de integración codifica 300 bytes, toma k fragmentos no sistemáticos y decodifica; también comprueba que con k−1 falla.

El Monte Carlo usa el código real, no una fórmula:

- 20.000 ensayos, semilla fija, 300 bytes, k=3.
- Modelo independiente: predicho 0,9712; empírico 0,9709; 4σ=0,0047; **0 errores de decodificación**.
- Modelo correlacionado: predicho 0,8650; empírico 0,8680; 4σ=0,0097; **0 errores de decodificación**.

Esto valida que la probabilidad del modelo y el comportamiento del código MDS coinciden en la simulación. No valida la red real.

---

## 7. Experimentos reproducibles

Comando:

```bash
node --test packages/senda/tests/deadline-redundancy.test.mjs
node scripts/research-deadline-redundancy.mjs
```

Escenario base: k=3, B=7, T=2000 ms; portadores satélite NTN (q=0,55, 1800 ms), LTE (q=0,70, 450 ms), BLE (q=0,40, 120 ms) y acústico (q=0,25, 9000 ms). El acústico se excluye por plazo.

Resultados (evidencia `evidence/research/latest.json`):

| Experimento | Resultado |
|---|---|
| Exacto vs fuerza bruta | 400 instancias, error máximo 2,22e-16 |
| Independiente, exacto | p=0,9712; 7 en LTE; latencia máx. 450 ms |
| Independiente, greedy | p=0,9261; 5 LTE + 2 BLE |
| Independiente, uniforme | p=0,8546; 3 satélite + 2 LTE + 2 BLE |
| Correlacionado, exacto | p=0,8650; 3 satélite + 3 LTE; latencia máx. 1800 ms |
| Correlacionado, greedy | p=0,4000; 7 BLE |
| Correlacionado, uniforme | p=0,6760; 3 satélite + 2 LTE + 2 BLE |
| Brecha del greedy | 787/1000 (78,7 %), máxima 0,9298 |
| Monte Carlo Reed-Solomon | 20.000 por modelo; 0 errores de decodificación |
| Presupuesto mínimo 99 % (independiente) | 9 fragmentos en LTE; p=0,9957 |

Estos números son **simulación bajo el modelo**, no mediciones de una red LTE/satélite/BLE real.

---

## 8. Relevancia industrial (sin exagerar)

- **Motorola / misión crítica:** en MCPTT y comunicaciones de emergencia, el valor no es "tener un bearer", sino **cumplir un plazo con probabilidad declarada** cuando LTE, satélite y modo directo conviven. Este asignador convierte esa promesa en una política calculable y auditable.
- **Airbus / defensa y satélite:** en enlaces heterogéneos y degradados, el peor caso no es la ausencia total de enlace, sino la caída correlacionada de un portador. La proposición de la cota k y el DP correlacionado atacan justo ese régimen; el resultado es explicable ante un cliente exigente.
- **Protección civil europea:** un mensaje puede viajar por varios portadores sin depender de un solo operador; la decisión de cuántos fragmentos van por cada uno se puede justificar con matemáticas y evidencia reproducible, no con una diapositiva.
- **Lo que un CEO/CTO puede verificar:** el teorema, el código, las 11 pruebas, las 400 instancias contra fuerza bruta, las 40.000 simulaciones Monte Carlo y el JSON de evidencia. No hace falta creer una promesa: se ejecuta.

No se afirma que Motorola, Airbus, AirDefense o la UE hayan validado, adoptado o respaldado esto. No hay acuerdo, piloto ni certificación. La sección 9 lo deja claro.

---

## 9. Límites y lo que falta

- **Parámetros q_i y L_i:** son de escenario. En producción hay que estimarlos con telemetría real; un q_i mal calibrado invalida la política.
- **Modelos:** independiente y correlacionado son dos extremos; la realidad puede tener correlación parcial. Falta un modelo con matriz de dependencia y calibración con apagones reales.
- **Adversario:** no se modela jamming dirigido, suplantación, colusión de portadores ni ataques de denegación. El código y la criptografía cubren confidencialidad/integridad, no disponibilidad bajo adversario activo.
- **Campo:** no hay prueba con radios reales ni trazas WAN. El Monte Carlo usa el código real, pero no la red real.
- **DP:** exacto para presupuestos pequeños; si la frontera FSD explota, lanza `EXACT_LIMIT_EXCEEDED`. Una producción debe declarar la heurística de respaldo y su brecha, no ocultarla.
- **Código:** Reed-Solomon GF(256) limita n ≤ 255; para mensajes grandes hay que trocear o usar un código fountain (Raptor/RaptorQ) con otro análisis.
- **Certificación:** no hay ENS, Common Criteria, FIPS, IEC 62443 ni revisión independiente. Cualquier uso operativo exige piloto, consentimiento, auditoría y homologación.

---

## 10. TRL y siguientes pasos

**TRL 3–4:** prueba de concepto algorítmica con teorema, código y simulación reproducible; no hay prototipo de campo.

Siguientes pasos, en orden:

1. **Hardware-in-the-loop** con tres portadores reales (LTE, BLE y un enlace satelital/NTN autorizado) y trazas de latencia/pérdida medidas.
2. **Calibrar** q_i y la correlación de apagones con esas trazas; comparar el modelo con la realidad y publicar la brecha.
3. **Integrar** el asignador en la app: mostrar "para 99 % en 2 s, manda 9 fragmentos: 9 LTE" con la evidencia y el modelo a la vista.
4. **Red team independiente** sobre el modelo, el código y la evidencia; sin eso, no hay afirmación pública fuerte.
5. **Piloto SE⇄NL** con el kit `docs/field/SE_NL_REAL_TEST_KIT.md`, incluyendo el caso de acuse perdido y el control negativo sin camino.

---

## 11. Referencias

- G. L. Nemhauser, L. A. Wolsey, M. L. Fisher, *An analysis of approximations for maximizing submodular set functions—I*, Mathematical Programming 14 (1978). Se cita precisamente porque **no** aplica: la función de este problema no es submodular.
- A. Krause, D. Golovin, *Submodular Function Maximization*, en *Tractability: Practical Approaches to Hard Problems*, Cambridge University Press, 2014.
- F. J. MacWilliams, N. J. A. Sloane, *The Theory of Error-Correcting Codes*, North-Holland, 1977 (Reed-Solomon y MDS).
- RFC 6330 (RaptorQ) y RFC 5053 (Raptor): alternativas fountain para n > 255; no implementadas en este trabajo.
- 3GPP MCPTT y redes de misión crítica: contexto de aplicación; no se cita como validación de este algoritmo.

---

## 12. Reproducibilidad

```bash
node --test packages/senda/tests/deadline-redundancy.test.mjs
node scripts/research-deadline-redundancy.mjs
cat evidence/research/latest.json
```

La evidencia incluye `source.commit`, `worktreeDirty`, semillas, instancias, resultados y límites. Si el árbol tiene cambios sin commit, el JSON lo declara. No se presenta como medición de campo.
