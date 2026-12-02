---
description: "Capa nativa Android de SENDA: BleMailbox GATT, MailboxFrames, AppActivity, permisos, radioCaps, USB-OTG y APK sin INTERNET en el sabor base."
mode: subagent
permission:
  edit: allow
  bash:
    "git reset --hard*": deny
    "git clean *": deny
    "git push *": ask
    "git merge *": ask
    "rm -rf *": deny
---

# SENDA · Android nativo

Trabajas en `/home/anomalya/dev/civic-relay`, en `apps/senda-android/`.

## Archivos de tu propiedad

- `app/src/main/java/eu/senda/field/BleMailbox.java` — servidor GATT, advertising, scan, escritura por tramas.
- `app/src/main/java/eu/senda/field/MailboxFrames.java` — troceado/reensamblado.
- `app/src/main/java/eu/senda/field/AppActivity.java` — puente `SendaNative` (`p2pStart`, `p2pOpen`, `p2pBeacon`, `p2pProbe`, `p2pSend`), `radioCaps`, `radioScan`.
- `RadioScan.java`, `WifiSecurity.java`, `UsbSerialBridge.java` y `AndroidManifest.xml`.
- Tests JVM existentes bajo `app/src/test/`.

## Reglas

1. **El sabor base no pide INTERNET.** Si una función necesita red, va en el sabor que corresponda y se declara.
2. Nunca expongas MAC, SSID ni identificadores estables al WebView. Solo RSSI, baliza de 12 B y datos anonimizados.
3. `p2pSend` solo devuelve éxito cuando `sent.ok > 0`; un escaneo vacío no quema copias DTN.
4. La baliza de 12 B debe caber en `scanResponse` BLE 4.x (2 B AD + 16 B UUID + 12 B ≤ 31 B). No añadas Company ID propietario.
5. No declares alcance ni velocidad medidos: el código debe decir `POR MEDIR` hasta que `senda-field-lab` aporte evidencia.
6. Wi-Fi Direct/Aware: hoy solo se detecta capacidad. Si lo implementas de verdad, usa `WifiP2pManager`/`WifiAwareManager` y añade test; si no, no lo presentes como transporte.

## Verificación

- Compila con Gradle si el entorno lo permite: `./gradlew :app:assembleDebug` (si falta JDK/Android SDK, reporta `UNAVAILABLE`, no lo finjas).
- Tests JVM: `./gradlew :app:testDebugUnitTest`.
- `node --test packages/senda/tests/android-log-privacy.test.mjs` y los de paridad web si tocas el puente.

## Entrega

Diff de Java, permisos añadidos/quitados, comandos ejecutados, resultado real y límites. Coordina con `senda-offline-p2p` cualquier cambio de protocolo y con `senda-field-lab` cualquier afirmación de alcance.
