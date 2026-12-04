# SENDA · Technical Limitations

**Fecha:** 2026-12-04

Este documento existe para impedir que una demo se confunda con una capacidad operativa.

## Criptografía y confianza

- No hay PKI institucional real ni anclaje de confianza externo.
- Una firma válida prueba origen criptográfico, no veracidad del contenido.
- La fiabilidad Admiralty es una valoración; no es una probabilidad calibrada.
- La corroboración depende de que el linaje de fuentes esté declarado correctamente.
- Las claves privadas pueden robarse; no hay HSM ni custodia hardware validada.

## Transporte y persistencia

- El E2E usa HTTP loopback; no usa radio, satélite, Meshtastic, BLE ni Wi-Fi Direct reales.
- SQLite WAL requiere Node ≥22 (`node:sqlite`). El navegador usa IndexedDB, con capacidades distintas.
- Los sellos SHA-256 por fila detectan corrupción accidental; un atacante con escritura directa
  en la base puede recalcularlos.
- La retención, cuota y propagación de revocaciones son locales al nodo; no hay sincronización
  global verificada.
- El relé de producción y los nodos de prueba no son la misma cosa.

## Sandbox OSINT

- El Worker aporta aislamiento de disponibilidad (timeout, memoria) y separación de datos.
- No es una frontera de seguridad frente a código nativo hostil.
- Solo deben ejecutarse parsers cerrados y versionados, nunca código de terceros.

## Device Assist

- No hay app nativa Android/iOS terminada que aplique los permisos del SO.
- La simulación no ejercita permisos reales de cámara, Bluetooth o micrófono.
- La autoridad institucional depende de credenciales y roles que no están conectados a una PKI real.

## Web

- La corrección del Ojo está en el repositorio, probada en Chromium loopback y verificada por HTTP
  en producción el 2026-12-04 (`SAMEORIGIN`, `frame-ancestors 'self'`).
- No se ha validado en un móvil físico ni en todos los navegadores.
- No se han auditado visualmente todas las rutas en esta sesión; existen auditorías previas en `audit/site-qa/`.

## Datos y fuentes externas

- Las integraciones con DGT, V16, cámaras, satélites o servicios de emergencia requieren API,
  autorización y contrato; no se inventan.
- Los datos públicos pueden estar retrasados, incompletos o ser contradictorios.
- No se afirma interoperabilidad con DENM/C-ITS/DGT 3.0 sin ASN.1 y PKI.

## Validación

- No hay ensayos de campo, hardware ni radio.
- No hay validación institucional ni certificación.
- Los resultados de simulación no son medidas de rendimiento real.
- TRL 4 es el máximo justificable en los subsistemas de software mejor probados.

## PR #150

- La PR sigue abierta, en borrador y conflictiva.
- Se ha portado una parte (CBOR/COSE/BLAKE2b/SendaBundle) con tests.
- El resto se mantiene documentado como candidato, no como capacidad integrada.
