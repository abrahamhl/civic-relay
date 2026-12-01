# DPIA v0 · SENDA (borrador para revisión de un DPO)

**Estado:** borrador técnico, **no revisado por un DPO**. No acredita cumplimiento del RGPD.
**Fecha:** 2026-11-30. **Base:** código de `civic-relay` en `master`; no se ha desplegado
ningún tratamiento nuevo con este documento.

## 1. Finalidades

| Finalidad | Datos | Base jurídica propuesta | Retención |
|---|---|---|---|
| Mensajería cifrada entre personas | Identidad local (par de claves), contenido cifrado, metadatos de enrutamiento (destino, caducidad, tamaño) | Consentimiento / interés legítimo en emergencias (a validar) | Cola local hasta caducidad; relé con TTL |
| Avisos de peligro y tráfico | Posición, tipo de aviso, hora, fuente y firma | Interés público / consentimiento según el caso | Caducidad del aviso (≤ 2 h por defecto) |
| Coordinación de emergencias | Credencial institucional, rol, unidad, respuestas de estado ("estoy bien", "atrapado") | Ejercicio de funciones públicas del organismo, con convenio | Según convenio; hoy solo ejercicios |
| Diagnóstico de campo | Modelo de móvil, versión de Android/app, logs, foto | Consentimiento explícito del probador | Hasta validación y anonimización |
| Cámara y sensores | Imagen/vídeo local, audio, sensores de movimiento, Wi-Fi/BLE visibles | Consentimiento por permiso en el dispositivo | Local; sin envío automático |

## 2. Datos y minimización

- **No** se almacenan MAC ni SSID en claro: el barrido usa hashes efímeros por sesión.
- **No** hay reconocimiento facial ni lectura de matrículas.
- La app **base** no declara `INTERNET`: no puede enviar datos a un servidor.
- Los avisos ciudadanos llevan firma y procedencia; un aviso no confirmado nunca se presenta
  como entrega garantizada.
- Los relés son ciegos al contenido; ven metadatos de enrutamiento.

## 3. Permisos sensibles (Android)

`AndroidManifest.xml` declara, entre otros: ubicación precisa y en segundo plano, micrófono,
cámara, grabación de pantalla, Bluetooth (scan/advertise/connect), Wi-Fi y servicio en primer
plano de ubicación. Cada uno tiene una finalidad visible en la app, pero **la variante
pública sigue pidiendo permisos que solo necesita el laboratorio** (micrófono, grabación de
pantalla y escaneo de radio). Medida pendiente: moverlos a un *flavor* `lab` y dejar la
variante pública sin `RECORD_AUDIO` ni `FOREGROUND_SERVICE_MEDIA_PROJECTION`.

## 4. Riesgos identificados

| Riesgo | Impacto | Medida actual | Medida pendiente |
|---|---|---|---|
| Suplantación de un coordinador | Órdenes falsas a teléfonos | Credencial ECDSA + ancla; órdenes remotas desactivadas en la superficie pública | PKI institucional con anclas en la compilación |
| Localización de personas vulnerables | Riesgo alto | k-anonimato (≥ 5 dispositivos) y consentimiento | DPIA específica y revisión de un DPO |
| Evidencia de campo con datos personales | Difusión no consentida | Consentimiento de ambos probadores; el validador exige firma y SHA | Consentimiento informado firmado y plazo de borrado |
| Fuga por permisos excesivos | Riesgo medio | Permisos solicitados en tiempo de uso | Flavor `lab` y revisión de `aapt dump permissions` |
| Relé abierto o abuso | DoS / correlación | Cuota por emisor, CORS cerrado por defecto y token de par | Rate limit por IP real y reserva de capacidad para SOS |
| Dependencia de una sola persona | Continuidad | Código MIT y documentación | Equipo, soporte y plan de continuidad |

## 5. Derechos de las personas

- Acceso, rectificación y supresión: al ser local-first, el usuario puede borrar la app y sus
  datos locales. Los relés deben ofrecer borrado por TTL y un contacto de privacidad.
- Los registros de coordinación y evidencia de campo requieren un procedimiento de borrado
  verificable antes de cualquier piloto real.

## 6. Qué falta para que este documento sea válido

1. Revisión y firma de un DPO independiente.
2. Registro de actividades de tratamiento y base jurídica por finalidad.
3. DPIA específica del caso «vehículo inmovilizado» y de la mensajería ciudadana.
4. Flavor `lab` con los permisos sensibles separados.
5. Procedimiento de brechas y contacto de privacidad público.

**Conclusión:** SENDA puede describirse hoy como prototipo de investigación con minimización
por diseño, pero **no** como producto conforme al RGPD ni certificado. Cualquier afirmación
de cumplimiento antes de los puntos 1–5 sería falsa.
