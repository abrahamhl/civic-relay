---
description: "Genera un plan de prueba física con 2+ móviles (texto, foto, llamada) y la plantilla de logs de ruta, sin inventar resultados."
agent: senda-field-lab
---

Diseña un plan ejecutable para validar en hardware real, no una simulación.

Incluye:

1. Requisitos: 2 móviles Android, APK con SHA, Bluetooth, modo avión, sin Wi-Fi/datos, consentimiento de ambas personas.
2. Escenarios: proximidad (BLE), sonido, QR, DTN con mula, y larga distancia con pasarela autorizada. Para cada uno: pasos, qué se envía, qué se mide y criterio de éxito/fallo.
3. Plantilla JSON para `evidence/field/AAAA-MM-DD/` con: `scenario`, `utc_start`, `utc_end`, `device_a`, `device_b`, `app_sha`, `network_state`, `ring_used`, `gateway_kind`, `rssi`, `attempts`, `ok`, `fail`, `latency_ms`, `receipt`, `logs`, `evidence_level`.
4. Comandos para recoger logs (`window.sendaP2P`, `radioCaps`) y cómo adjuntarlos.
5. Regla: si no hay dispositivos en ES/NL/SE, el informe dice `NO EJECUTADO`; nunca se rellena con datos plausibles.

Entrega el plan y la plantilla, no resultados inventados. Argumentos: `$ARGUMENTS`.
