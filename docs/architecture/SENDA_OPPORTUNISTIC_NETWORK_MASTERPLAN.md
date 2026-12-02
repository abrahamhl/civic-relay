# SENDA · Masterplan de red oportunista verificable y convergencia multi-transporte

**Estado:** documento de arquitectura e investigación. No es una declaración de capacidad operativa.
**Fecha de auditoría:** 2026-11-30T23:53Z (UTC).
**Base remota auditada:** `master` = `43f2c0cb` (PR #130, GitHub, consultado por API).
**Base local auditada:** rama `feat/ux-guided-app` = `262322808ff9` (10 commits sobre `9aca7bc`; 8 sobre la referencia local obsoleta `origin/master = 1f215f12`; **divergente** de `master`; ver §1.1).
**Árbol local:** 38 archivos modificados + 18 sin seguimiento (trabajo activo de DeepSeek/OpenCode; ver §1.4).
**Autor de este documento:** sesión de arquitectura SENDA (no modifica código ni fusiona PRs).

## Leyenda epistémica (obligatoria en todo el documento)

| Etiqueta | Significado |
|---|---|
| `OBSERVED_MEASURED` | Medido en esta sesión o por código del repo con salida reproducible. |
| `IMPLEMENTED` | Existe código en el repo; no implica validación de campo. |
| `INFERRED_STOCHASTIC` | Inferencia probabilística con parámetros declarados; no es una medición. |
| `SIMULATED_DIGITAL_TWIN` | Simulación/gemelo digital; nunca equivale a red real. |
| `THEORETICAL_RESEARCH` | Diseño, fórmula o propuesta no implementada. |
| `PARTNER_REQUIRED` | Exige convenio, licencia, espectro u operador externo. |
| `UNAVAILABLE` | No existe dato/fuente verificable en esta sesión. |

> Regla del proyecto (CLAUDE.md §1): ninguna cifra, cobertura, latencia o resultado se presenta como real si no está medido, calculado por código del repo o citado con fuente. Lo que sigue respeta esa regla y etiqueta cada afirmación.

---

## 0. Resumen ejecutivo

SENDA **ya es** un núcleo DTN funcional en JavaScript sin dependencias: sobre cifrado E2E (ECDSA P-256 + ECDH + HKDF + AES-256-GCM), almacén de sobres con *spray-and-wait* binario, sincronización anti-entropía, recibos de acuse infalsificables, cadena de custodia firmada, codificación de borrado Reed-Solomon GF(2⁸), un relé ciego federado con *push-on-ingest* y SSE, y una capa científica real (flujo temporal max-flow/min-cut, incertidumbre de contactos, redundancia con plazo con DP exacto). También tiene una app Android con GATT propio (`BleMailbox`, sin Google Play Services) y transcodificadores físicos (QR/fuente óptica, Manchester OOK, módem acústico, KISS/LoRa).

**Lo que SENDA no es hoy:** no hay evidencia física de campo (ninguna medición RF propia registrada en `evidence/field/`), iOS es un shell mínimo, no existe adaptador NTN/satelital, no hay Wi-Fi Aware ni Wi-Fi Direct implementado (solo detección), no hay C-V2X/ITS-G5, y no hay integración institucional con el 112. La distancia geográfica no se trata como conectividad: el motor ya distingue rutas y estados, pero **las probabilidades de contacto siguen sin calibrar**.

**Decisión arquitectónica central de este masterplan:** no se reescribe el núcleo. Se **estabiliza y se envuelve**:

1. **Horizonte 1 (TRL 4–6, hoy):** consolidar el núcleo JS existente como *reference implementation* verificable, cerrar la deuda de tests/CI, formalizar el *wire format* y la máquina de estados, y producir evidencia física con los 9 ensayos.
2. **Horizonte 2 (TRL 3–4):** añadir una **Convergence Layer Architecture (CLA)** con adaptadores reales (BLE GATT Android, Wi-Fi Direct/Aware, relé IP, LoRa/KISS, NTN fail-closed, mula vehicular COTS) y atestación de hardware.
3. **Horizonte 3 (TRL 1–3):** formalizar los algoritmos diferenciales (garantía condicional por flujo temporal, clases epistémicas de ruta, custodia verificable con estados sin *ticks* falsos), portar el núcleo a Rust/UniFFI **solo si las métricas lo justifican**, y posicionar IP europea (IRIS², C-V2X, HAPS, PQ híbrido).

El valor diferencial no es “tener una malla”: es **demostrar exactamente qué se ha logrado y qué no** en cada instante, con criptografía y máquina de estados, y **no pintar conectividad que no existe**.

---

## 1. Diagnóstico forense del estado actual

### 1.1 Estado real del repositorio (medido)

| Elemento | Valor observado | Evidencia |
|---|---|---|
| `master` remoto | `43f2c0cb` (merge PR #130, 2026-11-30) | `gh api repos/abrahamhl/civic-relay/branches/master` |
| Rama local activa | `feat/ux-guided-app` = `262322808ff9` | `git rev-parse HEAD` |
| Relación con remoto | Local **no contiene** los merges #130–#133; `origin/master` local estaba en `1f215f12` (obsoleto) | `git log`, `gh api commits?sha=master` |
| Clon | Superficial (`--depth=1`, 11 commits visibles) | `test -f .git/shallow` |
| `git fetch` | Excedió 120 s (red lenta/bloqueada); no se pudo actualizar la referencia | salida del comando |
| Árbol de trabajo | 38 `M` + 18 `??` | `git status --short` |
| PRs fusionadas recientes | #98–#133 (36 PRs) | `gh pr list --state merged --limit 30` |

**Hallazgo crítico de higiene:** la rama local parte de `9aca7bc` (PR #129) y **no incluye** las correcciones de `master` #131 (type-check release gate), #132 (catálogo de redundancia + chrome) y #133 (remediación de auditoría DD 2026-11-30). Publicar el árbol local tal cual **podría revertir** esas correcciones. Cualquier lote de código debe empezar por reconciliar la rama con `43f2c0cb` (§12, B00).

### 1.2 Evolución consolidada: qué aportaron las últimas PRs

| PR | Fecha | Aporte real (según título/merge verificado) |
|---|---|---|
| #129 | 2026-11-27 | Red SENDA propia + pantalla “Alrededor” con cámara y dispositivos; arreglo presupuesto 4G |
| #128 | 2026-11-27 | Troncal Nostr descentralizada, mensajes cifrados entre países, sin servidor propio |
| #127 | 2026-11-27 | Larga distancia SE↔NL↔ES: relés federados, sincronización y escalera de pasarelas |
| #126 | 2026-11-27 | Mensajes con foto cifrada, registro de pruebas, rutas alternativas y guía de campo |
| #124/#125 | 2026-11-27 | Fiabilidad E2E “A0” con GPX real, túnel 60 s, soak 2 h y LCP 4G; cámaras públicas ES/NL/BE/DE |
| #120–#123 | 2026-11-26 | Integración Antigravity H0/H1/H2, módulos radar/ESP32-S3, firmware, CAD, BOM |
| #130 | 2026-11-30 | Primera experiencia de seguridad operativa y honesta en `command-center` |
| #131 | 2026-11-30 | Desbloqueo del release gate de type-check |
| #132 | 2026-11-30 | Registro del laboratorio de redundancia + chrome común |
| #133 | 2026-11-30 | Remediación de auditoría DD: verde en master, veracidad y seguridad |

> Nota: los PRs #130–#133 están en `master` remoto; **no** en la rama local auditada.

### 1.3 Inventario del stack (rutas reales)

| Subsistema | Ruta | Estado | Observación |
|---|---|---|---|
| Núcleo DTN/cripto/ciencia | `packages/senda/src` (243 archivos) | `IMPLEMENTED` | Sin dependencias npm; 211 archivos de test |
| Relé ciego federado | `packages/senda-relay` | `IMPLEMENTED` | `/sync`, `/nostr-sync`, SSE, push-on-ingest, federación |
| CLI/contratos legacy TS | `packages/core`, `packages/transports`, `packages/schemas` | `IMPLEMENTED` | `Router` TS con `idb-keyval` + `libsodium`; **segunda arquitectura** parcial (ver §1.7) |
| Custodia/ledger PCI | `packages/senda-pci` | `IMPLEMENTED` | `senda.pci/1`, cadena encadenada SHA-256 |
| Visión (Python) | `packages/senda-vision` | `IMPLEMENTED` | YOLOX/ONNX, dashcam; no es núcleo DTN |
| Android | `apps/senda-android` (Java) | `IMPLEMENTED` | Sabores `base` (sin INTERNET) y `play` (con INTERNET); GATT propio |
| iOS | `apps/senda-ios` (Swift) | `IMPLEMENTED` mínimo | Solo `SendaApp`, `DriveController`, `DriveAutostart`; **no** es paridad funcional |
| Escritorio | `apps/command-center` (Tauri/React) | `IMPLEMENTED` | Sala/OSINT/roles; falta instaladores |
| Web/PWA | `investor-next` | `IMPLEMENTED` | Superficie pública y laboratorios; 176 tests |
| Red social | `apps/senda-live` | `IMPLEMENTED` | API/DB/moderación; no es DTN |

### 1.4 Superficie activa de DeepSeek/OpenCode (no tocar sin coordinar)

**Modificados sin commit (38):** `packages/senda/src/{app-catalog,app-guide,area-activation,cits-denm,drive-field-lab,index,remote-command,roles,temporal-flow}.mjs`, espejo en `investor-next/public/senda/core/*`, `investor-next/public/senda/{app-shell,coord}.mjs`, `estado.html/json`, `explica.html`, `packages/senda-relay/server.mjs`, `scripts/{claims-lint,validate-field-evidence}.mjs`, `apps/senda-android/app/build.gradle.kts`, `AppActivity.java`, tests asociados y `docs/field/SE_NL_REAL_TEST_KIT.md`.

**Sin seguimiento (18):** `.opencode/agents/*` (7 agentes), `.opencode/commands/*`, `opencode.json`, `docs/privacy/DPIA_v0.md`, `docs/security/ANDROID_SIGNING.md`, `evidence/proof/proof-2026-11-30.json`, `hazard-notice.mjs` + test y su espejo web.

**Qué está haciendo ese trabajo (leído del diff):**
- **Veracidad de superficie:** `FROZEN_PAGES` y `visibleModules()` congelan `personas`, `sentidos`, `dron`, `barrido` fuera de la vista pública salvo `?lab=1`; guías nuevas `112`, `europa`, `redundancia`.
- **Seguridad del relé:** CORS por defecto **denegado** (antes `*`), `PEER_TOKENS` con Bearer para `/nostr-sync`, cuota por emisor (`OWNER_QUOTA_PER_HOUR`, 600/h), `TRUST_PROXY`.
- **Roles:** comparación exacta de roles de mando (`isCoordinatorRole`) en vez de regex por subcadena (evita que `NO_COORDINATOR` herede permisos).
- **Temporal flow:** solo JSDoc de tipos, sin cambio de comportamiento.
- **Truth gate:** `claims-lint.mjs` ampliado; `validate-field-evidence.mjs` endurecido.

**Conclusión de colisión:** estos archivos están “calientes”. Este masterplan **no los modifica**. Los lotes de código del documento de ejecución empiezan por commit/reconciliación y luego tocan **archivos nuevos** o archivos no listados aquí.

### 1.5 Matriz de clasificación auditable

| Módulo / capacidad | Clase | Base |
|---|---|---|
| Sobre E2E v2 (`envelope.mjs`) | `VERIFIED_REAL` (unit) | Pruebas DTN/seguridad 54/54 en esta sesión |
| Almacén DTN + spray-and-wait (`bundle.mjs`) | `IMPLEMENTED` | Probado dentro de DTN/echo-gateway; sin campo |
| Recibos de acuse y cuarentena | `IMPLEMENTED` | Pruebas `dtn*`, `security-rescue` |
| Custodia firmada (`custody-receipt.mjs`) | `IMPLEMENTED` | 7/7 en esta sesión |
| Estados de entrega sin ticks falsos (`delivery-state.mjs`) | `IMPLEMENTED` | 10/10 en esta sesión |
| Reed-Solomon GF(256) (`erasure.mjs`) | `IMPLEMENTED` | Probado vía `deadline-redundancy`, `properties-critical` |
| HW/SW RNG, identidad, QR/acústico | `IMPLEMENTED` | Tests de mensaje/transcodificadores |
| Flujo temporal max-flow/min-cut (`temporal-flow.mjs`) | `IMPLEMENTED` | 17/17 en esta sesión; **plan declarado**, no contactos reales |
| Incertidumbre de contactos (`contact-uncertainty.mjs`) | `IMPLEMENTED` | 7/7; **p sin calibrar** |
| Redundancia con plazo DP+FSD (`deadline-redundancy.mjs`) | `IMPLEMENTED` | 11/11; modelos declarados |
| Garantía de entrega multi-portador (`delivery-assurance.mjs`) | `IMPLEMENTED` | Test no terminó en 422 s (ver §1.6); física es hipótesis declarada |
| Relé ciego + federación + SSE | `VERIFIED_REAL` (localhost) | 16 tests, 14 pass, 2 skip; latencias WAN `UNAVAILABLE` |
| BLE GATT Android (`BleMailbox`) | `IMPLEMENTED_UNVERIFIED` | Sin validación en 2 móviles reales |
| Acústico / QR / KISS-LoRa | `IMPLEMENTED_UNVERIFIED` | Física implementada; sin altavoz/micrófono/SDR reales |
| Wi-Fi Direct / Wi-Fi Aware | `SIMULATED_OR_MOCKED` / detección | Solo `WifiSecurity`/escaneo; **no** hay `WifiP2pManager` |
| Nostr troncal | `VERIFIED_REAL` (local) / `PARTNER_REQUIRED` (WAN) | Depende de Internet y relés públicos |
| NTN/satélite | `THEORETICAL_RESEARCH` | No hay adaptador ni terminal |
| C-V2X / ITS-G5 | `THEORETICAL_RESEARCH` | Sin hardware ni espectro |
| iOS mesh | `ASPIRATIONAL_OR_MISLEADING` si se presenta como paridad | Solo shell de conducción |
| “112 integrado” | `ASPIRATIONAL_OR_MISLEADING` | No hay convenio; solo capa suplementaria |

### 1.6 Verificación ejecutada en esta sesión (evidencia medida)

| Suite | Comando | Resultado |
|---|---|---|
| Relé | `node --test packages/senda-relay/tests/*.test.mjs` | **16 tests, 14 pass, 2 skip, 0 fail** (~64 s) |
| Web | `node --test investor-next/tests/*.test.mjs` | **176 tests, 175 pass, 1 skip, 0 fail** |
| Núcleo dirigido | `delivery-state`, `custody-receipt`, `temporal-flow`, `contact-uncertainty`, `deadline-redundancy`, `echo-gateway` | **57/57 pass** (10+7+17+7+11+5) |
| Bloque DTN | `dtn`, `dtn-hardening`, `security-rescue`, `stranger-gateway`, `coordination-flow`, `properties-critical` | **54/54 pass** (~71 s) |
| Entrega multi-portador | `delivery-assurance.test.mjs` | **No terminó en 422 s** (`RC=124`) |
| Núcleo completo | `packages/senda/tests/*.test.mjs` + `defense/*` | **No terminó en 600 s** (`RC=124`) |
| Truth gate | `node scripts/claims-lint.mjs` | **PASS**: 0 sobreafirmaciones no calificadas |

**Lectura honesta:** el núcleo dirigido y el relé están en verde; la **suite completa no se puede declarar verde** en este entorno porque al menos `delivery-assurance.test.mjs` excede 7 minutos (Monte Carlo de 200 000 muestras + 60 instancias exactas). Esto es deuda de CI, no un fallo funcional demostrado; se trata en B01.

### 1.7 Brechas estructurales frente a la arquitectura objetivo

1. **Dos arquitecturas parciales:** `packages/core`/`transports` (TS, Router con scoring simple, `libsodium`) convive con `packages/senda` (JS, DTN real, WebCrypto). No hay contrato único de transporte. Riesgo de deriva y de que la web use una y la app otra.
2. **Sin CLA formal:** los portadores están cableados por módulo (`bearers.mjs`, `echo-gateway.mjs`, `bundle.mjs`, Android). No existe una interfaz `TransportAdapter` con capacidades, ventana de contacto, coste energético y clase epistémica.
3. **Sin *wire format* versionado único:** el sobre v2 es sólido, pero el “bundle” sincronizado, los recibos, los *wraps* Nostr y las tramas BLE son formatos separados sin un RFC interno que los unifique.
4. **Máquina de estados incompleta:** `delivery-state.mjs` cubre 7 estados de UI; la máquina solicitada (`CREATED`→…→`DESTINATION_VERIFIED`) es un superconjunto no implementado (faltan `HOP_ACCEPTED`, `GATEWAY_RECEIVED`, `NETWORK_SUBMITTED`, etc. como estados de primera clase).
5. **Rutas sin clase epistémica unificada:** hay `rangeBasis`, `basis`, `ESCENARIO`, etc., pero no un registro `ROUTE_VERIFIED_LIVE`…`ROUTE_UNVERIFIED` aplicado por el enrutador.
6. **Sin calibración de campo:** todas las `p` de contacto y éxito de portador son parámetros declarados. No hay `n`, intervalos ni validación fuera de muestra.
7. **NTN y V2X ausentes:** no hay detección de enlace satelital, adaptación de payload ni mapeo a C-V2X.
8. **iOS no es paridad:** sin GATT server ni multipeer; presentarlo como “cross-OS” sería falso.
9. **Suite completa lenta/inestable:** impide un gate de CI fiable y reproducible.
10. **Divergencia de rama:** el árbol activo no está sobre `master` remoto.

### 1.8 Activos reutilizables vs deuda crítica

**Reutilizable tal cual (alto valor):** `envelope.mjs`, `bundle.mjs`, `delivery-state.mjs`, `custody-receipt.mjs`, `erasure.mjs`, `temporal-flow.mjs`, `contact-uncertainty.mjs`, `deadline-redundancy.mjs`, `delivery-assurance.mjs`, `echo-gateway.mjs`, `physical-transcoders.mjs`, `multimodal-nexus.mjs`, `packages/senda-relay`, `MailboxFrames.java`, `BleMailbox.java`, `claims-lint.mjs`, `verify.mjs`.

**Deuda crítica:** `packages/core`/`transports` sin contrato común; tests lentos; ausencia de RFC/wire-format; falta de atestación de hardware; falta de PKI de revocación operativa; falta de evidencia de campo; docs históricos con cifras antiguas (p. ej. `SENDA_CURRENT_STATE.md` de 2026-11-09 con “347/347”) que **no** deben citarse como estado actual.

### 1.9 Mapa de riesgos de intervención y colisión

| Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|
| Revertir #130–#133 al publicar la rama local | Alta | Alto | B00: reconciliar con `43f2c0cb` antes de cualquier código |
| Pisar el trabajo sin commit de DeepSeek | Alta | Alto | No editar los 38+18 archivos listados; archivos nuevos o rama aparte |
| Romper el gate de cero dependencias | Media | Alto | `verify.mjs` + `NODE_PATH=""`; nada de npm en `packages/senda/src` |
| Debilitar tests para “arreglar” la suite lenta | Media | Alto | B01 conserva el test lento en nightly; no reduce aserciones |
| Presentar simulación como campo | Media | Muy alto | Etiquetas epistémicas + `claims-lint` + `prove.mjs` |
| Añadir dependencia incompatible con licencia/offline | Media | Medio | Revisión de licencia, huella y funcionamiento sin red |
| Duplicar arquitectura (nuevo motor paralelo) | Media | Alto | Extender el núcleo; justificar por escrito cualquier módulo nuevo |

---

## 2. Escenario canónico de estrés (declarado, no medido)

**Incendio forestal incipiente en San Martín de Valdeiglesias (Madrid).** Es un **escenario declarado** para diseñar y estresar el motor; no es un ejercicio ejecutado ni una medición.

| Nodo | Rol | Restricción declarada |
|---|---|---|
| `ORIGIN` | Persona junto a la iglesia | Sin fibra, sin ADSL, sin cobertura móvil funcional |
| `GATEWAY` | Persona en Las Lanchas de las Rastraeras | A <1 km euclídeo del origen; con backhaul móvil/fijo; obstrucción topográfica/urbana |
| `MULE_PED` | Viandante/vecino | Contacto breve, baja potencia, pantalla bloqueada |
| `MULE_VEH` | Vehículo particular/patrulla/protección civil | 20–90 km/h; ventana de contacto corta |
| `ANCHOR` | Edificio municipal / estación meteo / repetidor autorizado | Energía y antena variables; posible corte eléctrico |
| `NTN` | Terminal satelital / 3GPP NTN / HAPS | Disponibilidad y coste por byte; no garantizada |

**Principio físico innegociable:** `distancia ≠ conectividad`. El motor debe operar sobre visibilidad RF, pérdidas por obstrucción/foliage/humo, ventanas de contacto, energía, permisos del SO y consentimiento criptográfico. Ningún nodo se pinta como operativo sin evidencia de enlace.

**Etiqueta del escenario completo:** `SIMULATED_DIGITAL_TWIN` hasta que exista evidencia física en `evidence/field/`.

---

## 3. Arquitectura objetivo y mapa de convergencia

### 3.1 Modelo de capas

```
L6 Gobernanza y cumplimiento   (RGPD, NIS2, RED, evidencias, licencias)
L5 Ciencia y evidencia         (gemelo digital, HIL, ensayos, ledger firmado)
L4 Experiencia y contrato UI   (estados sin ficción, roles, accesibilidad)
L3 Confianza e identidad        (E2EE, custodia, PKI offline, atestación)
L2 Bundle, enrutado y DTN      (sobre, store-carry-forward, spray, anti-entropía)
L1 Convergence Layer (CLA)     (adaptadores de transporte + capacidades)
L0 Radio y física              (BLE, Wi-Fi, acústico, óptico, LoRa, LTE, NTN)
```

La CLA es la pieza que falta y la que permite que el núcleo sea **agnóstico al medio**. Todo adaptador declara su clase epistémica y su coste; el enrutador no puede usar un enlace no verificado como si fuera real.

### 3.2 Contrato CLA (propuesto, `THEORETICAL_RESEARCH`)

Interfaz conceptual (JS, sin dependencias; encaja con el estilo del repo):

```js
/**
 * @typedef {'AUDIO_FSK'|'QR_OPTICAL'|'FILE_SENDA'|'BLE_GATT'|'WIFI_DIRECT'|'WIFI_AWARE'|
 *           'OPEN_WIFI'|'SENDA_RELAY'|'NOSTR_NIP59'|'LORA_KISS'|'SMS'|'CELL_DATA'|'NTN'} BearerId
 * @typedef {'ROUTE_VERIFIED_LIVE'|'ROUTE_OBSERVED_RECENT'|'ROUTE_PREDICTED_HISTORICAL'|
 *           'ROUTE_SIMULATED_MODEL'|'ROUTE_UNVERIFIED'} RouteClass
 */

export function createTransportAdapter(impl) {
  // impl: { id, bearer, capabilities(), open(), close(), send(bytes, meta), recv(handler),
  //         contactWindow(), costModel(), health() }
  // capabilities(): { available, maxPayloadBytes, rttMs, throughputBps, energyJPerKb,
  //                   needsInternet, needsUserAction, background, crossOs, epistemic }
  // Invariantes: send() devuelve {ok:false, reason} si no hay enlace real;
  //             nunca marca entrega final sin recibo del destinatario.
}
```

Reglas duras del contrato:
- `available === true` exige una comprobación real (sondeo/medición), no una suposición.
- `epistemic` debe propagarse a la ruta; el motor **no** puede promocionar `ROUTE_UNVERIFIED` a `ROUTE_VERIFIED_LIVE`.
- `send()` no consume copias del almacén hasta confirmación física (`reserve/commit`, ya existe en `bundle.mjs`).
- Un adaptador sin recibo del destinatario solo puede producir `CUSTODY` o `QUEUED_PATH`, nunca `DELIVERED`.

### 3.3 Taxonomía de nodos

| Categoría | Ejemplos | Clasificación | Base |
|---|---|---|---|
| Nodo nativo SENDA | Android base/play, web/PWA | `NATIVELY_COMPATIBLE` | Ejecuta el núcleo |
| Pasarela ligera | Servicio Android mínimo, SBC Linux/OpenWrt | `REQUIRES_LIGHTWEIGHT_AGENT_OR_BRIDGE` | Requiere agente cooperativo |
| Puente de protocolo | LoRa/Meshtastic, Reticulum/RNode, Wi-Fi HaLow, TNC/KISS | `REQUIRES_LIGHTWEIGHT_AGENT_OR_BRIDGE` | Necesita hardware y adaptador |
| Terminal NTN | 3GPP NTN / terminal satelital | `PARTNER_REQUIRED` | Operador/convenio y dispositivo |
| Móvil de tercero sin SENDA | Cualquier smartphone ajeno | `TECHNICALLY_OR_LEGALLY_NON_RELAYABLE` | Sin software/consentimiento no hay retransmisión |
| Infraestructura pasiva | Torre eléctrica, mástil sin transceptor | **No es nodo** | No hay transceptor gestionado |

**Línea roja:** no se diseña nada que use un teléfono ajeno como repetidor ni que eluda permisos del SO.

### 3.4 Horizontes y TRL

| Horizonte | TRL | Contenido | Criterio de salida |
|---|---|---|---|
| H1 · Núcleo operativo verificable | 4–6 | Sobre, DTN, recibos, custodia, estados, relé, Android GATT, transcodificadores, flujo temporal | 9 ensayos de campo con evidencia firmada; suite completa estable |
| H2 · HIL y pasarelas | 3–4 | CLA, Wi-Fi Direct/Aware, LoRa/KISS real, NTN fail-closed, atestación, mula vehicular COTS, SBC | BOM y banco HIL reproducibles; piloto con organismo |
| H3 · I+D e IP europea | 1–3 | C-V2X/ITS-G5, HAPS, IRIS², PQ híbrido, enrutado predictivo consciente del terreno, UniFFI/Rust | Publicación, prototipo y consorcio |

---

## 4. Especificación de sobre y máquina de estados

### 4.1 Lo que existe hoy (medido en código)

`envelope.mjs` (v2):
- Firma **ECDSA P-256/SHA-256** sobre cabecera + texto cifrado.
- Cifrado **ECDH P-256 efímero-estático → HKDF-SHA-256 → AES-256-GCM**, cabecera como AAD.
- Recibo: `ackSecret` cifrado; cabecera con los **16 primeros bytes** de su SHA-256.
- Cabecera: `v`, `id` (16 B b64url), `to` (16 B), `ackHash` (16 B), `priority` 0–9, `expiresAt`, `kind` ∈ 6 tipos.
- Límites: `MAX_ENVELOPE_BYTES = 512 KiB`, `MAX_TTL_S = 90 días`.
- Empaquetado compacto (~300 B + texto) apto para sonido/SMS/QR.

`bundle.mjs` (formato `senda-bundle/1`):
- Anti-entropía en 2 pasos (resumen de ids + recibos; luego lo que falta).
- *Spray-and-wait* binario; copias iniciales 8 (relé 64); `MAX_COPIES = 4096`.
- Cuota por defecto 8 MiB; difusión ≤16 KiB; `MAX_BROADCASTS = 200`; *wraps* ≤160 KiB; recibos pendientes 1024 / verificados 8192; *blind drops* 64.
- Cuarentena de recibos sin sobre: no verifican ni suprimen hasta que llega el sobre.

`MailboxFrames.java` (BLE): cabecera de **8 B** (`msgId` 4 B, `idx` 2 B, `total` 2 B), `MAX_BYTES = 64 KiB`, `STALE_MS = 60 s`.

`echo-gateway.mjs`: baliza de **12 B**, ranura de etiqueta efímera cada **10 min**, rotación de nonce cada **30 min**, cooldown **45 s**, telemetría de par válida **180 s**; 4 anillos (proximidad, BLE, pasarela/Wi-Fi abierto, troncal cegada).

### 4.2 Propuesta `SENDA Verifiable Bundle Envelope (SVBE) v1` (`THEORETICAL_RESEARCH`)

Objetivo: un RFC interno, no un estándar paralelo. Se apoya en lo que ya funciona y añade lo que falta para auditoría.

| Campo | Bytes (aprox.) | Notas |
|---|---|---|
| `version` | 1 | `0x01` |
| `flags` | 1 | bit0 urgente, bit1 grupo, bit2 anycast, bit3 recibo |
| `message_id` | 16 | UUIDv7 o hash truncado determinista |
| `origin_id` | 16 | token ciego/rotativo, no identidad estable |
| `dest_id` / `group_id` | 16 | según flag |
| `priority_class` | 1 | 0 = SOS vida/muerte |
| `created_at_hlc` | 8 | HLC (físico + lógico), tolerante a relojes |
| `ttl_s` | 4 | ≤ 90 días |
| `hop_limit` | 1 | evita bucles |
| `policy_id` | 2 | política de custodia/retención |
| `ciphertext` | variable | AEAD |
| `sender_sig` | 64 | ECDSA P-256 (o Ed25519 si se adopta) |
| `custody_chain` | 0..N×~100 | cadena acotada; truncable con prueba |
| `replay_window` | 4–8 | nonce/ventana |
| `sync_hint` | 4–16 | Bloom/IBLT para contactos breves |

**Codificación:** CBOR canónico determinista (RFC 8949) para el sobre nuevo; mantener JSON/base64 para interoperar con lo ya desplegado. No se introduce dependencia: si se necesita CBOR, se implementa el subconjunto mínimo o se aísla en un paquete con licencia verificada.

**Perfil compacto para enlaces ultra-restringidos:** cabecera fija de ~24–32 B + fragmento; sin cadena de custodia completa (solo *hash* del último recibo); mapeo explícito a BPv7 en la pasarela. Justificación: BPv7 con *canonical block* y *primary block* supera con holgura el presupuesto de un anuncio BLE o de LoRa SF12 con duty cycle; forzar BPv7 en el aire sería incorrecto, envolverlo en la pasarela sí es correcto.

### 4.3 Máquina de estados de entrega

**Implementado hoy** (`delivery-state.mjs`): `LOCAL`, `NO_PATH`, `QUEUED_PATH`, `CUSTODY`, `DELIVERED`, `EXPIRED`, `FAILED`; eventos `PATH_FOUND`, `PATH_LOST`, `CUSTODY_RECEIPT`, `DELIVERY_ACK`, `EXPIRE`, `FAIL`; *ticks* 0/1/2.

**Objetivo solicitado (superconjunto, `THEORETICAL_RESEARCH`):**

`CREATED → STORED_LOCAL → ROUTE_DISCOVERED → HOP_ACCEPTED → HOP_STORED → GATEWAY_RECEIVED → NETWORK_SUBMITTED → DESTINATION_RECEIVED → DESTINATION_VERIFIED`
terminales/excepción: `EXPIRED`, `REJECTED`, `NO_PATH`, `DELIVERY_FAILED`.

| Transición | Guarda | Evidencia exigida |
|---|---|---|
| `CREATED→STORED_LOCAL` | sobre válido y persistido | escritura confirmada |
| `STORED_LOCAL→ROUTE_DISCOVERED` | `pathFeasible===true` | ruta con clase epistémica |
| `ROUTE_DISCOVERED→HOP_ACCEPTED` | receptor acepta y firma | recibo de custodia |
| `HOP_ACCEPTED→HOP_STORED` | persistencia en el salto | recibo + almacenamiento |
| `HOP_STORED→GATEWAY_RECEIVED` | pasarela autenticada | firma de pasarela |
| `GATEWAY_RECEIVED→NETWORK_SUBMITTED` | envío a red confirmado | acuse de red (no de destino) |
| `NETWORK_SUBMITTED→DESTINATION_RECEIVED` | destinatario descifra | evento local del destinatario |
| `DESTINATION_RECEIVED→DESTINATION_VERIFIED` | recibo del destinatario verificado | firma del destinatario |

**Invariantes (property-based):**
1. `HOP_ACCEPTED`/`HOP_STORED` **nunca** se promocionan a entrega final.
2. `STORED_LOCAL` **nunca** se presenta como enviado.
3. Una llamada al 112 **nunca** produce `GATEWAY_RECEIVED` ni `DESTINATION_VERIFIED`.
4. `DESTINATION_VERIFIED` exige recibo criptográfico del destinatario (o pasarela institucional autenticada).
5. `DELIVERED`/`DESTINATION_VERIFIED` es terminal; no se rebaja.
6. Ninguna transición sin la evidencia de la tabla.

> Nota de honestidad: los estados `GATEWAY_RECEIVED`, `NETWORK_SUBMITTED`, `DESTINATION_RECEIVED` **no existen hoy** como estados de primera clase. B03 los implementa como extensión compatible, no como reemplazo.

---

## 5. Motor de grafos temporales y enrutado oportunista

### 5.1 Modelo formal

`G(t) = (V(t), E(t))`.

**Nodo `v`:** identidad criptográfica (seudónimos rotativos), clase de hardware/rol, transportes activos (CLA), estado de backhaul verificado, presupuesto de energía, política térmica, cuota de buffer, tasa de movilidad, política de participación, reputación verificable.

**Enlace `e=(u,v,τ)`:** tecnología, RSSI/SNR/PER medidos, RTT/jitter medidos, throughput efectivo, ventana de contacto y varianza histórica, coste energético J/kB, coste económico/cuota, clase epistémica, marca de última verificación física.

### 5.2 Función de coste multiobjetivo (`THEORETICAL_RESEARCH`)

Para una ruta `R` y mensaje `m`:

```
C(R,m) = w_d · (1 − P_entrega(R,m,T))         # probabilidad de entrega antes del TTL
       + w_l · E[latencia(R)]                  # latencia esperada
       + w_e · CosteEnergía(R)                 # preservar batería de nodos críticos
       + w_c · Correlación(R)                  # penaliza fallos correlacionados
       + w_p · ExposiciónMetadatos(R)          # privacidad
       + w_q · CosteCuota(R)                   # económico/satelital
```

Sujeto a: `P_entrega ≥ umbral(prioridad)`, `hop_limit`, `ttl`, `buffer`, `energía`, `política`. Los pesos son **política declarada** (ADMIN), no verdad física. `P_entrega` se calcula con los módulos existentes: `contact-uncertainty.mjs` (2^g exacto o Monte Carlo con semilla) y `deadline-redundancy.mjs` (DP exacto con poda FSD).

### 5.3 Replicación y anti-entropía

- **Single-copy** cuando la ruta es `ROUTE_VERIFIED_LIVE` y el plazo es holgado.
- **Spray-and-wait binario** (ya implementado) para rutas inciertas: reparto de copias por contacto.
- **Multi-copy controlado / Spray-and-Focus** cuando `P_entrega` cae por debajo del umbral de prioridad; límite duro por `MAX_COPIES`.
- **Vacunas de confirmación:** el recibo verificado se propaga y purga copias; los recibos sin sobre van a cuarentena (ya implementado).
- **IBLT/Bloom** para resúmenes de contacto breve (propuesto; hoy el resumen es una lista de ids, correcta pero O(n) en bytes).

### 5.4 Clases epistémicas de ruta (invariante)

`ROUTE_VERIFIED_LIVE` → `ROUTE_OBSERVED_RECENT` → `ROUTE_PREDICTED_HISTORICAL` → `ROUTE_SIMULATED_MODEL` → `ROUTE_UNVERIFIED`.

**Invariante:** ninguna ruta no verificada o estimada se muestra ni se cuenta como conectividad disponible. El decaimiento de `OBSERVED_RECENT` es probabilístico y declarado. `SIMULATED_MODEL` solo aparece en laboratorio/gemelo digital.

### 5.5 Algoritmos, complejidad y límites reales

| Algoritmo | Implementación | Complejidad / límite | Qué demuestra |
|---|---|---|---|
| Flujo temporal max-flow/min-cut | `temporal-flow.mjs` | Red expandida en tiempo; capacidades enteras; flujo integral | Entrega **condicionada** al plan de contactos |
| Flujo con energía | `temporalEnergyFlow` | Coste lineal por byte | No es vatios; es modelo declarado |
| Incertidumbre de contactos | `contact-uncertainty.mjs` | Exacto 2^g si pocos grupos; Monte Carlo con semilla si muchos | Probabilidad bajo modelo declarado |
| Redundancia con plazo | `deadline-redundancy.mjs` | DP exacto con poda FSD; `n ≤ 255`; frontera 4000 | Exactitud bajo modelos `INDEPENDENT_SHARDS` / `CORRELATED_PATH_OUTAGE` |
| Reed-Solomon | `erasure.mjs` | Cauchy GF(2⁸), `n ≤ 255`, cabecera 16 B | Cualquier k fragmentos reconstruyen |
| Garantía multi-portador | `delivery-assurance.mjs` | Beta-Binomial + Poisson-binomial agrupada + búsqueda local | Plan reproducible y certificado SHA-256 |

**Lo que NO demuestran:** que los contactos ocurran. Un flujo máximo 0 significa “no hay entrega posible sin contacto”; un flujo positivo significa “si el plan se cumple, cabe”. Las `p` siguen sin calibrar.

---

## 6. Modelo de amenazas y Zero-Trust

### 6.1 Activos y adversarios

Activos: contenido, metadatos, ubicación, identidad, reputación, disponibilidad del buffer, batería, claves.

Adversarios: curioso pasivo (RF/tráfico), nodo malicioso, Sybil, eclipse, pasarela corrupta, Estado/operador con acceso a relés, atacante físico al dispositivo, insider institucional.

### 6.2 Matriz STRIDE/LINDDUN y contramedidas existentes

| Amenaza | Vector | Contramedida en repo | Estado |
|---|---|---|---|
| Spoofing | Suplantar emisor | Firma ECDSA del emisor; contacto fijado (`expectedSender`) | `IMPLEMENTED` |
| Tampering | Alterar payload | AEAD AES-256-GCM; cabecera AAD | `IMPLEMENTED` |
| Repudio | Negar envío | Firma + cadena de custodia | `IMPLEMENTED` |
| Information disclosure | Leer contenido | E2EE; relé ciego a contenido | `IMPLEMENTED` |
| DoS buffer | Inundar almacén | Cuota 8 MiB; `MAX_COPIES`; cuarentena; rate limit relé | `IMPLEMENTED` |
| DoS batería | Despertar continuo | Cooldown 45 s; telemetría 180 s; *foreground service* acotado | `IMPLEMENTED_UNVERIFIED` |
| Replay | Reenviar sobre | `message_id` + ventana; deduplicación | `IMPLEMENTED` (ventana formal pendiente) |
| Sybil | Identidades masivas | Coste de identidad + reputación + anclas institucionales | **Parcial** |
| Eclipse | Aislar a un nodo | Diversidad de transportes + rutas correlacionadas | **Parcial** |
| Blackhole/wormhole | Ruta falsa | Clase epistémica + verificación física + recibos | **Parcial** |
| Recibo falsificado | `✓✓` mentiroso | `ackSecret` solo lo conoce el destinatario; `ackHash` 16 B | `IMPLEMENTED` |
| Supresión de recibo | Ocultar entrega | Cadena de custodia + reenvío de recibo | `IMPLEMENTED` |
| Rastreo RF | Balizas estables | Etiqueta efímera 10 min; nonce 30 min; MAC aleatoria | `IMPLEMENTED_UNVERIFIED` |
| Relay no consentido | Usar a tercero | Sin agente no hay relay; consentimiento explícito | Línea roja |

### 6.3 Brechas de seguridad

- **Sin atestación de hardware** (Keystore/StrongBox, Secure Enclave) para anclar identidad.
- **Sin PQ** (transición híbrida pendiente, H3).
- **Sin PKI de revocación operativa** en la app (hay credenciales y roles, pero falta lista compacta offline-verifiable y su rotación).
- **Sybil sin ancla institucional** no se resuelve solo con criptografía; requiere coste/reputación/contexto.
- **Metadatos**: el relé no ve contenido, pero ve cabeceras y patrones; la troncal Nostr mitiga con NIP-59 y *blind drops*, no elimina el análisis de tráfico.
- **GPS no es evidencia**: una coordenada no sustituye la prueba criptográfica ni la medición de enlace.

### 6.4 Hoja de ruta criptográfica

1. **H1:** mantener WebCrypto estándar; rotación de seudónimos; ventana de replay formal; pruebas de propiedad de la máquina de estados.
2. **H2:** Keystore/StrongBox y Secure Enclave; firma de custodia con clave no exportable; atestación declarada y verificable.
3. **H3:** híbrido X25519+ML-KEM / ECDSA+ML-DSA (o el perfil que fije la UE), con migración y *downgrade* protegido.

---

## 7. Matriz de restricciones reales por plataforma

| Plataforma | Descubrimiento | Transferencia | Pantalla apagada / bolsillo | Cross-OS | Mitigación |
|---|---|---|---|---|---|
| Android 12–16 | BLE scan + advertise; Wi-Fi scan | GATT propio; Wi-Fi Direct (pendiente); Wi-Fi Aware (según OEM) | *Foreground service* + permisos; Doze y *throttling* limitan | Android↔Android nativo; ↔iOS solo por acústico/QR/relé | FGS con tipo correcto; lotes; *backoff* |
| iOS | MultipeerConnectivity / Network.framework; Wi-Fi Aware según versión | Sin GATT server equivalente | Muy restringido en background | ↔Android solo por acústico/QR/relé o app en primer plano | Documentar límites; no prometer paridad |
| Linux / OpenWrt / SBC | Wi-Fi, BLE USB, LoRa por UART | IP, KISS, GATT | Depende de energía | Puente real | Agente headless |
| Vehículo COTS | BLE/Wi-Fi/LTE/SAT | Mula de datos | Alimentación 12/24 V | Independiente del OEM | Gateway de referencia |
| NTN / satélite | Detección pasiva/activa | Enlace de ultra-bajo ancho de banda | Depende del terminal | Terminal dedicado | Adaptador fail-closed |

**Reglas de honestidad por plataforma:**
- No se afirma que iOS haga malla en background.
- No se afirma que Wi-Fi Aware esté disponible en todos los OEM.
- No se afirma que un dispositivo ajeno retransmita.
- No se afirma cobertura NTN sin terminal y operador.

---

## 8. Estrategia “adoptar / envolver / innovar” frente a estándares

| Estándar | Decisión | Motivo |
|---|---|---|
| **BPv7 (RFC 9171)** | **Adoptar en pasarela**, no en el aire restringido | Interoperabilidad institucional; overhead inviable en BLE adv/LoRa SF12 |
| **BPSec (RFC 9172/9173)** | **Envolver/adaptar** | Seguridad de bundles en pasarela; el E2EE de SENDA ya cubre extremo a extremo |
| **CGR / SABR (CCSDS)** | **Adoptar como modo “agenda”** | Cuando exista un plan de contactos conocido (satélite, patrulla) |
| **PRoPHET / MaxProp / Spray-and-Wait** | **Adoptar/innovar** | Spray-and-Wait binario ya implementado; PRoPHET como comparativa |
| **Reticulum** | **Envolver** | Puente de transporte; no reimplementar su capa |
| **Meshtastic / MeshCore** | **Envolver** | Puente LoRa; respetar duty cycle y legalidad |
| **LoRaWAN** | **Adoptar como backhaul de pasarela** | No como enlace de usuario final |
| **IEEE 802.11ah (HaLow)** | **Envolver (H2)** | Largo alcance/sub-GHz; hardware COTS |
| **3GPP NTN (Rel-17/18/19)** | **Adoptar (H2/H3)** | Terminal/operador; adaptador fail-closed |
| **C-V2X PC5 / ITS-G5** | **Adoptar (H3)** | Requiere hardware y espectro 5.9 GHz; convenio |

**Dónde innova SENDA (no reinventar por capricho):**
1. Garantía **condicional** de entrega por flujo temporal max-flow/min-cut con corte mínimo como certificado.
2. **Clases epistémicas de ruta** aplicadas por el enrutador (no solo etiquetas de UI).
3. **Custodia verificable + estados de entrega sin ticks falsos** (recibo del destinatario o nada).
4. **Modelo de fallos correlacionados** por causa común (Poisson-binomial agrupada) frente a independencia ingenua.
5. **Troncal cegada + etiqueta efímera de 32 bits** para encuentros breves sin revelar identidad estática.
6. **Transcodificadores físicos** (fuente óptica, Manchester OOK, KISS/LoRa) con CRC y control de duty cycle.

---

## 9. Pipeline científico de validación en 3 capas

### Capa 1 — Gemelo digital geoespacial (`SIMULATED_DIGITAL_TWIN`)

- **Entrada:** DEM real de San Martín de Valdeiglesias (fuente y licencia a verificar antes de usar; `UNAVAILABLE` en esta sesión).
- **RF:** ITM/Longley-Rice o ray-tracing simplificado sobre el DEM; parámetros de antena y potencia **declarados**; pérdidas por foliage/humo como escenario.
- **Movilidad:** trazas peatonales/vehiculares declaradas o sintéticas; nada presentado como real.
- **Escala:** 10, 100 y 1.000 nodos; particiones severas; adversarios.
- **Salida:** etiquetada `SIMULATED`; nunca se mezcla con `evidence/field/`.

### Capa 2 — HIL y chaos (`CONTROLLED_LAB`)

- `tc/netem` para latencia/pérdida; atenuadores RF o jaula/modo avión selectivo.
- Fuzzing del parser de sobres y del sincronizador.
- Property-based testing de la máquina de estados y de los invariantes.
- Inyección de caída de backhaul, corrupción, relojes desincronizados, buffer lleno, recibos perdidos.

### Capa 3 — Ensayos físicos (`MEASURED_FIELD`)

| # | Ensayo | Hipótesis | Métricas | Evidencia | PASS |
|---|---|---|---|---|---|
| 1 | 2 nodos P2P sin Internet | Descubrimiento + sobre firmado + recibo | tiempo, bytes, tasa de éxito | JSON firmado + log | recibo verificado |
| 2 | 3 nodos multi-salto A→B→C | Custodia intermedia sin acceso | saltos, latencia, integridad | 3 JSON + cadena | C recibe y verifica |
| 3 | Control negativo (sin SENDA) | Frontera técnica real | qué falla y por qué | vídeo/log | se documenta el no-relay |
| 4 | Mula store-carry-forward | Recogida en zona ciega y entrega al recuperar backhaul | distancia, tiempo, bytes | JSON + GPS | entrega verificada |
| 5 | Caída de backhaul | Persistencia y coordinación local | reinicios, integridad | log + hash | sobrevive reinicio |
| 6 | Reconvergencia sin duplicados | Sincronización idempotente y purga | duplicados, latencia | diff de almacén | 0 duplicados |
| 7 | Perfil energético 4–12 h | Consumo en Doze/pantalla apagada | mAh/h, wakelocks, temperatura | CSV/JSON | dentro de presupuesto declarado |
| 8 | Red Team | Suplantación, replay, flood, recibo falso | detección/bloqueo | informe + logs | rechazo de todos los intentos inyectados (criterio de PASS, no resultado) |
| 9 | Cross-OS Android↔iOS | Qué funciona de verdad | éxito por escenario | JSON + notas | límites documentados |

**Regla:** no se inventan resultados. Las plantillas se rellenan solo con mediciones. Si falta hardware, la función queda `fail-closed` con test.

**Formato de evidencia mínimo (propuesto):** `{schema, runId, dateUtc, device{model,os,appVersion}, scenario, steps[], metrics{...}, artifacts[{sha256,path}], limits[], result:'PASS'|'FAIL'|'PARTIAL', basis:'MEASURED_FIELD'}` firmado con la clave del dispositivo.

---

## 10. Mapa regulatorio y de cumplimiento (orientativo, no asesoría legal)

| Norma / ámbito | Qué exige | Estado en SENDA | Acción |
|---|---|---|---|
| **RED 2014/53/UE** | Equipos radio, EMC, seguridad | Módulos con radio no comercializados | Ensayos en laboratorio acreditado antes de vender |
| **Bandas ISM/SRD** | Potencia, duty cycle, hopping | `createEu868DutyCycleGate` (10 %/1 h) | Verificar por banda y país |
| **Espectro de emergencias** | Licencia/convenio | No | `PARTNER_REQUIRED` |
| **CE / RoHS / RAEE** | Marcado y residuos | No | Antes de comercializar |
| **RGPD** | Base jurídica, minimización, DPIA | `docs/privacy/DPIA_v0.md` (sin commit) | Completar y revisar |
| **NIS2** | Resiliencia de infraestructuras críticas | No aplica aún como proveedor | Mapear si se integra en operadores |
| **ePrivacy** | Metadatos/tráfico | Mitigación parcial | Análisis de tráfico formal |
| **C-ITS 5.9 GHz** | Regulación europea | No | `PARTNER_REQUIRED` |
| **Satélite / NTN** | Licencia de operador | No | `PARTNER_REQUIRED` |
| **AI Act** | Si hay ML de decisión | No en el núcleo | Evaluar si se añade IA |

**Soberanía:** el APK `base` **no** tiene permiso `INTERNET` (verificado en `AndroidManifest.xml`); el sabor `play` sí lo añade. El núcleo no depende de Google Play Services para BLE. La troncal Nostr usa relés públicos: para soberanía europea, relés propios federados.

---

## 11. Madurez del repositorio (ADRs, RFCs, evidencia, benchmarks)

Estado actual: `docs/adr/` tiene 3 ADRs; no hay `docs/rfc/`; `evidence/` está fragmentado por tipo; `docs/engineering/SENDA_CURRENT_STATE.md` está desactualizado (2026-11-09) y no debe citarse como estado vigente.

**Estructura propuesta (sin mover nada todavía):**

```
docs/
  architecture/   ← este masterplan
  rfc/            ← RFC-0001 SVBE, RFC-0002 CLA, RFC-0003 máquina de estados
  adr/            ← decisiones con fecha y consecuencias
  engineering/    ← execution prompt, estado real, matriz de evidencia
  research/       ← dossiers matemáticos y resultados
evidence/
  field/AAAA-MM-DD/   ← solo mediciones firmadas
  lab/                ← HIL/chaos
  simulated/          ← gemelo digital, etiquetado
  proof/              ← pruebas de release
```

**Gates de calidad propuestos:** `pnpm verify` (existente), `claims-lint` (existente), `prove.mjs` (existente), SBOM y procedencia de release, y un gate de “suite completa < N min” tras B01.

---

## 12. Backlog priorizado P0–P3

| ID | Prioridad | Horizonte | Elemento | Criterio de aceptación | Dependencia | Riesgo |
|---|---|---|---|---|---|---|
| B00 | P0 | — | Reconciliar rama local con `43f2c0cb` | Rama contiene #130–#133; `git diff` revisado; tests dirigidos verdes | — | Alto (pérdida de fixes) |
| B01 | P0 | H1 | Suite completa estable y acotada | `verify` termina < 10 min; test lento en nightly; sin reducir aserciones | B00 | Medio |
| B02 | P0 | H1 | Congelar afirmaciones públicas | `claims-lint` PASS; `prove.mjs` PASS; sin cifras sin fuente | B00 | Medio |
| B03 | P1 | H1 | RFC SVBE + validador | Documento + parser con fuzz; compatibilidad con sobre v2 | B00 | Medio |
| B04 | P1 | H1 | Máquina de estados extendida | Tabla de transiciones + property tests de los 6 invariantes | B03 | Medio |
| B05 | P1 | H1 | Registro de clases de ruta | Enrutador rechaza `ROUTE_UNVERIFIED` como conectividad | B04 | Medio |
| B06 | P1 | H1 | CLA formal + adaptadores existentes | Adaptadores acústico/QR/BLE/IP/Nostr tras la misma interfaz | B05 | Alto |
| B07 | P1 | H1 | Evidencia de campo (9 ensayos) | Plantillas + validador + 1 ensayo real | Hardware | Alto |
| B08 | P2 | H2 | Wi-Fi Direct / Aware | Detección y transferencia real en 2 Android; fail-closed si no hay | B06 | Alto |
| B09 | P2 | H2 | NTN adapter fail-closed | Detecta disponibilidad; nunca simula cobertura; tests con mock etiquetado | B06 | Alto |
| B10 | P2 | H2 | Atestación Keystore/StrongBox | Clave no exportable + verificación; test en dispositivo | Hardware | Medio |
| B11 | P2 | H2 | HIL/chaos | `tc/netem` + fuzz + property tests en CI | B06 | Medio |
| B12 | P2 | H2 | Gemelo digital DEM | Simulación 10/100/1000 etiquetada `SIMULATED` | DEM con licencia | Alto |
| B13 | P3 | H2 | Mula vehicular COTS | BOM 12/24 V + almacenamiento + multi-radio | Hardware | Medio |
| B14 | P3 | H3 | C-V2X / ITS-G5 | Estudio + prototipo con hardware y espectro | `PARTNER_REQUIRED` | Muy alto |
| B15 | P3 | H3 | PQ híbrido | Perfil + migración + tests | B10 | Alto |
| B16 | P3 | H3 | UniFFI/Rust (si procede) | Métricas que justifiquen el coste; no reescritura cosmética | B01 | Alto |

---

## 13. Respuestas estratégicas (14 preguntas)

> Formato: **H1** = hoy/TRL 4–6 · **H2** = hardware dedicado/TRL 3–4 · **H3** = I+D/TRL 1–3.

**1. ¿Qué núcleo diferencial se puede validar hoy solo con software y smartphones?**
**H1:** el ciclo completo de mensaje sin red: identidad ECDSA, sobre E2E, almacén DTN con *spray-and-wait*, sincronización anti-entropía, recibos infalsificables, custodia firmada, estados de entrega sin *ticks* falsos, QR/acústico/archivo, BLE GATT Android, y el relé ciego en localhost. Es diferencial porque **demuestra qué se logró y qué no** (recibo o nada). No se puede validar hoy: campo RF, iOS, NTN, Wi-Fi Direct.

**2. ¿Qué exige hardware adicional COTS/embebido?**
**H2:** BLE de largo alcance con Coded PHY (S=2/S=8), Wi-Fi Direct/Aware real, LoRa/KISS (SX126x + placa), SBC/OpenWrt, atenuadores RF para HIL, terminal NTN, gateway vehicular 12/24 V, antenas externas, LiFePO4 + solar. **BOM mínimo de referencia:** 2 Android + 1 SBC (Raspberry Pi/equivalente) + 1 radio LoRa EU868 + 1 módulo BLE USB + 1 atenuador/jaula + 1 fuente 12 V + 1 antena. Precios y modelos concretos: `UNAVAILABLE` hasta cotización fechada.

**3. ¿Qué exige acuerdos OEM, operadores o licencias?**
**H3 / PARTNER_REQUIRED:** C-V2X/ITS-G5 (espectro y hardware), NTN/satélite (operador y terminal), HAPS, IRIS², integración 112/CECOP (convenio y certificación), Waze for Cities (API no pública), datos de operador, y cualquier uso de espectro licenciado.

**4. ¿Qué arquitectura funciona sin Internet?**
**H1:** sí, el núcleo DTN + BLE GATT + acústico + QR + `.senda` + almacén local + recibos + custodia. El relé y Nostr **no** funcionan sin Internet. La app `base` no tiene permiso `INTERNET`, lo que refuerza el modo offline.

**5. ¿Qué arquitectura funciona sin cobertura celular?**
**H1:** BLE, Wi-Fi Direct/Aware (cuando exista hardware/SO), acústico, óptico, almacenamiento y mula humana. **H2:** LoRa, SBC, gateway fijo, mula vehicular, NTN. Sin ningún contacto físico o enlace, no hay entrega: el flujo es 0 y se declara `NO_PATH`.

**6. ¿Qué es posible (e imposible) con dispositivos de terceros sin SENDA?**
**Posible:** usarlos como *hardware passivo* no cooperante solo en lo que el SO permita (p. ej. un portátil que detecta una red abierta), nunca como repetidor de SENDA. **Imposible legal y técnicamente:** retransmitir contenido sin agente/consentimiento, eludir permisos, usar su radio como relay. Cualquier afirmación contraria es `ASPIRATIONAL_OR_MISLEADING`.

**7. Límites insalvables de Android/iOS y mitigación.**
Android: Doze, *background execution limits*, *scan throttling*, MAC aleatoria, OEM agresivos (Xiaomi/Huawei/Samsung). Mitigación: *foreground service* con tipo correcto, lotes, *backoff*, consentimiento, y no prometer background infinito. iOS: sin GATT server equivalente, background muy restringido, MultipeerConnectivity limitado. Mitigación: acústico/QR/relé y app en primer plano; **no** prometer paridad.

**8. Mula de datos / pasarela móvil sin OEM.**
**H2:** gateway de referencia COTS: alimentación 12/24 V, batería, almacenamiento persistente, BLE/Wi-Fi/LoRa/LTE/SAT, antena externa, *store-carry-forward* y registro firmado. **H3:** camino a C-V2X/ITS-G5 con hardware y convenio. No se depende del fabricante del coche.

**9. Infraestructura fija municipal/meteo como pasarela resiliente.**
**H2:** SBC/OpenWrt con LiFePO4 + solar, antena y línea de vista, backhaul primario/secundario, espectro ISM/SRD o licenciado, operación sin mantenimiento, monitorización y *fail-closed*. Requisitos: RED/CE, RGPD, y acuerdo con el titular. Una torre pasiva **no** es nodo.

**10. Adaptador satelital/NTN.**
**H2/H3:** detección pasiva/activa de disponibilidad real; adaptación de payload (compresión, fragmentación, prioridad SOS); selección por coste/cuota; **nunca** simular cobertura. Mapeo a 3GPP NTN cuando exista terminal/operador. Mientras no exista, `UNAVAILABLE` y `fail-closed`.

**11. Núcleo definitivo (lenguaje, límites, protocolo, motor, datos).**
**H1:** mantener JS sin dependencias como referencia y contrato; **H2:** evaluar Rust/UniFFI para cómputo y bindings, **solo** si las métricas (CPU, batería, tamaño) lo justifican; **H3:** consolidar SVBE + CLA + máquina de estados como estándar interno. Datos: CBOR canónico + JSON de compatibilidad. Enrutado: flujo temporal + DP FSD + clases epistémicas.

**12. Conjunto mínimo e irrefutable de pruebas para un tribunal técnico.**
**H1:** (a) suite reproducible con salida citada; (b) 9 ensayos físicos con JSON firmado y SHA-256; (c) demostración de que sin contacto no hay entrega (control negativo); (d) recibo verificado de extremo a extremo; (e) cadena de custodia multi-salto; (f) perfil energético medido; (g) Red Team con rechazo de suplantación/replay/recibo falso; (h) límites declarados y `claims-lint`. **H2/H3:** HIL, gemelo digital etiquetado, y revisión independiente.

**13. Secuencia exacta de lotes para DeepSeek/OpenCode.**
**B00** reconciliar rama → **B01** suite estable → **B02** congelar afirmaciones → **B03** RFC SVBE → **B04** máquina de estados → **B05** clases de ruta → **B06** CLA → **B07** evidencia de campo → **B08** Wi-Fi Direct/Aware → **B09** NTN fail-closed → **B10** atestación → **B11** HIL → **B12** gemelo digital → **B13** mula → **B14–B16** I+D. (Detalle en el documento de ejecución.)

**14. Líneas de IP y financiación europea.**
**H3:** (1) garantía condicional por flujo temporal con corte mínimo como certificado; (2) clases epistémicas de ruta y estados de entrega verificables; (3) custodia multi-salto con recibos y purga anti-entropía; (4) modelado de fallos correlacionados por causa común; (5) troncal cegada con etiquetas efímeras; (6) transcodificadores físicos de bajo coste. Encaje: EIC Pathfinder/Transition, Horizon Europe (resiliencia crítica, protección civil), ESA/IRIS² (NTN), C-ITS/C-V2X. Toda propuesta debe declarar TRL real y evidencia; nada de “TRL 9” sin campo.

---

## 14. Lo que sigue sin demostrarse (cierre honesto)

- **No hay evidencia física** de alcance BLE, acústico, Wi-Fi, LoRa ni mula en `evidence/field/` aportada en esta sesión.
- **No hay calibración** de las probabilidades de contacto ni de éxito de portador.
- **No hay validación iOS** ni paridad cross-OS.
- **No hay NTN, C-V2X, HAPS ni Wi-Fi Aware** implementados.
- **No hay integración 112** ni certificación.
- **La suite completa no está en verde reproducible** en este entorno (timeout medido).
- **La rama local no está reconciliada** con `master` remoto.

Este documento no cambia ninguna de esas afirmaciones: las hace explícitas para que el siguiente lote las cierre con evidencia.

---

## Apéndice A · Comandos de la auditoría (reproducibles)

```bash
git status --short
git rev-parse HEAD
git log --oneline -30
gh pr list --state merged --limit 30 --json number,title,mergedAt,mergeCommit
gh api repos/abrahamhl/civic-relay/branches/master --jq '.commit.sha'
node --test --test-reporter=tap packages/senda-relay/tests/*.test.mjs
node --test --test-reporter=tap investor-next/tests/*.test.mjs
node --test --test-reporter=tap packages/senda/tests/{delivery-state,custody-receipt,temporal-flow,contact-uncertainty,deadline-redundancy,echo-gateway}.test.mjs
node --test --test-reporter=tap packages/senda/tests/{dtn,dtn-hardening,security-rescue,stranger-gateway,coordination-flow,properties-critical}.test.mjs
node scripts/claims-lint.mjs
```

## Apéndice B · Correspondencia con el repositorio

- Sobre: `packages/senda/src/envelope.mjs`
- Almacén DTN: `packages/senda/src/bundle.mjs`
- Estados: `packages/senda/src/delivery-state.mjs`
- Custodia: `packages/senda/src/custody-receipt.mjs`
- Borrado: `packages/senda/src/erasure.mjs`
- Flujo temporal: `packages/senda/src/temporal-flow.mjs`
- Incertidumbre: `packages/senda/src/contact-uncertainty.mjs`
- Redundancia: `packages/senda/src/deadline-redundancy.mjs`
- Garantía: `packages/senda/src/delivery-assurance.mjs`
- Ecos: `packages/senda/src/echo-gateway.mjs`
- Transcodificadores: `packages/senda/src/physical-transcoders.mjs`
- Multimodal: `packages/senda/src/multimodal-nexus.mjs`
- Relé: `packages/senda-relay/server.mjs`
- Android: `apps/senda-android/app/src/main/java/eu/senda/field/{BleMailbox,MailboxFrames}.java`
- Truth gate: `scripts/claims-lint.mjs`, `scripts/verify.mjs`, `scripts/prove.mjs`