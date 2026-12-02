# SENDA · handoff (2026-12-02T21:52Z · `master` `e2563e8` · PR #146 fusionada)

## Estado de esta sesión
- **Rama:** `master`, commit `e2563e8` (merge de la PR #146).
- **Base remota:** `origin/master = e2563e8`. La rama `feat/ux-guided-app` se reconcilió con `origin/master` (36 conflictos resueltos) y se fusionó.
- **CI:** 22/22 checks en verde (núcleo, relé, web, Android, seguridad, navegador, 4G/axe).

## Hecho y probado (unitario/local)
- **Custodia durable:** `CUSTODY` ya no se rebaja a `NO_PATH`/`QUEUED_PATH` al perder ruta (`CUSTODY_IS_DURABLE`).
- **Entrega extendida:** `HOP_ACCEPTED → HOP_STORED → GATEWAY_RECEIVED → NETWORK_SUBMITTED → DESTINATION_RECEIVED`; ACK remoto obligatorio, replay por `eventId`, reloj monotónico, `CALL_112` rechazado y auditoría de invariantes.
- **Rutas epistémicas:** `route-class.mjs` (peor salto manda; simulado nunca anunciable) y `epistemic-routing.mjs` (CGR con puerta epistémica frente a CGR puro y confianza declarada).
- **Planificación multicanal:** `planMultiBearerVerified` rechaza portadores simulados/sin evidencia; baseline etiquetado.
- **CLA:** estados separados (`SUPPORTED`…`REMOTE_CONFIRMED`); `send()` no puede declarar entrega remota; adaptadores sin sonda real fallan cerrado.
- **SVBE v1 / RFC-0001:** cabecera 54 B + carga + CRC-32, validador fail-closed y compatibilidad con sobre v2 sin reescribirlo.
- **SSE:** `maxSseBufferBytes` y `sseBacklogged`; cliente lento se corta.
- **Paridad web:** `sync-web` 263 módulos; SW v79 precarga los módulos nuevos y 112/europa; snapshots de command-center regenerados.

## Verificación ejecutada (Node 22.23.5 portátil en `/tmp`)
- Núcleo: **1555 tests, 1553 pass, 0 fail, 2 skip**.
- `packages/core` 31/31 · `senda-pci` 13/13 · `senda-relay` 22/22 · `command-center` 59/59 · `senda-live` 154/154 · `investor-next` 198/198.
- `prove.mjs` 21/21 · `claims-lint` PASS.
- Node base del entorno: 20.19.2; `senda-live` exige `node:sqlite` (`engines >=22.13`). La CI usa 22/24.

## Pendiente real
1. **Campo:** ninguna medición BLE/Wi-Fi Direct/acústica/LoRa/satélite. Falta hardware Android y dos procesos aislados sin Internet.
2. Calibrar las ventanas epistémicas (2/15/24 min) con evidencia real.
3. Revisar el SSE bajo clientes lentos reales y la integración de `route-class` en las pantallas.
4. No hay certificación, convenio 112 ni validación independiente.

## Reglas que siguen mandando
`CLAUDE.md`: nada inventado; simulación rotulada; sin fuente → `null`/«no medido»; `prove.mjs` y `claims-lint` antes de publicar; cada cifra con origen.
