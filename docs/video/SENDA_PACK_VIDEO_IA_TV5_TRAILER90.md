# SENDA · Pack para IA de vídeo · Película de TV (5:00) con tráiler maestro (1:30)

Fecha: 2026-12-01. Contiene tres partes:
- **Parte A · Quiénes somos y qué estamos creando** (con versión en inglés): el contexto que debe conocer cada IA.
- **Parte B · Copy íntegro:** locución completa, tráiler, rótulos y pies de publicación.
- **Parte C · 35 bloques de 0–10 s:** locución, prompt de Gemini autosuficiente, posproducción y sonido.

**Estructura de la película (300 s):** los primeros 90 s son el **tráiler** (también se exporta solo); los 210 s siguientes son siete capítulos y el cierre.

**Flujo de trabajo.** 1) Pega la Parte A (inglés) como contexto. 2) Genera cada bloque de la Parte C por separado. 3) Graba la locución de la Parte B. 4) Compón en posproducción los textos, las cifras y las grabaciones reales. 5) Verifica cada cifra con la tabla del final.

## PARTE A · Quiénes somos y qué estamos creando (contexto para cada IA)

> Pega esta parte (o su versión en inglés) al inicio de cada conversación con una IA de vídeo, de guion o de locución. Es la verdad de partida del proyecto.

### Quiénes somos
**SENDA** es un proyecto de software de **código abierto** (licencia MIT) para la comunicación y la coordinación en emergencias. Nace de una pregunta sencilla: *¿qué pasa con un mensaje de socorro cuando falla la red?*
- Web: civic-relay-investor.vercel.app/senda · Repositorio: github.com/abrahamhl/civic-relay
- Fundador: [añadir nombre y cargo si se quiere mostrar en pantalla]
- Se desarrolla con un cuerpo de ingeniería asistido por agentes de IA especializados, con **1.349 pruebas automáticas** y evidencia trazable de cada cifra.
- Estado: prototipo funcional. **En diciembre de 2026 empiezan las pruebas de campo** con móviles reales en **España, Suecia, Alemania y Países Bajos**.

### Qué estamos creando
SENDA es una **capa de software** que convierte todo lo que sigue vivo (móviles, coches, cámaras públicas, drones, satélites, radios) en una **sola red de emergencia**. Su frase: **«Para que ningún mensaje se pierda.»** Se explica con cuatro ideas:
1. **El camino:** cada mensaje sale ya, cifrado, y viaja por todas las vías que haya a la vez.
2. **El ojo:** una superficie única con satélite, cámaras, vídeo de a bordo y testigos, con la procedencia de cada dato a la vista.
3. **El mando:** cada cuerpo en su canal cifrado; el organismo decide y firma, SENDA prepara la decisión.
4. **La sinestesia:** hacer visible y audible lo invisible (radio, sonido, órbitas) calculándolo.

### Las tres funciones del producto mínimo (diciembre de 2026)
1. **Mensaje cifrado con eco por cualquier rebote.** Sale al instante, sin SIM, sin datos y sin redes guardadas. Cuatro anillos de alcance: sonido o QR (hasta 1,5 m), Bluetooth (1–60 m), pasarela o Wi-Fi abierta (10–150 m) y troncal global (relés federados entre países). Un desconocido con datos puede prestar su salida: no puede leer el mensaje ni sabe para quién es. Cuando llega, vuelve un **recibo firmado** que borra las copias en circulación.
2. **SOS y «estoy bien».** Tres botones: estoy bien, necesito ayuda, estoy atrapado. El socorro tiene prioridad en el camino.
3. **Aviso de peligro firmado → incidente → alerta CAP 1.2.** Un vecino reporta con posición y firma; los reportes del mismo sitio se agrupan, se contrastan con fuentes públicas y se ordenan por gravedad; el Centro lo recibe en CAP 1.2 y una persona del organismo decide y firma.

### Innovación e investigación (lo que nos distingue)
- **Reed-Solomon, k de n:** el mensaje se parte en 10 fragmentos y bastan 6 cualesquiera (probado en 200/200 subconjuntos).
- **Redes tolerantes a retrasos (DTN)** de las comunicaciones espaciales y **Contact Graph Routing** para elegir caminos; inspiración de **DakNet** (2004) y **DieselNet/MaxProp** (2006), el correo que viaja de autobús en autobús.
- **Pasarela de un desconocido:** sobre exterior cegado, buzón que cambia cada día, sello de trabajo y recibo de custodia firmado.
- **Física de radio calculada:** difracción sobre una cresta (≈ 22 dB a 868 MHz con una cresta de 60 m a 10 km) y localización de emisores con región de confianza exacta (F = 199,5 con 5 medidas; la aproximación clásica daba 15).
- **Sala de decisión** con datos oficiales de Copernicus EMS y OpenStreetMap: cada capa con fuente, licencia y huella SHA-256 (DANA de l'Horta Sud: 81.080 personas en la zona, 489,5 km de calle con agua, 66 bolsas aisladas).
- **Carretera:** los avisos de delante se cruzan con la DGT y las balizas V16; en un modelo de frenada en cadena, de 5 coches que chocaban, choca 1 (*simulación*).
- **Estándares abiertos:** CAP 1.2, DATEX II.

### Los tres sucesos que motivan el proyecto (hechos verificados)
- **28-04-2025, apagón ibérico:** las conexiones estables bajaron del 90 % al 40 % en pocas horas.
- **29-10-2024, DANA de Valencia:** el aviso masivo llegó a los móviles a las 20:11.
- **18-01-2026, Adamuz:** se tardó unos 45 minutos en saber que había un segundo tren.
El patrón común: **la información llega tarde, o no llega.** Trátalos con respeto: sin víctimas, sin restos, sin sensacionalismo.

### Voz, tono e identidad visual
- **Voz:** cálida, cercana y firme; ritmo pausado (~130 palabras/min); sin dramatismo. Habla siempre de lo que SENDA **hace**.
- **Paleta:** fondo `#04080b`, tinta `#eef3f4`, gris `#93a7b1`, coral `#ff7756`, menta `#34d399`, cielo `#91d7e8`, ámbar `#fbbf24`. Tipografías: Inter e IBM Plex Mono.
- **Motivo del film:** el mensaje es un **hilo de luz coral**; el recibo vuelve como hilo **menta**.
- **Vocabulario a evitar** (por precisión, no por prudencia): «milagro», «100 %», «garantizado», «predice terremotos», «ve a través de las paredes».

### Reglas para los generadores de vídeo
Sin texto en pantalla, sin logotipos ni marcas, sin matrículas, sin pantallas legibles, sin rostros reconocibles de personas reales (de espaldas, en silueta o primeros planos de manos y objetos). Las pantallas de la app y las cifras **no las genera la IA**: se componen en posproducción con grabaciones reales y escenas 3D del repositorio. Audio del generador: solo ambiente, sin diálogo ni música (la voz y la música se añaden después). Los planos de modelo llevan una etiqueta de una palabra en la esquina: `SIMULACIÓN`, `EJERCICIO` o `REPORTES DE PRUEBA`.

### Glosario en lenguaje llano
- **Pasarela:** móvil o punto con Internet que sube un mensaje sellado de otro. **Relé:** servidor que reenvía sobres cifrados sin poder abrirlos.
- **Recibo firmado:** prueba de que llegó. **Reed-Solomon:** código que permite reconstruir un mensaje con solo una parte de sus fragmentos (el de los CD y las sondas espaciales).
- **CAP 1.2:** formato común de alertas. **DATEX II:** formato europeo de datos de tráfico. **V16:** baliza luminosa conectada de los coches en España. **Copernicus EMS:** servicio europeo de cartografía de emergencias.

### CONTEXT FOR THE VIDEO MODEL (English, paste first)

**SENDA** is an open-source (MIT) software project for emergency communication and coordination. It turns everything that is still alive (phones, cars, public cameras, drones, satellites, radios) into one emergency network. Tagline: **"So that no message is lost."** (Spanish: "Para que ningún mensaje se pierda.")

**Core idea:** a message is encrypted on the phone and leaves immediately, with no SIM, no data and no saved networks. It finds its way through any available bounce point across four reach rings: sound or QR (up to 1.5 m), Bluetooth (1-60 m), a gateway or open Wi-Fi (10-150 m), and a global trunk of federated relays between countries. A stranger with data can lend their connection without being able to read the message. When it arrives, a signed receipt returns and erases the copies still circulating. The message is split into ten fragments and any six rebuild it (Reed-Solomon, as in CDs and deep-space probes). Hazard reports are signed, grouped into incidents, cross-checked with public sources, prioritised by severity and delivered to an emergency centre as CAP 1.2 alerts; a person at the agency decides and signs.

**Why:** three real events show one pattern, information arrives late or not at all: the Iberian blackout (28 Apr 2025, stable connections fell from 90% to 40%), the Valencia floods (29 Oct 2024, mass alert reached phones at 20:11) and the Adamuz rail accident (18 Jan 2026, about 45 minutes to learn there was a second train). Treat them with respect: no victims, no wreckage, no sensationalism.

**Status:** working prototype, 1,349 automated tests. Field trials with real phones start in December 2026 in Spain, Sweden, Germany and the Netherlands.

**Visual identity:** cinematic night, deep blacks, teal-navy with warm coral (#ff7756) and mint (#34d399). **Motif:** the message is a thin luminous coral thread of light; the receipt returns as a mint thread. Photoreal, never cartoonish.

**Rules:** no on-screen text, logos, brands, license plates, readable screens or recognisable real people; people from behind, in silhouette, or tight hand/object close-ups. Ambient audio only (no dialogue, no music). App screens and figures are composited in post from real recordings. Never claim "100%", "guaranteed", "predicts earthquakes" or "sees through walls".

## PARTE B · Copy íntegro

### B1 · Locución completa de la película de TV (5:00)

**TRÁILER** (0:00–1:30)

Veintiocho de abril de 2025. La península se queda a oscuras. Los móviles marcan cobertura. Los mensajes no salen. Octubre de 2024. Llueve en los montes. El aviso llega a los móviles a las 20:11. Enero de 2026. Cientos de móviles sintieron el impacto. Esa información no llegó a nadie. Tres sucesos. El mismo patrón: la información llega tarde, o no llega. ¿Y si cada móvil fuera parte de la respuesta? SENDA. Un mensaje cifrado que sale al instante y encuentra camino por cualquier rebote. Un vecino con datos. Una Wi-Fi abierta. Alguien que viaja. Y vuelve un recibo firmado: llegó. Cada aviso de peligro se firma, se agrupa y llega al Centro listo para decidir. Una persona decide. Diez fragmentos, bastan seis. Ingeniería inspirada en las redes espaciales, en tu bolsillo. Diciembre de 2026. Cuatro países. SENDA: para que ningún mensaje se pierda.

**C1 · El mensaje que encuentra camino** (1:30–2:15)

Escribes. El mensaje se cifra en tu móvil, con claves que nacen en él. Y sale ya, sin esperar cobertura. Sin SIM. Sin datos. Cuatro anillos de alcance: a un paso, sonido o un código QR; a decenas de metros, Bluetooth. Más lejos, una pasarela o una Wi-Fi abierta. Y una troncal que cruza fronteras. El mensaje se parte en diez fragmentos, y bastan seis para reconstruirlo. Cuando llega, vuelve un recibo firmado que borra las copias en circulación.

**C2 · El SOS y la pasarela de un desconocido** (2:15–2:40)

Tres botones: estoy bien, necesito ayuda, estoy atrapado. Si tú no tienes red, alguien a tu lado sí. Su móvil presta su salida y sube tu mensaje sellado. No puede leerlo, no sabe para quién es: solo lo lleva. Y el aviso de socorro va primero.

**C3 · Del aviso al Centro** (2:40–3:10)

Un vecino ve una calle inundada y la reporta con su posición y su firma. Los reportes del mismo sitio se agrupan, se contrastan con fuentes públicas y se ordenan por gravedad: primero, quien está atrapado. El Centro lo recibe en CAP 1.2, el idioma común de las alertas. Una persona del organismo decide y firma.

**C4 · El ojo** (3:10–3:40)

Para decidir bien hay que ver bien. Un solo mapa: el agua observada, las calles y los servicios esenciales. Cada capa lleva su fuente, su licencia y su huella SHA-256. Copernicus, OpenStreetMap, datos abiertos. DANA de l'Horta Sud: 81.080 personas en la zona, 489,5 kilómetros de calle con agua, 66 bolsas aisladas.

**C5 · Carretera** (3:40–4:05)

Niebla, ciento veinte por hora, un segundo y dos décimas entre coches. Los retrasos se suman. Con SENDA, el primer móvil detecta la frenada y avisa a todos los de detrás. En el modelo, de cinco coches que chocaban, choca uno. Y los avisos se cruzan con la DGT y las balizas V16.

**C6 · La ciencia** (4:05–4:25)

Una montaña no bloquea la radio: la onda se curva sobre la cresta. Unos veintidós decibelios a 868 megahercios, y SENDA lo calcula. Con cinco medidas, el umbral exacto de la región de confianza es 199,5; la aproximación clásica daba 15. Donde hay medida, hay número.

**C7 · Inspiraciones y rigor** (4:25–4:40)

Redes espaciales tolerantes a retrasos. DakNet y DieselNet, el correo de autobús en autobús. Reed-Solomon. Estándares abiertos: CAP y DATEX II. Y 1.349 pruebas automáticas vigilan cada cambio.

**CIERRE** (4:40–5:00)

SENDA. Un mensaje que sale al instante y encuentra camino. Un aviso que llega con su firma. Una decisión mejor informada. Este diciembre, el campo: España, Suecia, Alemania y Países Bajos. Para que ningún mensaje se pierda.

### B2 · Locución del tráiler independiente (1:30)

Veintiocho de abril de 2025. La península se queda a oscuras. Los móviles marcan cobertura. Los mensajes no salen. Octubre de 2024. Llueve en los montes. El aviso llega a los móviles a las 20:11. Enero de 2026. Cientos de móviles sintieron el impacto. Esa información no llegó a nadie. Tres sucesos. El mismo patrón: la información llega tarde, o no llega. ¿Y si cada móvil fuera parte de la respuesta? SENDA. Un mensaje cifrado que sale al instante y encuentra camino por cualquier rebote. Un vecino con datos. Una Wi-Fi abierta. Alguien que viaja. Y vuelve un recibo firmado: llegó. Cada aviso de peligro se firma, se agrupa y llega al Centro listo para decidir. Una persona decide. Diez fragmentos, bastan seis. Ingeniería inspirada en las redes espaciales, en tu bolsillo. Diciembre de 2026. Cuatro países. SENDA: para que ningún mensaje se pierda.

### B3 · Rótulos y textos en pantalla (se componen en posproducción)
- **0:00** · Rótulo `28 · 04 · 2025`
- **0:08** · Dato: `90 % → 40 %` · conexiones estables en pocas horas
- **0:16** · Rótulo `29 · 10 · 2024 · 20:11`
- **0:24** · Rótulo `18 · 01 · 2026`
- **0:48** · Rótulo `SENDA` · composición: escena 3D `rings` del repo
- **1:10** · Composición: recorte de la tabla de incidentes de la grabación real del Centro
- **1:18** · Rótulo `6 de 10`
- **1:24** · Rótulos: `SENDA` · `Para que ningún mensaje se pierda` · `Diciembre 2026 · ES · SE · DE · NL`
- **1:30** · Rótulo `CIFRADO DE EXTREMO A EXTREMO`
- **1:39** · Rótulos `A0 · ACÚSTICO / QR · hasta 1,5 m` y `A1 · BLUETOOTH · 1–60 m`
- **1:48** · Rótulos `A2 · PASARELA / WI-FI ABIERTA · 10–150 m` y `A3 · TRONCAL · global`
- **1:57** · Rótulo `6 de 10 · Reed-Solomon`
- **2:06** · Rótulo `RECIBO FIRMADO`
- **2:15** · Composición: captura real de la Vista sencilla con nombre ficticio «Ana»
- **2:31** · Rótulo `RECIBO DE CUSTODIA · firmado`
- **2:40** · Composición: recorte «calle inundada» de la grabación real
- **2:50** · Composición: tabla de incidentes (estado, personas, atrapados, CAP) · etiqueta `REPORTES DE PRUEBA`
- **3:00** · Rótulos `CAP 1.2` · `EJERCICIO`
- **3:10** · Composición: sala de decisión con capas
- **3:20** · Rótulos `Copernicus EMS EMSR773` · `OpenStreetMap (ODbL)` · `SHA-256`
- **3:30** · Cifras en pantalla: `81.080` · `489,5 km` · `66` · etiqueta `EJERCICIO`
- **3:40** · Rótulos `120 km/h` · `1,2 s`
- **3:56** · Escena 3D `road` · etiqueta `SIMULACIÓN` · rótulo `5 → 1`
- **4:05** · Rótulo grande `≈ 22 dB` · `difracción en filo de cuchillo`
- **4:15** · Rótulos `F = 199,5 · exacta` · `F ≈ 15 · aproximación`
- **4:25** · Rótulos `DTN` · `DakNet · DieselNet` · `Reed-Solomon`
- **4:33** · Contador animado `1.349` pruebas automáticas
- **4:50** · Tarjeta final (4 s): `SENDA` · `civic-relay-investor.vercel.app/senda` · `github.com/abrahamhl/civic-relay · licencia MIT`

### B4 · Titulares y pies para publicar
- **Titular de la película:** SENDA · Para que ningún mensaje se pierda.
- **Pie largo (TV, YouTube):** Tres sucesos, un mismo patrón: la información llega tarde, o no llega. SENDA es software de código abierto que convierte cada móvil en parte de la respuesta: un mensaje cifrado que sale al instante y encuentra camino por cualquier rebote, un SOS con prioridad y un aviso firmado que llega al Centro listo para decidir. En diciembre de 2026, pruebas de campo en España, Suecia, Alemania y Países Bajos. civic-relay-investor.vercel.app/senda
- **Pie corto (redes):** Un mensaje que sale aunque no haya red y encuentra camino. SENDA, código abierto. Diciembre 2026: cuatro países. #SENDA #Emergencias #Resiliencia #CódigoAbierto
- **Ganchos de los 2 primeros segundos (vertical):** «28 de abril de 2025. La península se queda a oscuras.» · «Tu mensaje sale aunque no haya red.» · «Tres sucesos. Un mismo patrón.» · «Una montaña no bloquea la radio.»

## PARTE C · Bloques de 0–10 s para Gemini (y cualquier IA de vídeo)

**Cómo usarlos.** Cada bloque es independiente: copia el *prompt de Gemini* tal cual (ya lleva el estilo, el motivo del hilo y las reglas) y genera 3–4 tomas. **Ningún bloque supera los 10 s.** La locución se graba aparte y se mezcla en posproducción.

| Bloques | Duración total | Contenido |
|---|---|---|
| 12 | 0:00–1:30 | TRÁILER |
| 5 | 1:30–2:15 | C1 · El mensaje que encuentra camino |
| 3 | 2:15–2:40 | C2 · El SOS y la pasarela de un desconocido |
| 3 | 2:40–3:10 | C3 · Del aviso al Centro |
| 3 | 3:10–3:40 | C4 · El ojo |
| 3 | 3:40–4:05 | C5 · Carretera |
| 2 | 4:05–4:25 | C6 · La ciencia |
| 2 | 4:25–4:40 | C7 · Inspiraciones y rigor |
| 2 | 4:40–5:00 | CIERRE |

---

### Bloque 01 · 0:00–0:08 · 8 s · TRÁILER

**Locución (11 palabras):** «Veintiocho de abril de 2025. La península se queda a oscuras.»

**Prompt de Gemini:**
```
Clip length: 8 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Night aerial of a large Mediterranean city, slow crane-down. In waves, district by district, the lights drop out until only a few red mast beacons keep blinking. Final beat: near total darkness. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulo `28 · 04 · 2025`

**Sonido:** Zumbido de ciudad que se apaga; silencio final.
---

### Bloque 02 · 0:08–0:16 · 8 s · TRÁILER

**Locución (8 palabras):** «Los móviles marcan cobertura. Los mensajes no salen.»

**Prompt de Gemini:**
```
Clip length: 8 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Extreme close-up of a hand holding a smartphone in a dark street, screen glow on the fingers, nothing happens on the phone; shallow focus on a distant dark traffic light. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Dato: `90 % → 40 %` · conexiones estables en pocas horas

**Sonido:** Respiración, silencio.
---

### Bloque 03 · 0:16–0:24 · 8 s · TRÁILER

**Locución (16 palabras):** «Octubre de 2024. Llueve en los montes. El aviso llega a los móviles a las 20:11.»

**Prompt de Gemini:**
```
Clip length: 8 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. 0-4 s: dusk over a mountain ridge, heavy storm clouds and rain curtains. 4-8 s: a quiet Valencian village street where it is barely drizzling, a stream starting to rise in a dry ravine. No people. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulo `29 · 10 · 2024 · 20:11`

**Sonido:** Lluvia lejana; trueno grave.
---

### Bloque 04 · 0:24–0:32 · 8 s · TRÁILER

**Locución (15 palabras):** «Enero de 2026. Cientos de móviles sintieron el impacto. Esa información no llegó a nadie.»

**Prompt de Gemini:**
```
Clip length: 8 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Railway line at blue hour, slow lateral tracking along the rails; inside a train carriage a phone vibrates on a seat beside a folded coat, softly lit; the carriage lights flicker once. Respectful tone: no wreckage, no victims, no people. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulo `18 · 01 · 2026`

**Sonido:** Vibración de móvil; traqueteo lejano.
---

### Bloque 05 · 0:32–0:40 · 8 s · TRÁILER

**Locución (12 palabras):** «Tres sucesos. El mismo patrón: la información llega tarde, o no llega.»

**Prompt de Gemini:**
```
Clip length: 8 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Three small points of light on a dark plane dim one after another, then only darkness; extremely slow push-in. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Sonido:** Silencio con un sub grave.
---

### Bloque 06 · 0:40–0:48 · 8 s · TRÁILER

**Locución (9 palabras):** «¿Y si cada móvil fuera parte de la respuesta?»

**Prompt de Gemini:**
```
Clip length: 8 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. A hand lifts a smartphone in a dark room; [THREAD] leaves the phone and rises into the darkness, curving away. Hold on the hand, light on the skin from below. No face. [THREAD] = one thin luminous coral thread of light (the encrypted message), photoreal glow, subtle bloom, never cartoonish. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Sonido:** Entra el pulso de la música; campanilla de cristal al salir el hilo.
---

### Bloque 07 · 0:48–0:56 · 8 s · TRÁILER

**Locución (14 palabras):** «SENDA. Un mensaje cifrado que sale al instante y encuentra camino por cualquier rebote.»

**Prompt de Gemini:**
```
Clip length: 8 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Top-down over a night town square: [THREAD] expands outward in four concentric rings of light across the square, the street and the rooftops, each ring at a different distance. Slow rotating crane. [THREAD] = one thin luminous coral thread of light (the encrypted message), photoreal glow, subtle bloom, never cartoonish. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulo `SENDA` · composición: escena 3D `rings` del repo

**Material real a componer:** `media/senda-film/cinema.html · escena rings`

**Sonido:** Crece la música; mismo sonido de hilo.
---

### Bloque 08 · 0:56–1:04 · 8 s · TRÁILER

**Locución (10 palabras):** «Un vecino con datos. Una Wi-Fi abierta. Alguien que viaja.»

**Prompt de Gemini:**
```
Clip length: 8 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Three quick cuts of about 2.5 seconds each: a night bus where a passenger's phone receives [THREAD] from another passenger's phone; a public library table lit by a laptop with [THREAD] slipping out through the window; a train platform with [THREAD] leaving a traveller's pocket. People from behind only. [THREAD] = one thin luminous coral thread of light (the encrypted message), photoreal glow, subtle bloom, never cartoonish. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Sonido:** Tres campanillas, una por rebote.
---

### Bloque 09 · 1:04–1:10 · 6 s · TRÁILER

**Locución (6 palabras):** «Y vuelve un recibo firmado: llegó.»

**Prompt de Gemini:**
```
Clip length: 6 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Night rooftop, a phone on a table; [RECEIPT] arrives and settles into the phone, a quiet warm light fills the room; a silhouette exhales. [RECEIPT] = one thin mint-green thread of light (the signed delivery receipt), slightly warmer and slower than the coral thread. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Sonido:** Tono cálido grave (el recibo).
---

### Bloque 10 · 1:10–1:18 · 8 s · TRÁILER

**Locución (18 palabras):** «Cada aviso de peligro se firma, se agrupa y llega al Centro listo para decidir. Una persona decide.»

**Prompt de Gemini:**
```
Clip length: 8 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. A dark emergency control room seen from behind: operators in silhouette before large dim maps, a single coral point pulsing on one map; slow dolly forward. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Composición: recorte de la tabla de incidentes de la grabación real del Centro

**Material real a componer:** `investor-next/public/media/senda-demo/SENDA-demo-real-avisos-centro.mp4`

**Sonido:** Sala en silencio; pulso de música.
---

### Bloque 11 · 1:18–1:24 · 6 s · TRÁILER

**Locución (13 palabras):** «Diez fragmentos, bastan seis. Ingeniería inspirada en las redes espaciales, en tu bolsillo.»

**Prompt de Gemini:**
```
Clip length: 6 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Slow macro of fragments of coral light assembling into one shape, then pull back to reveal a vast star field and a thin satellite orbit line. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulo `6 de 10`

**Sonido:** Barrido ascendente.
---

### Bloque 12 · 1:24–1:30 · 6 s · TRÁILER

**Locución (12 palabras):** «Diciembre de 2026. Cuatro países. SENDA: para que ningún mensaje se pierda.»

**Prompt de Gemini:**
```
Clip length: 6 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Night map of Europe from low orbit; four clusters of city lights (Spain, Sweden, Germany, Netherlands) linked by [THREAD] arcs; push-in until the arcs converge at the centre. [THREAD] = one thin luminous coral thread of light (the encrypted message), photoreal glow, subtle bloom, never cartoonish. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulos: `SENDA` · `Para que ningún mensaje se pierda` · `Diciembre 2026 · ES · SE · DE · NL`

**Sonido:** Medio segundo de silencio y golpe seco en el título.
---

### Bloque 13 · 1:30–1:39 · 9 s · C1 · El mensaje que encuentra camino

**Locución (20 palabras):** «Escribes. El mensaje se cifra en tu móvil, con claves que nacen en él. Y sale ya, sin esperar cobertura.»

**Prompt de Gemini:**
```
Clip length: 9 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Macro of fingers typing on a phone in a dark room; above the screen a small [THREAD] forms and seals into a closed ring of light (encryption), then holds. [THREAD] = one thin luminous coral thread of light (the encrypted message), photoreal glow, subtle bloom, never cartoonish. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulo `CIFRADO DE EXTREMO A EXTREMO`

**Material real a componer:** `Recorte «Cifrar y preparar» de SENDA-demo-real-mensaje-sin-red.mp4`

**Sonido:** Teclas suaves; cierre de cristal.
---

### Bloque 14 · 1:39–1:48 · 9 s · C1 · El mensaje que encuentra camino

**Locución (21 palabras):** «Sin SIM. Sin datos. Cuatro anillos de alcance: a un paso, sonido o un código QR; a decenas de metros, Bluetooth.»

**Prompt de Gemini:**
```
Clip length: 9 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. 0-5 s: two phones facing each other at arm's length on a wooden table, soft ripples of light travelling between them through the air (sound). 5-9 s: a phone held up in a dim hallway, a ring of light radiating outward (Bluetooth). Shallow depth of field. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulos `A0 · ACÚSTICO / QR · hasta 1,5 m` y `A1 · BLUETOOTH · 1–60 m`

**Material real a componer:** `Escena 3D rings del repo`

**Sonido:** Pitidos de datos muy suaves (módem acústico).
---

### Bloque 15 · 1:48–1:57 · 9 s · C1 · El mensaje que encuentra camino

**Locución (14 palabras):** «Más lejos, una pasarela o una Wi-Fi abierta. Y una troncal que cruza fronteras.»

**Prompt de Gemini:**
```
Clip length: 9 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Wide night street: [THREAD] hops from a phone in a window, to a softly blurred glowing café sign (no readable text), onward across rooftops toward the horizon and over a distant border of lights. [THREAD] = one thin luminous coral thread of light (the encrypted message), photoreal glow, subtle bloom, never cartoonish. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulos `A2 · PASARELA / WI-FI ABIERTA · 10–150 m` y `A3 · TRONCAL · global`

**Material real a componer:** `Escenas 3D rings y europe del repo`

**Sonido:** Viento; campanilla por cada salto.
---

### Bloque 16 · 1:57–2:06 · 9 s · C1 · El mensaje que encuentra camino

**Locución (12 palabras):** «El mensaje se parte en diez fragmentos, y bastan seis para reconstruirlo.»

**Prompt de Gemini:**
```
Clip length: 9 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Macro: one coral thread of light splits into ten thin strands that fan out over a dark surface; six of them glow brighter and converge into a single thread. [THREAD] = one thin luminous coral thread of light (the encrypted message), photoreal glow, subtle bloom, never cartoonish. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulo `6 de 10 · Reed-Solomon`

**Material real a componer:** `Escena 3D bearers del repo`

**Sonido:** Diez toques de cristal; uno final grave.
---

### Bloque 17 · 2:06–2:15 · 9 s · C1 · El mensaje que encuentra camino

**Locución (12 palabras):** «Cuando llega, vuelve un recibo firmado que borra las copias en circulación.»

**Prompt de Gemini:**
```
Clip length: 9 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. [RECEIPT] travels back along the path and, as it passes, faint coral copies along the way dissolve softly one by one. [THREAD] = one thin luminous coral thread of light (the encrypted message), photoreal glow, subtle bloom, never cartoonish. [RECEIPT] = one thin mint-green thread of light (the signed delivery receipt), slightly warmer and slower than the coral thread. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulo `RECIBO FIRMADO`

**Sonido:** Tono cálido; las copias se apagan con un soplo.
---

### Bloque 18 · 2:15–2:23 · 8 s · C2 · El SOS y la pasarela de un desconocido

**Locución (8 palabras):** «Tres botones: estoy bien, necesito ayuda, estoy atrapado.»

**Prompt de Gemini:**
```
Clip length: 8 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Close-up of a thumb pressing one of three large buttons on a phone held in the dark; the screen shows only three soft glows (green, amber, red) with no readable content. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Composición: captura real de la Vista sencilla con nombre ficticio «Ana»

**Material real a componer:** `Grabación de /senda (Modo fácil)`

**Sonido:** Toque suave de pantalla.
---

### Bloque 19 · 2:23–2:31 · 8 s · C2 · El SOS y la pasarela de un desconocido

**Locución (20 palabras):** «Si tú no tienes red, alguien a tu lado sí. Su móvil presta su salida y sube tu mensaje sellado.»

**Prompt de Gemini:**
```
Clip length: 8 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. A busy night bus stop; a stranger glances at their phone while [THREAD] passes from another phone into theirs and continues up toward the sky. People from behind only. [THREAD] = one thin luminous coral thread of light (the encrypted message), photoreal glow, subtle bloom, never cartoonish. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Sonido:** Ambiente de parada; campanilla.
---

### Bloque 20 · 2:31–2:40 · 9 s · C2 · El SOS y la pasarela de un desconocido

**Locución (18 palabras):** «No puede leerlo, no sabe para quién es: solo lo lleva. Y el aviso de socorro va primero.»

**Prompt de Gemini:**
```
Clip length: 9 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Close-up of a hand holding a phone on a night bus; a sealed coral capsule of light travels inside the phone and out through the window, unopened, as city lights slide by. [THREAD] = one thin luminous coral thread of light (the encrypted message), photoreal glow, subtle bloom, never cartoonish. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulo `RECIBO DE CUSTODIA · firmado`

**Sonido:** Motor de autobús; hilo suave.
---

### Bloque 21 · 2:40–2:50 · 10 s · C3 · Del aviso al Centro

**Locución (15 palabras):** «Un vecino ve una calle inundada y la reporta con su posición y su firma.»

**Prompt de Gemini:**
```
Clip length: 10 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. A flooded street at night with calm shallow water reflecting orange street lamps; a hand holding a phone at the edge of the frame; [THREAD] rises from the phone. No faces. [THREAD] = one thin luminous coral thread of light (the encrypted message), photoreal glow, subtle bloom, never cartoonish. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Composición: recorte «calle inundada» de la grabación real

**Material real a componer:** `SENDA-demo-real-avisos-centro.mp4 (0:01–0:08)`

**Sonido:** Agua en calma; goteo.
---

### Bloque 22 · 2:50–3:00 · 10 s · C3 · Del aviso al Centro

**Locución (21 palabras):** «Los reportes del mismo sitio se agrupan, se contrastan con fuentes públicas y se ordenan por gravedad: primero, quien está atrapado.»

**Prompt de Gemini:**
```
Clip length: 10 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Top-down view of a dark map-like plane: several coral threads from different points converge into a single pulsing node, which then rises above the others (prioritised). [THREAD] = one thin luminous coral thread of light (the encrypted message), photoreal glow, subtle bloom, never cartoonish. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Composición: tabla de incidentes (estado, personas, atrapados, CAP) · etiqueta `REPORTES DE PRUEBA`

**Material real a componer:** `SENDA-demo-real-avisos-centro.mp4 (0:17–0:21, recorte de la tabla)`

**Sonido:** Pulso de música.
---

### Bloque 23 · 3:00–3:10 · 10 s · C3 · Del aviso al Centro

**Locución (20 palabras):** «El Centro lo recibe en CAP 1.2, el idioma común de las alertas. Una persona del organismo decide y firma.»

**Prompt de Gemini:**
```
Clip length: 10 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. A dark control room seen from behind; a single operator in silhouette lifts a hand toward a screen glowing with one coral point; slow push-in. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulos `CAP 1.2` · `EJERCICIO`

**Sonido:** Sala en calma; firma = tono cálido breve.
---

### Bloque 24 · 3:10–3:20 · 10 s · C4 · El ojo

**Locución (19 palabras):** «Para decidir bien hay que ver bien. Un solo mapa: el agua observada, las calles y los servicios esenciales.»

**Prompt de Gemini:**
```
Clip length: 10 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Slow aerial over a river valley at blue hour; thin translucent grids of light descend over the landscape one after another, tracing water, roads and buildings. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Composición: sala de decisión con capas

**Material real a componer:** `investor-next/public/media/senda-sala-es.mp4 (0:02–0:11)`

**Sonido:** Ambiente abierto; capas = soplos.
---

### Bloque 25 · 3:20–3:30 · 10 s · C4 · El ojo

**Locución (15 palabras):** «Cada capa lleva su fuente, su licencia y su huella SHA-256. Copernicus, OpenStreetMap, datos abiertos.»

**Prompt de Gemini:**
```
Clip length: 10 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Macro slow-motion of translucent layers of light stacking like glass sheets, each with a faint glowing edge; shallow focus, cool light. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulos `Copernicus EMS EMSR773` · `OpenStreetMap (ODbL)` · `SHA-256`

**Sonido:** Capas de cristal que encajan.
---

### Bloque 26 · 3:30–3:40 · 10 s · C4 · El ojo

**Locución (18 palabras):** «DANA de l'Horta Sud: 81.080 personas en la zona, 489,5 kilómetros de calle con agua, 66 bolsas aisladas.»

**Prompt de Gemini:**
```
Clip length: 10 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Dusk aerial over a flooded town with lit windows, isolated clusters of light surrounded by still water; slow orbit. No people. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Cifras en pantalla: `81.080` · `489,5 km` · `66` · etiqueta `EJERCICIO`

**Material real a componer:** `senda-sala-es.mp4 (panel «Situación»)`

**Sonido:** Música grave; las cifras suben con contador.
---

### Bloque 27 · 3:40–3:48 · 8 s · C5 · Carretera

**Locución (12 palabras):** «Niebla, ciento veinte por hora, un segundo y dos décimas entre coches.»

**Prompt de Gemini:**
```
Clip length: 8 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Foggy motorway at night, a long chain of red tail lights fading into mist; slow low tracking shot alongside. No license plates, no brands. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulos `120 km/h` · `1,2 s`

**Sonido:** Motor lejano; niebla.
---

### Bloque 28 · 3:48–3:56 · 8 s · C5 · Carretera

**Locución (19 palabras):** «Los retrasos se suman. Con SENDA, el primer móvil detecta la frenada y avisa a todos los de detrás.»

**Prompt de Gemini:**
```
Clip length: 8 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. The same foggy motorway: one pair of tail lights brightens and the brightening cascades backward car by car; then [THREAD] leaps ahead of the cascade. [THREAD] = one thin luminous coral thread of light (the encrypted message), photoreal glow, subtle bloom, never cartoonish. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Sonido:** Cascada de frenos suaves; el hilo la adelanta.
---

### Bloque 29 · 3:56–4:05 · 9 s · C5 · Carretera

**Locución (22 palabras):** «En el modelo, de cinco coches que chocaban, choca uno. Y los avisos se cruzan con la DGT y las balizas V16.»

**Prompt de Gemini:**
```
Clip length: 9 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. The cars behind brake smoothly in time, gaps opening between them as the cascade dies out; a dawn-blue tone begins to rise over the motorway. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Escena 3D `road` · etiqueta `SIMULACIÓN` · rótulo `5 → 1`

**Material real a componer:** `Escena 3D road del repo (v16)`

**Sonido:** Alivio: la música abre.
---

### Bloque 30 · 4:05–4:15 · 10 s · C6 · La ciencia

**Locución (23 palabras):** «Una montaña no bloquea la radio: la onda se curva sobre la cresta. Unos veintidós decibelios a 868 megahercios, y SENDA lo calcula.»

**Prompt de Gemini:**
```
Clip length: 10 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Mountain ridge at blue hour with two distant radio masts; faint rings of light bend over the ridge between them. Wide, calm shot, slow push-in. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulo grande `≈ 22 dB` · `difracción en filo de cuchillo`

**Material real a componer:** `Escena 3D ridge del repo`

**Sonido:** Viento alto; rings = pings suaves.
---

### Bloque 31 · 4:15–4:25 · 10 s · C6 · La ciencia

**Locución (23 palabras):** «Con cinco medidas, el umbral exacto de la región de confianza es 199,5; la aproximación clásica daba 15. Donde hay medida, hay número.»

**Prompt de Gemini:**
```
Clip length: 10 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Macro of five small blue-white lights on a dark surface around a coral point; a large thin green ellipse of light closes around the coral point, far larger than a tiny amber one inside it. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulos `F = 199,5 · exacta` · `F ≈ 15 · aproximación`

**Material real a componer:** `Escena 3D fregion del repo`

**Sonido:** Dos tonos: agudo (15), grave y amplio (199,5).
---

### Bloque 32 · 4:25–4:33 · 8 s · C7 · Inspiraciones y rigor

**Locución (15 palabras):** «Redes espaciales tolerantes a retrasos. DakNet y DieselNet, el correo de autobús en autobús. Reed-Solomon.»

**Prompt de Gemini:**
```
Clip length: 8 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Slow macro over vintage reel-to-reel tape and a circuit board, then a dissolve to a deep-space star field with a thin orbit line. Warm-to-cool grade. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Rótulos `DTN` · `DakNet · DieselNet` · `Reed-Solomon`

**Sonido:** Cinta que gira; hum espacial.
---

### Bloque 33 · 4:33–4:40 · 7 s · C7 · Inspiraciones y rigor

**Locución (13 palabras):** «Estándares abiertos: CAP y DATEX II. Y 1.349 pruebas automáticas vigilan cada cambio.»

**Prompt de Gemini:**
```
Clip length: 7 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Slow dolly across a clean workstation at night with several monitors showing abstract green check-mark patterns (no readable text), warm lamp light. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Contador animado `1.349` pruebas automáticas

**Sonido:** Contador con clics finos.
---

### Bloque 34 · 4:40–4:50 · 10 s · CIERRE

**Locución (21 palabras):** «SENDA. Un mensaje que sale al instante y encuentra camino. Un aviso que llega con su firma. Una decisión mejor informada.»

**Prompt de Gemini:**
```
Clip length: 10 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Low-orbit view of Europe at night, [THREAD] arcs between four city clusters; slow pull-back, the lights breathe once. [THREAD] = one thin luminous coral thread of light (the encrypted message), photoreal glow, subtle bloom, never cartoonish. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Sonido:** Música plena.
---

### Bloque 35 · 4:50–5:00 · 10 s · CIERRE

**Locución (16 palabras):** «Este diciembre, el campo: España, Suecia, Alemania y Países Bajos. Para que ningún mensaje se pierda.»

**Prompt de Gemini:**
```
Clip length: 10 seconds. Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field, fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional mint-green (#34d399) highlights, slow deliberate camera movement, naturalistic lighting, volumetric haze, no handheld shake. Descent from the orbital view through thin clouds toward a quiet night town; one window lights up; a hand holds a phone; [RECEIPT] settles into it. Fade to dark. [RECEIPT] = one thin mint-green thread of light (the signed delivery receipt), slightly warmer and slower than the coral thread. No on-screen text, no logos, no brands, no license plates, no readable screens, no recognisable real people (people appear from behind, in silhouette, or in tight hand/object close-ups). Audio: ambient sound only, no dialogue, no music.
```

**Posproducción:** Tarjeta final (4 s): `SENDA` · `civic-relay-investor.vercel.app/senda` · `github.com/abrahamhl/civic-relay · licencia MIT`

**Sonido:** Resuelve en acorde abierto; fundido a silencio en 3 s.

---

## Verificación de cifras (antes de publicar)

| Dato | Origen |
|---|---|
| Apagón 28-04-2025; 90 % → 40 % | `docs/handoff/04_DESASTRES_ESPANA.md` (Infobae, laecuaciondigital) |
| DANA 29-10-2024; aviso a las 20:11 | `docs/handoff/04_DESASTRES_ESPANA.md` |
| Adamuz 18-01-2026; ≈ 45 min hasta saber del segundo tren | `docs/handoff/04_DESASTRES_ESPANA.md` (cronología publicada; sin causas) |
| 4 anillos A0–A3 y sus alcances | `packages/senda/src/echo-gateway.mjs` (`RING_SPECS`) |
| 6 de 10 fragmentos | `packages/senda/src/erasure.mjs`; `scripts/prove.mjs` (200/200) |
| ≈ 22 dB a 868 MHz | `telecom-mathematical-physics.mjs` (22,09 dB calculado) |
| F = 199,5 frente a 15 (5 medidas) | `packages/senda/src/rf-hud.mjs` (`f95p2`) |
| 1.349 pruebas automáticas | `investor-next/public/senda/estado.json` (01-12-2026) |
| 81.080 · 489,5 km · 66 bolsas | grabación `senda-sala-es.mp4` (Copernicus EMSR773) |
| Carretera 120 km/h, 1,2 s, 5 → 1 | `media/senda-film/ruta.json` (modelo: **SIMULACIÓN**) |
| DakNet (2004); DieselNet/MaxProp (2006); IETF DTN | `docs/research/MULAS_DE_DATOS_VALENCIA_2026-11-14.md`, `OSINT_MALLAS_OFFLINE_2026-11-08.md` |
| Reed-Solomon en CD y sondas | conocimiento general (añadir cita si se publica por escrito) |
| Cuatro países en diciembre de 2026 | plan del fundador (`docs/MVP_DICIEMBRE_2026.md`) |

**Fuera del pack hasta confirmar fuente:** la cifra de 1.119 fallecidos en vías interurbanas en 2025.
