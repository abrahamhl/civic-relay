# SENDA · Purple Team de producto y propagación adversaria (`PT01`–`PT05`)

- **Fecha UTC:** 2026-12-03 (remediación científica posterior a la revisión).
- **Módulo ejecutable:** `packages/senda/src/purple-team-propagation.mjs` (copia web sincronizada).
- **Consola:** `/senda/purple`.
- **Base epistémica:** `SIMULATION`. Cero emisiones RF ofensivas y cero intrusión sobre terceros. Cámara anecoica / banco multi-nodo físico: `BLOCKED: RF_ANECHOIC_AND_MULTI_NODE_HARDWARE_PENDING`.
- **Regla:** los cinco motores se conservan; se corrigen sus afirmaciones. No se presenta una puntuación heurística como garantía formal.

## 1. Qué se corrigió

| Vector | Defecto detectado | Corrección aplicada |
|---|---|---|
| PT01 | Se afirmaba que Fano llevaba automáticamente la precisión a `1/K`. | Se elimina la afirmación. `blueLinkPrecisionEstimate` es una estimación heurística bajo el modelo de metadatos declarado; `guarantee: 'NONE'`. Se modelan tiempo entre llegadas, ráfaga y tamaño de fragmento si existe; los metadatos ausentes se declaran. |
| PT02 | Los factores `0.85`, `2.4` y `150` no forman un e-proceso de Ville. | Se renombra a `HEURISTIC_PHYSICAL_CONE`. Una violación del cono es una imposibilidad bajo el modelo físico declarado, no una prueba estadística. `villeEProcessValid: false`, `falseAlarmGuarantee: 'NONE'`. La retención selectiva no cuarentena por sí sola. Se aceptan cotas de portador medidas/sustituibles e incertidumbre de distancia. |
| PT03 | La huella de 16 B no demuestra integridad del fragmento completo. | Se añade HMAC-SHA-256 sobre todos los bytes y un ataque que modifica solo bytes posteriores al byte 16. El síndrome Cauchy queda como filtro preliminar; la autenticación es obligatoria. |
| PT04 | Se inyectaba una retirada directamente en un nodo y se contaba como transmitida; no se exigía ACK. | Se modelan contactos temporales con ventana y `ack`. Solo se propaga una lápida por contactos con ACK. El puente ortogonal debe ser un contacto programado y confirmado; `retractionDirectInjections: 0`. |
| PT05 | Se anunciaba OMWU, pero `prevRowPay`/`prevColPay` no participaban. | Se identifica como Hedge/Multiplicative Weights, se eliminan las variables muertas y se compara con un solucionador LP independiente por enumeración de soportes (`gapVsLP`). |

## 2. Motores y límites

### PT01 · Enlace inter-época
- **Red:** un relé pasivo que observa tiempos y ráfagas puede resolver una asignación bipartita y re-identificar flujos aunque el HMAC rote.
- **Blue:** cuantiza ráfagas y, si se libera en lote síncrono, tiempos; inyecta chaff con tope energético.
- **Límite:** si quedan metadatos sin igualar (p. ej. tasa histórica o jitter), la fuga residual se declara. No hay garantía de anonimato.

### PT02 · Wormhole / retención selectiva
- **Red:** paquetes con firma válida pueden cruzar un enlace oculto y deformar la topografía.
- **Blue:** cono causal con cotas físicas declaradas, incertidumbre de distancia y reloj de testigos de Marzullo. Una violación dura cuarentena; la retención anómala solo se reporta.
- **Límite:** sin cotas medidas y sin cámara RF no se afirma una tasa de falsas alarmas.

### PT03 · Vampiro energético y envenenamiento Reed-Solomon
- **Red:** un fragmento corrupto entre los primeros `k` rompe `decodeShards`; probar combinaciones agota la batería.
- **Blue:** HMAC-SHA-256 por fragmento completo + cubo de julios. El síndrome Cauchy de 16 B acelera el descarte, pero no autentica.
- **Ataque de cola:** modificar bytes `> 16` pasa el síndrome y lo rechaza el HMAC (`tailAttackDetected`).

### PT04 · Eclipse de lápidas
- **Red:** un puente bizantino reenvía la alerta y descarta la retirada.
- **Blue:** Fiedler `λ₂(L)`, lease-TTL y puente ortogonal **programado con ACK**. Sin ACK no hay propagación; no se inyecta estado directamente.
- **Límite:** la conectividad espectral es una señal estructural, no una prueba de entrega.

### PT05 · Router determinista
- **Red:** un adversario que conoce el dominio elegido bloquea el portador determinista.
- **Blue:** Hedge/Multiplicative Weights sobre portadores verificados; se certifica la brecha de dualidad y se compara con un LP independiente.
- **Límite:** la matriz de pagos es declarada; no se mide interferencia real en esta sesión.

## 3. Verificación reproducible

```bash
pnpm --filter @senda/core type-check
node --test packages/senda/tests/purple-team-propagation.test.mjs
node --test packages/senda/tests-adversarial/purple-team-adversarial.test.mjs
NODE_PATH=/tmp/pw/node_modules node investor-next/scripts/senda-purple-e2e.mjs
```

- Los tests cubren el ataque de cola, la ausencia de ACK, el puente no programado, la comparación Hedge–LP y los casos degenerados.
- **Bloqueo físico:** `BLOCKED: RF_ANECHOIC_AND_MULTI_NODE_HARDWARE_PENDING`.
