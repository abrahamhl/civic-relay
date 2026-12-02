# SENDA · Guion para Gemini · Película de TV (5:00) con tráiler maestro (1:30)

Fecha: 2026-12-01 · Uso: producción de planos cinematográficos con Gemini (Veo) y montaje en posproducción.
Idioma de locución: español. Prompts de Gemini: en inglés (rinde mejor).

**Estructura.** Interpreto «dentro de los 5 minutos» así: la película de TV dura 5:00 y **sus primeros 90 segundos son el tráiler**, que se exporta también como pieza independiente. Los 3:30 siguientes son la presentación maestra, capítulo a capítulo.

| Bloque | Tiempo | Qué es |
|---|---|---|
| **TRÁILER** | 0:00 – 1:30 | Gancho, patrón común, revelación, montaje de funciones, título |
| C1 · El mensaje que encuentra camino | 1:30 – 2:15 | Cifrado, cuatro anillos, Reed-Solomon, recibo |
| C2 · El SOS y la pasarela de un desconocido | 2:15 – 2:40 | Tres botones, salida prestada |
| C3 · Del aviso al Centro | 2:40 – 3:10 | Reporte firmado → incidente → CAP 1.2 |
| C4 · El ojo | 3:10 – 3:40 | Sala de decisión, DANA de l'Horta Sud |
| C5 · Carretera | 3:40 – 4:05 | La frenada que no ves, DGT y V16 |
| C6 · La ciencia | 4:05 – 4:25 | Física de radio y calibración exacta |
| C7 · Inspiraciones y rigor | 4:25 – 4:40 | Redes espaciales, DakNet, 1.349 pruebas |
| CIERRE | 4:40 – 5:00 | Diciembre de 2026, cuatro países |

---

## 0 · Biblia visual (pegar al inicio de cada prompt como `[STYLE]`)

```
[STYLE] Cinematic live-action, anamorphic 2.39:1 look, large-format digital cinema camera, shallow depth of field,
fine film grain, deep blacks, restrained teal-navy night palette with warm coral (#ff7756) accents and occasional
mint-green (#34d399) highlights, slow deliberate camera movement (dolly, crane, slow push-in), naturalistic lighting,
volumetric haze, no handheld shake. No on-screen text, no logos, no brands, no license plates, no readable screens,
no recognisable real people: people appear from behind, in silhouette, or in tight hand/object close-ups.
```

**El hilo (motivo que une todo el film).** El mensaje cifrado es un **hilo fino de luz coral**, físicamente creíble, nunca de dibujo animado. Cada camino que recorre lo dobla en un rebote. El **recibo firmado** vuelve como hilo **verde menta**. Pídelo igual en todos los planos:

```
[THREAD] A single thin luminous coral thread of light (the encrypted message), photoreal glow, subtle bloom.
[RECEIPT] A thin mint-green thread of light returning along the same path, slightly warmer and slower.
```

**Reglas de producción con Gemini**
1. Genera planos de **4–8 s**, 3 o 4 tomas por plano, y elige la mejor. Fija la apariencia con una imagen de referencia por motivo (el hilo, el móvil, el barrio) si tu versión admite imágenes de referencia.
2. **Los textos, las interfaces y las cifras se componen en posproducción**, nunca en Gemini (los modelos de vídeo deforman el texto). Las pantallas de la app son **grabaciones reales** de este repositorio (tabla de abajo).
3. Cada plano en 16:9; para las versiones verticales, deja la acción en el tercio central o genera una variante 9:16.
4. Etalonado único en DaVinci: negros profundos, un solo gris azulado. Grano 35 mm constante.
5. Los cuatro escenarios geográficos de la película son una **localidad española, una sueca, una alemana y una neerlandesa**, siempre de noche y sin rótulos legibles.

**Material real para componer (ya existe en el repo)**

| Uso | Archivo |
|---|---|
| Mensaje sin red entre dos móviles | `investor-next/public/media/senda-demo/SENDA-demo-real-mensaje-sin-red.mp4` |
| Aviso → Centro → CAP | `investor-next/public/media/senda-demo/SENDA-demo-real-avisos-centro.mp4` |
| Sala de decisión (DANA) | `investor-next/public/media/senda-sala-es.mp4` |
| Escenas 3D: anillos, Reed-Solomon, relés, cresta, región de confianza, carretera | `media/senda-film/cinema.html` (escenas `rings`, `bearers`, `europe`, `ridge`, `fregion`, `road`); renderizar sin subtítulos (`SUBS=none`) |
| Película anterior del MVP (tomas listas) | `investor-next/public/media/senda-mvp-promo-es.mp4` |

---

## 1 · TRÁILER · 0:00 – 1:30

*Tono: sobrio, urgente, luego luminoso. Música: pad grave y pulso lento; el pulso entra en T6; golpe seco y silencio de medio segundo antes del título.*

**T1 · 0:00–0:08 · El apagón**
- Gemini: `[STYLE] Night aerial of a large Mediterranean city, slow crane-down; lights drop out in waves, district by district, until only a few red mast beacons blink. Deep silence feeling.`
- VO: «28 de abril de 2025. La península se queda a oscuras.»
- Rótulo: `28 · 04 · 2025`

**T2 · 0:08–0:16 · Cobertura que no sirve**
- Gemini: `[STYLE] Extreme close-up of a hand holding a smartphone in a dark street, the glow of the screen on the fingers; the phone is face-lit but nothing happens; shallow focus on a distant dark traffic light.`
- VO: «Los móviles marcan cobertura. Los mensajes no salen.»
- Dato en pantalla: `90 % → 40 %` · «conexiones estables en pocas horas»

**T3 · 0:16–0:24 · La DANA**
- Gemini: `[STYLE] Dusk over a mountain ridge with heavy dark storm clouds, rain curtains upstream; cut to a quiet Valencian village street where it is barely drizzling, a stream beginning to rise in the dry ravine. No people.`
- VO: «Octubre de 2024. Llueve en los montes. El aviso llega a los móviles a las 20:11.»
- Rótulo: `29 · 10 · 2024 · 20:11`

**T4 · 0:24–0:32 · El tren**
- Gemini: `[STYLE] Railway line at blue hour, slow lateral tracking along the rails; inside a train carriage, a phone vibrating on a seat beside a coat, softly lit; the carriage lights flicker once. Respectful tone, no wreckage, no victims.`
- VO: «Enero de 2026. Cientos de móviles sintieron el impacto. Esa información no llegó a nadie.»
- Rótulo: `18 · 01 · 2026`

**T5 · 0:32–0:40 · El patrón**
- Gemini: `[STYLE] Three small points of light on a dark plane dim one after another, then the empty dark; extremely slow push-in.`
- VO: «Tres sucesos. El mismo patrón: la información llega tarde, o no llega.»

**T6 · 0:40–0:48 · El giro**
- Gemini: `[STYLE] A hand lifts a smartphone in a dark room; [THREAD] leaves the phone and rises into the dark, curving away. Hold on the hand, the light on the face from below (no recognisable face).`
- VO: «¿Y si cada móvil fuera parte de la respuesta?»

**T7 · 0:48–0:56 · SENDA**
- Gemini: `[STYLE] Top-down over a night town square: [THREAD] expands outward in four concentric rings of light across the square, the street and the rooftops, each ring a different distance. Slow rotating crane.`
- Composición (post): escena 3D `rings` del repo sobre este plano.
- VO: «SENDA. Un mensaje cifrado que sale al instante y encuentra camino por cualquier rebote.»
- Rótulo: `SENDA`

**T8 · 0:56–1:04 · Los rebotes**
- Gemini (tres micro-planos de 2 s): `[STYLE] A passenger on a night bus holds a phone, [THREAD] hops to the phone of another passenger. / [STYLE] A public library at night, a laptop-lit table, [THREAD] passes through the window. / [STYLE] A traveller on a train platform, [THREAD] leaves their pocket.`
- VO: «Un vecino con datos. Una Wi-Fi abierta. Alguien que viaja.»

**T9 · 1:04–1:10 · El recibo**
- Gemini: `[STYLE] Night rooftop, a phone on a table; [RECEIPT] arrives and settles into the phone, a quiet warm light fills the room. A silhouette exhales.`
- VO: «Y vuelve un recibo firmado: llegó.»

**T10 · 1:10–1:18 · El aviso y la decisión**
- Gemini: `[STYLE] A dark emergency control room seen from behind: operators in silhouette in front of large dim maps, a single coral point pulsing on one map; slow dolly forward.`
- Composición (post): recorte de `SENDA-demo-real-avisos-centro.mp4` (tabla de incidentes) en la pantalla central.
- VO: «Cada aviso de peligro se firma, se agrupa y llega al Centro listo para decidir. Una persona decide.»

**T11 · 1:18–1:24 · La ciencia**
- Gemini: `[STYLE] Slow macro of fragments of coral light assembling into one shape, then pull back to reveal a vast star field and a satellite orbit line.`
- VO: «Diez fragmentos, bastan seis. Ingeniería inspirada en las redes espaciales, en tu bolsillo.»

**T12 · 1:24–1:30 · Título**
- Gemini: `[STYLE] Night map of Europe seen from low orbit, four clusters of city lights (Spain, Sweden, Germany, Netherlands) linked by [THREAD] arcs; push-in until the arcs converge in the centre.`
- VO: «Diciembre de 2026. Cuatro países. SENDA: para que ningún mensaje se pierda.»
- Rótulo final: `SENDA` · `Para que ningún mensaje se pierda` · `Diciembre 2026 · ES · SE · DE · NL`

*Locución total del tráiler: ≈ 150 palabras para 90 s: deja respiración entre frases.*

---

## 2 · CAPÍTULOS · 1:30 – 5:00

*Transición a 1:30: la música baja a un pad cálido; título en pantalla `Cómo funciona` durante 2 s.*

### C1 · El mensaje que encuentra camino · 1:30 – 2:15
**VO:** «Escribes. El mensaje se cifra en tu móvil, con claves que nacen en él. Y sale ya: sin esperar cobertura, sin SIM, sin datos. Cuatro anillos de alcance. A un paso: sonido o un código QR. A decenas de metros: Bluetooth. Más lejos: una pasarela o una Wi-Fi abierta. Y una troncal que cruza fronteras. El mensaje se parte en diez fragmentos y bastan seis para reconstruirlo. Cuando llega, vuelve un recibo firmado que borra las copias en circulación.»
- Gemini G1: `[STYLE] Macro of fingers typing on a phone in a dark room, a small [THREAD] forming above the screen and sealing into a closed ring of light (encryption).`
- Gemini G2: `[STYLE] Two phones facing each other at arm's length on a wooden table, soft ripples of light travelling between them through the air (sound), shallow depth of field.`
- Post: escena 3D `rings` (A0–A3) y `bearers` (diez fragmentos, seis bastan); recorte real de `SENDA-demo-real-mensaje-sin-red.mp4` (botón «Cifrar y preparar»; «autenticidad verificada»).
- Rótulos: `A0 · ACÚSTICO / QR · hasta 1,5 m` · `A1 · BLUETOOTH · 1–60 m` · `A2 · PASARELA / WI-FI ABIERTA · 10–150 m` · `A3 · TRONCAL · global` · `6 de 10`

### C2 · El SOS y la pasarela de un desconocido · 2:15 – 2:40
**VO:** «Tres botones: estoy bien, necesito ayuda, estoy atrapado. Si tú no tienes red, alguien a tu lado sí. Su móvil presta su salida, sube tu mensaje sellado y no puede leerlo: no sabe para quién es. Solo lo lleva. Para quien lo presta, el aviso de socorro va primero.»
- Gemini G3: `[STYLE] A busy night bus stop; a stranger glances at their phone, [THREAD] passes from another phone into theirs and continues up toward the sky. People from behind only.`
- Post: captura real de la «Vista sencilla» (`primera-vez` / app: estoy bien · necesito ayuda · estoy atrapado) con nombre ficticio «Ana».
- Rótulo: `RECIBO DE CUSTODIA · firmado`

### C3 · Del aviso al Centro · 2:40 – 3:10
**VO:** «Un vecino ve una calle inundada y lo reporta con su posición y su firma. Los reportes del mismo sitio se agrupan en un solo incidente, se contrastan con fuentes públicas y se ordenan por gravedad: primero, quien está atrapado. El Centro lo recibe en CAP 1.2, el idioma común de las alertas. Una persona del organismo decide y firma.»
- Gemini G4: `[STYLE] A flooded street at night with calm shallow water reflecting orange streetlights, a hand holding a phone at the edge of the frame, coral [THREAD] rising from the phone. No faces.`
- Post: `SENDA-demo-real-avisos-centro.mp4`: recorte «calle inundada» + tabla de incidentes (estado, personas, atrapados, CAP/XML).
- Rótulo: `CAP 1.2` · `REPORTES DE PRUEBA` (una palabra de etiqueta, esquina inferior)

### C4 · El ojo · 3:10 – 3:40
**VO:** «Para decidir bien hace falta ver bien. La sala de decisión junta, sobre un mismo mapa, el agua observada por Copernicus, la red viaria, los servicios esenciales y los testigos. Cada capa lleva su fuente, su licencia y su huella SHA-256. En la DANA de l'Horta Sud: 81.080 personas en la zona del evento, 489,5 kilómetros de calle con agua, 66 bolsas aisladas y 9 de 57 servicios esenciales con agua.»
- Gemini G5: `[STYLE] Slow aerial over flooded farmland and orchard rows at golden hour, mirror-like water, no people, calm tone.`
- Post: `senda-sala-es.mp4` (mapa con agua observada + panel «Situación»); rótulo de fuente: `Copernicus EMS EMSR773 · OpenStreetMap (ODbL)`
- Etiqueta: `EJERCICIO` (la sala la lleva en su propia interfaz)

### C5 · Carretera · 3:40 – 4:05
**VO:** «Niebla, ciento veinte por hora, un segundo y dos décimas entre coches. Cada conductor reacciona a las luces de delante, y los retrasos se suman. Con SENDA, el primer móvil detecta la frenada y avisa a todos los de detrás. En el modelo, de cinco coches que chocaban, choca uno. Y los avisos de delante se cruzan con la DGT y las balizas V16.»
- Gemini G6: `[STYLE] Foggy motorway at night, a long chain of red tail lights; one pair brightens and the brightening cascades backward car by car, then [THREAD] leaps ahead of the cascade and warns the cars behind in time. No plates, no brands.`
- Post: escena 3D `road` (5 → 1) del repo.
- Etiqueta: `SIMULACIÓN`

### C6 · La ciencia · 4:05 – 4:25
**VO:** «Una montaña no bloquea la radio: la onda se curva sobre la cresta. Unos veintidós decibelios a 868 megahercios, y SENDA lo calcula. Al situar un emisor con cinco medidas, el umbral exacto de la región de confianza es 199,5; la aproximación clásica daba 15. Donde hay medida, hay número. Cada dato lleva su procedencia.»
- Gemini G7: `[STYLE] Mountain ridge at blue hour with two distant radio masts, faint rings of light bending over the ridge between them. Wide, calm.`
- Post: escenas 3D `ridge` (≈ 22 dB) y `fregion` (F = 199,5 frente a F ≈ 15).
- Rótulos: `≈ 22 dB` · `F = 199,5 · exacta` · `F ≈ 15 · aproximación`

### C7 · Inspiraciones y rigor · 4:25 – 4:40
**VO:** «Las redes tolerantes a retrasos de las comunicaciones espaciales. El correo que viaja de autobús en autobús, de DakNet y DieselNet. Reed-Solomon, el código de los discos y las sondas. Los estándares abiertos CAP y DATEX II. SENDA los junta en una sola capa, y 1.349 pruebas automáticas vigilan cada cambio.»
- Gemini G8: `[STYLE] Slow macro over vintage reel-to-reel tape and a circuit board, then a dissolve to a deep-space star field with a thin orbit line. Warm to cool grade.`
- Post: contador animado `1.349` sobre las escenas 3D.

### CIERRE · 4:40 – 5:00
**VO:** «SENDA. Un mensaje que sale al instante y encuentra camino. Un aviso que llega con su firma. Una decisión mejor informada. Este diciembre, el campo: España, Suecia, Alemania y Países Bajos. Para que ningún mensaje se pierda.»
- Gemini G9: `[STYLE] Same low-orbit view of Europe at night as T12, [THREAD] arcs between four city clusters; slow pull-back, the lights breathe once.`
- Rótulo final (4 s): `SENDA` · `civic-relay-investor.vercel.app/senda` · `github.com/abrahamhl/civic-relay · licencia MIT`
- Música: resuelve en acorde abierto; fundido a silencio en 3 s.

---

## 3 · Cortes para redes sociales (9:16, subtítulos quemados siempre)

| Pieza | Duración | Plan | Gancho de los 2 primeros segundos |
|---|---|---|---|
| Gancho | 15 s | T1, T3, T6, T7, T12 | «28 de abril de 2025. La península se queda a oscuras.» |
| El mensaje | 30 s | T1, T5–T9, T12 | «Tu mensaje sale aunque no haya red.» |
| El patrón | 30 s | T1–T5 + T12 | «Tres sucesos. Un mismo patrón.» |
| La ciencia | 45 s | C6 + C7 + T11 | «Una montaña no bloquea la radio.» |
| Un capítulo por pieza | 20–30 s | C1…C6 | Primera frase de la locución del capítulo |

## 4 · Locución, música y sonido
- **Voz:** cálida, cercana y firme, ritmo pausado (≈ 130 palabras/min), sin dramatismo; las fechas, a media velocidad. Sube un 5 % de energía en T6–T7 y en el cierre.
- **Música:** original (pad grave + sub + pulso a 118 BPM que entra en T6). Un solo golpe de impacto en el título T12; silencio de 0,5 s antes. Sin canciones comerciales.
- **Sonido del hilo:** campanilla de cristal suave al salir; el recibo, un tono cálido grave. Mismo sonido en toda la película.
- **Subtítulos:** ES quemados en las piezas sociales; pista ES/EN en la versión de TV.

## 5 · Verificación (obligatoria antes de publicar)

Cada cifra y afirmación del guion y su origen:

| Dato en el guion | Origen |
|---|---|
| Apagón del 28-04-2025; conexiones estables del 90 % al 40 % | `docs/handoff/04_DESASTRES_ESPANA.md` (fuentes citadas: Infobae, laecuaciondigital) |
| DANA 29-10-2024, aviso a las 20:11 | `docs/handoff/04_DESASTRES_ESPANA.md` |
| Adamuz, 18-01-2026; ≈ 45 min en reconocer el segundo tren | `docs/handoff/04_DESASTRES_ESPANA.md` (cronología publicada) · el guion no atribuye causas |
| 4 anillos de alcance (A0 < 1,5 m · A1 1–60 m · A2 10–150 m · A3 global) | `packages/senda/src/echo-gateway.mjs` (`RING_SPECS`) |
| 6 de 10 fragmentos | `packages/senda/src/erasure.mjs` (prueba en `scripts/prove.mjs`: 200/200 subconjuntos) |
| ≈ 22 dB a 868 MHz sobre cresta de 60 m (10 km entre puntos) | `telecom-mathematical-physics.mjs` (calculado: 22,09 dB) |
| F = 199,5 frente a 15 con 5 medidas | `packages/senda/src/rf-hud.mjs` (`f95p2(1)`), prueba `calibration-audit-rf.test.mjs` |
| 1.349 pruebas automáticas | `investor-next/public/senda/estado.json` (ejecución del 01-12-2026) |
| 81.080 personas · 489,5 km · 66 bolsas · 9 de 57 | Grabación `senda-sala-es.mp4` (Copernicus EMSR773 + `flood-isolation.mjs`) |
| Carretera: 1,2 s entre coches, 120 km/h, 5 → 1 | `media/senda-film/ruta.json` (modelo; **SIMULACIÓN**) |
| DakNet (Pentland, Fletcher, Hasson, 2004); DieselNet/MaxProp (Burgess et al., 2006); IETF DTN (RFC 9171) | `docs/research/MULAS_DE_DATOS_VALENCIA_2026-11-14.md`, `OSINT_MALLAS_OFFLINE_2026-11-08.md` |
| Reed-Solomon en discos y sondas | conocimiento general; añadir cita si se publica por escrito |
| Cuatro países en diciembre de 2026 | plan del fundador (`docs/MVP_DICIEMBRE_2026.md`) |

**Pendiente de confirmar antes de publicar:** la cifra de 1.119 fallecidos en vías interurbanas en 2025 (está en `ruta.json`, sin fuente oficial a la vista): se ha dejado fuera de la locución hasta confirmarla con la DGT.

**Reglas de rótulo (una palabra, esquina inferior):** `SIMULACIÓN` en los planos de modelo; `EJERCICIO` en la sala y el CAP; `REPORTES DE PRUEBA` en la grabación del Centro.

## 6 · Checklist de entrega
- [ ] 12 planos del tráiler + 9 planos de capítulo generados y elegidos (3–4 tomas cada uno).
- [ ] Ningún texto, logo, matrícula ni rostro identificable en los planos de Gemini.
- [ ] Hilo coral y recibo menta coherentes en todos los planos.
- [ ] Locución sincronizada; música y sonido del hilo mezclados a −16 LUFS.
- [ ] Tabla de verificación (§5) repasada con el fundador.
- [ ] Exportaciones: TV 16:9 (5:00), tráiler 16:9 (1:30) y cortes 9:16.
