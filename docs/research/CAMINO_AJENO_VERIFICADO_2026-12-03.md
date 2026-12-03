# Camino ajeno verificado: entregar y demostrarlo sin SENDA por el camino

**Fecha:** 03-12-2026 · **Código:** `packages/senda/src/foreign-path.mjs` · **Pruebas:** `packages/senda/tests/foreign-path.test.mjs` (21)
**Base:** todo lo de este documento está calculado por el código del repo o sale de la fuente citada. No hay datos de campo: ninguna tasa de entrega de este documento está medida.

## 1. Problema

Un contacto SENDA quiere hacer llegar un mensaje a otro contacto SENDA. Entre los dos no hay ningún nodo SENDA, solo redes ajenas: SMS, correo, apps de mensajería, Nostr, Meshtastic de terceros, papel o QR. El objetivo tiene dos partes:

1. El mensaje llega aunque se pierdan canales enteros.
2. El emisor sabe **demostradamente** qué llegó, por dónde y cuándo, y qué parte de ese camino está probada y cuál solo declarada.

## 2. Hallazgo de seguridad corregido

`erasure.mjs › createReassembler` no autentica los fragmentos. Un fragmento falso con el `id` correcto completa el grupo, devuelve datos corruptos y **bloquea** los fragmentos buenos que lleguen después.

- Reproducido en la prueba «ataque reproducido».
- `foreign-path.mjs` sella cada fragmento con AES-256-GCM bajo una clave de pareja (ECDH P-256 + HKDF-SHA-256). Un fragmento que no descifra se descarta, se cuenta por canal y nunca cierra un grupo.
- El reensamblador antiguo sigue igual en el repo y lo usan otros portadores (`bearers.mjs`). **Pendiente:** decidir si se migra o se envuelve (§7).

## 3. Lo que prueba cada red ajena sin saber nada de SENDA

| Canal | Qué prueba | Clase | Fuente | Estado en el código |
|---|---|---|---|---|
| Correo con DKIM | El dominio firmó cabeceras, cuerpo y hora `t=` | FIRMADO_POR_INTERMEDIARIO | RFC 6376; algoritmos RFC 8463 | Verificador propio, Ed25519 y RSA. **Pasa los dos vectores del RFC 8463 A.3** y falla si cambian el cuerpo, el asunto o la clave |
| SMS recibido | Hora en que el centro de SMS recibió el mensaje (TP-SCTS) | DECLARADO_POR_LA_RED | 3GPP TS 23.040 v17.2.0 §9.2.3.11 | Comprobado con el ejemplo del propio texto (UK 00000000 / 01000000 → +1 h) y con un codificador independiente |
| SMS enviado, con acuse pedido | Hora de entrega al móvil destino (TP-DT) y resultado (TP-ST) | DECLARADO_POR_LA_RED | TS 23.040 §9.2.2.3, §9.2.3.13, §9.2.3.15 | Analizador y tabla completa de TP-ST |
| Meshtastic | Saltos recorridos = `hop_start − hop_limit` | DECLARADO_POR_LA_RED (cabecera sin firmar) | `meshtastic/protobufs › mesh.proto` | `hop_start == 0` sin bitfield = DESCONOCIDO, no «directo» |
| QR, papel, texto pegado | Solo la hora de llegada al destinatario | OBSERVADO_POR_DESTINATARIO | — | — |

Límites técnicos, cada uno con su fuente:

- El remitente de un SMS (TP-OA) no está autenticado. El TP-SCTS y el TP-DT los declara el operador; un centro de SMS hostil puede mentir.
- Un nodo Meshtastic puede alterar `hop_limit`.
- DKIM prueba el dominio que firma, no la persona. Su hora `t=` la pone el firmante.

## 4. Protocolo

1. **Trocear y sellar** (`sealForeign`). Reed-Solomon k-de-n sobre GF(256) y un sobre AES-GCM por fragmento.
   - La cabecera interior va cifrada: id, k, n, índice, longitud, canal previsto, etiqueta de remitente y tipo.
   - Quien transporta un fragmento ve ruido aleatorio: no puede agrupar fragmentos ni saber destinatario o canal.
   - Sobrecarga: 50 B por fragmento (prueba estructural).
2. **Texto robusto.**
   - Formato: `SN2-<base32 de Crockford>.`
   - Tolera mayúsculas y minúsculas, espacios, guiones, U+00A0 y las confusiones O/0 e I/L/1.
   - Se extrae de dentro de un mensaje reenviado con otro texto alrededor.
   - Una trama mal cortada solo produce un rechazo, nunca un mensaje falso.
3. **Recibir** (`createForeignReceiver`). Con cualquier k fragmentos auténticos, en cualquier orden y por cualquier canal, el mensaje se reconstruye.
   - Probadas las 20 combinaciones de 3 de 6.
   - Si un fragmento llega por un canal distinto del previsto, queda anotado.
4. **Informe de entrega firmado** (`signDeliveryReport`). El destinatario firma con ECDSA P-256, por cada fragmento: índice, canal previsto, canal observado, clase de evidencia, hora y resumen de la evidencia.
   - Tamaño: 16 + 12·m + 64 B.
   - Vuelve por cualquier canal, troceado con la misma clave y `FOREIGN_KIND.REPORT`. Este es el canal bidireccional.
5. **Traza en el emisor** (`verifyDeliveryReport`).
   - Sin firma válida no hay traza. Un bit cambiado, una firma ajena o un informe de otro mensaje dan `verified:false`.
   - «Entregado» solo si el informe declara k fragmentos y el grupo completo.
   - Lo que no consta se marca **NO_CONSTA**, nunca «perdido».
6. **Estadística por canal** (`channelStats`). Cuenta recibidos y no constatados, latencias y desvíos, solo de trazas verificadas.
   - Es la entrada para `delivery-assurance.mjs › posteriorReliability`.
   - Las probabilidades salen de estas cuentas medidas, no de valores supuestos.

**Qué significa «100 % verificado».** Ninguna entrega puede afirmarse sin una firma del destinatario, y cada tramo lleva la clase de prueba que realmente tiene. **No** significa que todo mensaje llegue; eso es una probabilidad que se mide.

## 5. Hechos legales que el código aplica (no son políticas)

- **Radioaficionado:** no se permite contenido cifrado. Lo recoge `bearers.mjs` citando UIT RR art. 25.2A; el texto del artículo no se ha releído en esta sesión. `sealForeign` lo rechaza en ese canal. Lo que sí puede viajar es el informe firmado en claro.

## 6. Para el comité u órgano regulador (no bloquean el desarrollo)

1. Uso de redes de terceros sin consentimiento de sus dueños, como el canal encubierto «Send My» sobre Apple Find My (2021). Usa dispositivos ajenos. No está implementado; lo decide el comité.
2. Si los informes de entrega pueden incluir el remitente o el número del SMS, que son datos personales del destinatario.
3. Tiempo de conservación de trazas y estadísticas por canal.
4. Si se reenvían fragmentos de terceros a través de contactos SENDA que no son ni emisor ni destinatario (relevo humano).
5. Uso de cuentas de correo o de mensajería institucionales como portadores en un operativo.

## 7. No cubierto todavía (siguiente ciclo)

- ARC (RFC 8617): conserva la prueba DKIM a través de listas de correo y reenvíos. Fuente no releída en esta sesión.
- Firma Nostr (NIP-01, Schnorr secp256k1) como evidencia del autor. **Corrección (auditoría del 03-12-2026):** no hace falta implementarla; el repo ya trae `noble-secp256k1.mjs` y `nostr-mailbox.mjs › verifyEvent`. Lo pendiente es solo engancharla como clase de evidencia.
- ~~Migrar o envolver `createReassembler` (erasure/bearers) con autenticación.~~ Hecho en `shard-commit.mjs` (fragmentos comprometidos con árbol de Merkle firmado); falta que `bearers.mjs` lo use por defecto.
- Pieza web en vivo según la skill `senda-cinematic-web`.
- Medidas de campo reales por canal. Hoy no hay ninguna.

## 8. Fuentes consultadas en esta sesión

- RFC 8463, apéndice A (claves, registros DNS y mensaje firmado), texto del IETF.
- 3GPP TS 23.040 v17.2.0 (ETSI TS 123 040, 2022-05): §9.2.2.1, §9.2.2.3, §9.2.3.11, §9.2.3.13 y §9.2.3.15.
- `meshtastic/protobufs › meshtastic/mesh.proto`: campos `hop_start` y `hop_limit`.
- RFC 6376 (DKIM): canonicalización relaxed/simple, orden de selección de cabeceras y tratamiento de `b=`. Aplicado según el texto del RFC y validado con los vectores del RFC 8463.

— Asistente de Orquestación Senior (sesión de Claude Code), 03-12-2026
