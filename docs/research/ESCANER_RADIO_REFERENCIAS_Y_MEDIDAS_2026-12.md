# Escáner 3D de radio · referencias visuales y medidas reales (2026-12-01)

**Regla de diseño** (la de *Mr. Robot*, según su asesor técnico Kor Adana: «si no se puede hacer en la vida real, no sale
en la serie»): en SENDA solo se dibuja lo que el móvil **mide** o lo que el código **calcula** a partir de medidas,
con su incertidumbre a la vista.

## Referencias y cómo se traducen
| Referencia | Qué muestra | Traducción fiel en SENDA |
|---|---|---|
| *Watch Dogs* · perfilador ctOS | Ficha superpuesta de cada persona | **Ficha de aparato**: tipo inferido (con motivo y confianza), radio, señal, distancia medida, método, movimiento (estadística), visto desde… Nunca datos de la persona |
| *Watch Dogs 2* · visión NetHack | Cables y aparatos a través de las paredes | Paredes del edificio (OSM, alineadas con GPS) + emisores situados con **elipse del 95 %**; sin GPS no se dibujan paredes |
| *Mr. Robot* · herramientas reales | Terminales y paneles auténticos | Valores en monoespaciada con unidades, estado del barrido (Wi-Fi limitado por Android), χ²/σ/R² en la ficha |
| HUD de casco | Cinta de rumbo, retícula, inclinación | Cinta de rumbo y retícula **con la brújula y el giróscopo reales**; la escena se superpone a la cámara **solo con el campo de visión medido** |

Fuentes: [The Drum](https://www.thedrum.com/news/2016/06/09/meet-man-who-makes-sure-hacking-accurate-mr-robot), [Science Friday](https://www.sciencefriday.com/segments/decoding-the-hacks-of-mr-robot/), [PC Gamer · Watch Dogs](https://pcgamer.com/watch-dogs-preview-big-brother-is-watching-but-then-so-are-you), [PCGamesN · perfilador](https://pcgamesn.com/watch-dogs/watch-dogs-2-will-build-on-players-ability-to-humanise-npcs-through-profiling).

## Cómo mide distancia un móvil (y qué usa SENDA)
| Método | Precisión publicada | Con quién | En SENDA |
|---|---|---|---|
| Intensidad (RSSI) + recorrido | Metros, depende del entorno | Cualquier emisor | `locateJoint`: posición **y** modelo (P1m, n, σ) estimados juntos solo con medidas; región 95 % por test F; cobertura Monte Carlo 98 % (prueba permanente ≥ 90 %) |
| **Wi-Fi RTT 802.11mc** (tiempo de vuelo) | ≤ 2 m al 90 % a 80 MHz ([AOSP](https://source.android.com/docs/core/connect/wifi-rtt)) | Routers que lo admiten | **Hecho**: `RadioScan.startRtt` → `locateByRanges` (χ²). E2E con router de prueba: 0,21 m de error, región 1,8 m |
| **Eco acústico de dos vías** (BeepBeep) | 1–2 cm hasta > 10 m ([Peng et al., SenSys 2007](https://www.cs.purdue.edu/homes/chunyi/pubs/sensys106-beepbeep.pdf)) | Otro móvil SENDA | **Núcleo hecho** (`acoustic-ranging.mjs`, 4 pruebas: filtro adaptado sub-muestra, 3,00 m ±2 cm con relojes desalineados; sin temperatura medida da intervalo 0–35 °C). Falta el canal: ver abajo |
| UWB / Bluetooth Channel Sounding | cm + ángulo ([Android Ranging](https://developer.android.com/develop/connectivity/ranging)) | Móviles compatibles (Android 16+) | Siguiente: misma interfaz `locateByRanges` |
| **Eco GATT** (laboratorio) | Latencia y RSSI de conexión | Aparatos BLE conectables | **Hecho**: conectar sin emparejar → RSSI, servicios, fabricante/modelo (Device Information), desconectar |

## Protocolo del eco acústico entre dos móviles SENDA (para el canal offline de Deep)
1. A → B por el buzón BLE: `ECHO_REQ{sesión, fs, chirp f0/f1/dur, ventana}`.
2. Ambos empiezan a grabar; A emite su chirp; B emite el suyo tras un retardo aleatorio (los relojes no importan: se mide en muestras).
3. Cada uno detecta los dos chirps (`detectChirps`) y envía al otro `{tSelf, tOther}` en muestras.
4. Ambos calculan `twoWayDistance` (simétrico) y lo registran como **distancia medida** con su intervalo.
5. Calibración de K con 2 distancias conocidas (cinta) → `calibrateAcoustic`.

## Autocalibración en campo (sin valores supuestos)
- Paso: GPS al aire libre (≥ 15 m, precisión ≤ 8 m) o distancia con cinta.
- Campo de visión de la cámara: dos puntos con la brújula.
- Entorno de radio: aprendido de cada emisor situado (`learnEnvironment`).
- Por aparato: «Calibrar a 1 m».
- Movimiento: *t* de la pendiente del RSSI con el observador quieto y varianza frente al reposo medido de ese mismo emisor.
