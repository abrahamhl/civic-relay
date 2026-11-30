# SENDA · Auditoría para el 112 · 5 limitaciones y corrección

**Fecha:** 2026-11-30
**Pregunta:** ¿por qué la app no se entiende o por qué un motor no representa un caso de éxito para un inversor/112?
**Criterio:** solo se declara corregido lo que tiene código, prueba o página; lo que no, queda dicho.

| # | Limitación detectada | Evidencia | Corrección aplicada | Prueba |
|---|---|---|---|---|
| 1 | **No había una entrada única para el 112.** El contenido de 112/CAP estaba disperso en `/senda/centro`, `/senda/avisos`, `/senda/arquitectura` y documentos. Un comprador no sabía qué compra, qué no compra ni dónde empezar. | `grep` de «112» en varias páginas; no existía `/senda/112` ni ruta en `investor-next/vercel.json`. | Página **`/senda/112`** con propuesta, límites, caso, estados, piloto y evidencia; enlaces desde portada, app, estado, Vercel y service worker. | `investor-next/tests/112-page.test.mjs`; comprobación estática de ruta/SW/enlaces. |
| 2 | **El caso de éxito no estaba empaquetado ni era reproducible.** La consola `centro` tenía CAP y auditoría, pero no un caso de una pieza con evidencia y cifras verificables. | `centro.html` y `avisos.html` tienen botones CAP; no había un script único que produjera reporte → CAP → auditoría con JSON. | **`scripts/demo-112-case.mjs`**: reportes simulados → `clusterReports`/`assessIncident` → `incidentToCap` (Exercise/Restricted) → auditoría SHA-256 verificada → manipulación rechazada. Evidencia en `evidence/112/` y `senda/data/112-case.json`; la página lo muestra. | `packages/senda/tests/112-case.test.mjs` (2/2); CAP sin `<status>Actual</status>`; auditoría 7 entradas; tamper rechazado. |
| 3 | **No había contrato de estados de entrega para una UI tipo WhatsApp.** El riesgo era enseñar dos ticks azules sin acuse o llamar «entregado» a una custodia. | El chat de la app no exponía una regla formal; las pruebas hablaban de sobres y recibos, no de lo que ve el usuario. | **`packages/senda/src/delivery-state.mjs`**: `LOCAL`, `NO_PATH`, `QUEUED_PATH`, `CUSTODY`, `DELIVERED`, `EXPIRED`, `FAILED`; 0 ticks, 1 gris o 2 azules; `DELIVERED` solo con `ackVerified=true`; custodia solo con `custodyVerified=true`; terminal. La página `/senda/112` muestra el contrato. | `packages/senda/tests/delivery-state.test.mjs` (10/10), incluido «ACK sin verificar no produce dos ticks azules». |
| 4 | **No había paquete comercial/piloto para un 112.** `PROCUREMENT_GAP_2026.md` tenía hipótesis y mercado, pero no un piloto 30/60/90 con KPIs, responsabilidades y límites de compra. | `docs/research/PROCUREMENT_GAP_2026.md` y `docs/audits/INVESTOR_READINESS_STATUS.md` hablan de hueco y certificación, pero no de un plan de compra ejecutable. | **`docs/product/PILOTO_112_2026-11-30.md`** + sección «Piloto 30/60/90» en `/senda/112`: fases, KPIs, adaptador autenticado, modelo de licencia sin cifras inventadas y lo que no se promete. | `investor-next/tests/112-page.test.mjs`; enlace al dossier; sin precios no verificados. |
| 5 | **La evidencia estaba dispersa y la página `/senda/estado` podía quedar antigua.** El inversor veía una foto de tests de una versión anterior y no un mapa «probado / simulado / no medido». | `estado.html` mostraba 910/910 y fuente `22cfe77` del 22-11; la evidencia nueva estaba en `evidence/research/` y `evidence/112/`. | Sección **«Evidencia y límites»** en `/senda/112` con tabla probado/simulado/no medido y enlaces; nota de estado actual; el generador de `/senda/estado` incluye el enlace al 112. No se inventan recuentos: el estado se regenera en la compilación. | `investor-next/tests/112-page.test.mjs`; revisión de la tabla y enlaces. |

## Lo que NO se ha corregido aquí

- **Despliegue público**: el proyecto Vercel `civic-relay-investor` falló; el dominio oficial sigue sirviendo una versión antigua. Es un problema de proyecto/dominio, no del código de esta auditoría. ChatGPT tiene el relevo (`handoff/CHATGPT_WEB_HANDOFF_2026-11-30.md`).
- **Certificación ENS/ENI/Common Criteria/MCX**, revisión independiente y convenio 112: siguen pendientes.
- **Medición real BLE/Wi-Fi Direct, latencia WAN y prueba con mula**: siguen pendientes; el caso es un ejercicio declarado.
- **CAP Actual y aviso público**: bloqueados por diseño hasta que exista un adaptador autenticado del organismo.

## Criterio comercial

La propuesta no es «reemplazar el 112». Es una **capa de evidencia** que:
1. recibe reportes que hoy no llegan,
2. los agrupa y contrasta con límites explícitos,
3. entrega un CAP Exercise/Restricted con auditoría,
4. y deja la decisión y la firma al organismo.

Eso es defendible ante un comprador: se puede probar, medir y limitar sin prometer cobertura ni sustituir el CAD.
