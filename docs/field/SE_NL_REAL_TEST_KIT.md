# SENDA · Kit de prueba real Suecia ⇄ Países Bajos (Jorge ⇄ Abraham)

**Estado: NO EJECUTADO · sin evidencia física SE/NL.**
Fecha del kit: 2026-11-29. Este documento no afirma que la prueba se haya hecho: define cómo hacerla y cómo el validador acepta o rechaza la evidencia.

## 0. Verdad primero

- `FIELD_MEASURED` solo se escribe con dos móviles reales, países distintos, consentimiento explícito, entrega con recibo verificado, fotos y logs.
- `SIMULATED_VALIDATED` es el laboratorio de localhost (`packages/senda/scripts/tri-country-lab.mjs`). Prueba el mecanismo, no la geografía real.
- No se inventan RTT, cobertura, modelos de móvil, nombres de pasarelas ni “probado en Suecia/Holanda”.
- Un JSON solo no certifica una prueba física. El validador `scripts/validate-field-evidence.mjs` lo comprueba y se niega a marcar `FIELD_MEASURED` si falta algo.

## 1. Qué es posible y qué no

| Situación | ¿Entrega? | Tiempo | Requisito real |
|---|---|---|---|
| Jorge y Abraham sin cobertura, sin pasarela y sin mula | **NO** | — | Imposible: no hay transporte físico ni enlace troncal |
| Cada uno pasa por una pasarela en algún momento (no a la vez) | **SÍ** | minutos u horas | Una pasarela con Internet por extremo, aunque sea en momentos distintos |
| Una mula física viaja de Suecia a Países Bajos | **SÍ** | horas o días | Una persona que lleve el sobre cifrado |
| Los dos están en el mismo sitio | **SÍ** | segundos | BLE, QR o sonido; sin red |
| Llamada de voz en vivo | Solo con camino en tiempo real | — | Misma red/hotspot o ambos online; el store-and-forward no sirve para una llamada en vivo |

Frase que hay que repetir: **el código no crea cobertura**. El sobre puede esperar cifrado en un relé o en un móvil, pero en algún punto tiene que existir un transporte físico o un enlace troncal.

## 2. Material

- Dos móviles Android reales (modelo y versión de Android anotados) o PWA + APK con la misma build.
- Uno o más relés SENDA accesibles por HTTPS; comprobar `GET /health`.
- Pasarela con Internet y permiso: Wi-Fi de un vecino, biblioteca, Punto SENDA, hotspot con datos.
- Batería suficiente, cargador y reloj con hora automática.
- Cámara para fotografiar pantallas, relé y recibos; libreta para logs.
- Consentimiento de Jorge y Abraham (texto o seudónimo firmado).

## 3. Seguridad y legalidad

- Solo Wi-Fi abierta/OWE o con permiso explícito del dueño. Nada de romper contraseñas ni interceptar redes.
- No grabar a terceros sin consentimiento.
- No usar radios amateur sin licencia ni interferir comunicaciones.
- Minimizar datos personales; usar seudónimos en la evidencia pública.

## 4. Preparación

1. Instalar la misma build en los dos móviles; anotar commit y versión.
2. Crear identidad en cada móvil e intercambiar tarjetas de contacto por QR; verificar la huella en voz alta.
3. Configurar el relé en la app y comprobar `/health`.
4. Roles: Jorge (SE) envía, Abraham (NL) recibe. Después invertir.
5. Identificador de prueba: `SE-NL-2026-11-29-01` (sin palabras como `synthetic`, `mock`, `todo` o `placeholder`).
6. Activar hora automática; registrar todo en UTC.
7. En el móvil que hará de pasarela (el que tenga Internet), abrir «Modo relé ciudadano» y activar **«Actúo como pasarela voluntaria»**. Sin esa casilla, el relé no le entrega la última copia cifrada y el mensaje se queda esperando.

## 5. Prueba B · pasarela (la principal)

Esta es la prueba realista para dos personas en países distintos sin datos propios.

**Requisito previo:** el móvil que tenga Internet debe tener activada «Actúo como pasarela voluntaria» en «Modo relé ciudadano» antes de sincronizar. Es lo que permite que el relé le entregue la última copia sin borrar la suya.

1. **Jorge, sin red:** modo avión; activar solo BLE/Wi-Fi local para el intercambio cercano. Enviar un texto con foto a Abraham. Confirmar que el sobre queda “en tránsito” y anotar copias y hora UTC.
2. **Jorge, en la pasarela:** conectar la Wi-Fi permitida; confirmar que «Actúo como pasarela voluntaria» está activada; abrir SENDA; sincronizar el relé. Anotar host del relé, hora, `uploaded`, `downloaded`, bytes y `rttMs`.
3. **Comprobar el relé:** `GET /health` y anotar `items` antes y después. No afirmar entrega todavía: el relé solo tiene ciphertext.
4. **Abraham, sin red:** modo avión; ir a su pasarela; confirmar que «Actúo como pasarela voluntaria» está activada; sincronizar. Abrir el mensaje, verificar la huella de Jorge, aceptar el recibo. Anotar hora y `forMe`.
5. **Jorge, de nuevo en la pasarela:** sincronizar; comprobar que el recibo aparece y que la copia en tránsito se borra.
6. Repetir con una foto y una nota de voz. La señalización de llamada puede ir dentro de un sobre; una llamada en vivo se prueba aparte, solo si hay camino en tiempo real.
7. **Llamada en vivo (opcional):** los dos en la misma red/hotspot o ambos online; probar WebRTC. No mezclar este resultado con el store-and-forward.

### Registro de la prueba B

| Campo | Jorge (SE) | Abraham (NL) |
|---|---|---|
| Hora UTC inicio / fin | | |
| Modelo / Android | | |
| Red propia | `NONE` | `NONE` |
| Pasarela (tipo, SSID, permiso) | | |
| «Pasarela voluntaria» activada (sí/no) | | |
| Relé (host) | | |
| Mensaje (id, tipo, bytes) | | |
| Enviado / recibido / recibo | | |
| RTT (ms) | | |
| Batería antes / después | | |
| Fallos y observaciones | | |

## 6. Prueba C · mula física

1. Jorge entrega el sobre cifrado al viajero por BLE/QR.
2. El viajero viaja de Suecia a Países Bajos sin red en ningún punto.
3. Abraham recibe del viajero por BLE/QR, abre y acepta el recibo.
4. El recibo vuelve por la misma mula.
5. Anotar hora de salida, hora de llegada, persona (seudónimo) y ruta. Sin red en ningún extremo.

Si no hay viajero, no hay prueba C. No se simula una mula y se llama campo.

## 7. Control negativo obligatorio

- Los dos en modo avión, sin pasarela y sin mula.
- Enviar con TTL corto (60 s o el de la app).
- Esperar a que caduque.
- Confirmar que **no** hay entrega ni recibo; registrar `NO_PATH`.
- Este control demuestra que el sistema no finge una entrega que no existió.

## 8. Evidencia JSON

Guardar en `evidence/field/<fecha>/SE-NL-01.json`. Plantilla inicial (pendiente, no certificada):

```json
{
  "schema": "senda-field-evidence/1",
  "testId": "SE-NL-2026-11-29-01",
  "status": "PENDING",
  "geographyBasis": "PENDING_REAL_FIELD",
  "physicalValidation": "PENDING",
  "startedAt": "2026-11-29T10:00:00Z",
  "endedAt": "2026-11-29T10:00:00Z",
  "source": { "commit": "0000000000000000000000000000000000000000", "worktreeDirty": false },
  "endpoints": [
    { "name": "Jorge", "country": "SE", "device": "PENDIENTE", "android": "PENDIENTE", "deviceKind": "PHYSICAL", "network": "NONE" },
    { "name": "Abraham", "country": "NL", "device": "PENDIENTE", "android": "PENDIENTE", "deviceKind": "PHYSICAL", "network": "NONE" }
  ],
  "transport": { "mode": "B_GATEWAY", "bearer": "BLE_GATT + HTTPS", "encrypted": true },
  "message": { "id": "PENDIENTE", "kind": "PHOTO", "bytes": 1, "encrypted": true },
  "delivery": { "delivered": false, "receiptVerified": false, "rttMs": 0 },
  "gateway": { "type": "LIBRARY_WIFI", "uplink": "INTERNET", "consent": true },
  "consent": { "both": true, "notes": "PENDIENTE" },
  "evidence": { "photos": [], "logs": [] },
  "build": { "artifact": "PENDIENTE (p. ej. senda-field.apk)", "artifactSha256": "PENDIENTE" },
  "tester": { "name": "Jorge", "contact": "PENDIENTE", "signature": "PENDIENTE" },
  "limitations": ["Prueba aún no ejecutada"]
}
```

Al completar la prueba, poner el SHA-40 real del build en `source.commit` (nunca `LOCAL`), cambiar `status` a `FIELD_MEASURED`, `geographyBasis` a `REAL_FIELD`, `physicalValidation` a `MEASURED`, `delivery` a `true/true` con RTT real, rellenar modelos, pasarela, fotos y logs. Desde la auditoría independiente (P1-5), cada foto y log se declara como `{ "path": "SE-NL-01/foto.jpg", "sha256": "<sha256sum del fichero>" }` (ruta relativa a `--root`), y `build.artifactSha256` es el `sha256sum` del APK instalado en los móviles. El validador **abre cada fichero y recalcula su huella**, comprueba que `source.commit` existe en el repositorio y rechaza rutas fuera de `--root`. Validar:

```bash
node scripts/validate-field-evidence.mjs evidence/field/2026-11-29/SE-NL-01.json --root evidence/field/2026-11-29
```

El validador imprime `FIELD_MEASURED` solo si todo está completo; si falta algo, imprime `PENDING` o `INVALID` con la lista de errores. No editar el validador para “hacer pasar” una prueba incompleta.

## 9. Laboratorio simulado (no es campo)

```bash
node packages/senda/scripts/tri-country-lab.mjs
```

Escribe `evidence/field/latest.json` con estado `SIMULATED_VALIDATED`, geografía `SIMULATED_GEOGRAPHY_ON_LOCALHOST` y `physicalValidation: PENDING_REAL_DEVICES`. Cubre siete escenarios: pasarela inmediata, recogida tardía por otra pasarela, acuse perdido (el mensaje llega pero no se confirma), failover con el relé del país emisor caído, push-on-ingest con latencia medida en localhost, mula y sin camino. Usa criptografía y relés reales en localhost, pero no mide Suecia/Holanda.

## 10. Criterios de aceptación

Para una demostración, mínimo:

- Dos móviles reales en dos países distintos.
- Consentimiento explícito de ambos.
- Entrega con recibo verificado.
- Al menos una foto y un log de la prueba.
- Pasarela con Internet (modo B) o mula física (modo C).
- Fechas UTC coherentes y sin marcadores sintéticos.
- Control negativo `NO_PATH` documentado.

Si el mensaje llega pero el acuse no vuelve, el estado es `DELIVERED_UNCONFIRMED`: no se marca `FIELD_MEASURED` y no se escribe «entregado» sin recibo. El validador lo avisa y exige `receiptVerified: true` para certificar.

Para una afirmación estadística, 30 ensayos como en la puerta CSV existente. No generalizar de un ensayo a 30. La revisión independiente sigue siendo necesaria para una afirmación pública; el validador solo comprueba la estructura y la presencia de evidencia, no la veracidad de las fotos.

## 11. Limitaciones conocidas

- BLE/GATT no está validado en radios reales; el comentario del código dice “POR MEDIR en campo”.
- Wi-Fi Direct solo está detectado como capacidad; no hay `WifiP2pManager`.
- Nostr necesita Internet; no es una alternativa sin red.
- Una llamada en vivo necesita un camino en tiempo real; el store-and-forward no la sostiene.
- Los relés ven metadatos (destino, caducidad, tamaño), no el contenido.
- No hay auditoría formal de seguridad ni revisión independiente todavía.

## 12. Registro de ejecuciones

| Fecha | Test ID | Modo | Estado | Evidencia | Notas |
|---|---|---|---|---|---|
| — | — | — | `PENDING` | — | Sin ejecutar |

No añadir filas que no correspondan a una prueba real.
