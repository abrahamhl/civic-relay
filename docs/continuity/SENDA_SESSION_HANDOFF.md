# SENDA · handoff (2026-12-02T20:53Z · commit `71ff529` · `feat/ux-guided-app`)

## Estado de esta sesión
- **Rama:** `feat/ux-guided-app`, commit local `71ff529` (más un commit de registro).
- **Base remota:** `origin/master = 224bc49` (PR #145). La rama está **1 231 commits por detrás**; el merge directo tiene **11 conflictos** en docs/web (ver `git merge-tree`), no resueltos aquí.
- **Árbol:** limpio tras commit. Sin push todavía en el momento de escribir esta primera versión del handoff.

## Hecho y probado (unitario/local)
- **Custodia durable:** `CUSTODY` ya no se rebaja a `NO_PATH`/`QUEUED_PATH` al perder ruta (`CUSTODY_IS_DURABLE`).
- **Entrega extendida:** `HOP_ACCEPTED → HOP_STORED → GATEWAY_RECEIVED → NETWORK_SUBMITTED → DESTINATION_RECEIVED`; ACK remoto obligatorio, replay por `eventId`, reloj monotónico, `CALL_112` rechazado y auditoría de invariantes.
- **Rutas epistémicas:** `route-class.mjs` (peor salto manda; simulado nunca anunciable) y `epistemic-routing.mjs` (CGR con puerta epistémica frente a CGR puro y confianza declarada).
- **Planificación multicanal:** `planMultiBearerVerified` rechaza portadores simulados/sin evidencia; baseline etiquetado.
- **CLA:** estados separados (`SUPPORTED`…`REMOTE_CONFIRMED`); `send()` no puede declarar entrega remota; adaptadores sin sonda real fallan cerrado.
- **SVBE v1 / RFC-0001:** cabecera 54 B + carga + CRC-32, validador fail-closed y compatibilidad con sobre v2 sin reescribirlo.
- **SSE:** `maxSseBufferBytes` y `sseBacklogged`; cliente lento se corta.
- **Paridad web:** `sync-web` 246+5 módulos; SW v69 precarga los módulos nuevos; snapshots de command-center regenerados.

## Verificación ejecutada (Node 22.23.5 portátil en `/tmp`)
- Núcleo: **1395 tests, 1394 pass, 0 fail, 1 skip** (153 s).
- `packages/core` 26/26 · `senda-pci` 13/13 · `senda-relay` 17/17 · `command-center` 52/52 · `senda-live` 130/130 · `investor-next` 185/185.
- `prove.mjs` 21/21 · `claims-lint` PASS.
- Node base del entorno: 20.19.2; `senda-live` exige `node:sqlite` (`engines >=22.13`). La CI usa 22/24.

## Pendiente real
1. **Publicar:** push de `feat/ux-guided-app`; el merge a master exige resolver 11 conflictos y revisar 1 231 commits ajenos.
2. **Campo:** ninguna medición BLE/Wi-Fi Direct/acústica/LoRa/satélite. Falta hardware Android y dos procesos aislados sin Internet.
3. Calibrar las ventanas epistémicas (2/15/24 min) con evidencia real.
4. Revisar el SSE bajo clientes lentos reales y la integración de `route-class` en las pantallas.
5. No hay certificación, convenio 112 ni validación independiente.

## Reglas que siguen mandando
`CLAUDE.md`: nada inventado; simulación rotulada; sin fuente → `null`/«no medido»; `prove.mjs` y `claims-lint` antes de publicar; cada cifra con origen.
