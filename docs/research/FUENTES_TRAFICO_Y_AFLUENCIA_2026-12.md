# Fuentes de tráfico y afluencia · qué se puede usar de verdad (2026-12-01)

Petición del fundador: cruzar Waze, Flitsmeister, Google, Google Earth, OpenStreetMap, Apple Maps, Snapchat e Instagram
para medir afluencias y autocalibrar. Regla: CLAUDE.md §1 (nada sin fuente; lo no verificado se dice).

| Fuente | Estado en SENDA | Acceso real | Decisión |
|---|---|---|---|
| OpenStreetMap | **Integrada** (calles, rutas) | Abierta (ODbL) | Seguir |
| DGT NAP · DATEX II (ES) | **Integrada** (incidencias, cámaras) | Abierta | Seguir |
| NDW (NL) | **Integrada** (`ndw-nl.mjs`) | Abierta | Seguir |
| Tus viajes (caja negra) | **Nuevo**: `drive-autocal.mjs` aprende ruido de cabina, IMU, GPS y latencia | Tuyo, en el móvil | Base de la autocalibración |
| Malla de usuarios SENDA | Diseño | Perfiles agregados por celda, con consentimiento | H2: compartir perfiles sin trayectos |
| Waze | Solo abrir la app; comparación manual (`waze-compare.mjs`) | Convenio Waze for Cities con un organismo (ya en ROADMAP_APP 2b) | Necesita socio público |
| Flitsmeister | — | API pública: **no encontrada / no verificada** en esta sesión | Preguntar por acuerdo de datos |
| Google Maps (tráfico, «horas punta») | — | APIs de pago de Maps Platform; «horas punta» sin API oficial conocida (**no verificado**) | Solo con licencia y presupuesto |
| Google Earth / Earth Engine | Satélite ya usado vía Sentinel-2 | Earth Engine requiere registro; uso no comercial gratuito (**no verificado** hoy) | Útil para mapas de daño, no para tráfico en vivo |
| Apple Maps | — | MapKit para mostrar mapas; no exporta datos de tráfico (**no verificado**) | No aporta datos |
| Snapchat (Snap Map) / Instagram | — | Sin API de afluencia; extraer de ahí = datos personales de terceros | **NO**: incumple sus condiciones y el RGPD |

## Lo que sí da «más datos, mejor actualizados» sin riesgo
1. **Autocalibración propia** (hecha): cada viaje mejora umbrales en tu móvil.
2. **Comparación con Waze** (hecha): mide huecos de SENDA frente a Waze en tus trayectos.
3. **Malla** (siguiente): intercambio de perfiles agregados por celda (no trayectos) entre móviles SENDA por BLE/relé.
4. **Convenios**: Waze for Cities y Flitsmeister vía organismo socio; Maps Platform solo con presupuesto aprobado.
