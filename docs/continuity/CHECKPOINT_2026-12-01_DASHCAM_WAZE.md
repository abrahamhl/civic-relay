# Checkpoint 2026-12-01 · Dashcam real + comparación con Waze

**Entrada → Procesamiento → Validación → Salida**, para que cualquier agente (Claude, DeepSeek/OpenCode, otro) retome.

## Entrada
- Petición del fundador: arreglar pantallas flotantes que no se adaptan, dashcam real con valor de uso, micro para calibrar, caja negra, APK para el trayecto del 2026-12-02 comparando con Waze en otro móvil.
- Base: `master` 43f2c0c (incluye #130–#133). Rama: `ccr-68dcf60f-4ugs8j`. PR #136 (borrador).

## Procesamiento (qué se cambió y por qué)
| Problema medido | Corrección | Archivo |
|---|---|---|
| Grabación entera en RAM hasta parar (30 min ≈ 560 MB a 2,5 Mbit/s) | Segmentos 3/5/10 min escritos a disco mientras se graba; índice con marcas | `investor-next/public/senda/dashcam-rec.mjs`, `conducir.mjs` |
| Caja negra descartaba `voice`, `surround`, `insight`, `field_lab` | `KINDS` ampliado + `audio`, `waze`, `say`, `seg` | `packages/senda/src/blackbox.mjs` |
| Sin forma de comparar con Waze | Anotación manual + informe `senda-vs-waze/1` | `packages/senda/src/waze-compare.mjs` (+ test) |
| Dashcam 360×740: vídeo en franja de ~200 px, 13 controles | Vídeo completo, 4 botones (⚑ · REC · Waze · ⚙), cajón de ajustes | `conducir.html` |
| Dashcam 780×360: la barra tapaba la carretera | Raíl vertical a la derecha del vídeo | `conducir.html` |
| Hojas flotantes en horizontal se cortaban | `dvh`, centradas, rejilla adaptable, aviso arriba | `conducir.html` |

## Validación
- `node --test packages/senda/tests/waze-compare.test.mjs` → 6/6.
- Suite del núcleo sin `delivery-assurance.test.mjs`: 1259/1260; el fallo (`cada módulo apunta a una página…`, 62≠63) es **previo**: falla igual en master.
- Playwright/Chromium con cámara y micro simulados, vertical y horizontal: 3 segmentos h264+opus, índice, caja negra, informe Waze; 0 errores.
- Micro: medidor −17,5 dBFS frente a `ffmpeg volumedetect` −18,0 dB sobre el mismo archivo.
- **No validado**: coche real, MediaStore en Android, batería/temperatura.

## Salida
- APK firmado: Release `senda-android-latest` (lanzado desde esta rama; ver SHA en las notas de la Release).
- Guía de prueba: `docs/campo/PRUEBA_TRAYECTO_SENDA_VS_WAZE.md`.

## Siguiente (orden decidido)
1. **Trayecto real 2026-12-02** con la guía → subir `Descargas/SENDA/*` → calibrar umbrales con datos medidos.
2. **B00 reconciliar**: la rama local `feat/ux-guided-app` y los documentos `SENDA_OPPORTUNISTIC_NETWORK_MASTERPLAN.md` y `SENDA_DEEPSEEK_OPENCODE_EXECUTION_PROMPT.md` **no están en GitHub**. Hay que subirlos (`git push origin feat/ux-guided-app`) y fusionar con master SIN revertir #131–#133.
3. **B01**: partir `delivery-assurance.test.mjs` (rápido en PR, Monte Carlo completo nocturno) sin quitar aserciones.
4. Corregir el fallo previo del catálogo de módulos (62≠63).
5. **B02** congelar afirmaciones públicas; luego B03–B07 del plan maestro.

— Claude (sesión Claude Code), 2026-12-01
