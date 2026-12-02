# Sin red: alertas, citas, mapa del apagón y promesas auditadas

**Fecha:** 02-12-2026 · **Autor:** Claude (Asistente de Orquestación Senior), por encargo del fundador
**Estado:** software con pruebas y simulaciones declaradas. **Sin validación de campo.**
**Pantalla:** `/senda/sinred` · **Módulos:** `offline-alert.mjs`, `offline-alert-sim.mjs`, `rendezvous.mjs`, `outage-tomography.mjs`, `assurance-loop.mjs`

## 0. El problema y la tesis

Cuando caen las antenas, el móvil queda sin las alertas a la población (ES-Alert / EU-Alert dependen de la red celular). Sin Internet, cobertura ni SIM, un móvil no debe ser un pisapapeles: puede **recibir y comprobar** alertas oficiales, **pedir ayuda**, **hacer de relé y portador** y **esperar** a los suyos durante días. Y nada de eso puede venderse con falsa seguridad: cada garantía es demostrable o se declara como simulación.

## 1. Estado del arte (búsqueda del 02-12-2026)

| Pieza | Antecedente encontrado | Qué añade SENDA |
|---|---|---|
| Difusión de alertas de móvil a móvil | Mallas *store-and-forward* por Bluetooth y Wi-Fi Direct para paquetes de socorro ([Atlantis Press](https://www.atlantis-press.com/article/126022751.pdf)); patente 3GPP de reenvío D2D de avisos públicos con plazo limitado ([US 9692533](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/9692533)) | Retirada **firmada** con lápida, cota determinista por caducidad, reloj de suelo y prioridad demostrada |
| Alertas firmadas con relés no autoritativos | Borrador IETF de junio de 2026 [draft-koga-warn-00](https://mirror.apps.cam.ac.uk/pub/doc/internet-drafts/draft-koga-warn-00.xml) (solo se leyó un fragmento; la parte de revocación **no verificada**) | Trama binaria ≤ 223 B, verificación sin red y simulación de la carrera alerta↔retirada |
| Carrera entre bulo y corrección | Modelos SI en redes: «It is hard to kill fake news» ([arXiv 2304.09958](https://ar5iv.arxiv.org/html/2304.09958)); umbral crítico de eliminación ([arXiv 2603.03949](https://arxiv.org/abs/2603.03949)) | Aplicación de ingeniería: siembra en k puntos con predicción t½(k) contrastada |
| Descubrimiento de vecinos con poco consumo | Disco y U-Connect basados en primos; protocolos sin ranuras ([arXiv 1605.05614](https://arxiv.org/pdf/1605.05614)) | Calendario **derivado de la clave de la pareja** (no encontrado en la búsqueda) con guarda por deriva |
| Tomografía booleana | Límites de identificabilidad ([arXiv 1903.10636](https://arxiv.org/pdf/1903.10636)); localización de fallos de nodos ([arXiv 1509.06333](https://arxiv.org/pdf/1509.06333)); límites prácticos de la inferencia ([EPFL](https://infoscience.epfl.ch/record/99929/files/Infocom07.pdf)) | Acuses **autenticados** como pruebas: cero falsos «operativo» por construcción |

**No se afirma** que la combinación sea inédita: solo que no apareció en esta búsqueda. Falta una búsqueda de patentes formal (EPO/USPTO) antes de reivindicar originalidad.

## 2. Alertas oficiales sin red (OAL1)

**Trama:** `ver | tipo | kid 8 | alertId 8 | versión 2 | emisión 4 | ttl 2 | gravedad | urgencia | lat 4 | lon 4 | radio 2 | len | texto ≤ 120 | firma 64`. Son ≤ 223 B, así que cabe en un anuncio extendido de Bluetooth 5 (hasta 254 B por PDU según la especificación Core 5.0; **no medido**), en un QR y en el módem acústico.

| Garantía | Enunciado | Prueba |
|---|---|---|
| G1 | Solo se acepta lo firmado (ECDSA P-256) por una clave de organismo anclada; la retirada también | Alerta y retirada falsas rechazadas; trama alterada rechazada |
| G2 | Lápida: con la retirada, la alerta no se vuelve a aceptar ni se reenvía; una versión nueva sí | Unitaria |
| G3 | El tráfico de seguridad va primero en cada contacto ⇒ la retirada llega a cada móvil en su **viaje más temprano** del grafo temporal | 60/60 trazas contra un cálculo independiente; la contraprueba FIFO llega más tarde |
| G4 | Caducidad ≤ 6 h (decisión de diseño) ⇒ la exposición a una alerta retirada en un móvil aislado es ≤ ttl | 30 trazas × 4 políticas |
| G5 | Reloj de suelo: la hora nunca va por debajo de max(emisión firmada − 5 min, hora local más alta vista) | Un reloj que salta atrás no resucita alertas |

**Demostración de G3 (esquema).** Sea a(v) la llegada de la retirada R a v con la política SENDA y f(v) la del viaje más temprano. Por inducción sobre los contactos en orden: si en el contacto (t, u, v) u tiene R (a(u) ≤ t) y v no, R es el elemento de mayor prioridad que v no tiene y la capacidad es ≥ 1, así que v lo recibe en t. Por tanto a(v) ≤ f(v). Como ninguna política puede superar al viaje más temprano, a(v) ≥ f(v). **Corolario:** más puntos de siembra nunca retrasan la retirada, porque el viaje más temprano desde un conjunto mayor es menor o igual.

**Hallazgos del experimento** (`evidence/senda/offline-alert-race.json`; 200 móviles, 2 contactos/h, capacidad 1, 100 trazas; escenario **sin fuente de campo**):
1. Con lápida, poner la retirada por delante de la alerta **no cambia nada**: un móvil nunca tiene las dos a la vez. Lo decisivo es no ir detrás del tráfico ordinario.
2. Dar prioridad a la seguridad acelera también la alerta (latencia media de 153,6 a 126,7 min). Por eso hay **más** móviles que ven una alerta ya retirada. La rapidez de la alerta y la exposición a su retirada están en tensión; no se oculta.
3. La retirada no alcanza a una alerta que salió antes (en SI homogéneo ambas van igual de rápido). La palanca es sembrar la retirada en k puntos, según t½(k) = (1/β)·ln((N−k)/k):

| k | Predicción | Simulado |
|---|---|---|
| 1 | 159 min | 175 min (arranque aleatorio de una sola semilla) |
| 5 | 110 min | 113 min |
| 20 | 66 min | 66 min |

**Consecuencia operativa para un organismo:** para retirar sin red hay que **sembrar** la retirada desde varios puntos a la vez (vehículos, puntos de reparto, sirenas con pasarela) y emitir con ttl corto, renovando si sigue vigente.

## 3. Citas a ciegas (`rendezvous.mjs`)

- **Pareja:** hueco_w = HMAC-SHA-256(k, w) mod W, con muestreo por rechazo (sin sesgo). k sale por HKDF del ECDH del emparejamiento con su propia etiqueta. Cita garantizada en ≤ 2·W huecos; guarda g(t) = desfase inicial + 2·deriva·t; consumo = (hueco + 2g)/(W·hueco). Un observador sin la clave acierta con probabilidad 1/W por ventana. Es TRANSEC aplicado al tiempo de escucha.
- **Desconocidos:** Disco con dos primos. Peor caso p·q por el teorema chino del resto, comprobado por fuerza bruta en todos los desfases. Si los primos coinciden no hay garantía, y se dice.
- **Batería:** solo con consumos medidos o declarados. Ejemplo **ilustrativo** con 15 Wh, 0,05 W en reposo y 0,5 W escuchando (valores de escenario, no medidos): 115 h con citas y 27 h escuchando siempre. Con W = 60 y hueco de 2 s, 24 h sin ajustar la hora a 50 ppm llevan la guarda a 8,6 s y el consumo al 16 %: **la deriva del reloj domina**. Ajustar la hora en cada encuentro es la mejora más rentable (pendiente).
- **Capacidades sin red:** recibir alertas, pedir ayuda, relé, portador y esperar, cada una con su requisito. Desde la web no se puede emitir por Bluetooth (es de la app Android).

## 4. Mapa del apagón (`outage-tomography.mjs`)

- **T1:** un acuse autenticado demuestra que toda su ruta funcionaba ⇒ **cero falsos «operativo»** por construcción.
- **T2:** posterior exacto por enumeración: P(estado | pérdidas) ∝ π^d(1−π)^(m−d) · Π_pérdidas [1 si algún tramo está caído; ε si no]. Hasta 18 tramos inciertos; por encima no aproxima y lo dice.
- **T3:** los tramos con la misma firma de incidencia forman un grupo ambiguo y nunca se separan.
- **T4:** publicación con privacidad diferencial (Laplace, escala = máximo por dispositivo / ε) y supresión de recuentos pequeños.

Estudio declarado (`evidence/senda/outage-tomography-study.json`, 1000 ventanas, 8 tramos, topología inventada):

| Supuestos | Bayes P / R | Mayoría ingenua P / R | Falsos operativos |
|---|---|---|---|
| Calibrados | 1,000 / 0,972 | 0,647 / 1,000 | 0 |
| Ruido ×0,2 | 0,99 / 0,991 | igual | 0 |
| Ruido ×4 | 1,000 / 0,948 | igual | 0 |
| Prior ×4 | 0,99 / 0,991 | igual | 0 |

## 5. Promesas auditadas (`assurance-loop.mjs`)

Une el DP exacto de redundancia con plazo, el posterior Beta por vía y los acuses SNA1. Planifica con el cuantil **inferior** creíble y registra cada promesa. Wilson y el binomial exacto detectan la infracobertura y suben la credibilidad (0,8 → 0,9 → 0,95 → 0,99 → 0,999) con registro escrito. Solo cuentan el acuse autenticado y la pérdida demostrada; «sin acuse todavía» no cuenta.

Estudio declarado (`evidence/senda/assurance-loop-study.json`; vías reales al 40/35/30 % frente a las declaradas al 90/80/70 %; 40 × 400 mensajes):

| Variante | Promete | Cumple | Fragmentos por mensaje |
|---|---|---|---|
| Fija | 96,2 % | 76,6 % | 6,0 |
| Solo auditor | 95,5 % | 94,8 % | 10,8 |
| Acuses + auditor | 95,9 % | 97,0 % | 11,8 |

Cumplir lo prometido cuesta el doble de fragmentos. Se muestra.

## 6. Lo que falta para pasar de software a realidad (protocolo de campo)

1. **Bluetooth 5 extendido en Android:** emisión y escucha de tramas OAL1. Medir alcance, pérdida y consumo en 3 modelos de gama baja, media y alta, en interior y exterior. n ≥ 30 por condición e intervalos de Wilson.
2. **Batería:** medir con amperímetro USB los W de reposo y de escucha (BLE y micrófono) y sustituir los valores de escenario.
3. **Deriva real del reloj** sin red durante 72 h en 5 móviles, para fijar la guarda.
4. **Carrera real:** 20–50 voluntarios con la app en un recinto, alerta y retirada de simulacro desde 1 y desde 5 puntos. Comparar con t½(k).
5. **Claves de organismos:** convenio con un organismo (Protección Civil municipal) para anclar su clave pública en la app. Sin eso, «recibir alertas oficiales» queda deshabilitado, y la pantalla lo dice.
6. **Revisión independiente** de las demostraciones (G3 y T1) y búsqueda de patentes.

Cada cifra de este documento sale de un fichero de `evidence/senda/` o de una prueba nombrada. Las que dependen de escenarios llevan `basis: 'SIMULATION'`.
