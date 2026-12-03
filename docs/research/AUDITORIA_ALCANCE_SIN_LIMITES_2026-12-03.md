# Auditoría de alcance: lo que estaba limitado, lo que ya existía y siete desarrollos nuevos

**Fecha:** 03-12-2026 · **Encargo del fundador:** volver a auditar SENDA y corregir todo lo que tenga un alcance menor del posible. Enfoque: matemáticas, física, redes, ciberseguridad y propagación del mensaje. Los límites de política los decide el órgano regulador, no el código.

**Regla aplicada:**
- Se quita todo límite que no sea físico ni legal con fuente.
- Se mantienen los hechos (con fuente) y los límites que fijó el fundador: sin cámara o micrófono encubiertos y sin control sin consentimiento.
- Ninguna cifra de este documento es una medida de campo. Las que aparecen las calcula el código del repo en simulaciones declaradas.

## 1. Lo que ya existía (no se duplica)

| Idea revisada | Dónde está | Decisión |
|---|---|---|
| Reparto óptimo de fragmentos con fallos correlacionados | `delivery-assurance.mjs › exactOptimalAllocation` | Se reutiliza |
| Spray-and-wait, epidemia y enrutamiento oportunista | `bundle.mjs`, `opportunistic-routing.mjs` | Se reutiliza |
| Flujo máximo en grafo temporal con corte mínimo | `temporal-flow.mjs › temporalMaxFlow` | Se reutiliza. Durante el ciclo lo sobrescribí por error; **se restauró antes del commit** (`git checkout`) |
| Ajuste del modelo log-distancia y localización conjunta posición + modelo | `rf-hud.mjs › fitPathLoss, locateJoint` | Se reutiliza (`f95p2`) |
| Firma Nostr secp256k1 | `noble-secp256k1.mjs`, `nostr-mailbox.mjs › verifyEvent` | Ayer se dijo por error que faltaba; corregido en el documento de camino ajeno |
| Marzullo (acuerdo de relojes) | `witness-clock.mjs` | Complementado por el STP (§2.6) |

## 2. Siete desarrollos nuevos (núcleo `packages/senda/src`, 41 pruebas)

1. **`shard-commit.mjs`: fragmentos comprometidos con un árbol de Merkle firmado.**
   - Cierra el envenenamiento del reensamblador sin autenticar que usa `bearers.mjs`, y lo hace sin clave compartida: sirve para difusión pública y para radioaficionado.
   - Coste: manifiesto de 102 B y ruta de ⌈log2 n⌉·16 B por fragmento.
   - Oráculo: raíz recursiva con `node:crypto` para n = 1..40.
   - Ataques probados: fragmento falso, manifiesto ajeno, suplantación del identificador de clave e inundación con memoria acotada.
2. **`lt-fountain.mjs`: código fuente sin tasa (LT, soliton robusta, decodificación ML sobre GF(2)).**
   - Quita el tope n ≤ 255 de Reed-Solomon y la obligación de fijar n antes de enviar: hay 2^32 símbolos por mensaje y K de hasta 65 535.
   - Simulación declarada (K = 100, pérdida del 50 %): mediana de 1,05·K símbolos y máximo de 1,46·K.
3. **`rlnc.mjs`: codificación de red lineal aleatoria en los relevos, con MAC homomórfico multi-etiqueta.**
   - Los relevos mezclan sin clave. El destino descarta la contaminación con probabilidad de falsificación de 256^−L, medida con L = 1 sobre 20 000 vectores.
   - Prueba de la mariposa (Ahlswede et al. 2000).
4. **`secret-split.mjs`: SSMS de Krawczyk.**
   - Para un primer contacto sin clave: ningún grupo de menos de k canales (operador de SMS, proveedor de correo…) sabe nada del mensaje.
   - Secreto perfecto de la parte de clave comprobado exhaustivamente para k = 2.
   - Reconstrucción robusta ante partes falsas.
5. **`rf-fisher.mjs`: cota de Cramér-Rao con parámetros de molestia y máxima verosimilitud con elipse del 95 %.**
   - Corrige un error científico: la cota de `drive-field-lab.mjs` suponía conocidos P0 y n.
   - Monte Carlo declarado (300 ensayos): cobertura del 94,0 %, RMSE de 0,97 m, cota optimista de 0,69 m y cota honesta de 0,76 m.
6. **`arrival-bounds.mjs`: cotas de tiempo con relojes que no se fían entre sí.**
   - Problema temporal simple (Dechter, Meiri y Pearl 1991) resuelto con Floyd-Warshall.
   - Exacto frente a fuerza bruta en 60 casos.
   - Si los sellos son incompatibles, señala el reloj que miente.
7. **`deadline-curve.mjs`: probabilidad de entrega antes de un plazo con latencias demostradas.**
   - Cota inferior de Clopper-Pearson; el oráculo comprueba que P(X ≥ x | p = cota) = α.
   - Confianza simultánea por Bonferroni.
   - Reparto óptimo exacto, contrastado con una búsqueda independiente por fuerza bruta.

## 3. Correcciones de veracidad (CLAUDE.md §1)

- **`drive-field-lab.mjs`:**
  - Se quitan `n ?? 2.8`, los suelos de σ de 1,5 y 2,5 dB y el recorte de n a [1,2; 6], todos sin fuente.
  - La cota de Cramér-Rao solo se calcula con n y σ medidos, y ahora es la honesta (modelo desconocido). Se publica también la optimista para comparar.
  - Su prueba esperaba un valor que salía del suelo inventado y se ha corregido.
- **`rubble.mjs`:** `rssiToDistanceM` y `locateBeacon` ya no tienen valores por defecto (−59 dBm y n = 3,2 no tenían fuente). Todos los llamantes de producción ya pasaban el modelo; solo cambió una prueba.

## 4. Pendiente detectado (no hecho en este ciclo)

- **`building-twin.mjs › locateAccessPoints`:** valor por defecto `{txPower1m: −38, n: 3.0}` sin fuente, que usa la app real (`/senda/coord`).
  - Corregirlo bien exige estimar el modelo con las lecturas (`locateJoint` o `locateMle`) y repetir el E2E de esa pantalla.
- `bearers.mjs` debe usar `shard-commit` por defecto en mensajes públicos y `foreign-path` entre pareja.
- **Seguridad de `rlnc`:** solo verifica el destino. El filtrado en ruta necesita firmas homomórficas, con otro coste.
- **`lt-fountain`:** un símbolo falso hace fallar la comprobación final y bloquea el grupo. En canales hostiles cada símbolo se sella (con `foreign-path`).
- ARC (RFC 8617), medidas de campo de todos los canales y pieza web.

## 5. Para el órgano regulador

Ninguno de los siete desarrollos introduce una decisión de política nueva. Las de los ciclos anteriores siguen en sus documentos:
- `CAMINO_AJENO_VERIFICADO_2026-12-03.md` §6;
- `device-assist.mjs › COMMITTEE_REVIEW`.

— Asistente de Orquestación Senior (sesión de Claude Code), 03-12-2026
