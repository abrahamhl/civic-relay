# SENDA · Threat Model (software)

**Fecha:** 2026-12-04
**Alcance:** núcleo de eventos, confianza, transporte autenticado, persistencia DTN y correlación de anomalías.
**Fuera de alcance:** seguridad física de servidores, PKI institucional real, radios y teléfonos físicos.

## Activos

- Integridad y autenticidad de mensajes y eventos.
- Confidencialidad de contenido y metadatos.
- Disponibilidad del almacén DTN y del relé.
- Confianza del operador en lo que muestra la consola.
- Claves de origen, relé, destinatario y titular del dispositivo.
- Evidencia y cadena de auditoría.

## Actores hostiles

- Relay no autorizado o comprometido.
- Dispositivo con clave robada o revocada.
- Fuente que copia información de otra y simula corroboración.
- Atacante que inyecta fragmentos falsos o altera metadatos.
- Atacante que intenta agotar memoria, disco o CPU.
- Campaña coordinada de reportes similares.
- Observador que intenta enmarcar el Ojo de SENDA desde otro origen.

## Matriz de amenazas

| Amenaza | Vector | Mitigación implementada | Evidencia | Riesgo residual |
|---|---|---|---|---|
| Suplantación de origen | Firma inválida o clave ajena | ECDSA P-256 sobre cabecera canónica; `verifyAuthenticatedShardPacket` | `p0-hop-dtn-sandbox-assist.test.mjs` | Robo de clave no resuelto sin PKI/HSM |
| Manipulación de fragmento | Byte alterado | Prueba de Merkle por fragmento | Test P0 + E2E | Relé puede aceptar el paquete ciego; el destinatario lo rechaza |
| Manipulación de metadatos de salto | Inflar TTL o saltos | Cadena de custodia firmada, TTL monotónico, `hopIndex` creciente | Test P0 + E2E | Relojes reales no validados en campo |
| Relé no autorizado | Relay desconocido | `relayKeyring` + rechazo `UNKNOWN_RELAY_KID` | Test P0 + E2E | Gestión de confianza de relés es local |
| Replay / equivocación | Reenviar `(sender, seq)` | Guarda `(sender_kid, seq)` con digest en SQLite | Test P0 `EQUIVOCATION_REJECTED` + E2E | Ventana de retención limitada |
| Auto-ACK o ACK falso | Relé o emisor firma recibo | `SELF_ACK_PROHIBITED`, `SIGNER_NOT_INTENDED_RECIPIENT`, firma del destinatario | Test P0 + E2E | Clave del destinatario comprometida |
| Fuente revocada | Credencial revocada | `revokedAtMs` en el motor de confianza; revocaciones en DTN | `trust-evidence-engine.test.mjs` | Propagación de revocación entre nodos es local |
| Cámara de eco | Varias fuentes copian del mismo origen | Raíces independientes + `ECHO_CHAMBER` | `trust-evidence-engine.test.mjs` | Linaje declarado manualmente |
| Contradicción silenciosa | Dos versiones incompatibles | `CONTESTED`, versiones preservadas | `anomaly-intelligence.test.mjs` | El operador debe revisar |
| Agotamiento de memoria/CPU en parser | Parser hostil o bucle infinito | Worker con timeout y límites | Test P0 | Worker no es frontera de seguridad nativa |
| Corrupción del almacén | Fila alterada o escritura truncada | Sellos SHA-256 por fila, WAL, rollback | Test P0 | Un atacante con escritura directa puede recalcular sellos |
| Cuota de almacenamiento | Inundación de mensajes | `maxStorageBytes`, cuota por destinatario/IP en relé | Tests de relé y DTN | Ajuste operativo pendiente |
| Framing cross-origin del Ojo | iframe desde otro origen | `X-Frame-Options: SAMEORIGIN`, `frame-ancestors 'self'` | `senda-eye-embed-browser-smoke.mjs` + evidencia Chromium | Despliegue HTTP verificado el 2026-12-04; falta validación en móviles físicos |
| Campaña coordinada de reportes | Textos casi iguales desde claves distintas | `detectCoordination` (MinHash/LSH) + anomalía para revisión | `anomaly-intelligence.test.mjs` | Umbrales decididos por comité; no bloqueo automático |

## Propiedades de seguridad que NO se afirman

- No hay PKI institucional ni anclaje de confianza externo.
- No hay validación física de claves ni de dispositivos.
- El sandbox OSINT no es una frontera de seguridad frente a código nativo hostil.
- Los sellos SHA-256 del DTN detectan corrupción, no impiden a un atacante con escritura directa
  recalcular los sellos.
- Una firma válida no demuestra que el contenido sea cierto.

## Pruebas adversariales existentes

- `packages/senda/tests/p0-hop-dtn-sandbox-assist.test.mjs`
- `packages/senda/tests/e2e-transport-dtn-harness.test.mjs`
- `packages/senda/tests/anomaly-intelligence.test.mjs`
- `packages/senda/tests/trust-evidence-engine.test.mjs`
- `packages/senda/tests/erasure-reassembler-hardening.test.mjs`
- `packages/senda/tests/purple-team-propagation.test.mjs`
- `investor-next/tests/senda-eye-embed-security.test.mjs`
