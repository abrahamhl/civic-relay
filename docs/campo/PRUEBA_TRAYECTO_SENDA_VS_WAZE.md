# Prueba de trayecto al trabajo · SENDA (dashcam + caja negra) frente a Waze

**Qué se mide:** lo que SENDA avisa y graba en un trayecto real, frente a lo que avisa Waze en **otro móvil**.
**Qué NO se mide:** no hay API de Waze; el lado Waze es lo que tú anotas al oírlo (incluye tu tiempo de reacción).
Un viaje no dice qué app es mejor: sirve para encontrar fallos y empezar a calibrar.

## Antes de salir (2 min, aparcado)
1. Móvil A (SENDA) en el soporte, **en horizontal**, enchufado al cargador del coche. Móvil B con Waze, ruta al trabajo.
2. SENDA → Conducir → «Más» → **Dashcam**. Acepta cámara y micrófono.
3. ⚙ Ajustes: 720p (menos calor y espacio), «Datos dibujados en el vídeo» ✓, **Micro** ✓, **Archivos de 5 min**.
4. ⚙ → **Montaje**: altura del soporte (mídela), para que haya distancias en metros. Sin montaje, la app no da metros (correcto: no inventa).
5. Pulsa el **botón rojo**. Arranca también la caja negra sola.

## Durante el viaje (sin mirar la pantalla)
- Waze avisa de algo → toca **W «Waze avisó»** y el tipo (Policía, Accidente, Atasco, Obras, Peligro, Radar, Corte). Si vas solo, hazlo **solo parado** o, con la voz de SENDA activada, di «marca» y anótalo al llegar.
- Algo interesante (SENDA falla, aviso falso, susto) → **⚑ Marcar**.
- No toques nada más. La pantalla debe seguir encendida (si el móvil la apaga, Android corta la cámara: límite del sistema).

## Al llegar
1. Botón rojo para parar → guarda el último archivo y el **índice** del vídeo.
2. ⚙ → **Caja negra** para cerrarla → guarda la caja negra sellada y, si anotaste avisos de Waze, **`senda-vs-waze-….json`**.
3. Todo queda en **Descargas/SENDA**:

| Archivo | Qué es |
|---|---|
| `senda-dashcam-…-p001.mp4`, `-p002…` | Vídeo por tramos de 5 min (si el móvil se cuelga, solo se pierde el tramo abierto) |
| `senda-dashcam-…-indice.json` | Tramos y **marcas** con archivo y segundo exacto |
| `senda-blackbox-….json` | Caja negra sellada SHA-256 (GPS, IMU, detector, avisos, batería, red) |
| `senda-cajanegra-….jsonl` | Fila a fila: incluye `audio` (dBFS/s), `waze`, `say` (lo que SENDA dijo), `seg` |
| `senda-vs-waze-….json` | Ambos / solo Waze / solo SENDA / quién antes (margen de reacción 3 s) |

4. Sube esos archivos a la carpeta de Drive del proyecto o pásalos a una sesión: con ellos se calibran los umbrales (ámbar/lateral, detector de choque, nivel de ruido en cabina).

## Parámetros declarados (no calibrados)
- Emparejamiento SENDA↔Waze: mismo tipo, ±120 s, ≤ 800 m; «quién antes» solo si la diferencia > 3 s. Elegidos por la app, van dentro del informe.
- Micro: **dBFS sin calibrar** (nivel digital del móvil), no dB SPL. Sirve para comparar tramos del mismo móvil, no entre móviles.

## Límites conocidos
- Con la pantalla apagada o la app en segundo plano, Android detiene la cámara del visor web.
- Con el micro en el vídeo, algunos móviles pausan el reconocimiento de voz de SENDA.
- 1080p calienta más y ocupa ~3× (8 Mbit/s frente a 2,5 Mbit/s de 720p, valores configurados en la app).
