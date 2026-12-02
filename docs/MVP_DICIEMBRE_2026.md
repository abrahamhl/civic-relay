# SENDA · MVP de diciembre 2026: mensajería de emergencia que se abre camino por cualquier rebote

Fecha: 2026-12-01 · Estado: **PROPUESTA para aprobar por el fundador** · Plataforma: **solo Android** (decisión del fundador, 01-12-2026).
Regla de base: `CLAUDE.md` §1. Nada de este documento afirma que una prueba de campo esté hecha: hoy **no hay ninguna medida en dispositivos reales entre países**.

## 1. Qué es el MVP en una frase

Un móvil Android con SENDA **envía al instante** un mensaje cifrado (o un SOS) sin necesitar SIM, datos ni redes guardadas. El mensaje sale ya cifrado y en cola, y **se abre camino solo por el primer punto de rebote que aparezca**: otro móvil SENDA cerca, el móvil de un desconocido que presta su salida, una Wi-Fi abierta, un voluntario con Internet, una persona que viaja… Llega al destinatario en otro país y vuelve un recibo firmado (✓✓).

Lo que **no** promete (física, no software): si entre emisor y destinatario no existe en ningún momento **ningún** portador (ni radio cercana, ni persona, ni Internet en ningún punto), el mensaje no puede llegar. Ninguna aplicación puede. SENDA lo deja cifrado y listo, y lo entrega en cuanto aparece el primer rebote.

## 2. Alcance: tres funciones de máximo valor

| # | Función | Por qué es la de más valor | Estado en código | Estado en dispositivo real |
|---|---|---|---|---|
| 1 | **Mensaje cifrado con eco por cualquier rebote**, con ✓ custodia y ✓✓ entrega | Es lo único que WhatsApp, Waze y Google Maps no hacen: funciona cuando falla la red | `echo-gateway.mjs` (4 anillos), `stranger-gateway.mjs`, `nostr-mailbox.mjs`, `relay-client.mjs`, relé federado `packages/senda-relay`, buzón BLE `BleMailbox.java`, con pruebas en verde | **No medido** |
| 2 | **SOS / «estoy bien» a mis contactos**, con posición si la hay | Es el caso de uso que entiende cualquiera y el que pide un 112 | Sobre de prioridad SOS en el mismo transporte | **No medido** |
| 3 | **Aviso de peligro firmado → incidente agrupado → CAP 1.2 para un organismo** | Es la pieza que convierte SENDA en candidato a los sistemas oficiales | `/senda/avisos` + Centro (verifica, agrupa, prioriza, exporta CAP restringido) | Probado en navegador; **sin convenio** con ningún organismo (CAP marcado `Exercise`) |

Fuera del MVP (siguen en el repo como demostración, sin bloquear diciembre): conducir/DGT, escáner 3D, fuego, drones, satélite, bóveda de defensa (ya separada de la app civil, PR #140).

## 3. La escalera de rebotes (el enrutador)

Orden del MVP: **gratis y sin aparatos primero**; los módulos de pago o con convenio se enchufan después sin cambiar el núcleo (`bearers.mjs` ya admite cualquier portador nuevo).

| Anillo / portador | Alcance nominal | ¿Necesita SENDA el otro? | Coste | Código | Medida real | Para medir en campo |
|---|---|---|---|---|---|---|
| 0 · Sonido (módem acústico), QR, archivo `.senda` | < 1,5 m | Sí (o leer el QR) | 0 | ✅ con pruebas | no medido | tasa de éxito y tiempo a 0,5 y 1 m |
| 1 · Bluetooth LE GATT (buzón + baliza) | decenas de m (nominal 1–60 m) | Sí | 0 | ✅ `BleMailbox.java` | **no medido** | alcance real interior/exterior, tiempo de descubrimiento, batería |
| 2a · Pasarela de un desconocido con datos (presta su salida, no puede leer) | decenas de m | Sí (el que presta) | 0 | ✅ `stranger-gateway.mjs` | no medido | descubrimiento, sello de trabajo, recibo de custodia |
| 2b · Wi-Fi abierta / OWE | ~10–150 m | **No** | 0 | ✅ detección pasiva (`WifiSecurity.isOpen`) | no medido | ver la nota de Android más abajo |
| 2c · Persona sin SENDA que reenvía a mano (QR/texto por su WhatsApp, SMS o correo) | — | **No** | 0 | ✅ `physical-transcoders.mjs` | no medido | tiempo y tasa de éxito con personas reales |
| 3 · Troncal cegada: relés Nostr públicos + relés SENDA federados | global | No (solo los extremos) | 0 (públicos) / ver §4 | ✅ | laboratorio localhost (`tri-country-lab.mjs`) = **SIMULATED_VALIDATED**, no campo | latencia extremo a extremo ES⇄SE⇄DE⇄NL |
| Mula física (DTN, de mano en mano) | lo que viaje la persona | Sí (la mula) | 0 | ✅ | no medido | horas/días; solo si hay viajero real |
| Módulo: SMS / satélite directo al móvil | — | — | operador | parcial | no verificado | exige SIM o servicio del operador: **fuera del requisito «sin SIM»** |
| Módulo: LoRa Meshtastic | km, local | Nodo LoRa | hardware | ✅ formato | no medido | fase 2 |
| Módulo: Iridium / dispositivo satélite | global | Aparato | suscripción | parcial | no verificado | fase 2, módulo de pago |

**Nota de Android sobre la Wi-Fi abierta (2b), verificada en la documentación oficial:**
- Desde Android 10 una app puede *sugerir* redes abiertas con `WifiNetworkSuggestion`, pero el sistema avisa al usuario y es el sistema quien decide a cuál conectarse ([Android Developers, Wi-Fi suggestion API](https://developer.android.com/develop/connectivity/wifi/wifi-suggest)).
- Las redes con portal cautivo exigen que el usuario inicie sesión ([Captive portal API](https://developer.android.com/about/versions/11/features/captive-portal)).

Conclusión honesta: **un toque del usuario** para aceptar la red y, si hay portal, aceptar sus condiciones. SENDA no se conecta a escondidas ni salta portales: sería ilegal o contrario a las normas del sistema.

**Corrección de transporte aplicada (2026-12-01):** el filtro de red del APK (`NetAllow`) bloqueaba con 404 el relé HTTP de SENDA, porque su host no estaba en la lista. Ahora permite **solo** las rutas exactas de la API del relé (`/sync`, `/health`, `/events`, `/nostr-sync`) por HTTPS en el puerto 443, en el host que se configure. El contenido va cifrado de extremo a extremo. `NetAllowTest`: 39/39 en la JVM. Los WebSocket Nostr no pasan por ese filtro (según el comportamiento documentado de WebView; **no verificado en dispositivo**).

**Corrección de veracidad aplicada (2026-12-01):** las probabilidades `p` de `bearers.mjs` son previos de planificación **sin fuente**. Desde este commit, `planMultiBearer` devuelve `basis: 'SIMULATION'` salvo que quien llama aporte las `p` medidas de todos los portadores usados (`basis: 'MEASURED'`). Prueba: `packages/senda/tests/bearers-basis.test.mjs`. Las `p` reales saldrán de las pruebas de campo (§6).

## 4. Opciones para el relé (de gratis a módulo de pago)

Sin un relé alcanzable, la pasarela oportunista funciona dentro de un país pero **no entre países** salvo por los relés Nostr públicos. Opciones, de más barata a más cara (precios consultados el 01-12-2026; **confírmalos tú antes de contratar**):

| Opción | Coste | Ventajas | Riesgos | Fuente |
|---|---|---|---|---|
| A · Solo relés Nostr públicos (ya en el código) | 0 € | Funciona hoy, sin servidor | Terceros sin garantía; pueden filtrar o borrar; débil ante instituciones | — |
| B · Cloudflare Workers + Durable Objects (plan gratuito) | 0 € | El plan gratuito permite Durable Objects con SQLite, 100.000 peticiones/día y 5 GB | Hay que **portar** el relé (hoy es Node con disco) a Workers; límite diario; proveedor estadounidense (revisar RGPD) | [Precios DO](https://developers.cloudflare.com/durable-objects/platform/pricing), [límites](https://developers.cloudflare.com/durable-objects/platform/limits), [changelog 2025-04-07](https://developers.cloudflare.com/changelog/2025-04-07-durable-objects-free-tier) |
| C · Oracle Cloud «Always Free» (ARM) | 0 € | VM real: el `compose.yaml` + Caddy del repo funcionan tal cual | Oracle redujo el cupo gratuito a 2 OCPU / 12 GB en 2026; suele faltar capacidad; puede suspender instancias | [Oracle Always Free](https://docs.oracle.com/iaas/Content/FreeTier/resourceref.htm), [InfoQ 07-2026](https://infoq.com/news/2026/07/oracle-cloud-free-tier-limits/) |
| D · VPS europeo barato (Hetzner u OVH), uno por país o uno federado | ≈ 4–6 €/mes por servidor según fuentes secundarias **contradictorias** (Hetzner renombró CX22 → CX23 y subió precios en 2026) | Soberano, en la UE, el despliegue del repo funciona tal cual; es lo que pedirá una institución | Coste mensual; administración | [Hetzner cost-optimized](https://www.hetzner.com/cloud/cost-optimized), [Better Stack 2026](https://betterstack.com/community/guides/web-servers/hetzner-cloud-review/) |
| E · Relé operado por el organismo (on-premise) | lo paga el organismo | Encaja con la venta institucional (módulo de suscripción o licencia) | Requiere convenio | — |

**Recomendación para diciembre:** **A + D** en paralelo. A para el coste cero desde ya; D con un único VPS europeo federado con A, para tener métricas propias y una respuesta seria ante instituciones. B y C como alternativas gratuitas si no quieres pagar nada (B exige portar código: unos días de trabajo; C depende de la capacidad disponible). E es el modelo de negocio institucional.

## 5. Bloqueos que solo puede resolver el fundador

| # | Bloqueo | Por qué bloquea | Acción |
|---|---|---|---|
| 1 | **Clave de firma del APK** | El APK publicado está firmado con la clave de pruebas pública (`senda-test`). Cualquiera podría firmar una «actualización» que se instale encima. Además ese APK es anterior al escáner y a las últimas correcciones | Crear una clave de publicación y guardarla en los secretos de GitHub; después borro la release antigua y publico una nueva con el commit del MVP |
| 2 | **Relé (§4)** | Sin relé propio, la prueba entre países depende de terceros | Elegir A / B / C / D; si D, contratar y darme acceso |
| 3 | **Testers y móviles** | El validador exige modelo, versión de Android, país, consentimiento y firma de cada uno | Lista: seudónimo, país (ES/SE/DE/NL), modelo y versión de Android |
| 3b | **APK correcto para testers** | La versión *base* no tiene permiso INTERNET (por diseño): no puede usar Wi-Fi abierta, pasarelas ni relés. Para el MVP, los testers instalan la versión **play** | Confirmar que se reparte el APK *play* |
| 4 | **Consentimiento** | RGPD y regla del kit | Que cada tester firme el texto de consentimiento del kit |

## 6. Plan de pruebas de campo (solo móviles reales; evidencia → `evidence/field/AAAA-MM-DD/` → `scripts/validate-field-evidence.mjs`)

El validador ya acepta ES, SE, DE y NL (actualizado hoy) y **se niega** a marcar `FIELD_MEASURED` si falta cualquier dato (comprobado: rechaza el archivo de laboratorio).

| Fase | Prueba | Dónde | Criterio de aceptación (se mide, no se supone) |
|---|---|---|---|
| F1 | Cercanía sin red: sonido, QR, BLE, entre 2 móviles en modo avión | cada país | ≥ 20 intentos por vía; tasa de éxito, tiempo y distancia anotados |
| F2 | Pasarela de un desconocido: el móvil A (modo avión) entrega a B (con datos); B sube; C (otro país) recibe | ES⇄SE primero | Recibo ✓ de custodia y ✓✓ de entrega verificados; RTT medido |
| F3 | Wi-Fi abierta real (biblioteca, estación) con un toque del usuario | cada país | Tiempo desde «a la vista» hasta «subido» |
| F4 | Persona sin SENDA reenvía por su propia app | cualquiera | El destinatario abre e importa el sobre; tiempo total |
| F5 | Malla de 4 países a través del relé (§4) | ES, SE, DE, NL | Matriz de latencias ida/vuelta con n y percentiles; las `p` medidas sustituyen a los previos de `bearers.mjs` |
| F6 | Mula física (si hay viajero) | SE → ES | Horas de tránsito; recibo de vuelta |

## 7. Calendario hasta el 31-12-2026 (propuesto)

| Semana | Entregable |
|---|---|
| 01–07 dic | Cerrar la auditoría (PR #140): experiencia guiada, mapas, calibración, QA. Clave de firma + APK nuevo. Relé elegido y desplegado |
| 08–14 dic | F1–F3 en ES y SE; corrección de lo que falle en BLE y Wi-Fi |
| 15–21 dic | F2, F4 y F5 entre ES, SE, DE y NL; `p` medidas en el enrutador |
| 22–31 dic | Informe de evidencia firmado + demo para inversor e institución con datos de campo reales |

---
Autoría: sesión de auditoría 2026-12-01 (Claude, orquestación). Entrada → procesamiento → validación → salida: cualquier agente puede retomarlo desde aquí y desde `docs/CUMPLIMIENTO.md`.
