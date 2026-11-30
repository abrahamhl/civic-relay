# SENDA / Civic Relay — Auditoría due diligence y plan de remediación

> **Documento:** especificación de remediación lista para DeepSeek + OpenCode.
> **Repositorio auditado:** `https://github.com/abrahamhl/civic-relay`, rama `master`, commit **`1f215f12a62a1901b673020fdea35c8b3bd51370`** (30-11-2026).
> **Fecha de la auditoría:** 30-11-2026. **Auditor:** Claude (Opus 5.5), en un comité simulado de 20 perspectivas. **Repositorio no modificado.**
> **Firma de cambios:** `AUD-2026-11-30 · v1.1 · Claude`. **v1.1:** remediación aplicada en la rama `fix/audit-2026-11-30` (ver §20).

---

## Índice

- [0. Ficha técnica y límites de acceso](#0-ficha-técnica-y-límites-de-acceso)
- [1. Resumen ejecutivo sin marketing](#1-resumen-ejecutivo-sin-marketing)
- [2. Estado real del proyecto](#2-estado-real-del-proyecto)
- [3. Matriz de capacidades y nivel de evidencia](#3-matriz-de-capacidades-y-nivel-de-evidencia)
- [4. Auditoría de las cuatro superficies](#4-auditoría-de-las-cuatro-superficies)
- [5. Auditoría funcional por módulo](#5-auditoría-funcional-por-módulo)
- [6. Veinte evaluaciones independientes](#6-veinte-evaluaciones-independientes)
- [7. Matriz consolidada de defectos](#7-matriz-consolidada-de-defectos)
- [8. Mercado y alternativas](#8-mercado-y-alternativas)
- [9. Arquitectura objetivo recomendada](#9-arquitectura-objetivo-recomendada)
- [10. Diseño funcional del producto final](#10-diseño-funcional-del-producto-final)
- [11. Especificación para DeepSeek + OpenCode](#11-especificación-para-deepseek--opencode)
- [12. Orden de ejecución y dependencias](#12-orden-de-ejecución-y-dependencias)
- [13. Plan de pruebas automatizadas y físicas](#13-plan-de-pruebas-automatizadas-y-físicas)
- [14. Criterios GO/NO-GO por estado](#14-criterios-gono-go-por-estado)
- [15. Elementos a eliminar o desactivar](#15-elementos-a-eliminar-o-desactivar)
- [16. Lo que se puede anunciar hoy](#16-lo-que-se-puede-anunciar-hoy)
- [17. Afirmaciones prohibidas hasta tener pruebas](#17-afirmaciones-prohibidas-hasta-tener-pruebas)
- [18. Preparación para financiación](#18-preparación-para-financiación)
- [19. Conclusión](#19-conclusión)
- [20. Estado tras la remediación (v1.1)](#20-estado-tras-la-remediación-v11)
- [Anexo A. Comandos para reproducir la auditoría](#anexo-a-comandos-para-reproducir-la-auditoría)
- [Anexo B. Fuentes externas](#anexo-b-fuentes-externas)
- [Registro de cambios](#registro-de-cambios)

---

## 0. Ficha técnica y límites de acceso

### Qué se ha hecho

| Acción | Resultado |
|---|---|
| Clonado público de `master` con todas las ramas remotas | ✅ 82 ramas remotas, 1.320 commits, 3.118 ficheros versionados, `.git` de **1,6 GB** |
| `pnpm install --frozen-lockfile` (pnpm 9.12.3, Node 22.23.5) | ✅ |
| `pnpm -r type-check` | ❌ **3 errores** en `packages/senda` |
| `node --test packages/senda/tests/*.test.mjs` | ❌ **1.251 / 1.254** (3 fallos) |
| Tests de `senda-relay`, `senda-pci`, `command-center`, `senda-live`, `core` (tras `tsc -b`) | ✅ 15/15, 13/13, 52/52, 130/130, 26/26 |
| Lectura de código de seguridad, relé, app Android, iOS, Tauri y web | ✅ (ficheros y líneas citados en cada hallazgo) |
| Web pública `civic-relay-investor.vercel.app` | ✅ leída; anuncia commit `9aca7bc` (2 commits por detrás de `master`) |
| Lista de PR (página 1 de 2 en GitHub web) | ⚠️ parcial: 25 de 32 abiertas vistas; 91 cerradas |

### Qué NO se ha podido hacer (declarado)

- **API de GitHub:** denegada en esta sesión. **No he visto los registros reales de CI**, ni el estado de checks de cada PR, ni la protección de ramas. Las conclusiones sobre CI se basan en ejecutar localmente los mismos comandos que `.github/workflows/ci.yml`.
- **Página 2 de PR** (7 PR abiertas) no leída.
- **Android:** no compilado (no hay Android SDK en el entorno). Tests JVM no ejecutados.
- **iOS y Tauri:** no compilados.
- **`investor-next`:** tests no ejecutados (proyecto npm aparte, dependencias no instaladas).
- **Dispositivos físicos:** ninguno. Toda afirmación de nivel E/F/G se toma de los ficheros de evidencia del repo y se califica.
- **Proyecto claude.ai «SENDA»:** consultado solo el documento de propiedad intelectual. El APK (`senda-play 1.apk`) no se ha descompilado.

### Escala de evidencia usada en todo el documento

| Nivel | Significado |
|---|---|
| **A** | Implementado en código |
| **B** | Probado con tests unitarios |
| **C** | Probado por integración (varios procesos o módulos reales) |
| **D** | Probado en navegador (Playwright/Chromium) |
| **E** | Probado en un dispositivo físico |
| **F** | Probado entre dispositivos físicos |
| **G** | Verificado por un tercero independiente |
| **H** | Autorizado o integrado institucionalmente |
| **I** | No implementado o aspiracional |

---

## 1. Resumen ejecutivo sin marketing

### Qué es SENDA hoy

**Un prototipo de investigación muy extenso, escrito en su mayor parte con asistentes de IA, con un núcleo criptográfico y de almacenamiento-reenvío razonablemente diseñado, y rodeado de un volumen de módulos, páginas, documentos y vídeos que supera con mucho lo que está validado.**

- **237 módulos** en `packages/senda/src`, **~85.000 líneas** en el núcleo y **~141.000** en `investor-next`.
- **475 documentos Markdown**, **27 workflows** de CI, **40+ definiciones de agentes** en `.opencode/agents`.
- **Alcance disperso:** mensajería cifrada, seguridad vial, incendios, inundaciones, ferrocarril, sismos, escombros, radar a través de paredes, drones, satélites, defensa, OSINT…

### Lo que sí está bien

- **Sobre cifrado v2** (`packages/senda/src/envelope.mjs`): ECDSA P-256 + ECDH efímero + HKDF + AES-256-GCM con cabecera como AAD y recibo de entrega con secreto. Validación de forma antes de almacenar. Diseño correcto para un relé ciego.
- **Relé** (`packages/senda-relay`): límite de tamaño, caducidad, persistencia atómica (`tmp` + `rename`) y verificación de firma Schnorr en los buzones Nostr.
- **Cultura de veracidad declarada:** `CLAUDE.md` exige etiquetar simulaciones, y gran parte de la evidencia JSON lo hace (`SIMULATED_VALIDATED`, `PENDING_REAL_DEVICES`).
- **App Android** con criterio: WebView sin `file://`, contenido mixto prohibido, lista blanca de hosts (`NetAllow.java`) y versión `base` sin permiso `INTERNET`.

### Lo que impide una due diligence favorable hoy

1. **`master` está roto**: falla el type-check y 3 tests, por dos pushes directos sin PR (`c9d410e`, `1f215f1`). CI no puede estar en verde.
2. **Datos fabricados etiquetados como auténticos**: los TLE de satélites en `AUTHENTIC_DATED_TLES` **no pasan el checksum** (7 de 8 líneas fallan). La corrección (PR #56) lleva 10 días sin fusionar.
3. **Seguridad de órdenes remotas a teléfonos no apta**: cualquiera puede crear un «organismo», cualquier usuario puede pegar su ancla de confianza y la condición de zona declarada se salta si la orden apunta a un edificio.
4. **APK firmado con una clave pública** (contraseña `senda-test` en el repo): cualquiera puede publicar una «actualización» que se instala encima.
5. **Cero evidencia física entre dispositivos** (nivel F) para BLE, Wi-Fi Direct, multihop o entrega real.
6. **Etiquetas «MEDIDO» y «Codec ETSI operativo» sobre autopruebas en memoria**; un CRC-16 presentado como detección de manipulación.
7. **Gobierno del repositorio**: 52 de 117 commits de primer nivel en `master` sin PR, 32 PR abiertas, 82 ramas remotas, vídeos y ZIP de cientos de MB en Git.

### Veredicto

| Pregunta | Respuesta |
|---|---|
| ¿Es invertible por capital riesgo hoy? | **No.** Sin cliente, sin piloto, sin equipo, sin evidencia física y con gobierno técnico débil. |
| ¿Es financiable como I+D? | **Sí, de forma condicionada**: tras F0–F3 y con un consorcio con usuarios finales (protección civil, autoridad vial). |
| ¿Es contratable por una administración? | **No.** No hay SLA, soporte, ENS, DPIA ni integración. |
| ¿Tiene un hueco real? | **Sí, estrecho:** aviso de vehículo inmovilizado y peligro en vía con procedencia y grado de confianza explícitos, complementario a V16/DGT 3.0, y con entrega degradada honesta. |

**Confianza de este resumen: 85 %.** Baja por no haber visto los registros de CI, la protección de ramas ni dispositivos físicos.

---

## 2. Estado real del proyecto

### 2.1 Repositorio y gobierno

| Elemento | Estado verificado | Evidencia |
|---|---|---|
| Rama canónica | `master` | `git branch -a` |
| Commit auditado | `1f215f1` (30-11-2026) | `git rev-parse HEAD` |
| Commit desplegado en la web | `9aca7bc` (27-11-2026) | La web pública lo muestra |
| Commits directos a `master` sin PR | **52 de 117** de primer nivel | `git log --first-parent master --no-merges` |
| Últimos 2 commits | Directos, sin PR. `c9d410e` añade **17.634 líneas en 70 ficheros** | `git show --stat c9d410e` |
| PR abiertas | **32** (más de 20 de investigación sin fusionar desde el 8 al 20-11) | github.com/abrahamhl/civic-relay/pulls |
| PR de corrección pendientes | **#131** (type-check), **#132** (catálogo/marco), **#130** (primera experiencia), **#56** (TLE falsos) | Ídem |
| Ramas remotas | **82** | `git branch -r \| wc -l` |
| Gestor de paquetes | pnpm 9.12.3 con `only-allow pnpm`… **salvo `investor-next`**, que usa `package-lock.json` (npm) y está fuera del workspace | `package.json`, `pnpm-workspace.yaml`, `investor-next/package-lock.json` |
| Binarios en Git | MP4 de hasta **94 MB**, ZIP de 34 MB, PDF; sin Git LFS | `du` sobre ficheros versionados |
| Identidad de autor | **51 commits** con un nombre de autor no profesional y ajeno a la marca | `git log --author=…` |
| Licencia | MIT; marca «SENDA» sin registrar | `LICENSE`, `NOTICE`, documento de PI del proyecto |

### 2.2 Calidad verificada

| Comando | Resultado en `1f215f1` |
|---|---|
| `pnpm -r type-check` | ❌ `deadline-redundancy.mjs(235,51)` y `(236,38)`: `maxLatMs` no existe en `best` · `redundancy-scenario.mjs(40,33)`: `readonly` asignado a mutable |
| `node --test packages/senda/tests/*.test.mjs` | ❌ 1.251/1.254 · `app-catalog.test.mjs:19` («falta redundancia en el catálogo») · `app-catalog.test.mjs:48` (`redundancia.html` sin marco común) · `copiloto-ui.test.mjs:141` («Uncaught (in promise)»; puede depender del entorno, hay que reproducirlo en CI) |
| `packages/core` | ⚠️ Los tests importan `dist/`: fallan 4/4 sin compilar antes; 26/26 tras `tsc -b` |
| Relé, PCI, command-center, senda-live | ✅ |

> **Hallazgo de código (rectificado en v1.1).** En `deadline-redundancy.mjs:235-236` el desempate compara `st.maxLatMs < best.maxLatMs`, pero `best` es `{ b, p, st }`, así que esa rama nunca se ejecuta. **No cambia ningún resultado:** `pruneFrontier` (línea 130) ya ordena por latencia y el primer candidato es el de menor latencia. La v1.0 decía que el desempate «nunca se aplica»; era inexacto. Corregido igualmente y cubierto por un test.

### 2.3 Superficies

| Superficie | Qué es realmente |
|---|---|
| **Android** (`apps/senda-android`) | Contenedor WebView en Java con un puente nativo (`SendaNative`): BLE mailbox, USB serie, grabación de pantalla, escaneo de radio y Android Auto (versión `play`). `versionCode = 1`, `0.1-campo`. Firma de depuración con clave pública. |
| **iOS** (`apps/senda-ios`) | **Esqueleto**: 3 ficheros Swift (autoarranque de conducción) y 1 test. No hay app funcional. |
| **Escritorio** | **Andamiaje Tauri** de `apps/command-center` con `bundle.active: false`. No hay workflow que lo compile. No es un producto entregable. |
| **Web** | **Tres frentes que se solapan:** `investor-next` (Next.js, el «dominio oficial»), `investor-next/public/senda/*.html` (63 páginas HTML con el núcleo copiado) y `apps/senda-live` + `apps/command-center` (Vite/React). Además, `apps/web` (demo V0.1) se despliega **automáticamente** en GitHub Pages con cada push a `master` (`deploy.yml`), contra la política del README de un único dominio oficial. |

---

## 3. Matriz de capacidades y nivel de evidencia

> El nivel más alto **demostrado en el repo** se marca con ✅. Los niveles no alcanzados no se marcan. Las columnas de nivel E/F se basan en los ficheros de `evidence/`.

| Capacidad | A | B | C | D | E | F | G | H | Nivel real | Comentario |
|---|---|---|---|---|---|---|---|---|---|---|
| Sobre cifrado E2E con recibo (`envelope.mjs`) | ✅ | ✅ | ✅ | ✅ | | | | | **D** | Sólido; falta revisión criptográfica externa |
| Relé HTTP de almacenamiento y reenvío (`senda-relay`) | ✅ | ✅ | ✅ | | | | | | **C** | Solo en localhost; sin autenticación |
| Federación de relés SE⇄NL⇄ES | ✅ | ✅ | ✅ | | | | | | **C** | `evidence/field/latest.json`: `SIMULATED_GEOGRAPHY_ON_LOCALHOST`, `worktreeDirty: true` |
| Buzones Nostr (kind 1059) | ✅ | ✅ | ✅ | | | | | | **C** | WebSocket propio, sin fuzzing |
| Paso de mensaje por sonido entre dos móviles | ✅ | ✅ | | ✅ | ? | ? | | | **D** (E sin prueba en repo) | El README dice «probado en navegador» |
| BLE mailbox Android (`BleMailbox.java`) | ✅ | ✅ | | | ? | | | | **A/B** | El README reconoce: «no validados en dispositivos» |
| Wi-Fi Direct / Nearby | ✅ (experimental) | ✅ | | | | | | | **A/B** | `experimental/android-nearby` |
| Multihop físico / malla | | | | | | | | | **I** | El propio README lo niega |
| ACK extremo a extremo | ✅ | ✅ | ✅ | | | | | | **C** | Criptográficamente correcto; sin transporte físico |
| Avisos DGT/NDW en el mapa (lectura de NAP) | ✅ | ✅ | | ✅ | ✅? | | | | **D/E** | Capturas en Pixel 7; los JSON `pixel7-*` son **viewports emulados** |
| V16 | ✅ (fusión con datos públicos) | ✅ | | | | | | | **A/B** | `area-activation.mjs`: `NEEDS_AGREEMENT` |
| Alerta oficial validada por autoridad (`AuthorityGrant`) | ✅ | ✅ | | | | | | | **B** | Ancla Ed25519 sin PKI institucional |
| Órdenes remotas a teléfonos (sirena, baliza, Wi-Fi) | ✅ | ✅ | | ✅ | | | | | **D**, **inseguro** | Ver SEC-02/03/04 |
| Cámaras públicas | ✅ | ✅ | | ✅ | | | | | **D** | Licencias por fuente: verificar |
| Satélites / órbitas (globo 4D) | ✅ | ✅ | | ✅ | | | | | **Engañoso** | TLE fabricados con etiqueta de auténticos |
| C-ITS DENM | ✅ (códec propio de 36 B) | ✅ | | | | | | | **B** | No es interoperable con ETSI real |
| Incendio, inundación, ferrocarril, sismo | ✅ | ✅ | | ✅ | | | | | **B/D** | Modelos, sin validación por expertos |
| Radar a través de pared / CSI / escombros | ✅ (simulación) | ✅ | | | | | | | **A/B** | Aspiracional para el producto |
| Integración 112 / CAD | | | | | | | | | **I** | Negado en el README |
| Escritorio | ✅ (andamiaje) | | | | | | | | **A** | No se compila ni distribuye |
| iOS | ✅ (esqueleto) | ✅ (1 test) | | | | | | | **A** | |

**TRL estimado por el auditor (no medido):** núcleo cifrado y relé **TRL 4**; mensajería física, RoadSafe y Android **TRL 3**; órdenes remotas **TRL 3, no seguro**; módulos de incendio, inundación y ferrocarril **TRL 2-3**; radar a través de pared y escombros **TRL 1-2**.

---

## 4. Auditoría de las cuatro superficies

### 4.1 Android

| Aspecto | Estado | Evidencia |
|---|---|---|
| Instalación | APK de depuración firmado con `senda-test.keystore` | `app/build.gradle.kts:14-21` |
| Arquitectura | WebView + `@JavascriptInterface` (unas 25 funciones) | `AppActivity.java:338-460` |
| Seguridad WebView | ✅ sin `file://`, ✅ sin contenido mixto, ✅ navegación bloqueada fuera de la app | `AppActivity.java:68-77, 286-293` |
| Red | `base`: sin INTERNET. `play`: lista blanca con el **servidor demo de OSRM** y **Nominatim público**, que prohíben el uso intensivo en producción | `NetAllow.java` |
| Permisos | Ubicación en segundo plano, micrófono, cámara, captura de pantalla, escaneo BLE/Wi-Fi, servicios en primer plano y compañero de coche | `AndroidManifest.xml:5-30` |
| Componentes exportados | `AppActivity`, `MainActivity`, `CarCompanionService`, `CarBluetoothReceiver` | `AndroidManifest.xml:42-67` |
| Persistencia | IndexedDB en la WebView | `coord.mjs` (`kv`) |
| Pruebas | 9 tests JVM; sin pruebas instrumentadas ni entre dos dispositivos | `app/src/test` |
| Versionado | `versionCode = 1`: no hay ruta de actualización | `build.gradle.kts:9` |
| Diagnóstico | Sin informe de fallos | — |

### 4.2 iOS

Esqueleto (`project.yml`, 3 ficheros Swift). **Recomendación:** congelar. Para iOS basta la PWA en Safari, con sus límites (sin BLE en web) explicados.

### 4.3 Escritorio

Andamiaje Tauri v2 con CSP estricta (`tauri.conf.json`), `bundle.active: false`. **Arquitectura mínima recomendada:** no crear un tercer frontend. Empaquetar **la misma consola web** del centro de coordinación con Tauri, sin funciones propias, firmado y con actualización firmada. Solo en F6 y solo si hay un usuario institucional que lo pida.

### 4.4 Web

| Problema | Evidencia |
|---|---|
| Tres frontends web con solapamiento | `investor-next`, `public/senda/*.html` (63), `apps/senda-live`, `apps/command-center` |
| Núcleo copiado en `investor-next/public/senda/core` | `sync-web.mjs`; hoy idéntico (`diff` = 0), pero es un riesgo |
| Producción por detrás de `master` y cifras de tests incoherentes | La web muestra «1221/1221» y «84/84 TESTS · 10/10 E2E» |
| Afirmaciones fuertes sin matiz | `investor-next/app/senda-home.tsx:30,123` («Funciona sin cobertura una vez instalada»), `:168` («Calls without Internet») |
| Despliegue automático de la demo V0.1 a GitHub Pages | `.github/workflows/deploy.yml` |
| Accesibilidad | Hay workflow `senda-perf-a11y-ci.yml` (no he visto sus resultados) |

---

## 5. Auditoría funcional por módulo

> **Decisión:** ✅ Conservar · 🔧 Reparar · ♻️ Rediseñar · 🧊 Congelar (sacar del producto, mantener como investigación) · 🗑️ Eliminar de las superficies públicas.

| Módulo | Problema que resuelve | Usuario | Entrada → proceso → salida | Si falla | Dependencia | Prueba existente | Limitación | Decisión |
|---|---|---|---|---|---|---|---|---|
| Sobre cifrado (`envelope.mjs`) | Mensaje privado a través de relés ciegos | Ciudadano, equipo | Texto → firma, ECDH, AES-GCM → sobre de ~300 B | El mensaje se descarta | WebCrypto | Unit + integración | Sin auditoría externa; sin rotación ni revocación de claves | ✅ |
| Almacenamiento y reenvío (`sync-protocol.mjs`, relé) | Entregar cuando aparezca un camino | Todos | Sobres → cola con TTL → sincronización | Cola llena o caducada | Relé HTTP | C (localhost) | Sin cuotas por emisor | 🔧 |
| ACK / recibos | Saber si llegó | Emisor | `ackSecret` cifrado → hash en la cabecera | Sin recibo: «no confirmado» | Sobre | Unit | Correcto | ✅ |
| Federación de relés | Cruzar países | Operador | Pares → `/sync`, `/nostr-sync` | Divergencia | HTTP | C | Pares sin autenticar | 🔧 |
| Nostr (`nostr-client`, `nostr-ws`) | Buzones sin servidor propio | Ciudadano | Evento kind 1059 firmado | Relé lleno | secp256k1 vendorizado (con procedencia) | C | WebSocket propio | 🔧 |
| SOS / estado humano | Pedir ayuda | Ciudadano | Botón → sobre SOS | Sin transporte | Sobre | B/D | Sin canal autorizado a 112 | ♻️ (decir claramente «no llama al 112») |
| RoadSafe / Conducir | Aviso de peligro en vía y vehículo inmovilizado | Conductor | NAP DGT/NDW + GPS → aviso por distancia y rumbo | Aviso tardío o ausente | NAP, GPS | B/D, capturas | Sin validación en carretera; ~60 módulos `roadsafe-*` | ♻️ **núcleo del producto** |
| V16 | Ver vehículos inmovilizados | Conductor | Datos publicados en NAP | Fuente caída | Acuerdo o NAP | B | `NEEDS_AGREEMENT` | 🔧 (solo lo publicado) |
| C-ITS DENM (`cits-denm.mjs`) | Interoperar con vehículos | Fabricante | Evento → trama propia de 36 B | Trama inválida | — | B | **No es DENM ETSI** (ni ASN.1 UPER ni firma TS 103 097) | ♻️ (renombrar a «códec SENDA inspirado en DENM») |
| Mapa / Atlas / fusión | Situación geográfica | Coordinador | Fuentes → eventos con `basis` | Datos viejos | Feeds | B/D | «Fotos de datos, no tiempo real» | ✅ con frescura visible |
| Cámaras públicas | Contexto visual | Coordinador | URL pública → imagen | Imagen caída | Licencia | B | Licencias por fuente | 🔧 |
| Órbitas / satélites | Pasadas útiles | Coordinador | TLE → posiciones | **TLE inválidos** | Fuente TLE | B | Datos fabricados | 🔧 urgente / 🧊 |
| Activación de área (`area-activation.mjs`) | Inventario de una zona | 112 | Perímetro → fuentes → decisión | Estado falso | Varias | B | Estados `LIVE` inflados | 🔧 |
| Órdenes remotas (`remote-command.mjs`, `coord.mjs`) | Sirena o baliza en teléfonos de una zona | Coordinador | Orden firmada → teléfono | **Abuso** | Anclas | B/D | Ver SEC-02/03/04 | 🧊 **desactivar** |
| Credenciales (`roles.mjs`, `report-protocol.mjs`) | Identidad institucional | Organismos | Org → credencial → verificación | Suplantación | Anclas | B | Sin PKI ni revocación distribuida | ♻️ |
| Informes ciudadanos firmados | Avisos con procedencia | Ciudadano | Informe → firma | Sybil | Claves | B | Sin defensa Sybil | 🔧 |
| Redundancia con plazo | Elegir portadores | Motor | Portadores → plan | **Desempate roto** | — | B | Bug en las líneas 235-236 | 🔧 |
| Incendio, inundación, agua NL, ferrocarril, sismo, aislamiento | Riesgos naturales | Analista | Datos → modelos | Falsa seguridad | Feeds | B/D | Sin validación pericial | 🧊 |
| Radar a través de pared, CSI, escombros, dron, defensa | Búsqueda y rescate | — | Simulación | — | — | B | Aspiracional | 🧊 (sacar de la web pública) |
| Grabación de pantalla, escaneo de radio | Diagnóstico de campo | Desarrollador | — | — | Permisos | — | Riesgo de privacidad | 🧊 en la app pública |
| Simuladores y laboratorios | I+D | Equipo | Escenarios | — | — | B/C | Correctos si van etiquetados | ✅ en `/lab`, fuera del producto |
| Panel de administración | — | — | — | — | — | — | No hay panel de administración real | **I** |
| Exportación de evidencias | Trazabilidad | Auditor | JSON | — | — | B | Rutas locales de Windows y `sha: LOCAL` | 🔧 |
| Despliegue | Publicar | Equipo | Vercel + GitHub Pages + Hostinger (`entrega/`) | Versiones distintas en cada sitio | — | — | Tres destinos | ♻️ uno solo |

---

## 6. Veinte evaluaciones independientes

> Cada perspectiva: **veredicto**, **objeción principal**, **criterio de aceptación** y **defectos que detecta** (los ID están en la sección 7).

### A. Compradores, financiadores y decisores

**1 · Ministerio del Interior / Protección Civil**
- **Veredicto:** ❌ No contratable. ✅ Interesante como I+D de continuidad de comunicaciones.
- **Objeción:** ES-Alert (cell broadcast) ya resuelve el aviso masivo de autoridad a población; SENDA no tiene autoridad emisora ni integración con la Red de Alerta Nacional.
- **Qué resolvería que hoy no se resuelve:** canal de **vuelta** ciudadano→autoridad y entre familias cuando la red está degradada, con procedencia. Sin demostrar.
- **Aceptación:** piloto con un CECOP autonómico, DPIA, ENS categoría media, procedimiento operativo.
- **Defectos:** TRUTH-02, SEC-02, SEC-04, PRIV-01, OPS-01, GOV-01.

**2 · DGT / autoridad vial**
- **Veredicto:** 🟡 Es el encaje más defendible.
- **Objeción:** la V16 conectada ya envía la ubicación del vehículo inmovilizado a DGT 3.0, y DGT 3.0 la reparte a los navegadores. SENDA solo aporta si añade algo: aviso al conductor que se acerca **sin red**, ocupantes expuestos y confirmación de recepción.
- **Aceptación:** consumir el NAP en el formato vigente (DATEX II v3.6) con frescura visible; no presentar un códec propio como DENM; medir la distancia y el tiempo de aviso en pista cerrada.
- **Defectos:** TRUTH-04, PROD-01, DATA-01, FIELD-01.

**3 · Bomberos / servicios de emergencia**
- **Veredicto:** ❌ No operativo.
- **Objeción:** estados `LIVE` falsos en el inventario de zona (ADS-B y Meshtastic) llevarían a decidir con fuentes que no existen.
- **Aceptación:** cada fuente con estado verificado en tiempo de ejecución, nunca declarado a mano.
- **Defectos:** TRUTH-02, UX-02, OPS-01.

**4 · Defensa y seguridad nacional**
- **Veredicto:** ❌ No apto. Faltarían: modelo de amenaza de adversario estatal, resistencia a interferencia y suplantación de radio, cripto acreditada (CCN), cadena de suministro, autenticación de nodos, operación sin GNSS y aislamiento de la «bóveda de defensa».
- **Aceptación:** separar repositorios; nada de defensa en la web civil.
- **Defectos:** SEC-02, SEC-05, SEC-07, SEC-08, SCOPE-01.

**5 · Operadores de telecomunicaciones**
- **Veredicto:** 🟡 Sin propuesta comercial hoy.
- **Objeción:** no aporta tráfico ni ingresos; complementa LTE/5G solo en el último metro entre teléfonos, que no está demostrado.
- **Aceptación:** medidas de campo de entrega y latencia por portador.
- **Defectos:** FIELD-01, FIELD-02.

**6 · Fabricantes de vehículos y automoción**
- **Veredicto:** ❌ No integrable.
- **Objeción:** C-ITS exige DENM ETSI con codificación ASN.1 y firma con certificados de la PKI C-ITS europea; el códec de 36 B no lo es.
- **Aceptación:** renombrar el códec y, si se quiere interoperar, usar una librería ASN.1 real.
- **Defectos:** TRUTH-04, SEC-06.

**7 · Aseguradoras y asistencia en carretera**
- **Veredicto:** 🟡 Interés potencial en la prevención de colisión secundaria.
- **Objeción:** sin datos de reducción de siniestralidad ni trazabilidad legal del aviso.
- **Aceptación:** registro de eventos firmado y exportable; estudio en pista.
- **Defectos:** FIELD-01, DATA-02.

**8 · Capital riesgo**
- **Veredicto:** ❌ No invertible hoy.
- **Objeciones:** sin equipo ni cliente; alcance disperso; **dependencia de IA sin revisión humana demostrable** (330 commits de «Claude», 51 de una identidad no profesional); propiedad intelectual débil (MIT ya publicado, marca sin registrar).
- **Aceptación:** foco en un caso de uso, primera carta de intención (LOI) de un usuario institucional, `master` en verde y protegido.
- **Defectos:** GOV-01…06, SCOPE-01, TRUTH-01.

**9 · Evaluador de financiación europea**
- **Veredicto:** 🟡 Elegible como socio tecnológico en un consorcio, no en solitario.
- **Objeción:** Cluster 3 suele exigir profesionales de la seguridad o de la protección civil como beneficiarios; TRL por subsistema sin evidencia física.
- **Aceptación:** tabla de TRL con evidencia (sección 3), plan de pruebas físicas y presupuesto realista.
- **Defectos:** FIELD-01, TRUTH-01/03, GOV-01.

**10 · Compras y contratación**
- **Veredicto:** ❌
- **Objeción:** sin SLA, soporte, versionado, SBOM, firma de versiones, continuidad del proveedor (una persona) ni documentación operativa.
- **Defectos:** OPS-01, OPS-02, GOV-04, SEC-01.

### B. Usuarios, operadores y riesgo

**11 · Conductor particular**
- **Veredicto:** 🟡 La pantalla «Conducir» es la parte más útil, pero está saturada (consola con «EKF 6E», «Rician K», «CRLB»…).
- **Prueba de los 5 segundos:** no la pasa. Necesita: «Peligro a 1,1 km · Accidente · V-31 · Fuente DGT · hace 3 min».
- **Defectos:** UX-01, UX-02, PROD-01.

**12 · Asistencia en carretera**
- **Veredicto:** 🟡 Le sirve ver vehículos inmovilizados y ocupantes; no hay flujo de recepción ni de asignación.
- **Defectos:** PROD-02.

**13 · Centro de coordinación**
- **Veredicto:** ❌
- **Objeciones:** la procedencia existe en los datos (`basis`), pero la consola mezcla capas sin indicar frescura ni falsos positivos; los estados `LIVE` falsos; las órdenes remotas son inseguras.
- **Defectos:** TRUTH-02, UX-02, SEC-02/04.

**14 · Seguridad funcional (STPA)**
- **Acciones de control inseguras identificadas:**
  - UCA-1: emitir sirena en un edificio sin zona declarada (SEC-04).
  - UCA-2: mostrar «sin peligro» cuando la fuente está caída (falta de frescura, DATA-01).
  - UCA-3: aviso en sentido contrario. Hay prueba de que no ocurre en emulación; falta prueba en campo.
  - UCA-4: confiar en un códec sin autenticación (SEC-06).
- **Aceptación:** análisis STPA documentado para el caso de vehículo inmovilizado, con requisitos de seguridad trazados a tests.
- **Defectos:** SAFE-01, SEC-04, DATA-01, SEC-06.

**15 · DPO / protección de datos**
- **Veredicto:** ❌ Sin DPIA formal (no existe en el repo, solo se menciona en planes).
- **Datos tratados:** ubicación precisa y en segundo plano, presencia en edificios, «desaparecidos sin confirmar» a partir de un padrón voluntario, Wi-Fi visibles, audio y grabación de pantalla.
- **Aceptación:** DPIA, registro de actividades, base jurídica por finalidad, minimización y retención.
- **Defectos:** PRIV-01, PRIV-02, PRIV-03.

**16 · CISO / red team**
- **Hallazgos:** SEC-01 (clave de firma pública), SEC-02 (anclas pegables), SEC-03 (rol por regex: `NO_COORDINATOR` contiene `COORD`), SEC-04 (salto de zona), SEC-05 (relé abierto, CORS `*`, llenado del relé, federación sin autenticar), SEC-06 (CRC como integridad), SEC-07 (WebSocket propio), SEC-08 (separación de la bóveda de defensa).
- **Positivo:** sin secretos en el repo (salvo la clave declarada), secp256k1 vendorizado con hash de procedencia y WebView bien cerrada.

### C. Ciencia e ingeniería

**17 · Sistemas distribuidos**
- **Veredicto:** 🟡 Buen diseño de sobre e idempotencia por ID; faltan cuotas por emisor, autenticación de pares, pruebas de partición real (relés en máquinas distintas), reloj (los TTL dependen de `Date.now()` de cada nodo) y orden de la federación.
- **Defectos:** SEC-05, DIST-01, DIST-02.

**18 · Radiofrecuencia**
- **Veredicto:** ❌ Sin medidas de campo. «BLE CodedPHY», «Doppler 366 Hz» y «ventana de 1,78 s» son **cálculos**. El README ya distingue bien entre store-and-forward y malla; la web y las capturas, no.
- **Aceptación:** campaña de medidas con dos y tres teléfonos (distancia, obstáculos, velocidad relativa) con un protocolo publicado.
- **Defectos:** FIELD-01, FIELD-02, TRUTH-03.

**19 · Datos y geoespacial**
- **Veredicto:** ❌ por TRUTH-01 (TLE fabricados). Además: frescura de feeds, modelos de incendio y agua sin calibrar, y la afirmación contrafactual «en Eaton 2025 habría avisado horas antes».
- **Defectos:** TRUTH-01, TRUTH-05, DATA-01, DATA-03.

**20 · CTO / producto**
- **Veredicto:** ❌ La deuda principal no es de código, es de **alcance**: 237 módulos, 4 frontends y 27 workflows para una persona. Construir: vehículo inmovilizado + mensajería degradada. Simplificar: un frontend. Eliminar: radar, escombros y defensa de lo público. Esperar: iOS y escritorio.
- **Defectos:** SCOPE-01, ARCH-01, ARCH-02, GOV-*.

### Mapa perspectiva → defectos

| Perspectiva | IDs |
|---|---|
| 1 Interior/PC | TRUTH-02, SEC-02, SEC-04, PRIV-01, OPS-01, GOV-01 |
| 2 DGT | TRUTH-04, PROD-01, DATA-01, FIELD-01 |
| 3 Emergencias | TRUTH-02, UX-02, OPS-01 |
| 4 Defensa | SEC-02, SEC-05, SEC-07, SEC-08, SCOPE-01 |
| 5 Telecos | FIELD-01, FIELD-02 |
| 6 Automoción | TRUTH-04, SEC-06 |
| 7 Aseguradoras | FIELD-01, DATA-02 |
| 8 VC | GOV-01…06, SCOPE-01, TRUTH-01 |
| 9 Financiación UE | FIELD-01, TRUTH-01, TRUTH-03, GOV-01 |
| 10 Compras | OPS-01, OPS-02, GOV-04, SEC-01 |
| 11 Conductor | UX-01, UX-02, PROD-01 |
| 12 Asistencia | PROD-02 |
| 13 Centro de coordinación | TRUTH-02, UX-02, SEC-02, SEC-04 |
| 14 Seguridad funcional | SAFE-01, SEC-04, DATA-01, SEC-06 |
| 15 DPO | PRIV-01, PRIV-02, PRIV-03 |
| 16 CISO | SEC-01…08 |
| 17 Distribuidos | SEC-05, DIST-01, DIST-02 |
| 18 RF | FIELD-01, FIELD-02, TRUTH-03 |
| 19 Datos | TRUTH-01, TRUTH-05, DATA-01, DATA-03 |
| 20 CTO | SCOPE-01, ARCH-01, ARCH-02, GOV-* |

---

## 7. Matriz consolidada de defectos

> **P0** impide seguridad, release o uso responsable · **P1** impide piloto, contratación o presentación seria · **P2** reduce calidad · **P3** mejora futura.
> Esfuerzo: **S** < 0,5 día · **M** 0,5–2 días · **L** 2–5 días · **XL** > 5 días o depende de terceros.

### P0

**GOV-01 · `master` roto (type-check y tests)**
- **Evidencia:** `deadline-redundancy.mjs:235-236`, `redundancy-scenario.mjs:40`; `app-catalog.test.mjs:19,48`; `copiloto-ui.test.mjs:141`. Introducido por `c9d410e` y `1f215f1` (sin PR). `ci.yml` ejecuta `pnpm type-check` y `pnpm test`.
- **Consecuencia:** ninguna versión es publicable. El desempate defectuoso no altera resultados (ver §2.2).
- **Corrección:** cambiar `best.maxLatMs` por `best.st.maxLatMs`; tipar `bearers` como `readonly`; registrar `redundancia` en `app-catalog.mjs` y añadir el marco común a `redundancia.html` (revisar las PR #131 y #132 antes de reescribir).
- **Archivos:** `packages/senda/src/deadline-redundancy.mjs`, `packages/senda/src/redundancy-scenario.mjs`, `packages/senda/src/app-catalog.mjs`, `investor-next/public/senda/redundancia.html`.
- **Criterio:** `pnpm type-check` termina con código 0 y `node --test packages/senda/tests/*.test.mjs` da 0 fallos.
- **Prueba:** test nuevo que fuerce un empate de probabilidad y compruebe que gana la menor latencia.
- **Dependencias:** ninguna · **Esfuerzo:** S · **Riesgo de no corregir:** cualquier dossier con «CI en verde» es falso.

**GOV-02 · Sin protección de `master`**
- **Evidencia:** 52/117 commits de primer nivel sin PR.
- **Corrección:** protección de rama: PR obligatoria, checks obligatorios (`CI / build`), sin force-push y una revisión. **Tarea humana** (ajustes de GitHub).
- **Criterio:** un push directo a `master` es rechazado.
- **Esfuerzo:** S · **Riesgo:** se repite GOV-01.

**TRUTH-01 · TLE fabricados presentados como auténticos**
- **Evidencia:** `apps/senda-live/web/src/science/orbital-kinematics.mjs:17-60` (`AUTHENTIC_DATED_TLES`). Checksum módulo 10 inválido en 7 de 8 líneas; épocas redondas `26308.50000000`; número de revolución `12345`. Modo por defecto `SCIENTIFIC_CALCULATED` en `Globe4DStudio.tsx:37`. PR #56 sin fusionar.
- **Consecuencia:** viola la regla nº 1 de `CLAUDE.md`. Un evaluador que lo compruebe descarta todo el proyecto.
- **Corrección:** renombrar a `ILLUSTRATIVE_TLES`, modo por defecto `CINEMATIC_ILLUSTRATIVE` con etiqueta visible, o cargar TLE reales de CelesTrak con fecha de descarga y validación de checksum obligatoria en `parseTle`.
- **Criterio:** `parseTle` lanza un error si el checksum falla; ninguna constante con «AUTHENTIC» contiene TLE no verificables.
- **Prueba:** `tle-checksum.test.mjs` que recorre todas las TLE del repo.
- **Esfuerzo:** S–M · **Riesgo:** pérdida total de credibilidad.

**TRUTH-02 · Estados `LIVE` inflados en la activación de área**
- **Evidencia:** `packages/senda/src/area-activation.mjs:52` (ADS-B, AIS y Remote ID `LIVE` con módulo «receptor SDR») y `:53` (Meshtastic `LIVE` con «puente Meshtastic (pendiente)»).
- **Corrección:** estado `NOT_IMPLEMENTED`/`NEEDS_HARDWARE`. Test que exija que todo `status:'LIVE'` apunte a un fichero de módulo existente.
- **Esfuerzo:** S.

**SEC-01 · APK firmado con una clave pública**
- **Evidencia:** `apps/senda-android/app/build.gradle.kts:14-21`, `senda-test.keystore` versionado, contraseña `senda-test`. Hay un APK distribuido en el proyecto («senda-play 1.apk»).
- **Consecuencia:** cualquiera puede firmar un APK con el mismo ID y la misma clave, que Android instala como actualización con acceso a los datos de la app (claves, mensajes).
- **Corrección:** clave de publicación en secretos de CI; `release` firmada solo en CI; nuevo `applicationId` o rotación de clave; avisar a quien instaló el APK de prueba. La clave de pruebas solo para depuración, con aviso en la app («compilación de pruebas»).
- **Criterio:** ningún artefacto distribuible está firmado con `senda-test`; `apksigner verify --print-certs` muestra la huella de publicación documentada.
- **Dependencias:** tarea humana (crear la clave y guardarla) · **Esfuerzo:** M.

**SEC-02 · Anclas de confianza pegables y organismos autodeclarados**
- **Evidencia:** `roles.mjs:16-19` (cualquiera crea un organismo con `kind` libre); `investor-next/public/senda/coord.mjs:219,228` (el usuario pega `SENDA-ANCLA:`).
- **Consecuencia:** ingeniería social → un falso «Bomberos» envía órdenes de sirena, barrido Wi-Fi o informe de posición.
- **Corrección:** desactivar las órdenes remotas en las superficies públicas (feature flag apagado por defecto) hasta tener una PKI institucional con anclas incluidas en la compilación y firmadas.
- **Esfuerzo:** S (desactivar) · XL (PKI).

**SEC-04 · Salto de la condición de zona declarada**
- **Evidencia:** `coord.mjs:46`: `inDeclaredZone: zone.relayActive || targetsMyBuilding`. El contrato de `remote-command.mjs:8-10` exige zona declarada.
- **Corrección:** `inDeclaredZone: zone.relayActive`, y un test que demuestre el rechazo `NO_DECLARED_ZONE` con `buildingId` coincidente.
- **Esfuerzo:** S.

### P1

| ID | Problema | Evidencia | Corrección | Archivos | Criterio de aceptación | Esfuerzo |
|---|---|---|---|---|---|---|
| **SEC-03** | Rol por regex | `remote-command.mjs:55` | Lista cerrada `COORDINATOR_ROLES` y comparación exacta | `remote-command.mjs`, `roles.mjs` | `role:'NO_COORDINATOR'` se rechaza | S |
| **SEC-05** | Relé abierto | `senda-relay/server.mjs:10,20,37,93-99`; `nostr-ws.mjs:80` | Origen por defecto vacío (no `*`); rate limit con IP real detrás del proxy de confianza; cuota por emisor/destino; `/nostr-sync` con token o lista de pares; reserva de capacidad para `SOS` | `server.mjs`, `nostr-ws.mjs`, `deploy/` | Tests: llenado por un emisor no bloquea un SOS; un par no autorizado → 401 | M |
| **SEC-06** | CRC-16 presentado como detección de manipulación | `drive-field-lab.mjs:505-519` («1-bit tamper RECHAZADO», `basis:'MEDIDO'`) | Renombrar a «detección de errores de transmisión»; añadir una firma o un MAC si se quiere integridad; `basis:'AUTOPRUEBA'` | `drive-field-lab.mjs`, `cits-denm.mjs` | No queda «tamper» ni «MEDIDO» en autopruebas | S |
| **SEC-07** | WebSocket propio sin fuzzing | `nostr-ws.mjs:84+` | Fuzzing de tramas o sustitución por `ws` (dependencia justificada) | `nostr-ws.mjs` | 10⁵ tramas aleatorias sin caída | M |
| **SEC-08** | La bóveda de defensa convive con lo civil | `CLAUDE.md` regla de separación; `packages/senda/src/defense`, `tests/defense` | Repositorio privado separado | — | `master` civil sin `defense/` | M |
| **TRUTH-03** | Etiquetas de evidencia engañosas | `evidence/drive-calibration/pixel7-*.json` (`viewport`); `evidence/device-field/summary.json` (`sha: "LOCAL"`, ruta de Windows); `drive-field-lab.mjs:624` (RGPD `MEDIDO`) | Renombrar `pixel7-*` a `viewport-pixel7-*`; añadir `deviceKind: EMULATED/PHYSICAL`; `sha` real; nueva categoría `AUTOPRUEBA` | `evidence/`, `drive-field-lab.mjs`, validadores | Un validador rechaza evidencia sin SHA ni `deviceKind` | M |
| **TRUTH-04** | «DENM ETSI» que no lo es | `cits-denm.mjs:1-13` | Renombrar a «códec compacto SENDA (inspirado en códigos DENM)»; quitar «la hablan DGT 3.0 y NDW» | `cits-denm.mjs`, web | Sin afirmación de interoperabilidad ETSI | S |
| **TRUTH-05** | Afirmaciones sin prueba en la web | `senda-home.tsx:30,84,123,168` | Reformular con el nivel de evidencia («en pruebas», «modelo») | `investor-next/app/senda-home.tsx` y traducciones | Test de lista negra de frases (§17) | S |
| **GOV-03** | 32 PR abiertas, 82 ramas | GitHub | Triaje: fusionar, cerrar o archivar como etiqueta `archive/*` | — | ≤ 5 PR abiertas; ≤ 10 ramas | M (humano) |
| **GOV-04** | Binarios pesados en Git | MP4 de 94 MB, ZIP | Mover a Releases o almacenamiento externo; `.gitattributes` con LFS para lo nuevo | `.gitignore`, `media/`, `entrega/` | Ningún fichero nuevo > 5 MB fuera de LFS | M |
| **GOV-05** | `investor-next` con npm, fuera del workspace | `investor-next/package-lock.json` | Incluirlo en `pnpm-workspace.yaml`, borrar el lock de npm, `pnpm import` | Ídem | `pnpm install --frozen-lockfile` en la raíz lo instala | M |
| **GOV-06** | Identidad de autor no profesional en 51 commits | `git log` | Decisión del fundador: `.mailmap` (solo cambia cómo se muestra) o reescritura del historial (**irreversible**). Configurar `user.name` profesional | `.mailmap` | `git shortlog -se` muestra una identidad coherente | S |
| **ARCH-01** | Varios frontends web solapados | §4.4 | Una sola app web (ver §9) | — | Un solo build de producción | XL |
| **ARCH-02** | Despliegue automático de la V0.1 a GitHub Pages | `deploy.yml` | Desactivar o `workflow_dispatch` manual | `.github/workflows/deploy.yml` | Push a `master` no despliega | S |
| **SCOPE-01** | 237 módulos y alcance disperso | `packages/senda/src` | Etiqueta `tier: core|lab|frozen` en el catálogo; las superficies públicas solo muestran `core` | `app-catalog.mjs` | Test: ningún módulo `frozen` enlazado desde la portada | M |
| **PRIV-01** | Sin DPIA | Repo | DPIA para el caso de vehículo inmovilizado y para la mensajería | `docs/privacy/DPIA.md` | DPIA revisada por un DPO (humano) | L |
| **PRIV-02** | Permisos excesivos en la app pública | `AndroidManifest.xml:10-30` | Mover micrófono, cámara, captura de pantalla y escaneo de radio a una variante `lab`; ubicación en segundo plano solo con justificación | Manifiestos y flavors | La variante pública no pide `RECORD_AUDIO` ni `FOREGROUND_SERVICE_MEDIA_PROJECTION` | M |
| **PRIV-03** | «Desaparecido sin confirmar» a partir de un padrón voluntario | `remote-command.mjs:108` | Desactivado (va con SEC-02) | — | — | S |
| **SAFE-01** | Sin análisis de seguridad funcional | — | STPA del caso de vehículo inmovilizado | `docs/safety/STPA_VEHICULO_INMOVILIZADO.md` | Cada UCA tiene un requisito y un test | L |
| **DATA-01** | Frescura de fuentes poco visible | Consola, «fotos de datos» | Mostrar la antigüedad en cada aviso; caducar o atenuar | `atlas.mjs`, UI | Ningún aviso sin hora de origen | M |
| **FIELD-01** | Cero pruebas F (entre dispositivos) | `evidence/` | Protocolo de campo (§13) | `docs/field/` | Evidencia F firmada con SHA | XL (humano y hardware) |
| **FIELD-02** | Sin medidas de entrega y latencia por portador en WAN real (solo localhost) | `evidence/field/latest.json` (`HTTP_LOCALHOST`) | Prueba P-4 (§13.2) con relés en 2 VPS de países distintos | `docs/field/`, `evidence/field/` | Evidencia con `relayTransport` distinto de localhost y SHA limpio | L (humano) |
| **OPS-01** | Sin procedimiento operativo ni soporte | — | Runbook, matriz RACI, SLA objetivo de piloto | `docs/ops/` | Documento revisado | L |
| **UX-01** | La pantalla «Conducir» no pasa la prueba de los 5 segundos | Capturas del PDF de calibración | Modo conductor de 3 elementos (§10) | UI de conducción | Prueba con 5 usuarios: ≥ 4 entienden en ≤ 5 s | L |
| **UX-02** | Indicadores sin categoría de confianza | Consola | Insignias fijas de las 7 categorías (§10) | UI | Test de componente | M |
| **PROD-01** | Sin flujo cerrado de vehículo inmovilizado | — | §10 | — | E2E en navegador del flujo completo | L |

### P2

| ID | Problema | Corrección | Esfuerzo |
|---|---|---|---|
| **DIST-01** | TTL dependientes del reloj local | Tolerancia de reloj documentada y test con desfases de ±5 min | M |
| **DIST-02** | Federación sin pruebas de partición real | Relés en dos contenedores con `tc netem` | M |
| **OPS-02** | Sin SBOM ni versiones firmadas | `cyclonedx` en CI y etiquetas firmadas | M |
| **DATA-02** | Registro de eventos sin firma exportable | Exportar evidencias firmadas (JSON + firma) | M |
| **DATA-03** | Modelos de incendio y agua sin calibrar | Mover a `/lab` con etiqueta de modelo | S |
| **PROD-02** | Sin flujo de recepción para la asistencia en carretera | Diseño tras el piloto | L |
| **CORE-01** | Los tests de `packages/core` necesitan `dist/` | `pretest: tsc -b` | S |
| **NET-01** | Servidor demo de OSRM y Nominatim público en producción | Instancia propia o proveedor con contrato; caché y rate limit | M |

### P3

iOS nativo · escritorio Tauri firmado · Meshtastic/LoRa · drones · radar mmWave · interoperabilidad C-ITS real con ASN.1 y PKI · patentes.

---

## 8. Mercado y alternativas

> SENDA **no sustituye** a ninguno. Fuentes en el Anexo B. Las celdas marcadas **(n. v.)** son conocimiento general del auditor no verificado en esta sesión.

| Sistema | Capacidades | Limitaciones | Ventaja de SENDA | Desventaja de SENDA | Diferenciación demostrada |
|---|---|---|---|---|---|
| **V16 conectada + DGT 3.0** | Obligatoria en España desde el 01-01-2026; envía la ubicación del vehículo inmovilizado a DGT 3.0, que la reparte a los navegadores | Necesita red NB-IoT/4G en la baliza; no avisa a quien no tenga un navegador conectado | Aviso directo por proximidad sin red (objetivo) | No es un dispositivo homologado; depende de que el conductor lleve la app | **Ninguna en campo** |
| **Waze / Google Maps** (n. v.) | Avisos colaborativos y de autoridades a escala masiva | Necesitan conexión; moderación propietaria | Procedencia abierta y auditable; modo sin red | Sin usuarios ni efecto de red | Ninguna |
| **eCall / NG eCall** | Llamada automática al 112 con datos mínimos (MSD); paso a 4G/5G (IMS) desde 2026 para nuevos tipos y desde 2027 para vehículos nuevos | Solo los ocupantes del vehículo accidentado y el 112 | Avisa a los **demás** conductores | No llega al 112 | Ninguna |
| **ES-Alert / EU-Alert** | Cell broadcast de la autoridad a todos los móviles de una zona | De arriba abajo; sin canal de vuelta | Canal de vuelta y entre pares (objetivo) | Sin autoridad emisora | Ninguna |
| **TETRA / 3GPP MCX** (n. v.) | Voz y datos de misión crítica para profesionales | Caros y cerrados; no para ciudadanos | Capa ciudadana complementaria | Sin certificación | Ninguna |
| **Android Nearby Connections / Wi-Fi Direct** | P2P cifrado sin Internet con BLE, Bluetooth y Wi-Fi | Solo Android/Play Services; alcance corto | Es un **habilitador**, no un competidor | — | — |
| **Briar, Bridgefy, Meshtastic** (n. v.) | Mensajería sin Internet ya publicada; Meshtastic con hardware LoRa | Adopción limitada; sin integración institucional | Integración con fuentes oficiales y procedencia | Llegan tarde a un nicho ocupado | Ninguna |

**Posible espacio diferencial (hipótesis, no demostrada):** «capa abierta y auditable que **une** datos viales oficiales (NAP, V16 publicada) con avisos ciudadanos firmados, muestra siempre **de dónde viene cada aviso y con qué confianza**, y **reenvía** entre teléfonos cuando no hay red, sin prometer la entrega».

---

## 9. Arquitectura objetivo recomendada

### Principio

**Un núcleo, un relé y una web. Todo lo demás es laboratorio.**

```
┌────────────────────────── Superficies ──────────────────────────┐
│  Web/PWA única (Next.js o Vite, a decidir en ARCH-01)             │
│   ├─ /conducir      (conductor: modo 3 elementos)                 │
│   ├─ /mensajes      (sobre cifrado, estado de entrega honesto)    │
│   ├─ /centro        (coordinación: solo lectura + exportación)    │
│   └─ /lab           (simulaciones, etiqueta SIMULACIÓN fija)      │
│  Android = WebView de la misma web + puente BLE/ubicación         │
│  Escritorio (F6, opcional) = Tauri empaquetando /centro            │
└───────────────────────────────────────────────────────────────────┘
┌──────────────────────────── Núcleo ─────────────────────────────┐
│ packages/senda-core (tier: core, < 25 módulos)                    │
│  envelope · sync-protocol · hazard-notice · provenance · ladder   │
│  feeds/nap-datex2 · feeds/ndw · trust (anclas en build)           │
└───────────────────────────────────────────────────────────────────┘
┌──────────────────────────── Servidor ───────────────────────────┐
│ packages/senda-relay: /sync + /nostr con cuotas, pares autorizados │
└───────────────────────────────────────────────────────────────────┘
packages/senda-lab  ← fuego, agua, ferrocarril, sismo, radar, CSI…
(repo privado)      ← defensa
```

### Modelo de datos del aviso de peligro (`HazardNotice v1`)

| Campo | Tipo | Regla |
|---|---|---|
| `id` | 16 B aleatorios | Idempotencia |
| `kind` | enum (`STOPPED_VEHICLE`, `ACCIDENT`, `OBSTACLE`…) | Cerrado |
| `position` | WGS84 + precisión en metros | Obligatoria |
| `heading` / `roadRef` | opcional | Para filtrar el sentido |
| `observedAt` / `expiresAt` | ms | `expiresAt − observedAt ≤ 2 h` por defecto |
| `provenance` | enum de 7 categorías (§10) | **Nunca se infiere en la UI** |
| `source` | `{ name, url, license, fetchedAt }` o `{ signerFingerprint }` | Obligatorio |
| `priority` | 0-9 | |
| `signature` | ECDSA P-256 | Obligatoria si `provenance` es ciudadana |
| `receipts[]` | lista de recibos | Solo recibos verificados |

---

## 10. Diseño funcional del producto final

### Caso de uso único de la primera versión

**Vehículo inmovilizado en una vía.** SENDA registra y distribuye un aviso con procedencia, ubicación, prioridad, caducidad y recibos cuando la infraestructura lo permita. **Nunca afirma que la entrega está garantizada.**

### Pantalla del conductor (prueba de los 5 segundos)

```
┌───────────────────────────────┐
│  ⚠️  VEHÍCULO PARADO           │  ← qué
│  1,1 km · tu carril · A-7 km 412│  ← dónde
│  🟦 Fuente oficial: DGT · 3 min │  ← confianza + frescura
│  [ Reducir ]  [ Ver detalle ]   │  ← acción
└───────────────────────────────┘
Barra inferior: 📶 Red · 🔵 BT · 📨 2 pendientes
```

### Siete categorías de confianza (insignias fijas, nunca mezcladas)

| Insignia | Categoría | Ejemplo |
|---|---|---|
| 🟦 | Fuente oficial **declarada** (feed público con URL y licencia) | NAP DGT, NDW |
| 🟦✔ | Fuente oficial **autenticada** (firma verificada contra un ancla incluida en la compilación) | — hoy ninguna |
| 🟩 | Evidencia **corroborada** (≥ 2 fuentes independientes) | DGT + aviso ciudadano |
| 🟨 | Medición **autenticada** (sensor propio firmado) | — |
| 🟥 | Alerta **validada por autoridad** (`AuthorityGrant`) | — hoy ninguna |
| ⬜ | Recomendación **automática** | «Reduce la velocidad» |
| ⬛ | Información ciudadana **no verificada** | Aviso BLE de otro móvil |

### Estado de entrega (siempre visible en el emisor)

`Guardado en tu móvil` → `Entregado a N relés/teléfonos` → `Recibo de X verificado` · o `Caducado sin recibo`. **Nunca** «Enviado» sin más.

### Sin conexión

Banner fijo: «Sin red: tu aviso se guarda y se pasará a otros móviles SENDA cercanos si los hay. No sabemos si llegará.»

---

## 11. Especificación para DeepSeek + OpenCode

### 11.1 Reglas para el agente (copiar en `AGENTS.md` de la raíz)

```text
1. Nunca hagas push a master. Una rama por tarea: fix/<ID>-<slug>. Una PR por tarea.
2. Usa solo pnpm. No crees package-lock.json ni yarn.lock. No añadas dependencias sin justificarlo en la PR.
3. No borres ni debilites tests. No bajes umbrales de cobertura.
4. Ningún dato sin fuente: si no existe, null y "no medido". Simulación siempre etiquetada.
5. No inventes APIs, endpoints, acuerdos ni resultados.
6. Antes de abrir la PR ejecuta: pnpm install --frozen-lockfile && pnpm build && pnpm type-check && pnpm test.
7. Pega la salida de los comandos de verificación en la descripción de la PR.
8. No despliegues. No toques secretos. No reescribas el historial de Git.
9. Si una tarea necesita hardware, credenciales o una decisión humana: para y escribe BLOCKED en la PR.
10. Commits pequeños (≤ 400 líneas de diff salvo renombrados).
```

> **Nota:** en `.opencode/agents` ya hay 40+ agentes. **No crees más.** Usa un agente ejecutor y uno revisor. Si OpenCode no lee `CLAUDE.md`, enlázalo desde `AGENTS.md` (comprobarlo en la documentación de OpenCode).

### 11.2 Formato de cada tarea

`ID · Objetivo · Contexto · Diagnóstico · Inspeccionar · Modificar · Solución · Riesgos de regresión · Tests · Comandos · Aceptación · Evidencia · Hecho cuando`

---

### FASE 0 — Congelación y gobierno

#### T0.1 · Congelar `master` y protegerlo — **HUMANO**
- **Objetivo:** que nadie (ni agentes) pueda romper `master`.
- **Contexto / Diagnóstico:** GOV-02. 52 commits directos.
- **Inspeccionar:** ajustes del repo en GitHub.
- **Modificar:** protección de rama (no es código).
- **Solución:** PR obligatoria, check `CI / build (22.x)` obligatorio, una revisión, sin force-push, sin borrado.
- **Riesgos:** ninguno.
- **Tests:** —
- **Comandos:** `git push origin HEAD:master` desde una rama de prueba → debe fallar.
- **Aceptación:** el push se rechaza.
- **Evidencia:** captura de los ajustes en `docs/governance/BRANCH_PROTECTION.md`.
- **Hecho cuando:** existe la captura con fecha.

#### T0.2 · `AGENTS.md` con las reglas de §11.1
- **Objetivo:** dar al agente una constitución única.
- **Diagnóstico:** solo existe `CLAUDE.md`; 40+ agentes en `.opencode`.
- **Inspeccionar:** `CLAUDE.md`, `.opencode/agents/*.md`.
- **Modificar:** crear `AGENTS.md` (raíz).
- **Solución:** copiar §11.1 y enlazar `CLAUDE.md`.
- **Riesgos:** ninguno.
- **Tests:** —
- **Comandos:** `test -f AGENTS.md && grep -c "pnpm" AGENTS.md`
- **Aceptación:** el fichero existe y contiene las 10 reglas.
- **Evidencia:** PR.
- **Hecho cuando:** fusionada.

#### T0.3 · Triaje de PR y ramas — **HUMANO + agente**
- **Objetivo:** ≤ 5 PR abiertas.
- **Diagnóstico:** GOV-03.
- **Inspeccionar:** las 32 PR.
- **Solución:** el agente genera `docs/governance/PR_TRIAGE_2026-12.md` con: PR, rama, ficheros, conflictos con `master` (`git merge-tree`), recomendación (fusionar / cerrar / archivar). **El fundador decide.**
- **Comandos:** `git merge-tree $(git merge-base master origin/<rama>) master origin/<rama> | grep -c '<<<<<<<'`
- **Aceptación:** tabla completa con las 32 PR.
- **Hecho cuando:** el fundador marca la decisión de cada fila.

#### T0.4 · Desactivar el despliegue automático de la V0.1
- **Objetivo:** un solo dominio público.
- **Diagnóstico:** ARCH-02.
- **Modificar:** `.github/workflows/deploy.yml` → `on: workflow_dispatch`.
- **Riesgos:** ninguno.
- **Comandos:** `grep -n "workflow_dispatch" .github/workflows/deploy.yml`
- **Aceptación:** no hay disparador `push`.
- **Hecho cuando:** fusionada.

---

### FASE 1 — Errores P0

#### T1.1 · Arreglar el type-check y el desempate de latencia (GOV-01)
- **Objetivo:** `pnpm type-check` en verde y algoritmo correcto.
- **Contexto:** `c9d410e`. Revisa primero la PR #131 y reutilízala si es correcta.
- **Diagnóstico:** `best.maxLatMs` es `undefined` (`deadline-redundancy.mjs:235-236`); `readonly` en `redundancy-scenario.mjs:40`.
- **Inspeccionar:** `packages/senda/src/deadline-redundancy.mjs`, `packages/senda/src/redundancy-scenario.mjs`, `packages/senda/tests/deadline-redundancy.test.mjs`.
- **Modificar:** ambos ficheros fuente + el test.
- **Solución:** `best.st.maxLatMs`; tipo del parámetro `bearers` como `ReadonlyArray<…>` en JSDoc.
- **Riesgos:** cambia el plan elegido en caso de empate → los escenarios guardados en `evidence/` pueden variar: **regenerarlos y explicar el cambio** en la PR.
- **Tests:** caso con dos estados de igual probabilidad y latencias de 200 y 800 ms → gana el de 200.
- **Comandos:** `pnpm --filter @senda/core type-check && node --test packages/senda/tests/deadline-redundancy.test.mjs`
- **Aceptación:** 0 errores de tipo; el test nuevo pasa y falla con el código antiguo.
- **Evidencia:** salida de los comandos en la PR.
- **Hecho cuando:** fusionada con CI en verde.

#### T1.2 · Catálogo y marco común de `redundancia` (GOV-01)
- **Objetivo:** tests del catálogo en verde.
- **Contexto:** revisa la PR #132.
- **Inspeccionar:** `packages/senda/src/app-catalog.mjs`, `investor-next/vercel.json`, `investor-next/public/senda/redundancia.html`, `packages/senda/tests/app-catalog.test.mjs`.
- **Modificar:** `app-catalog.mjs`, `redundancia.html`; después `node packages/senda/scripts/sync-web.mjs`.
- **Solución:** añadir la entrada al catálogo con `tier:'lab'` y la carga del marco común igual que las demás páginas.
- **Riesgos:** la copia web desincronizada → ejecutar `sync-web`.
- **Tests:** los existentes.
- **Comandos:** `node --test packages/senda/tests/app-catalog.test.mjs`
- **Aceptación:** 0 fallos.
- **Hecho cuando:** fusionada.

#### T1.3 · Diagnosticar `copiloto-ui.test.mjs` (GOV-01)
- **Objetivo:** saber si el «Uncaught (in promise)» es real o del entorno.
- **Inspeccionar:** `packages/senda/tests/copiloto-ui.test.mjs:141-344` y la página que carga.
- **Solución:** capturar el mensaje completo (`page.on('pageerror')` con la pila); si es una petición de red bloqueada, gestionar el rechazo en la app (es un bug real: una promesa sin `catch`), **no** silenciar el test.
- **Riesgos:** tentación de añadir un filtro al test → **prohibido**.
- **Comandos:** `node --test packages/senda/tests/copiloto-ui.test.mjs`
- **Aceptación:** pasa en local sin red y en CI.
- **Evidencia:** pila del error antes y después.
- **Hecho cuando:** fusionada.

#### T1.4 · TLE: auténticos de verdad o ilustrativos (TRUTH-01)
- **Objetivo:** ningún dato orbital falso con etiqueta de auténtico.
- **Contexto:** revisa la PR #56.
- **Inspeccionar:** `apps/senda-live/web/src/science/orbital-kinematics.mjs`, `apps/senda-live/web/src/components/Globe4DStudio.tsx`, los 11 usos de `AUTHENTIC_DATED_TLES`.
- **Modificar:** los dos ficheros + los usos.
- **Solución:** (1) `parseTle` valida el checksum de ambas líneas y lanza un error si falla; (2) renombrar a `ILLUSTRATIVE_TLES`, modo por defecto `CINEMATIC_ILLUSTRATIVE` y etiqueta visible «Órbitas ilustrativas, no posiciones reales»; (3) opcional: script `scripts/fetch-tle.mjs` que descarga de CelesTrak y guarda la fecha y el SHA-256 del fichero.
- **Riesgos:** el globo deja de dibujar satélites «científicos» → aceptable.
- **Tests:** `tle-checksum.test.mjs`: recorre todos los ficheros del repo con TLE y valida el checksum.
- **Comandos:** `node --test apps/senda-live/tests/*.test.mjs && git grep -n AUTHENTIC_DATED_TLES`
- **Aceptación:** el `grep` no devuelve nada; el test falla si se reintroduce una TLE inválida.
- **Hecho cuando:** fusionada **y** desplegada (comprobar en la web).

#### T1.5 · Estados reales en la activación de área (TRUTH-02)
- **Inspeccionar / Modificar:** `packages/senda/src/area-activation.mjs:40-60`, su test.
- **Solución:** `ADSB_AIS_REMOTEID` y `MESHTASTIC_PUBLIC` → `status:'NEEDS_HARDWARE'`. Test: todo `LIVE` debe tener un `module` que exista como fichero (`existsSync`).
- **Comandos:** `node --test packages/senda/tests/area-activation.test.mjs`
- **Aceptación:** el test nuevo falla con los valores antiguos.
- **Hecho cuando:** fusionada + `sync-web`.

#### T1.6 · Cerrar la zona declarada (SEC-04)
- **Modificar:** `investor-next/public/senda/coord.mjs:46` (y la fuente original si existe fuera de `public`), `packages/senda/src/incident-ops.mjs` si repite el patrón.
- **Solución:** `inDeclaredZone: zone.relayActive`.
- **Tests:** orden con `buildingId` coincidente y sin zona → `NO_DECLARED_ZONE`.
- **Comandos:** `node --test packages/senda/tests/coordination-flow.test.mjs packages/senda/tests/building-twin.test.mjs`
- **Aceptación:** test nuevo en verde y en rojo con el código antiguo.

#### T1.7 · Desactivar las órdenes remotas en público (SEC-02, PRIV-03)
- **Objetivo:** que ninguna superficie pública pueda recibir ni enviar órdenes hasta tener PKI.
- **Inspeccionar:** `coord.mjs`, `incident-ops.mjs`, el catálogo, el puente Android (`NATIVE_ONLY`).
- **Solución:** flag `FEATURES.remoteCommands = false` en compilación; la UI muestra «Función de laboratorio, desactivada». Pegar anclas solo en `/lab`.
- **Riesgos:** las demos de la película dejan de funcionar en la web → se mantienen en `/lab`.
- **Tests:** con el flag apagado, `handleBroadcast` no ejecuta ninguna acción.
- **Aceptación:** test + revisión manual de la portada.

#### T1.8 · Rol exacto (SEC-03)
- **Modificar:** `packages/senda/src/remote-command.mjs:55`, `roles.mjs`.
- **Solución:** `export const COORDINATOR_ROLES = Object.freeze(['COORDINATOR','INCIDENT_COMMANDER','JEFE_INTERVENCION','MANDO'])`, comparación con `includes`.
- **Tests:** `NO_COORDINATOR`, `coordinator-trainee` → rechazados.

#### T1.9 · Firma del APK (SEC-01) — **HUMANO + agente**
- **Humano:** crear la clave de publicación y guardarla como secreto de GitHub (`SENDA_UPLOAD_KEYSTORE_B64`, `…_PASSWORD`).
- **Agente:** `signingConfigs.release` desde variables de entorno; `senda-android-release.yml` firma solo con el secreto; la clave de pruebas solo para `debug`; banner «COMPILACIÓN DE PRUEBAS» en `debug`.
- **Comandos:** `apksigner verify --print-certs app-release.apk`
- **Aceptación:** la huella SHA-256 coincide con la documentada en `docs/security/ANDROID_SIGNING.md`.
- **Bloqueado hasta:** que existan los secretos.

---

### FASE 2 — Integridad arquitectónica

#### T2.1 · `investor-next` dentro del workspace pnpm (GOV-05)
- **Modificar:** `pnpm-workspace.yaml`, borrar `investor-next/package-lock.json`, `pnpm-lock.yaml`.
- **Solución:** `pnpm import` en `investor-next` y añadirlo al workspace; mismas versiones.
- **Riesgos:** cambia el build de Vercel → probar con `vercel build` en local (sin desplegar).
- **Comandos:** `pnpm install --frozen-lockfile && pnpm --filter civic-relay-investor build`
- **Aceptación:** un único lockfile en el repo.

#### T2.2 · Niveles de módulo (`tier`) (SCOPE-01)
- **Modificar:** `app-catalog.mjs` (campo `tier`), test nuevo.
- **Solución:** `core` = conducir, mensajes, mapa con avisos y centro; `lab` = el resto; `frozen` = radar, CSI, escombros, defensa y dron.
- **Tests:** la portada no enlaza `frozen`; cada `lab` lleva la etiqueta «Laboratorio».
- **Aceptación:** test en verde.

#### T2.3 · `pretest` en `packages/core` (CORE-01)
- `"pretest": "tsc -b"` en `packages/core/package.json`. Aceptación: `pnpm --filter @civic-relay/core test` en un clon limpio da 26/26.

#### T2.4 · Decisión de frontend único (ARCH-01) — **ADR, decisión humana**
- El agente escribe `docs/adr/ADR-0XX-frontend-unico.md` con 2 opciones (Next en `investor-next` frente a Vite en `apps/senda-live`), coste de migración por ruta y recomendación. **No migra nada** hasta la aprobación.

#### T2.5 · Binarios fuera de Git (GOV-04)
- **Solución:** `.gitattributes` con LFS para `*.mp4 *.zip *.pdf` nuevos; mover los vídeos a Releases y enlazarlos. **No reescribir el historial** (decisión humana aparte).
- **Aceptación:** un hook de CI rechaza ficheros nuevos > 5 MB fuera de LFS.

---

### FASE 3 — Seguridad, identidad y confianza

#### T3.1 · Relé endurecido (SEC-05)
- **Inspeccionar:** `packages/senda-relay/server.mjs`, `nostr-ws.mjs`, `deploy/`.
- **Solución:**
  - `ALLOWED_ORIGINS` sin valor por defecto (`*` solo si se pide).
  - `TRUST_PROXY=1` → IP de `x-forwarded-for` solo del proxy configurado.
  - Cuota por `header.to` y por emisor (N sobres/hora).
  - 10 % de la capacidad reservado a `kind === 'SOS'`.
  - `/nostr-sync` exige `Authorization: Bearer` de una lista `PEER_TOKENS`.
- **Riesgos:** rompe la federación existente → actualizar `tri-country-lab.mjs` con tokens.
- **Tests:** (a) emisor que llena su cuota → 429 solo para él; (b) relé al 100 % acepta un SOS; (c) par sin token → 401.
- **Comandos:** `pnpm --filter @senda/relay test && node packages/senda/scripts/tri-country-lab.mjs`
- **Aceptación:** los 3 tests en verde; el laboratorio sigue entregando.

#### T3.2 · Fuzzing del WebSocket (SEC-07)
- Test que envía 10⁵ tramas aleatorias, con longitud extendida, fragmentadas y con máscara inválida. Aceptación: el proceso no cae, la memoria es estable (< 2× la inicial).

#### T3.3 · Etiquetas honestas en el laboratorio de campo (SEC-06, TRUTH-03)
- **Modificar:** `packages/senda/src/drive-field-lab.mjs:505-626`, `cits-denm.mjs:1-13`.
- **Solución:** nueva base `AUTOPRUEBA`; «detección de errores (CRC-16)» en lugar de «tamper»; quitar «RGPD MEDIDO» y poner «Comprobación local: 0 MAC guardadas»; renombrar el códec.
- **Tests:** lista negra: `/tamper/i`, `/ETSI .* operativo/`, `/RGPD.*MEDIDO/`.

#### T3.4 · Evidencia con procedencia (TRUTH-03)
- **Solución:** `scripts/validate-field-evidence.mjs` exige `sha` de 40 caracteres, `worktreeDirty:false` para evidencia citada y `deviceKind ∈ {EMULATED, PHYSICAL}`; renombrar `pixel7-*` a `viewport-pixel7-*`.
- **Aceptación:** el validador falla con `evidence/device-field/summary.json` actual hasta corregirlo.

#### T3.5 · Separar defensa (SEC-08) — **HUMANO decide**
- El agente lista los ficheros de defensa y prepara la PR de retirada; el fundador crea el repo privado.

#### T3.6 · DPIA y permisos (PRIV-01, PRIV-02)
- **Agente:** borrador `docs/privacy/DPIA_v0.md` (finalidades, datos, base jurídica, riesgos, medidas) y flavor `lab` que concentra micrófono, cámara, captura y escaneo de radio.
- **Humano:** revisión por un DPO.
- **Aceptación:** `aapt dump permissions` de la variante pública sin `RECORD_AUDIO` ni `FOREGROUND_SERVICE_MEDIA_PROJECTION`.

---

### FASE 4 — Núcleo de emergencias real

#### T4.1 · `HazardNotice v1` (§9)
- **Crear:** `packages/senda/src/hazard-notice.mjs`, schema en `packages/senda/schemas/`, tests.
- **Solución:** crear, firmar, verificar, caducar y deduplicar; `provenance` obligatoria entre las 7 categorías.
- **Tests:** propiedades (fast-check **no**: no añadir dependencias; usar el generador propio de `properties-critical.test.mjs`).
- **Aceptación:** 100 % de ramas en el módulo (c8).

#### T4.2 · NAP DGT en DATEX II v3.6 con frescura (DATA-01)
- **Contexto:** el feed antiguo de incidencias del NAP de la DGT figura como obsoleto desde el 12-01-2026; existe uno nuevo en DATEX II v3.6.
- **Inspeccionar:** `datex2.mjs`, `dgt-infra.mjs`, `AppActivity.java:259`.
- **Solución:** un único cliente; cada aviso lleva `fetchedAt` y `sourceUrl`; si el feed tiene más de 15 min → insignia «dato antiguo».
- **Tests:** fixture real guardado en `fixtures/` con fecha y licencia.
- **Aceptación:** ningún aviso sin `fetchedAt`.

#### T4.3 · Flujo de vehículo inmovilizado (PROD-01)
- **Solución:** el conductor pulsa «Estoy parado» → `HazardNotice STOPPED_VEHICLE` firmado → cola → relé si hay red, BLE si no → estado de entrega honesto.
- **Tests:** E2E en Playwright con red cortada y restaurada.
- **Aceptación:** el estado pasa por `Guardado → Entregado a relé → Recibo verificado` sin ningún «Enviado» genérico.

---

### FASE 5 — Android

| ID | Objetivo | Solución | Aceptación |
|---|---|---|---|
| T5.1 | `versionCode` automático | Derivado del número de ejecución de CI | Dos builds seguidos instalan como actualización |
| T5.2 | Modo conductor de 3 elementos (UX-01) | §10 | Prueba de 5 segundos con 5 personas (humano) |
| T5.3 | OSRM/Nominatim (NET-01) | Proveedor con contrato o instancia propia; caché | Sin `router.project-osrm.org` en `NetAllow` de producción |
| T5.4 | Informe de fallos local | Registro local exportable, sin envío automático | Botón «Exportar diagnóstico» |
| T5.5 | Tests instrumentados mínimos | Arranque, permisos denegados, sin red | `connectedAndroidTest` en el emulador de CI |

### FASE 6 — Escritorio (solo si hay demanda institucional)

| ID | Objetivo | Aceptación |
|---|---|---|
| T6.1 | Tauri empaqueta `/centro` sin funciones propias | `cargo tauri build` en CI para Linux y Windows |
| T6.2 | Actualizador firmado | Firma verificada en la actualización |

### FASE 7 — Web y centro de coordinación

| ID | Objetivo | Aceptación |
|---|---|---|
| T7.1 | Insignias de las 7 categorías (UX-02) | Test de componente: ningún aviso sin insignia |
| T7.2 | Lista negra de frases (§17) en el CI de la web | El CI falla si aparece una frase prohibida |
| T7.3 | Commit y tests reales en el pie de la web | El SHA mostrado coincide con el del despliegue; cifras de tests generadas por CI, no escritas a mano |
| T7.4 | Exportación firmada de eventos (DATA-02) | JSON + firma verificable con un script |

### FASE 8 — Rendimiento, accesibilidad y resiliencia

| ID | Objetivo | Aceptación |
|---|---|---|
| T8.1 | WCAG 2.2 AA en `/conducir` y `/mensajes` | axe-core 0 violaciones graves |
| T8.2 | LCP en 4G simulado | ≤ 2,5 s en Lighthouse CI |
| T8.3 | Partición de relés (DIST-02) | Dos contenedores con `tc netem`; convergencia ≤ 2 ciclos tras reconectar |
| T8.4 | Desfase de reloj (DIST-01) | ±5 min sin pérdida ni aceptación indebida |

### FASE 9 — Pruebas físicas e interoperabilidad — **HUMANO + hardware**

Ver §13.2. **Ninguna afirmación de nivel E/F antes de completar T9.x.**

### FASE 10 — Release, documentación y financiación

| ID | Objetivo | Aceptación |
|---|---|---|
| T10.1 | `RELEASE_TRUTH_v0.2.md` generado desde CI con la matriz de §3 | Cada fila enlaza a un test o a una evidencia |
| T10.2 | SBOM y etiquetas firmadas (OPS-02) | `cyclonedx` en los artefactos |
| T10.3 | Dossier de financiación sin frases prohibidas | Revisión con la lista §17 |
| T10.4 | `.mailmap` o decisión sobre la identidad de autor (GOV-06) | Decisión registrada |

---

## 12. Orden de ejecución y dependencias

```
F0: T0.1(H) ─┬─ T0.2 ─ T0.4
             └─ T0.3(H)
F1 (en serie, mismo paquete): T1.1 → T1.2 → T1.3
F1 (en paralelo, ficheros distintos): T1.4 | T1.5 | T1.6 → T1.7 → T1.8 | T1.9(H)
F2: T2.3 | T2.1 → T2.2 → T2.4(H) ; T2.5
F3: T3.1 → T3.2 ; T3.3 → T3.4 ; T3.5(H) ; T3.6(H)
F4: T4.1 → T4.2 → T4.3
F5: T5.1 | T5.3 ; T5.2 tras T4.3 ; T5.4 ; T5.5
F6: solo tras ADR + demanda
F7: T7.1 tras T4.1 ; T7.2 | T7.3 | T7.4
F8: tras F7
F9: tras F5 (hardware)
F10: tras F9 para cifras E/F ; T10.2 y T10.4 en cualquier momento
```

**Prohibido en paralelo:** dos tareas que toquen `packages/senda/src/app-catalog.mjs`, `sync-web` o `investor-next/public/senda/core` a la vez (la copia web produce conflictos).

---

## 13. Plan de pruebas automatizadas y físicas

### 13.1 Automatizadas (puertas de CI)

| Puerta | Comando | Umbral |
|---|---|---|
| Tipos | `pnpm type-check` | 0 errores |
| Unit + propiedades | `pnpm test` | 0 fallos |
| Cobertura de módulos `core` | `node packages/senda/scripts/run-coverage-f2.mjs` | ≥ 90 % (actual) |
| Mutación (módulos `core`) | `node packages/senda/scripts/run-mutation-f2.mjs` | No bajar del valor actual |
| Veracidad | lista negra §17 + checksum TLE + `LIVE ⇒ módulo existe` | 0 coincidencias |
| Seguridad | tests SEC-02…05 | Verde |
| Navegador | Playwright `/conducir`, `/mensajes` sin red | Verde |
| Evidencia | `validate-field-evidence.mjs` | SHA real, `deviceKind` |

### 13.2 Físicas (protocolo mínimo; nada se anuncia sin esto)

| Prueba | Montaje | Métrica | Repeticiones | Nivel |
|---|---|---|---|---|
| P-1 BLE estático | 2 Android distintos, 5/20/50/100 m, línea de vista y obstáculo | Tasa de entrega, latencia | 30 por punto | F |
| P-2 BLE en movimiento | Coche parado + coche a 30/60/90 km/h en **pista cerrada** | Distancia y tiempo de aviso antes del punto | 10 por velocidad | F |
| P-3 Relé de 2 saltos | A → B → C con A y C fuera de alcance | Entrega y recibo | 20 | F |
| P-4 WAN SE⇄NL | Relés en 2 VPS de países distintos + 2 móviles reales | Latencia extremo a extremo | 50 | F |
| P-5 Sonido | 2 móviles a 0,5/1/2 m con ruido de tráfico | Éxito de la trama | 30 | F |
| P-6 Sin red | Modo avión + BLE | Cola persistente tras reinicio | 10 | E |

Cada prueba: protocolo publicado **antes**, SHA del build, modelos de teléfono, hora, clima, datos crudos y vídeo. **Pista cerrada y permisos** para P-2 (no en vía pública).

---

## 14. Criterios GO/NO-GO por estado

| Estado | GO si… | NO-GO si… |
|---|---|---|
| **A. Release técnico** | `master` protegido; CI en verde 7 días seguidos; P0 = 0; SBOM; APK firmado con clave de publicación; despliegue = SHA etiquetado | Cualquier P0 abierto; tests desactivados; datos sin fuente |
| **B. Release de producto** | A + P1 de UX/veracidad cerrados; lista §17 limpia; módulos `frozen` fuera de las superficies; prueba de 5 s superada | Botón o indicador sin estado real detrás; insignias mezcladas |
| **C. Piloto controlado** | B + P-1…P-6 superadas; DPIA revisada; STPA; procedimiento operativo; seguro; permiso del titular de la vía o pista; consentimiento informado | Pruebas en vía pública sin autorización; ausencia de responsable de seguridad |
| **D. Operación institucional** | C + convenio firmado; PKI institucional; ENS; SLA y soporte 24/7 con más de una persona; integración autorizada (NAP/CECOP) | Dependencia de una sola persona; anclas pegables; sin contrato |

**Estado actual: no cumple A.**

---

## 15. Elementos a eliminar o desactivar

| Elemento | Acción |
|---|---|
| Órdenes remotas a teléfonos (`coord.mjs`, sirena, Wi-Fi, «desaparecidos») | Desactivar en público |
| `AUTHENTIC_DATED_TLES` | Renombrar o sustituir |
| Radar a través de pared, CSI, escombros, dron, defensa | Fuera de la web pública y de la app |
| Grabación de pantalla, escaneo de radio y micrófono en la app pública | Mover al flavor `lab` |
| Despliegue automático de `apps/web` | Desactivar |
| Cifras de tests escritas a mano en la web | Sustituir por las generadas en CI |
| «Codec ETSI operativo», «tamper», «RGPD MEDIDO» | Reformular |
| Vídeos en Git | Mover a Releases |
| `senda-test.keystore` para distribución | Solo depuración |

---

## 16. Lo que se puede anunciar hoy

- «Prototipo de investigación de código abierto (MIT) para coordinación en emergencias con red degradada.»
- «Mensajes cifrados de extremo a extremo con recibo verificable, **probados en navegador y entre procesos en un mismo ordenador**.»
- «Relés de almacenamiento y reenvío que no ven el contenido, **probados en laboratorio local**.»
- «Muestra incidencias viales publicadas por fuentes oficiales abiertas (DGT, NDW) indicando la fuente.»
- «Más de 1.250 pruebas automáticas en el núcleo» — **solo cuando CI esté en verde** y citando el SHA.

---

## 17. Afirmaciones prohibidas hasta tener pruebas

| Frase | Hasta |
|---|---|
| «Funciona sin cobertura», «llamadas sin Internet» | P-1, P-5 y P-6 superadas |
| «Red mallada», «multihop» | P-3 superada |
| «Entrega garantizada», «más rápido que WhatsApp» | **Nunca** como garantía |
| «Interoperable con DENM / C-ITS / DGT 3.0» | Códec ASN.1 real y prueba con un equipo C-ITS |
| «Integrado con el 112», «alerta oficial» | Convenio firmado |
| «Habría avisado horas antes» (Eaton, DANA, Ahr) | Estudio retrospectivo revisado por terceros |
| «Datos orbitales auténticos» | T1.4 cerrada |
| «Hardware real medido», «MEDIDO» en autopruebas | T3.3 y T3.4 |
| «Cumple el RGPD», «ENS», «certificado» | Evaluación formal |
| «Probado en Pixel 7» para evidencia emulada | Evidencia `deviceKind: PHYSICAL` |
| «Teorema de redundancia» como resultado validado | T1.1 + revisión matemática externa |

---

## 18. Preparación para financiación

| Vía | Encaje hoy | Requisitos que faltan |
|---|---|---|
| **Horizon Europe Cluster 3 — Disaster-Resilient Society** | 🟡 Como socio tecnológico en un consorcio | La convocatoria DRS 2026 cerró el 05-11-2026; preparar la siguiente con socios profesionales (protección civil, primeros intervinientes), TRL por subsistema y plan de pilotos |
| **EIC (Pathfinder/Accelerator)** | ❌ Hoy | Empresa constituida, equipo, tracción y evidencia física; el EIC 2026 pilota retos tipo ARPA (revisar su encaje) |
| **NLnet / NGI** | ⚠️ | La política de IA generativa citada en el README restringe el uso de IA en la solicitud y en los artefactos financiados: hay que verificar la versión vigente antes de plantearlo |
| **Compra pública innovadora (CPI)** | ❌ Hoy | Necesita que una administración defina la necesidad; SENDA puede aportar a la consulta preliminar de mercado |
| **Capital privado** | ❌ | Equipo, cliente, foco |
| **Subvenciones regionales/nacionales de I+D** | 🟡 | Empresa y presupuesto; tras F0–F3 |

**Evidencia mínima para cualquier solicitud:** `master` verde y protegido, matriz de §3 con enlaces, P-1 y P-3 superadas, carta de interés de un usuario final y DPIA en borrador.

---

## 19. Conclusión

### ¿Qué impediría hoy que una institución o un inversor serio financiase SENDA?

1. **Un dato fabricado con etiqueta de auténtico** (TLE) y etiquetas «MEDIDO» sobre autopruebas: rompe la confianza en todo lo demás, aunque el resto sea honesto.
2. **`master` en rojo, sin protección y con pushes directos**: no hay versión que auditar.
3. **Una función insegura de órdenes remotas** a teléfonos ciudadanos, publicada en la web.
4. **APK con clave de firma pública.**
5. **Ninguna prueba física entre dispositivos**, que es justo lo que define el valor del producto.
6. **Alcance disperso para una sola persona**: 237 módulos y 4 frontends sin cliente.
7. **Sin equipo, sin socio institucional y con propiedad intelectual débil.**

### Lo que sí lo haría financiable como I+D

Cerrar **F0–F3** (unas 2-3 semanas de trabajo de agente con revisión humana diaria, estimación no medida), estrechar el producto al **vehículo inmovilizado + mensajería degradada honesta**, ejecutar **P-1 y P-3** con dos o tres teléfonos y conseguir **una carta de interés** de una autoridad vial o de protección civil.

**Nota de confianza global: 82 %.** Limitaciones: sin registros de CI, sin la página 2 de PR, sin compilar Android/iOS/Tauri, sin dispositivos y sin descompilar el APK distribuido.

## 20. Estado tras la remediación (v1.1)

Rama local **`fix/audit-2026-11-30`**, 13 commits sobre `1f215f1`. Verificado con los comandos de CI: `pnpm build` ✅, `pnpm type-check` ✅ (0 errores), `pnpm test` ✅ (1.646/1.646) y `node --test investor-next/tests/*.test.mjs` ✅ (174/174).

### Cerrado

| ID | Qué se hizo | Test que lo protege |
|---|---|---|
| GOV-01 | Type-check en verde; desempate sobre `best.st`; `redundancia` en catálogo, marco común y guía | `deadline-redundancy.test.mjs`, `app-catalog`, `app-guide` |
| GOV-01 (copiloto) | **Bug real:** sin WebGL, `conducir.mjs` lanzaba una promesa sin capturar. Ahora muestra el radar | `copiloto-ui.test.mjs` |
| TRUTH-01 | `ILLUSTRATIVE_TLES` + checksum obligatorio en `parseTle`; globo en modo ilustrativo con aviso; TLE de `sovereign-mesh-kit` rotulados; **eliminada una reserva de TLE inventados con `httpStatus: 200` falso** en `capture-corridor-fixtures.mjs` | `orbital-kinematics.test.mjs` |
| TRUTH-02 | ADS-B/AIS/Remote ID y Meshtastic → `NEEDS_HARDWARE` | `area-activation.test.mjs` |
| TRUTH-03/04, SEC-06 | Base `AUTOPRUEBA`; sin «tamper», «ETSI operativo» ni «RGPD MEDIDO»; códec rotulado como no interoperable | `drive-field-lab.test.mjs` |
| TRUTH-05 | Textos ES/EN/NL reformulados; lista negra de frases en CI | `investor-next/tests/claims-blacklist.test.mjs` |
| SEC-02, SEC-04, PRIV-03 | Órdenes remotas apagadas en público (`?lab=1` para laboratorio); zona declarada obligatoria | `remote-command-hardening.test.mjs` |
| SEC-03 | `COORDINATOR_ROLES` exacta en `remote-command` y `roles.resolveActor` | Ídem |
| SEC-05 | IP real tras proxy, presupuesto por IP, cuota por destinatario, `/nostr-sync` con token, **desalojo por prioridad** (antes un aluvión podía expulsar un SOS y el desalojo era destructivo aunque no bastara) | `senda-relay/tests/hardening.test.mjs`, `bundle-eviction.test.mjs` |
| SEC-01 (parte de código) | Firma release desde secretos; publicación manual; aborta si detecta la huella de la clave de pruebas (`45ba31e9…`). **Hallazgo nuevo:** el workflow publicaba en cada push APK de depuración firmados con la clave pública | No compilado aquí (sin Android SDK) |
| T0.2, ARCH-02, CORE-01, T5.1 | `AGENTS.md`; despliegue V0.1 manual; `pretest` de core; `versionCode` de CI | — |

### Hallazgos nuevos durante la remediación

- `sync-web.mjs` publica los 5 módulos de `src/defense` en `investor-next/public/senda/core/defense/` (no enlazados desde ninguna página). Decisión humana (SEC-08).
- 5 páginas construyen mapas MapLibre; solo `conducir.mjs` tiene ahora la caída controlada sin WebGL.
- CORS `*` en el relé se mantiene: la API no usa cookies ni credenciales. SEC-05 queda sin esa parte por decisión técnica justificada.

### Pendiente (humano, hardware o decisión)

GOV-02 (proteger `master`), GOV-03 (triaje de PR), GOV-04 (binarios), GOV-05 (`investor-next` en pnpm), GOV-06 (identidad de autor), SEC-01 (crear la clave y los secretos), SEC-07, SEC-08, PRIV-01/02, SAFE-01, ARCH-01, SCOPE-01, DATA-*, PROD-*, UX-*, OPS-*, FIELD-* y fases 4-10. El prompt para DeepSeek las ordena.

---

## Anexo A. Comandos para reproducir la auditoría

```bash
git clone https://github.com/abrahamhl/civic-relay.git && cd civic-relay
git checkout 1f215f12a62a1901b673020fdea35c8b3bd51370
corepack enable && pnpm install --frozen-lockfile
pnpm -r type-check                                   # 3 errores
node --test packages/senda/tests/*.test.mjs          # 1251/1254
git log --first-parent master --no-merges --format='%s' | grep -vc "(#[0-9]*)$"   # 52
# Checksum de las TLE:
node -e "const s=require('fs').readFileSync('apps/senda-live/web/src/science/orbital-kinematics.mjs','utf8');for(const m of s.matchAll(/line[12]: '([^']+)'/g)){const l=m[1];let c=0;for(const ch of l.slice(0,68)){if(/\d/.test(ch))c+=+ch;else if(ch==='-')c+=1;}console.log(l.slice(0,9),c%10,l[68]);}"
grep -n "COORD|JEFE" packages/senda/src/remote-command.mjs
grep -n "targetsMyBuilding" investor-next/public/senda/coord.mjs
grep -n "storePassword" apps/senda-android/app/build.gradle.kts
```

---

## Anexo B. Fuentes externas

- Interior/La Moncloa — Baliza V16 conectada, obligatoria desde el 01-01-2026: https://www.lamoncloa.gob.es/serviciosdeprensa/notasprensa/interior/Paginas/2025/251125-obligacion-baliza-v16-carretera.aspx
- DGT — V-16 conectada como único medio legal desde 2026: https://www.dgt.es/comunicacion/notas-de-prensa/20251125-dgt-recuerda-la-obligacion-de-disponer-de-la-baliza-v-16-para-senalizar-averias-y-accidentes-en-carretera/index.html
- DGT — DGT 3.0 envía a los navegadores la ubicación de las V-16: https://www.interior.gob.es/opencms/es/detalle/articulo/DGT-3.0-ya-envia-a-los-navegadores-la-ubicacion-de-los-vehiculos-averiados-en-carretera-que-utilizan-la-V-16-conectada/
- BOE — Protocolo de conexión V-16 con el NAP: https://boe.gob.es/boe/dias/2021/12/10/pdfs/BOE-A-2021-20433.pdf
- NAP DGT — Incidencias (feed obsoleto desde el 12-01-2026): https://nap-pre.dgt.es/en/dataset/incidencias-dgt · nuevo DATEX2 v3.6: https://nap.dgt.es/en/tag/incidencias
- Interoperable Europe — eCall por conmutación de paquetes desde 2026: https://interoperable-europe.ec.europa.eu/collection/rolling-plan-ict-standardisation/ecall-rp-2026
- EUR-Lex — Reglamento Delegado (UE) 2024/1180: https://eur-lex.europa.eu/eli/reg_del/2024/1180/oj/eng
- Interior — ES-Alert operativo en toda España: https://www.interior.gob.es/opencms/es/detalle/articulo/El-sistema-de-avisos-a-la-poblacion-ante-emergencias-estara-operativo-desde-manana-en-toda-Espana/
- Google — Nearby Connections: https://developers.google.com/nearby/connections/overview
- OSRM — Política de uso del servidor demo: https://github.com/Project-OSRM/osrm-backend/wiki/API%20Usage%20Policy
- REA — Disaster-Resilient Society for Europe: https://rea.ec.europa.eu/funding-and-grants/horizon-europe-cluster-3-civil-security-society/disaster-resilient-society-europe_en
- Weizmann RGP — Fecha límite HORIZON-CL3-2026-01-DRS: https://www.weizmann.ac.il/RGP/content/eu-horizon-europe-civil-security-society
- EIC — Programa de trabajo 2026: https://eic.ec.europa.eu/eic-funding-opportunities/eic-2026-work-programme_en
- Web pública auditada: https://civic-relay-investor.vercel.app
- PR del repositorio: https://github.com/abrahamhl/civic-relay/pulls

---

## Registro de cambios

| Versión | Fecha | Cambio | Firma |
|---|---|---|---|
| 1.0 | 2026-11-30 | Auditoría inicial sobre `1f215f1` | Claude (Opus 5.5) |
| 1.1 | 2026-11-30 | Remediación en `fix/audit-2026-11-30`; rectificado el alcance del bug de desempate; hallazgos nuevos | Claude (Opus 5.5) |

**Siguiente paso para quien retome:** fusionar `fix/audit-2026-11-30` y seguir `docs/prompts/DEEPSEEK_OPENCODE_REMEDIACION_2026-11-30.md`.
