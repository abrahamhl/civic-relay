# SENDA · hoja de ruta de la app (fase privada: fundador = ADMIN, hermano = OBSERVADOR_TOTAL)

Prompt de trabajo: `docs/prompts/SONNET_SENDA_APP_2026-11-23.md`. Marcar `[x]` solo con PR fusionada y verificada (poner su enlace).

## 0 · Entrega sin ordenador
- [x] Workflow: en cada fusión a master, APK (base y play) en la Release fija `senda-android-latest`, con su SHA-256 (PR #69; Release verificada)
- [x] (PR #69, verificada en producción 2026-11-23 13:34Z) Página `/senda/descargas` con el enlace y las instrucciones de instalación desde el móvil

## 1 · Roles sin servidor
- [x] Credencial de rol firmada por la clave del ADMIN (ECDSA P-256), con caducidad y revocación — núcleo `packages/senda/src/app-roles.mjs` con 11 pruebas (PR de esta sesión; falta la pantalla)
- [ ] Emparejamiento por QR entre los dos móviles — mostrar y escanear QR en Ajustes (PR #72; probado en navegador, falta en los móviles)
- [x] Pruebas: sin firma o caducada → CIUDADANO; el OBSERVADOR no edita (11/11, también revocada, manipulada, ancla ajena y reloj retrocedido)

## 2 · La web dentro de la app
- [ ] Radar, sala, simulador, ciclo, viaje y cámaras dentro de la app; sin red con instantáneas, y en vivo cuando hay red
- [ ] Menú según el rol — portada `/senda/app` con 49 módulos por secciones y candado por rol, Ajustes con dar/revocar acceso por código (PR de esta sesión; falta probar en los dos móviles)

## 2b · Ruta y avisos estilo Waze (petición del fundador, 2026-11-23)
- [ ] `/senda/ruta`: calles reales (OSM), puntos de paso, zonas dibujadas a evitar, agua observada, coche/bici/a pie, 3 alternativas, cámaras DGT cercanas, abrir en Google Maps (con paradas) o Waze (solo destino) — PR de esta sesión
- [ ] Aviso por voz sin red (reconocedor de Android + reglas `voice-report.mjs`), con confirmación — PR de esta sesión; probar en el móvil
- [ ] Más zonas además de l'Horta Sud (paquetes de calles por zona)
- [ ] Tiempo de viaje y sentido único (requieren datos con velocidades y `oneway`; hoy «no disponible»)
- [ ] Convenio con un organismo para Waze for Cities (no hay API pública)

## 2c · Comunicación entre móviles y a distancia (petición del fundador, 2026-11-23)
- [ ] Buzón Bluetooth cercano (GATT, sin Google) en la app — PR de esta sesión; probar en dos móviles
- [ ] Relé en Internet para larga distancia (Holanda → España): falta decidir alojamiento (servicio nuevo)
- [ ] Relé en tiempo real: push-on-ingest + federación en paralelo + SSE de actividad con exclusión del propio cliente y límite configurable de conexiones; medido en localhost (federación ~100–300 ms, entrega ~0,5 s, acuse ~0,1 s). Falta PR y prueba WAN.
- [ ] Wi-Fi Direct / Wi-Fi Aware para más alcance y velocidad que BLE
- [x] Chat estilo WhatsApp con el selector de contactos de Android (PR #74)
- [x] Verificación de avisos con la cámara del que pasa (PR #75; falta probar con la cámara real)
- [ ] Película: rótulo de Holanda → España corregido en el guion (PR #76); falta volver a renderizar el MP4

## 2d · Conducir (petición del fundador, 2026-11-23)
- [ ] `/senda/conducir`: cámara en el salpicadero con recuadros y avisos, velocidad, radar, DGT en vivo (play), grabación, favoritos — PR de esta sesión; probar en el coche
- [ ] Medir consumo de batería en 30 min de conducción (normal y ahorro)
- [ ] Calibrar umbrales ámbar y lateral con grabaciones reales
- [ ] Waze: solo abrir; sincronía imposible sin convenio Waze for Cities (organismo socio)
- [ ] Dashcam de uso real (2026-12-01, PR de esta sesión): grabación por segmentos escritos en disco mientras se graba (antes todo el viaje en RAM), marcas ⚑ con archivo y segundo, micro con nivel dBFS sin calibrar en la caja negra, pantalla completa con 4 botones y raíl lateral en horizontal. Probado en Chromium (vertical y horizontal); falta en el coche
- [ ] Comparar SENDA con Waze (2026-12-01): botón «Waze avisó» (anotación manual del conductor) + informe `senda-vs-waze-*.json` al guardar la caja negra (`packages/senda/src/waze-compare.mjs`, 6/6 pruebas). Es comparación de un viaje, no tasa de acierto; falta repetir en muchos viajes

## 2e · Sin red (petición del fundador, 2026-12-02)
- [ ] Alertas oficiales OAL1 de móvil a móvil con retirada firmada, lápida, caducidad y reloj de suelo (`offline-alert.mjs`); falta emitir y escuchar por BLE 5 extendido en la app Android y anclar la clave de un organismo con convenio
- [ ] Citas a ciegas por pareja + Disco (`rendezvous.mjs`); falta medir batería y deriva del reloj en móviles reales y ajustar la hora en cada encuentro
- [ ] Mapa del apagón por acuses (`outage-tomography.mjs`); falta alimentarlo con acuses reales de campo
- [ ] Auditor de promesas en la entrega (`assurance-loop.mjs`); falta conectarlo a la pantalla de mensajes
- [ ] Pantalla `/senda/sinred` (PR de esta sesión; E2E 28/28)

## 3 · Validación física real (prioridad)
- [ ] Pruebas guiadas en la app: baliza BLE, sonido, pasarela de un desconocido, DTN/.senda, arranque en coche, barrido Wi-Fi
- [ ] Resultado en JSON firmado → `evidence/field/AAAA-MM-DD/` → validador
- [ ] Kit real SE⇄NL y validador de evidencia (`docs/field/SE_NL_REAL_TEST_KIT.md`, `scripts/validate-field-evidence.mjs`); laboratorio simulado con relés reales en localhost y 7 escenarios (`packages/senda/scripts/tri-country-lab.mjs`), incluidos acuse perdido (`DELIVERED_UNCONFIRMED`) y push-on-ingest con latencia medida en localhost. Listo para ejecutar; falta evidencia física y revisión independiente.
- [ ] Resolución matemática: DP exacto con poda FSD para redundancia con plazo multi-portador (`packages/senda/src/deadline-redundancy.mjs`, 11/11 pruebas, 400 instancias contra fuerza bruta, 20.000 Monte Carlo con Reed-Solomon real); falta validación de campo y revisión independiente. Dossier: `docs/research/RESOLUCION_2026-11-29_REDUNDANCIA_CON_PLAZO.md`.
- [ ] Garantía condicional sin cobertura: flujo temporal max-flow/min-cut + cadena de custodia ECDSA P-256 (`temporal-flow.mjs`, `custody-receipt.mjs`, 19/19 pruebas). En el plan simulado, 8 KB es factible y 300 KB no; falta medir radios reales y probar con una mula. Dossier: `docs/research/RESOLUCION_2026-11-30_SIN_COBERTURA_Y_CUSTODIA.md`.
- [ ] Incertidumbre de contactos: probabilidad exacta/Monte Carlo con grupos de fallo correlacionado (`contact-uncertainty.mjs`, 7/7 pruebas); las p siguen sin calibrar. Dossier: `docs/research/RESOLUCION_2026-11-30_INCERTIDUMBRE_CONTACTOS.md`.
- [ ] Sustituir los EJEMPLO_DECLARADO por medidas (con n e intervalos) cuando haya muestras suficientes

## 3b · Capa para el 112 (software suplementario)
- [ ] Página `/senda/112` con qué es/no es, caso CAP 1.2 Exercise/Restricted reproducible, auditoría SHA-256, estados de entrega sin ticks falsos y piloto 30/60/90. Código: `scripts/demo-112-case.mjs`, `delivery-state.mjs`, `112.html`. Falta despliegue, convenio con un organismo, adaptador autenticado, certificación y campo.
- [ ] Auditoría de 5 limitaciones: `docs/product/AUDITORIA_112_5_LIMITACIONES_2026-11-30.md`; piloto: `docs/product/PILOTO_112_2026-11-30.md`.

## 4 · Escritorio para organismos (`apps/command-center`, Tauri)
- [ ] Sala, radar, cámaras, roles, auditoría encadenada, CAP, modo sin red
- [ ] Instaladores de Windows y Linux en una Release

## 5 · IA
- [ ] En el dispositivo y sin red: transcripción, resumen y clasificación (licencias verificadas)
- [ ] Asistente Claude para ADMIN y OBSERVADOR mediante proxy con la clave en el servidor y límite de gasto

## 6 · OSINT y cámaras
- [ ] Catálogo completo para ADMIN y OBSERVADOR; solo lo público para el ciudadano; registro de accesos; sin reconocimiento facial ni de matrículas

## 7 · Vigía de novedades
- [ ] `docs/research/VIGIA_NOVEDADES.md` creado el 2026-11-23 (V16, walkie 4G, Xiaomi); revisión en cada sesión
