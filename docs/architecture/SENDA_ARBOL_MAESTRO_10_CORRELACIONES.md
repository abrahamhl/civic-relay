# SENDA · Peritaje frente a Auditoría Externa (Manus) y Árbol Maestro de 10 Correlaciones (`C01`–`C10`)

- **Fecha UTC:** 2026-12-03
- **Base `master` verificada:** `2a8f0596d22d745f02a96747e3369db0e3730fae`
- **Auditoría contrastada:** *Auditoría independiente de civic-relay* (Manus AI, ejecutada sobre el commit histórico `7c7f8a9`)
- **Estado de validación física:** `BLOCKED: PHYSICAL_HARDWARE_ABSENT` (`0/2` dispositivos físicos en ensayo externo; ningún resultado en memoria se declara como medida de campo)

---

## 1. Contraste riguroso de la auditoría de Manus (`7c7f8a9` frente a `master` `2a8f059` + PR #154 + PR #155)

La auditoría de Manus evaluó la instantánea histórica `7c7f8a9`. Antes de escribir código nuevo se verificó línea por línea qué defectos habían sido cerrados ya entre los PRs #141–#149, cuáles seguían abiertos en `master` (`2a8f059`) y qué vacío estructural de fondo señalaba con razón el auditor.

### 1.1 Matriz de hallazgos técnicos de Manus

| ID Manus | Hallazgo en `7c7f8a9` | Estado en `master` (`2a8f059`) | Acción ejecutada y evidencia verificable |
|---|---|---|---|
| **P1-1** | `packages/api` aceptaba mutaciones sin autenticación si `API_SECRET_TOKEN` no estaba definido | Cerrado previamente | `packages/api/src/server.ts` exige token o modo explícito de desarrollo local; cubierto por `packages/api/tests/` (`8/8` PASS) |
| **P1-2** | `packages/core/src/dispatcher.ts` trataba «aceptado por cola» como entregado | Cerrado previamente | `dispatcher.ts` separa `accepted` de `ackVerified` con política acotada |
| **P1-3** | `SecureLinkPanel.tsx` mostraba enlace seguro sin distinguir simulación | Cerrado previamente | Etiquetado explícito `simulated: true` en UI |
| **P1-4** | `validate-field-evidence.mjs` validaba estructura JSON sin comprobar hashes de artefactos | Cerrado previamente | Verificación SHA-256 de ficheros y bloqueo en `investor-next/tests/field-evidence-validator.test.mjs` |
| **P2-1** | **`MeshtasticWebBluetoothTransport` devolvía `isAvailable() === true`, fiabilidad `0.85` sin fuente y `send() -> { accepted: true }` desconectado** | **ABIERTO en `2a8f059` (defecto real confirmado)** | **Corregido en PR #154 (`2cfb779`):** separación estricta `isSupported()` frente a `isAvailable()` (requiere GATT conectado), eliminación del `0.85` inventado (`reliability: null`) y fallo cerrado `NOT_CONNECTED_TO_MESHTASTIC_GATT` |
| **P2-2** | **`packages/senda-pci/src/ledger.mjs` verificaba enlaces internos pero no truncamiento de cola si un atacante recortaba los últimos bloques** | **ABIERTO en `2a8f059` (defecto real confirmado)** | **Corregido en PR #154 (`2cfb779`):** `verifyLedger(records, { expectedHeadHash, minRecords })` detecta `HEAD_HASH_MISMATCH` y `LEDGER_TRUNCATED` |
| **P2-3** | Desempate no determinista en `sync-protocol.mjs` | Cerrado previamente | Desempate determinista por hash canónico |
| **P2-4** | `router.mjs` calculaba probabilidad asumiendo independencia ingenua | Cerrado previamente + ampliado en PR #152 | Inclusión-exclusión exacta en `router.mjs` y modelo factorizado de fallos correlacionados (`sharedTower`, `gridSector`, `backhaul`, `jammingZone`) en `adaptive-router.mjs` |
| **P2-5** | `route-planner.mjs` ignoraba sentidos únicos (`oneway`) | Cerrado previamente | Respeto estricto de `oneway` y `oneway=-1` |
| **P2-6** | `rail-advanced-safety.mjs` permitía clave por defecto | Cerrado previamente | Clave explícita obligatoria |
| **P2-7** | `vehicle-link.mjs` podía dividir por determinante casi nulo | Cerrado previamente | Guarda numérica frente a geometría singular |
| **Fondo** | **«Colección de módulos y demos aisladas sin ventaja sistémica acoplada ni veredicto físico vinculante»** | **Crítica estructural válida** | **Resuelto arquitectónicamente en PR #155:** motor `packages/senda/src/master-tree.mjs` + consola interactiva `/senda/arbol` con 10 correlaciones matemáticas transversales (`C01`–`C10`), puertas anti-alucinación y techo de veredicto físico inmutable |

---

## 2. Regla contra falsa novedad y cosmética algorítmica

Tal como exigen `CLAUDE.md` y el mandato de ingeniería:

1. **Prohibido rebautizar algoritmos clásicos como invenciones propias.** Cada correlación declara en su campo `priorArt` los ladrillos matemáticos clásicos que utiliza (Weibull, modelo de fallo común $\beta$-factor, Neyman-Pearson, Chapman 1951, HyperLogLog de Flajolet 2007, ecuación LWR de Lighthill-Whitham-Richards 1955/1956, Marzullo 1990, ATMS de De Kleer 1986, ITU-R P.838-3 e ITU-R P.526).
2. **Dónde reside la aportación real de ingeniería de sistemas de SENDA:** ningún sistema clásico acopla en un mismo bucle determinista y verificable en el borde (*edge*) la cinemática de frentes geofísicos, la supervivencia de baterías de estaciones base, la detección física de estaciones falsas, la tomografía de acuses sobre grafos viarios inundados, la deconvolución entre apagón y personas desaparecidas, el transporte físico en calzada contraria, el tiempo de testigos sin GPS/NTP, el colapso de linaje contra ráfagas virales, el suelo energético de supervivencia y el techo criptográfico-físico de evidencia.
3. **Cada correlación incorpora una puerta explícita contra falsos positivos o alucinaciones (`gate`, `falsePositivePrevented`)** probada con controles negativos deterministas en `packages/senda/tests/master-tree.test.mjs`.

---

## 3. Las 10 Correlaciones Transversales del Árbol Maestro (`packages/senda/src/master-tree.mjs`)

El Árbol Maestro conecta seis ramas troncales:
- **B1** · Amenaza física y terreno (`blackout.mjs`, `flood-isolation.mjs`, `telecom-mathematical-physics.mjs`)
- **B2** · Transporte adaptativo y supervivencia (`adaptive-router.mjs`, `deadline-redundancy.mjs`, `survival-relay.mjs`, `assurance-loop.mjs`)
- **B3** · Custodia criptográfica y tiempo sin red (`witness-clock.mjs`, `rendezvous.mjs`, `senda-pci/ledger.mjs`)
- **B4** · Inteligencia epistémica y espectro (`rogue-cell-detector.mjs`, `outage-tomography.mjs`, `evidence-graph.mjs`, `analytic-dictamen.mjs`)
- **B5** · Coordinación vital y movilidad (`welfare-census.mjs`, `capture-recapture.mjs`, `traffic-shockwave.mjs`, `roadsafe-drive-physics.mjs`)
- **B6** · Veredicto físico y gobernanza (`cla.mjs`, `route-class.mjs`, validación SHA-256)

### `C01` · Cinemática del frente físico $\to$ Supervivencia Weibull de antenas $\to$ Pre-emigración de fragmentos (`B1` $\to$ `B2`)
- **Base clásica (`priorArt`):** Cinemática lagrangiana de frentes + supervivencia Weibull de baterías de reserva + asignación entera de fragmentos con fecha límite (`deadline-redundancy.mjs`).
- **Acoplamiento:** En lugar de enrutar según el ping actual $p_{\text{now}}$, calcula la probabilidad condicional de supervivencia de la estación base durante la ventana $[t_0, t_0 + \Delta T]$ combinando el tiempo de impacto del frente $t_{\text{impact}}$ y la razón condicional de Weibull $S(t_0+\Delta T)/S(t_0)$.
- **Puerta anti-falso-positivo:** Si el frente es estacionario ($v \le 0$) o no intercepta el sector dentro de $\Delta T$, devuelve `STATIONARY_NO_FALSE_PREEMPTION` y no malgasta espectro satelital ni batería LoRa.

### `C02` · Detector físico de estación base falsa (IMSI-catcher) $\leftrightarrow$ Cuarentena celular y sellado (`B4` $\to$ `B2`)
- **Base clásica (`priorArt`):** Razón de verosimilitud logarítmica (Neyman-Pearson) entre mezcla bimodal de 2 transmisores frente a 1 transmisor gaussiano (`rogue-cell-detector.mjs`) + invariante geométrico de alcance físico.
- **Acoplamiento:** Aísla automáticamente todo el dominio de fallo celular compartido y bloquea portadores con fuga de identidad (SMS/2G) cuando detecta clonación activa.
- **Puerta anti-falso-positivo:** Un pico aislado de señal o *shadowing* urbano (sin rebaja de cifrado a 2G ni imposibilidad geométrica simultánea) dispara `MULTIPATH_SUPPRESSED_NO_FALSE_QUARANTINE`, evitando desconectar la red 4G legítima durante una emergencia.

### `C03` · Tomografía pasiva de acuses $\times$ Grafo de aislamiento viario por agua (`B4` $\to$ `B5`)
- **Base clásica (`priorArt`):** Tomografía booleana/bayesiana de red a partir de sondas extremo a extremo (`outage-tomography.mjs`) + alcanzabilidad en grafos viarios cortados por lámina de agua.
- **Acoplamiento:** Prioriza recursos sobre bolsas con **doble aislamiento** ($P(\text{caída red} \mid \text{ACKs}) \ge 0{,}65 \land \text{rutas secas} = 0$) ponderadas por población expuesta.
- **Puerta anti-alucinación:** Si una celda geográfica no tiene rutas observadas ($n_{\text{obs}} = 0$), se marca `TOMOGRAPHY_ABSTAIN_SILENT_ZONE` y jamás se clasifica como apagón confirmado (evita confundir ausencia de tráfico con caída de infraestructura).

### `C04` · Censo HyperLogLog + Captura-Recaptura de Chapman + Deconvolución de apagón (`B2` $\to$ `B5`)
- **Base clásica (`priorArt`):** Bocetos HyperLogLog sin duplicados (`welfare-census.mjs`) + estimador insesgado de muestras pequeñas de Chapman (1951) (`capture-recapture.mjs`).
- **Acoplamiento:** Corrige el conteo de mensajes «Estoy bien» por la fracción de alcanzabilidad de red $r_z \in [0,1]$ del sector antes de estimar población pendiente de localizar.
- **Puerta anti-alucinación:** Cuando $r_z < 0{,}20$ (apagón severo), un panel ingenuo declararía cientos de «desaparecidos» que simplemente están sin cobertura. `C04` devuelve `correctedUnaccounted: null` y activa `ABSTAIN_LOW_OBSERVABILITY`.

### `C05` · Onda de choque LWR (Rankine-Hugoniot) $\times$ Frenada física $\times$ Portador silencioso en calzada contraria (`B1` $\to$ `B5`)
- **Base clásica (`priorArt`):** Ecuación de conservación del tráfico de Lighthill-Whitham-Richards (velocidad de cola $w = (q_2 - q_1)/(k_2 - k_1)$) + cinemática de frenada con pendiente y fricción húmeda.
- **Acoplamiento:** Desplaza dinámicamente el punto de impacto hacia aguas arriba según el retroceso real de la cola de retención y acopla los vehículos de la calzada opuesta como mulas físicas de datos a velocidad relativa $v_{\text{opp}} + |w|$.
- **Puerta anti-falso-positivo:** Si el rumbo relativo cumple $|\Delta\psi| \in (90^\circ, 270^\circ)$, clasifica al vehículo como `CARRIER_SILENT` (cero falsas alarmas de frenada de emergencia en el sentido contrario).

### `C06` · Tiempo por intersección de testigos (Marzullo) $\times$ Ventana de revocación y guarda de citas (`B3` $\to$ `B2`)
- **Base clásica (`priorArt`):** Algoritmo de intersección de intervalos de Marzullo (1990) tolerante a $f$ relojes defectuosos o maliciosos (`witness-clock.mjs`).
- **Acoplamiento:** Acota la hora cierta $[t_{\text{lo}}, t_{\text{hi}}]$ sin GPS ni NTP, rechaza revocaciones o alertas fechadas fuera del cono causal y estrecha proporcionalmente la guarda de escucha de las citas radio (*rendezvous*), reduciendo más de un 90 % el tiempo de radio encendida en vacío.
- **Puerta anti-falso-positivo:** Rechaza paquetes con deriva futura maliciosa (`FUTURE_TIMESTAMP_QUARANTINED`) y aísla testigos mentirosos fuera del consenso mayoritario.

### `C07` · Grafo de linaje ATMS $\times$ Detector de ráfagas coordinadas $\times$ Puerta institucional 112 (`B4` $\to$ `B6`)
- **Base clásica (`priorArt`):** Assumption-based Truth Maintenance System (De Kleer, 1986) sobre DAG de derivación (`evidence-graph.mjs`) + agrupamiento espacio-temporal de ráfagas + dictamen Admiralty (`analytic-dictamen.mjs`).
- **Acoplamiento:** Colapsa tanto las cadenas de copia mediática como los clústeres de cuentas sincronizadas a sus raíces primarias reales $k_{\text{eff}}$ antes de evaluar la confianza analítica.
- **Puerta anti-alucinación:** Aunque 50 cuentas virales repitan el mismo rumor, si $k_{\text{eff}} < 2$ o no existe ancla institucional verificada (`institutionalAnchorAttested === false`) o hay contradicción abierta (`CONTESTED`), `publicWarningAuthorized` permanece estrictamente en `false`.

### `C08` · Suelo energético de supervivencia $\times$ Auditor bayesiano de promesas $\times$ Contracción de modalidad (`B2` $\to$ `B3`)
- **Base clásica (`priorArt`):** Presupuesto de reserva energética vital (`survival-relay.mjs`) + límite inferior de credibilidad Beta-Binomial (`delivery-assurance.mjs`) + codificación de borrado con coste por fragmento.
- **Acoplamiento:** Resuelve la tensión entre fiabilidad y batería: cuando el auditor exige más fragmentos para sostener la cota inferior del 90 % de probabilidad de entrega y eso violaría la reserva vital de 3 SOS propios, contrae automáticamente la carga útil (`PHOTO_EVIDENCE` $\to$ `COMPACT_BUNDLE` $\to$ `MICRO_SOS_16B`) en lugar de mentir sobre la probabilidad o agotar el terminal.
- **Puerta anti-falso-positivo:** Si ni siquiera el micro-SOS cabe sin violar la reserva vital, bloquea el reenvío oportunista de terceros (`SURVIVAL_RESERVE_PROTECTED_RELAY_PAUSED`).

### `C09` · Difracción de filo de cuchillo ITU-R P.526 $\times$ Atenuación por lluvia ITU-R P.838-3 $\to$ Inversión física de portador (`B1` $\to$ `B2`)
- **Base clásica (`priorArt`):** Atenuación específica por hidrometeoros ITU-R P.838-3 ($k R^\alpha$) + difracción de Fresnel-Kirchhoff ITU-R P.526 (`telecom-mathematical-physics.mjs`).
- **Acoplamiento:** Sustituye las preferencias estáticas («satélite > LoRa») por el margen físico instantáneo: bajo precipitación torrencial de DANA ($>80\text{ mm/h}$) y cielo parcialmente encajonado, la banda Ku satelital cae por debajo del umbral mientras LoRa 868 MHz (insensible a la lluvia, $\sim 0{,}0006\text{ dB/km}$) conserva enlace.
- **Puerta anti-alucinación:** Etiqueta explícitamente la salida como `PRIOR_PROPAGATION_MODEL_NOT_MEASURED_RSSI` siempre que `liveRssiMeasured === false`.

### `C10` · Puerta Maestra de Veredicto Físico: Escalera CLA $\times$ Sonda viva $\times$ SHA-256 $\times$ Cabeza PCI fijada (`B3` $\to$ `B6`)
- **Base clásica (`priorArt`):** Escalera monótona de niveles de verificación de entrega (`cla.mjs`), clasificación de rutas (`route-class.mjs`) y cadena hash autenticada con cabeza fijada (`@senda/pci`).
- **Acoplamiento y bloqueo:** Exige conjunción booleana estricta de:
  1. `CLA_L8_REMOTE_CONFIRMED` (acuse criptográfico del par remoto, no simple encolado local).
  2. Ruta verificada por `LIVE_PROBE` reciente.
  3. Coincidencia exacta `artifactShaMatched` con el binario/artefacto auditado.
  4. `ledgerHeadPinned` contra truncamiento de cola.
  5. `physicalDevicesCount >= 2` e informe firmado.
- **Veredicto actual en este repositorio:** `SOFTWARE_VERIFIED_HARDWARE_PENDING` (`operationalReady: false`). Ni la consola web ni ningún script pueden mostrar «operativo en campo» mientras falten los ensayos físicos del plan `docs/field/SENDA_PHYSICAL_VALIDATION_PLAN.md`.

---

## 4. Verificación reproducible

```bash
node --test packages/senda/tests/master-tree.test.mjs
NODE_PATH=/tmp/pw/node_modules node investor-next/scripts/senda-arbol-e2e.mjs
node scripts/claims-lint.mjs
```
