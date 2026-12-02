---
description: "Audita si la comunicación sin red es real: separa código, mock, laboratorio y campo; señala qué falta para demostrarla."
agent: senda-truth-gate
---

Audita la afirmación "dos usuarios de SENDA pueden comunicarse sin conexión" contra el repo real.

1. Revisa `packages/senda/src/echo-gateway.mjs`, `bundle.mjs`, `nostr-mailbox.mjs`, `physical-transcoders.mjs`, `multimodal-nexus.mjs` y el cableado `app.mjs` ↔ `BleMailbox.java`/`AppActivity.java`.
2. Clasifica cada transporte:
   - `FIELD_MEASURED` solo si hay evidencia en `evidence/field/` con dispositivo, UTC, modelo y SHA.
   - `LAB_VERIFIED` si hay test reproducible (incluye mocks de red).
   - `IMPLEMENTED_UNVALIDATED` si el código existe pero no hay prueba en dispositivo.
   - `UNAVAILABLE` si depende de hardware/credenciales que no están.
3. Comprueba específicamente: BLE GATT, Wi-Fi Direct (`WifiP2pManager`), `BroadcastChannel` (mismo origen), Nostr (requiere Internet), QR/sonido, LoRa (requiere radio).
4. Revisa si existen logs reales de Suecia/España/Holanda. Si no, dilo.

Devuelve una tabla por transporte con `estado`, `archivo`, `prueba` y `qué falta`, y una frase final que el fundador pueda usar sin exagerar. Argumentos: `$ARGUMENTS`.
