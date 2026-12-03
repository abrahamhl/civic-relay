# SENDA · Ingeniería Purple Team de Producto y Propagación Adversaria (`PT01`–`PT05`)

- **Fecha UTC:** 2026-12-03
- **Módulo ejecutable:** `packages/senda/src/purple-team-propagation.mjs` (copia web sincronizada en `/senda/core/purple-team-propagation.mjs`)
- **Consola interactiva:** `/senda/purple` (`investor-next/public/senda/purple.html` + `purple.mjs`)
- **Base epistémica:** `SIMULATION` (gemelo digital determinista cerrado Red ↔ Blue en memoria; **cero emisiones RF ofensivas**, **cero intrusión sobre terceros** y cámara anecoica / banco multi-nodo físico pendiente: `BLOCKED: RF_ANECHOIC_AND_MULTI_NODE_HARDWARE_PENDING`)

---

## 1. Por qué las herramientas Purple Team convencionales son ciegas ante SENDA

Las plataformas Purple Team empresariales (MITRE Caldera, Atomic Red Team, Vectr) modelan intrusiones TI sobre sistemas operativos y redes IP corporativas. Son incapaces de auditar:
1. **Fugas de información mutua inter-época** en buzones criptográficos rotatorios sobre relés oportunistas.
2. **Ataques *wormhole* físicamente acausales** cuyos paquetes llevan firmas Ed25519 100 % legítimas.
3. **Ataques *Energy Vampire* algebraicos** contra decodificadores Reed-Solomon $GF(2^8)$ que vacían la batería de emergencia de un teléfono ciudadano.
4. **Eclipses topológicos de lápidas (*Tombstone-Drop*)** en difusión epidémica de alertas sin cobertura.
5. **Explotación determinista de enrutadores adaptativos** por interferidores o censores selectivos conscientes de los dominios de fallo correlacionados.

Sin rebautizar ningún teorema clásico como invención propia (`priorArt` explícito en cada motor), SENDA introduce **cinco síntesis matemáticas transversales Red ↔ Blue** que exponen vulnerabilidades reales sobre nuestros propios módulos y las neutralizan con garantía formal de cero falsas alarmas bajo condiciones benignas.

---

## 2. Los Cinco Descubrimientos y Motores Purple Team (`PT01`–`PT05`)

### `PT01` · `pt01_auditEpochLinkability` — De-anonimización Bipartita Inter-Época (`rotating-mailbox.mjs`) ↔ Escudo de Rejilla y Chaff Acotado por Desigualdad de Fano
- **Eje:** Producto interno y metadatos hacia el relé.
- **Hallazgo Red descubierto sobre `rotating-mailbox.mjs`:** Aunque `HMAC-SHA-256(k, "mbx" || e)[0..8]` sea indistinguible de ruido uniforme *dentro* de una época aislada, un relé pasivo que observa los tiempos entre llegadas $(\Delta t)$ y tamaños de ráfaga $(c)$ al cruzar la frontera $e \to e+1$ construye la matriz de log-verosimilitud $W_{ij}$ y resuelve el **emparejamiento bipartito de peso máximo** ($O(K \cdot 2^K)$ por programación dinámica sobre máscaras de bits, contabilizando empates exactos para no sesgar por orden de índice), re-identificando hasta el `100 %` de las familias cuando el conjunto activo $K$ es pequeño y asimétrico.
- **Literatura clásica reconocida (`priorArt`):** *Mix-batches* de Chaum (1981), *Disclosure Attack* de Kesdogan *et al.* (1998), asignación bipartita exacta y **Desigualdad de Fano**:
  $$H(U \mid V) \ge H_b(P_e) + P_e \log_2(K - 1)$$
- **Defensa Blue:** Cuantiza las salidas en frontera de época e inyecta únicamente el relleno (*chaff*) mínimo que fuerza la cota de Fano hasta colapsar el acierto del adversario al azar puro $1/K$, respetando el tope energético declarado en julios.
- **Puerta anti-falso-positivo:** Si la multitud natural ya presenta entropía condicional suficiente ($H(U \mid V) \ge H_{\text{Fano}}$), emite `ZERO_CHAFF_HIGH_CROWD_ENTROPY` (`0` fragmentos señuelo gastados).

### `PT02` · `pt02_auditWormholeCausalCone` — Túneles Wormhole con Firma Ed25519 Válida (`witness-clock.mjs` + `envelope.mjs`) ↔ Cono de Luz RF + $e$-Proceso de Ville
- **Eje:** Propagación multi-salto y tomografía espacial.
- **Hallazgo Red descubierto sobre la propagación:** Dos nodos coludidos unidos por Internet o fibra capturan un paquete BLE auténtico y lo reinyectan a decenas de kilómetros en segundos (*wormhole*), deformando la tomografía de apagón sin alterar un solo bit de la firma Ed25519.
- **Literatura clásica reconocida (`priorArt`):** *Packet Leashes* de Hu, Perrig & Johnson (IEEE INFOCOM 2003), intersección de intervalos de Marzullo (1984) y **$e$-procesos secuenciales válidos en cualquier parada de Ville (1939)**:
  $$d_{\text{geo}}(x_1, x_2) \le d_{\max,\text{PHY}}(b) + v_{\max}\cdot (t_{\text{hi,rx}} - t_{\text{lo,tx}}), \qquad \mathbb{P}_{H_0}\!\left(\sup_{t \ge 1} \prod_{s=1}^t e_s \ge \frac{1}{\alpha}\right) \le \alpha$$
- **Defensa Blue:** Contrasta cada salto contra el alcance físico máximo del portador y el intervalo de testigos de Marzullo, aislando exclusivamente al relé infractor cuando $E_t \ge 1/\alpha$ sin revocar al ciudadano emisor legítimo.
- **Puerta anti-falso-positivo:** Una mula vehicular honesta (p. ej. coche recorriendo `18 km` en `15 min`) permanece estrictamente dentro del cono causal ($e_s < 1 \implies E_t < 1$), garantizando `HONEST_STORE_FORWARD_WITHIN_CAUSAL_CONE`.

### `PT03` · `pt03_auditVampireShardSyndrome` — Vampiro Energético y Envenenamiento Combinatorio (`erasure.mjs` + `survival-relay.mjs`) ↔ Cribado por Síndrome Cauchy $GF(2^8)$ y Cubo de Julios
- **Eje:** Producto interno (decodificador Reed-Solomon y batería vital) + recepción oportunista abierta.
- **Hallazgo Red descubierto sobre `erasure.mjs`:** `decodeShards` ejecuta `.slice(0, k)`. Si un atacante o interferencia corrompe **un único fragmento** dentro de los primeros $k$ índices (p. ej. `#1`), la reconstrucción falla aunque hayan llegado fragmentos de paridad íntegros (`#4, #5, #7`). A la inversa, buscar a fuerza bruta entre los $\binom{m}{k}$ subconjuntos permite un ataque **Vampiro Energético** que dispara el factor de amplificación $\Gamma_E = E_{\text{víctima}} / E_{\text{atacante}}$ y agota la batería del teléfono.
- **Literatura clásica reconocida (`priorArt`):** Ataques *Vampire* en redes ad-hoc de Vasserman & Hopper (IEEE TDSC 2013), códigos MDS sistemáticos de Cauchy sobre $GF(2^8)$ y suelo energético `survival-relay.mjs`.
- **Defensa Blue:** Proyecta una huella ligera de `16 bytes` sobre el subespacio de Cauchy en $GF(2^8)$: cualquier base limpia de $k$ fragmentos predice exactamente las huellas de los demás fragmentos honestos (consenso $\ge k+1$), identificando y **extirpando quirúrgicamente el fragmento corrupto antes de reconstruir el cuerpo completo**, todo bajo un cubo estricto de julios por par RF que mantiene intacta la reserva vital de 3 SOS (`remainingJ >= reserveJ`).
- **Puerta anti-falso-positivo:** En canales con pérdida pura por lluvia o desvanecimiento (`0` contradicciones de síndrome), emite `LOSSY_ERASURE_NOT_PENALIZED_AS_VAMPIRE`.

### `PT04` · `pt04_auditTombstoneEclipse` — Eclipse Bizantino de Lápidas (`offline-alert-sim.mjs`) ↔ Conectividad Algebraica de Fiedler $\lambda_2(L)$, Siembra Ortogonal y *Lease-TTL*
- **Eje:** Propagación epidémica de alertas y retiradas sin red.
- **Hallazgo Red descubierto sobre `offline-alert-sim.mjs`:** En `offline-alert-sim.mjs`, la política `PRIORITY_TOMBSTONE` garantiza convergencia cuando los nodos son honestos. Sin embargo, si un nodo puente malicioso situado en un cuello de botella topológico reenvía las alertas `A` pero **descarta silenciosamente las lápidas de retirada `R`**, la alerta cancelada permanece activa como «alerta zombi» en todo el subgrafo eclipsado.
- **Literatura clásica reconocida (`priorArt`):** Conectividad algebraica y vector de Fiedler $\lambda_2(L)$ del Laplaciano del grafo (Fiedler 1973) + umbrales epidémicos espectrales (Wang *et al.*, 2003).
- **Defensa Blue:** Calcula determinísticamente $\lambda_2(L)$ y el autovector $v_2$ (mediante iteración deflacionada sin dependencias), detecta cuellos de botella ($\lambda_2 < 0{,}65$), siembra la retirada a través de un salto ortogonal en el hemisferio de signo opuesto ($v_2(i)\cdot v_2(s) < 0$) e impone caducidad corta renovable (*lease-TTL*) a toda alerta no refrescada.
- **Puerta anti-falso-positivo:** Valles desconectados naturalmente ($\lambda_2 = 0$ sin atacantes) expiran de forma segura por *lease* con `NATURAL_PARTITION_SAFE_LEASE_EXPIRY_NO_BYZANTINE_ACCUSATION`.

### `PT05` · `pt05_solveAdversarialBearerGame` — Explotación del Router Determinista (`adaptive-router.mjs`) ↔ Equilibrio Suma-Cero Minimax con Pesos Multiplicativos Optimistas (OMWU)
- **Eje:** Propagación multicanal bajo interferencia o censura selectiva.
- **Hallazgo Red descubierto sobre `adaptive-router.mjs`:** Cualquier selector determinista $\arg\max_i U(i)$ es predecible: un adversario selectivo que observe las mismas condiciones meteorológicas/topológicas bloquea el dominio ganador y hunde la tasa de entrega al peor caso (`< 15 %`).
- **Literatura clásica reconocida (`priorArt`):** Teorema Minimax de von Neumann (1928), algoritmo Hedge de Freund & Schapire (1997) y **Optimistic Multiplicative Weights Update (OMWU)** de Rakhlin & Sridharan (2013) con convergencia rápida $O(\ln N / T)$:
  $$\underline{v} = \min_j (\bar{p}^\top M)_j \le V^* \le \max_i (M \bar{q})_i = \bar{v}, \qquad \text{gap} = \bar{v} - \underline{v} < 0{,}025$$
- **Defensa Blue:** Resuelve en tiempo real la distribución mixta óptima sobre dominios de fallo disjuntos verificados (`verifiedEvidence === true`) y certifica numéricamente la brecha de dualidad. Solo diversifica encaminamiento defensivo sobre canales lícitos autorizados.
- **Puerta anti-falso-positivo:** Sin ráfagas correlacionadas adversarias, conserva el portador determinista de mínima energía (`BENIGN_FADING_NO_PARANOID_RANDOMIZATION_TAX`).

---

## 3. Verificación Reproducible y Límites Físicos

```bash
pnpm --filter @senda/core type-check
./node_modules/.bin/c8 --include=packages/senda/src/purple-team-propagation.mjs --reporter=text node --test packages/senda/tests/purple-team-propagation.test.mjs
node --test packages/senda/tests-adversarial/purple-team-adversarial.test.mjs
NODE_PATH=/tmp/pw/node_modules node investor-next/scripts/senda-purple-e2e.mjs
```

- **Cobertura medida V8 (`c8`):** `98,91 %` líneas · `100 %` funciones.
- **Bloqueo físico declarado (`AGENTS.md` Regla 9):** `BLOCKED: RF_ANECHOIC_AND_MULTI_NODE_HARDWARE_PENDING` — la validación sobre aire frente a interferencia RF controlada solo puede ejecutarse legalmente dentro de cámara anecoica apantallada o banco cableado con atenuadores programables.
