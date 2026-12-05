# UF-04 · Propagación oportunista y grafo temporal de contactos

**Estado:** prototipo ejecutable (`opportunistic-contact-graph.mjs`). **Fecha:** 2026-12-05.

## Modelo

Cada contacto es una ventana `[startMs, endMs]` entre dos nodos con latencia, capacidad, coste,
energía, fiabilidad y dominio de fallo. El planificador temporal permite **esperar en un nodo**
(store-carry-forward) y calcula la llegada más temprana con un Dijkstra temporal determinista.

Casos cubiertos por el prototipo:

- Mula física / vehículo: A → mula (ventana 1) → B (ventana 2).
- Ventana satelital: contacto solo disponible en un intervalo.
- Contacto directo más lento frente a dos contactos con espera.
- Plazo insuperable, capacidad insuficiente y ausencia de camino.

## Comparación

| Enfoque | Estado | Límite |
|---|---|---|
| Epidemic / Spray-and-Wait | establecido | no usa ventanas ni evidencia |
| PRoPHET | establecido | predicción probabilística, no rutas multi-salto explícitas |
| Contact Graph Routing (DTN) | establecido | asume pila DTN y contactos conocidos |
| Dijkstra temporal | establecido | determinista, no modela incertidumbre |
| Este prototipo | combinación original | ventanas + evidencia + diversidad, sin ML |

## Huecos

- Sin predicción de contactos ni incertidumbre de ventana.
- Sin capacidad residual ni contención entre mensajes.
- Sin multi-path simultáneo ni entrega parcial con recuperación.
- Sin validación con horarios reales de vehículos/satélites.

## Siguiente paso

1. Incertidumbre por ventana (`pContact`, distribución de latencia).
2. Capacidad y colas por contacto.
3. Multi-path con entrega parcial y reconciliación.
4. Datos reales de pasadas satelitales / rutas de vehículos (requiere fuente y acuerdo).
