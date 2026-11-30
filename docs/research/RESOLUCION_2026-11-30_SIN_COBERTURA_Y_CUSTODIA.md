# SENDA · Resolución de I+D · 2026-11-30

## Entrega sin cobertura: garantía condicional por flujo temporal y custodia firmada

**Estado:** teorema demostrado bajo un plan de contactos declarado + criptografía real ejecutada en pruebas + escenario simulado. **No hay validación de campo, ni certificación, ni garantía absoluta sin contactos.**

- Código: `packages/senda/src/temporal-flow.mjs`, `packages/senda/src/custody-receipt.mjs`
- Pruebas: `packages/senda/tests/temporal-flow.test.mjs` (12/12), `packages/senda/tests/custody-receipt.test.mjs` (7/7)
- Experimento: `scripts/research-offline-guarantee.mjs`
- Evidencia: `evidence/research/latest-offline.json`

---

## 0. Resumen para dirección

Un móvil limpio —sin SIM, sin Wi-Fi de infraestructura, sin datos— **no puede entregar un mensaje a distancia por sí solo**. Eso es física, no una limitación de software. Lo que sí se puede demostrar y auditar es:

1. **Entrega condicionada al plan de contactos.** Dado un plan declarado (BLE, Wi-Fi Direct, QR, sonido, una mula humana, un coche, un Punto SENDA), existe una ruta de almacenar-y-reenviar que entrega M bytes antes del plazo **si y solo si** el flujo máximo del grafo temporal es al menos M. El corte mínimo es un certificado de por qué no se puede entregar más.
2. **Custodia firmada en cada salto.** Cada portador firma un recibo ECDSA P-256 que liga mensaje, emisor, destinatario, portador, salto y caducidad. Eso prueba **quién aceptó el sobre**, no que el destinatario final lo haya abierto; la entrega final se confirma con el acuse cifrado del destinatario.
3. **Cero humo:** si no hay ningún contacto, el flujo es 0 y la respuesta es «no hay entrega». No se inventa cobertura ni se promete un milagro.

En el escenario medido por el código (6 nodos, 6 contactos, plazo 24 h):

| Mensaje | ¿Factible? | Flujo máximo | Corte mínimo | Cuello de botella |
|---|---:|---:|---:|---|
| 8 KB | **Sí** | 294 912 B | 294 912 B | — |
| 300 KB | **No** | 294 912 B | 294 912 B | BLE del móvil y Wi-Fi Direct del móvil |

La cadena de custodia de 2 saltos se verificó con las tarjetas de contacto; un recibo manipulado se rechazó. El schedule extrae las dos rutas de capacidad máxima (BLE→mula→destino y Wi-Fi Direct→mula→destino). La custodia no sustituye al acuse final.

---

## 1. El problema real del móvil limpio

Un móvil formateado, sin SIM, sin Wi-Fi conectada y sin datos puede usar, si el hardware y el sistema lo permiten:

- **BLE** (anuncios y GATT) para otro móvil o accesorio cercano.
- **Wi-Fi Direct / Wi-Fi Aware** para otro dispositivo compatible, sin punto de acceso.
- **QR / cámara** y **sonido** (altavoz/micrófono) para transportes ópticos y acústicos de baja capacidad.
- **USB OTG / almacenamiento** y, sobre todo, **una mula humana** que lleve el sobre cifrado.

No puede usar:

- LTE/5G sin SIM ni cobertura.
- Wi-Fi de infraestructura sin red.
- Satélite directo al móvil sin hardware, SIM y servicio contratado.
- Llamada al 112 sin red ni SIM.
- Internet.

Por tanto, la pregunta correcta no es «¿cómo garantizo entrega sin nada?», sino **«¿qué plan de contactos físicos garantiza la entrega antes del plazo y cómo lo demuestro?»**.

---

## 2. Teorema: flujo máximo en el grafo temporal

### Modelo

- Nodos: dispositivos, mulas o pasarelas.
- Contacto `c = (u, v, t_start, t_end, capacidad)`: u puede transferir a v entre esos instantes; la transferencia termina en `t_end` y consume como máximo `capacidad` bytes.
- Almacenamiento: un nodo puede guardar el mensaje entre contactos, sin límite en este modelo.
- Fuente: el móvil limpio en `t=0`. Sumidero: el destino en el plazo `T`.
- Sin fallos ni adversario; capacidades enteras.

### Construcción

Se construye la red de tiempo expandido:

- Un vértice por cada `(nodo, instante)` relevante.
- Arista de espera `(u, t_i) → (u, t_{i+1})` con capacidad infinita.
- Arista de contacto `(u, max(t_start, 0)) → (v, t_end)` con capacidad del contacto.
- Fuente `(origen, 0)`, sumidero `(destino, T)`.

### Teorema

El flujo máximo de esta red es la cantidad máxima de bytes que se pueden entregar antes de `T` bajo el plan. Existe una entrega de `M` bytes si y solo si el flujo máximo es ≥ `M`. El corte mínimo es un certificado: todo corte separa el origen del destino y su capacidad es una cota superior de lo entregable.

*Prueba.* El grafo es una red de flujo estándar. Un flujo integral se descompone en caminos desde la fuente al sumidero; cada camino usa aristas de espera (guardar) y de contacto (transferir), y respeta las capacidades. Recíprocamente, cualquier schedule de almacenar-y-reenviar induce un flujo. El teorema max-flow/min-cut de Ford–Fulkerson garantiza que el máximo flujo iguala el mínimo corte; con capacidades enteras, el flujo óptimo es integral. ∎

### Límite honesto

El teorema es **condicional al plan**. No demuestra que los contactos ocurran. Si el plan no tiene ningún camino, el flujo es 0 y no hay entrega. La garantía es tan buena como el plan declarado.

### Complejidad

Dinic sobre `N` nodos y `T` instantes: `O(V²E)` en el peor caso, con `V = N·T` y `E` aristas de espera/contacto. Para planes de decenas de contactos es inmediato; para miles, hay que comprimir tiempos o usar un solver especializado.

---

## 3. Teorema: recibo de custodia firmado

### Payload canónico

```
v, kind, messageId, senderFingerprint, recipientFingerprint,
carrierFingerprint, carrierSignFingerprint, acceptedAt, expiresAt, hop, planId
```

Se serializa como un array fijo (sin orden ambiguo de objetos) y se firma con ECDSA P-256/SHA-256.

### Propiedades

- **Vinculación:** el recibo cubre mensaje, emisor, destinatario, portador, salto, caducidad y plan. Cambiar cualquiera invalida la firma.
- **Identidad:** el verificador comprueba la huella de la clave de caja y de la clave de firma del portador. Con la tarjeta de contacto esperada, el recibo es `PINNED`; sin ella, se declara `UNPINNED_CARRIER` y no se presenta como identidad verificada.
- **Caducidad y saltos:** `expiresAt` y `maxHop` acotan reutilización y cadenas infinitas. Se tolera un desfase de reloj de 5 minutos; más allá, `ACCEPTED_IN_FUTURE`.
- **No repudio del portador:** bajo ECDSA, un portador no puede negar haber firmado un recibo válido sin romper la firma.

### Lo que NO prueba

Un recibo de custodia prueba que el portador **aceptó** el sobre. No prueba que lo haya conservado, que no lo haya perdido, ni que el destinatario lo haya abierto. Para la entrega final hace falta el acuse cifrado del destinatario (el recibo del sobre). La cadena de custodia es una auditoría de eslabones, no una promesa de resultado.

---

## 4. Física y capacidades del móvil limpio

No se dan cifras de alcance o caudal como medidas: no se han medido en este entorno. Lo que se declara:

- **BLE:** 2,4 GHz, GATT, sin infraestructura; alcance y caudal dependen de PHY (1M/2M/Coded), potencia, antena, obstáculos y firmware. No hay garantía universal.
- **Wi-Fi Direct / Wi-Fi Aware:** enlace directo sin AP; disponibilidad y rendimiento dependen del dispositivo y del sistema. No es universal.
- **Sonido:** altavoz/micrófono; capacidad muy baja y alcance dependiente de ruido y absorción. Útil para códigos cortos, no para fotos grandes.
- **QR / cámara:** distancia corta y caudal bajo; no requiere radio.
- **USB OTG / mula:** capacidad alta; requiere un portador físico. Es la vía más fiable para mensajes grandes sin red.
- **Sin SIM/cobertura:** no hay LTE, ni 112, ni satélite directo sin hardware/servicio. No se promete lo que la física y el hardware no permiten.

La fórmula de espacio libre `FSPL(d) = 20log10(d) + 20log10(f) − 147.55` (d en m, f en Hz) sirve como **modelo** para RF, pero no sustituye una medición; la absorción acústica y los obstáculos requieren calibración.

---

## 5. Optimización: cómo usar el resultado

1. **Diagnóstico de cuello de botella.** El corte mínimo dice qué contacto limita la entrega. En el escenario, los enlaces BLE/Wi-Fi del móvil limpio limitan a ~288 KB; añadir una segunda mula o un contacto Wi-Fi Direct de mayor capacidad sube el flujo.
2. **Tamaño de mensaje y erasure coding.** Si el flujo es menor que el mensaje, se puede trocear con k-de-n (Reed-Solomon) y repartir por varios contactos; el tiempo de entrega y la probabilidad se calculan con la resolución de redundancia con plazo (`RESOLUCION_2026-11-29_REDUNDANCIA_CON_PLAZO.md`). El flujo temporal dice **capacidad**; la redundancia dice **probabilidad bajo fallos**.
3. **Prioridad por criticidad.** Un SOS de pocos bytes puede pasar por BLE; una foto grande necesita una mula o Wi-Fi Direct. El plan debe reservar el contacto capaz para lo crítico.
4. **Custodia auditable.** Cada cesión firma un recibo; la cadena se verifica con las tarjetas de contacto. Si un eslabón falta, la cadena se rompe y la UI no debe decir «entregado».
5. **Planificación de mulas.** El flujo temporal permite calcular cuántas mulas/contactos hacen falta y en qué ventana; el corte mínimo identifica el eslabón a reforzar.

---

## 6. Experimento reproducible

```bash
node --test packages/senda/tests/temporal-flow.test.mjs
node --test packages/senda/tests/custody-receipt.test.mjs
node scripts/research-offline-guarantee.mjs
cat evidence/research/latest-offline.json
```

Resultados de la última ejecución:

- Plan de 6 nodos y 6 contactos; plazo 24 h.
- 8 KB: factible; flujo 294 912 B; corte 294 912 B.
- 300 KB: no factible; flujo 294 912 B; corte 294 912 B; cuello `ble-phone-neighbor` y `wifi-phone-neighbor`.
- Custodia: cadena de 2 saltos verificada; recibo manipulado rechazado (`BAD_SIGNATURE`).

Estos números son de un **escenario declarado**; no son medidas de radio ni de campo.

---

## 7. Por qué esto importa (sin exagerar)

- **Motorola / misión crítica:** el valor no es «tener un bearer», sino demostrar qué entrega es posible con los contactos disponibles y auditar la custodia. El flujo temporal y los recibos dan una respuesta verificable.
- **Airbus / defensa:** planes de contacto heterogéneos, con mulas y enlaces intermitentes; el corte mínimo señala el punto débil y la custodia deja rastro.
- **Protección civil europea:** un móvil limpio puede usar BLE/Wi-Fi Direct/QR/sonido y una mula; la garantía es condicional al plan, no una promesa de cobertura.
- **Lo que un CTO puede verificar:** teorema, código, 19 pruebas, evidencia JSON con commit y límites. No hace falta creer una diapositiva.

No se afirma acuerdo, piloto ni certificación con Motorola, Airbus, AirDefense ni la UE.

---

## 8. Límites y lo que falta

- **El plan de contactos es una hipótesis.** Si los contactos no ocurren, no hay entrega. El flujo no crea contactos.
- **Capacidades y ventanas son de escenario.** No se han medido BLE/Wi-Fi Direct/sonido en campo; faltan trazas reales.
- **Sin adversario.** No se modela jamming, suplantación, colusión, correlación de fallos ni agotamiento de batería.
- **Custodia ≠ entrega final.** Un portador puede perder el sobre después de firmar; el acuse del destinatario sigue siendo necesario.
- **Criptografía:** ECDSA P-256 no es post-cuántica; no hay revisión formal ni certificación. En Android, las claves deben vivir en Keystore; en web, en WebCrypto, con sus límites.
- **Móvil limpio:** BLE/Wi-Fi Direct requieren radios y permisos; no todos los dispositivos los soportan. Sin ningún contacto físico, no hay entrega.
- **Campo:** no hay prueba con dos móviles reales ni con una mula real. El kit `docs/field/SE_NL_REAL_TEST_KIT.md` es el siguiente paso.

---

## 9. TRL y siguientes pasos

**TRL 3–4:** teorema, código, pruebas y simulación; sin prototipo de campo.

1. Medir BLE y Wi-Fi Direct entre dos Android reales (alcance, caudal, latencia, batería) y sustituir capacidades de escenario por medidas con n e intervalos.
2. Probar una cadena de custodia real: móvil limpio → vecino → mula → destino, con recibos firmados y acuse final.
3. Integrar el flujo temporal y la custodia en la app (pantalla de plan de contactos y auditoría de eslabones).
4. Red team independiente del modelo, la criptografía y la evidencia.
5. Probar el caso sin contacto: la app debe decir «no hay entrega», no fingir.

---

## 10. Referencias

- L. R. Ford, D. R. Fulkerson, *Maximal flow through a network*, Canadian Journal of Mathematics, 1956.
- Y. Dinic, *Algorithm for solution of a problem of maximum flow in networks with power estimation*, Soviet Mathematics Doklady, 1970.
- FIPS 186-4, *Digital Signature Standard (DSS)*, ECDSA P-256.
- Bluetooth SIG, *Bluetooth Core Specification* (GATT, PHY 1M/2M/Coded).
- Wi-Fi Alliance, *Wi-Fi Direct* y *Wi-Fi Aware* (especificaciones; disponibilidad dependiente del dispositivo).
- RFC 9171, *Bundle Protocol Version 7* (DTN store-carry-forward), como contexto de la arquitectura.
- No se citan mediciones de campo porque no existen en este trabajo.
