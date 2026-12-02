# SENDA · Prompt de ejecución para DeepSeek/OpenCode (lotes atómicos y verificables)

**Documento acompañante:** `docs/architecture/SENDA_OPPORTUNISTIC_NETWORK_MASTERPLAN.md`.
**Fecha:** 2026-11-30T23:53Z (UTC).
**Base remota de referencia:** `master` = `43f2c0cb` (PR #130).
**Base local observada:** `feat/ux-guided-app` = `262322808ff9` (10 commits sobre `9aca7bc`; 8 sobre la referencia local obsoleta `origin/master = 1f215f12`; **sin** #130–#133) + 38 archivos modificados + 18 sin seguimiento.
**Naturaleza:** instrucciones de ingeniería. No autoriza por sí mismo fusiones ni despliegues; el fundador mantiene la autorización de PR/merge según CLAUDE.md y el prompt de sesión.

---

## 0. Prompt listo para pegar (versión corta)

```
Trabajas en abrahamhl/civic-relay. Antes de tocar nada:
1) Lee docs/architecture/SENDA_OPPORTUNISTIC_NETWORK_MASTERPLAN.md y este documento.
2) Comprueba `git status --short`, `git rev-parse HEAD` y `gh api repos/abrahamhl/civic-relay/branches/master --jq .commit.sha`.
3) NO edites ninguno de los archivos del "Registro de colisión" (§2) hasta que estén commiteados o el fundador lo autorice.
4) Ejecuta los lotes en orden B00 → B16. Un lote = una rama = una PR pequeña (<400 líneas). No apiles PRs.
5) Cada lote exige: código, tests citados, `node scripts/claims-lint.mjs` PASS, evidencia etiquetada y handoff de ≤40 líneas.
6) Regla cero: nada inventado. Sin medición → SIMULATION/UNAVAILABLE/PARTNER_REQUIRED. Sin recibo del destinatario → no es entrega.
7) No debilites gates, no añadas dependencias npm al núcleo, no toques master directamente.
```

---

## 1. Reglas globales de ejecución

1. **Reconciliación primero.** Ningún lote de código empieza hasta que B00 esté hecho. La rama local no contiene #130–#133; publicarla tal cual puede revertir correcciones.
2. **Un lote, una rama, una PR.** Nombre sugerido: `feat/bNN-<slug>-YYYYMMDD`. PR contra `master`, no apiladas.
3. **Presupuesto:** <400 líneas cambiadas por PR; si se excede, dividir el lote.
4. **Cero dependencias npm** en `packages/senda/src` y en `packages/senda/tests/*.test.mjs` (guardia de `verify.mjs`). Cualquier dependencia nueva requiere ADR con licencia, mantenimiento, huella y funcionamiento offline.
5. **No debilitar** `claims-lint`, `verify.mjs`, `prove.mjs`, cobertura, type-check ni tests. Si un test es lento, se **perfila y se mueve**, no se elimina.
6. **Etiquetas epistémicas** obligatorias en código, UI, docs y PR: `OBSERVED_MEASURED`, `INFERRED_STOCHASTIC`, `SIMULATED_DIGITAL_TWIN`, `THEORETICAL_RESEARCH`, `PARTNER_REQUIRED`, `UNAVAILABLE`.
7. **Sin datos personales** en evidencias; sin secretos en el repo; usar la herramienta de credenciales del entorno.
8. **Fail-closed:** si falta hardware, permiso, licencia o fuente, la función devuelve `{ok:false, reason}` y un test lo demuestra.
9. **Handoff:** al cerrar cada lote, actualizar `docs/continuity/SENDA_SESSION_HANDOFF.md` (≤40 líneas) con SHA, comandos, resultados, límites y siguiente paso.
10. **Cierre de lote:** tests ejecutados y citados + `claims-lint` PASS + evidencia + una frase honesta de lo que sigue sin demostrarse.

---

## 2. Registro de colisión (NO TOCAR hasta commit o autorización)

Estos archivos están modificados o sin seguimiento en el árbol activo de DeepSeek/OpenCode (auditoría 2026-11-30). **No los edites** en los lotes B00–B16 salvo que el lote lo indique expresamente y el fundador confirme que el trabajo previo está commiteado.

```
apps/senda-android/app/build.gradle.kts
apps/senda-android/app/src/main/java/eu/senda/field/AppActivity.java
docs/field/SE_NL_REAL_TEST_KIT.md
investor-next/app/senda-home.tsx
investor-next/public/senda/app-shell.mjs
investor-next/public/senda/coord.mjs
investor-next/public/senda/core/{app-catalog,app-guide,area-activation,cits-denm,drive-field-lab,index,remote-command,roles,temporal-flow}.mjs
investor-next/public/senda/{estado.html,estado.json,explica.html}
investor-next/tests/{field-evidence-validator,gateway-mode-wiring}.test.mjs
packages/senda-relay/server.mjs
packages/senda-relay/tests/relay.test.mjs
packages/senda/src/{app-catalog,app-guide,area-activation,cits-denm,drive-field-lab,index,remote-command,roles,temporal-flow}.mjs
packages/senda/tests/{app-catalog,area-activation,building-twin,drive-field-lab,index-exports}.test.mjs
scripts/claims-lint.mjs
scripts/validate-field-evidence.mjs
.opencode/agents/*  .opencode/commands/*  opencode.json
docs/privacy/DPIA_v0.md  docs/security/ANDROID_SIGNING.md
evidence/proof/proof-2026-11-30.json
packages/senda/src/hazard-notice.mjs  packages/senda/tests/hazard-notice.test.mjs
investor-next/public/senda/core/hazard-notice.mjs
```

**Regla práctica:** si un lote necesita tocar `packages/senda/src/index.mjs` (lista de exports) o `app-catalog.mjs`, se pospone hasta que el trabajo activo esté commiteado, o se exporta directamente desde el módulo nuevo en los tests sin tocar `index.mjs`.

---

## 3. Vista general de lotes

| Lote | Prio | Horizonte | Título | Depende de |
|---|---|---|---|---|
| B00 | P0 | — | Reconciliar rama con `master` remoto | — |
| B01 | P0 | H1 | Suite completa estable y acotada | B00 |
| B02 | P0 | H1 | Congelar afirmaciones y evidencia | B00 |
| B03 | P1 | H1 | RFC-0001 SVBE + validador | B00 |
| B04 | P1 | H1 | Máquina de estados extendida + invariantes | B03 |
| B05 | P1 | H1 | Registro de clases epistémicas de ruta | B04 |
| B06 | P1 | H1 | Contrato CLA + adaptadores existentes | B05 |
| B07 | P1 | H1 | Pipeline de evidencia de campo (9 ensayos) | B00 |
| B08 | P2 | H2 | Wi-Fi Direct / Aware real | B06 |
| B09 | P2 | H2 | Adaptador NTN fail-closed | B06 |
| B10 | P2 | H2 | Atestación Keystore/StrongBox | B06 |
| B11 | P2 | H2 | HIL + chaos engineering | B06 |
| B12 | P2 | H2 | Gemelo digital DEM | B06 |
| B13 | P3 | H2 | Mula vehicular COTS (referencia) | B06 |
| B14 | P3 | H3 | Estudio C-V2X / ITS-G5 | B13 |
| B15 | P3 | H3 | Criptografía post-cuántica híbrida | B10 |
| B16 | P3 | H3 | Evaluación UniFFI/Rust (solo si métricas) | B01 |

---

## B00 · Reconciliar la rama con `master` remoto

- **Horizonte/Prioridad:** — / P0.
- **Dependencias:** ninguna.
- **Objetivo:** que la rama de trabajo contenga `43f2c0cb` (#130–#133) sin perder el trabajo local sin commit.
- **Archivos:** ninguno de código. Solo operaciones git y un informe.
- **Archivos prohibidos:** todos los del §2 (no editar contenido).
- **Implementación:**
  1. `git status --short` y `git diff --stat HEAD`; guardar copia del diff en `/tmp` (no en el repo).
  2. `git fetch origin master` (si falla por red, usar `gh api` para confirmar `43f2c0c`).
  3. Crear rama de respaldo `backup/local-2623228` (sin push).
  4. Rebase o merge de `origin/master` sobre la rama, **sin** commitear el árbol de trabajo. Resolver conflictos archivo por archivo, preservando los cambios locales.
  5. Si el rebase es inviable por el clon superficial, hacer `git fetch --unshallow` o clonar de nuevo en `/tmp` y trasladar el diff.
- **Tests:** `node --test packages/senda/tests/{delivery-state,custody-receipt,temporal-flow,echo-gateway}.test.mjs` y `node scripts/claims-lint.mjs`.
- **Evidencia:** informe en la PR con `git log --oneline -15`, lista de conflictos y cómo se resolvieron; `git merge-base --is-ancestor 43f2c0c HEAD` debe salir 0.
- **DoD:** la rama contiene `43f2c0c`; el diff local sigue presente; tests dirigidos verdes; `claims-lint` PASS.
- **Riesgo de regresión:** alto si se resuelve a ciegas. Prohibido usar `-X ours/theirs` global.

---

## B01 · Suite completa estable y acotada

- **Horizonte/Prioridad:** H1 / P0.
- **Dependencias:** B00.
- **Objetivo:** que `pnpm verify` termine en un tiempo acotado y reproducible sin reducir la cobertura de verificación.
- **Archivos a modificar:** `packages/senda/tests/delivery-assurance.test.mjs`; `package.json` (scripts `test:slow`); `scripts/verify.mjs` **solo** si hace falta separar el test lento (coordinar: `verify.mjs` no está en el registro de colisión, pero es un gate; cambio mínimo y revisado).
- **Archivos prohibidos:** `packages/senda/src/delivery-assurance.mjs` (no cambiar el algoritmo para “que pase”); `scripts/claims-lint.mjs` (activo).
- **Diagnóstico obligatorio primero:** perfilar qué test consume el tiempo (`node --test --test-reporter=spec` por `test()`; medir `exactOptimalAllocation` y el Monte Carlo de 200 000). No adivinar.
- **Implementación:**
  1. Mantener el test Monte Carlo de 200 000 y las 60 instancias exactas en un archivo/flag **slow** (`test:slow`), ejecutado en nightly.
  2. En el gate de PR, ejecutar una versión reducida (p. ej. 20 000 muestras, semilla fija) con una tolerancia derivada de un intervalo (Clopper–Pearson/Wilson) y **las mismas aserciones de corrección** (reducción exacta al modelo independiente, certificado determinista, óptimo exacto en instancias pequeñas).
  3. No eliminar ninguna aserción; documentar en el test por qué la tolerancia es estadísticamente válida.
  4. Añadir un límite de tiempo por test (`--test-timeout`) y un presupuesto global en `verify`.
- **Tests exigidos:** `node --test packages/senda/tests/delivery-assurance.test.mjs` (fast) < 60 s; `pnpm test:slow` completo; `pnpm verify` completo.
- **Evidencia:** tiempos medidos antes/después; comando y salida; SHA.
- **DoD:** `pnpm verify` < 10 min en CI; nightly slow verde; ninguna aserción eliminada.
- **Riesgo:** medio. Un mal recorte oculta un fallo; por eso la versión lenta permanece en nightly y se revisa el intervalo.

---

## B02 · Congelar afirmaciones y evidencia

- **Horizonte/Prioridad:** H1 / P0.
- **Dependencias:** B00.
- **Objetivo:** que ninguna superficie pública afirme capacidades no medidas.
- **Archivos a crear:** `docs/engineering/CLAIMS_REGISTER.md` (afirmación → fuente/medición → etiqueta → fecha).
- **Archivos a modificar:** solo los necesarios tras revisión; **no** `scripts/claims-lint.mjs` (activo) hasta commit.
- **Implementación:** inventariar afirmaciones de `investor-next/app`, `docs/funding`, `docs/video`; cada una con etiqueta y enlace. Las que no tengan fuente se retiran o se etiquetan `SIMULATED`/`UNAVAILABLE`.
- **Tests:** `node scripts/claims-lint.mjs` PASS; `node scripts/prove.mjs` PASS.
- **Evidencia:** salida de ambos comandos + tabla de afirmaciones.
- **DoD:** 0 afirmaciones sin etiqueta; `claims-lint` PASS; `prove.mjs` PASS.
- **Riesgo:** bajo/medio (puede requerir editar textos; coordinar con el trabajo activo de `app-guide`).

---

## B03 · RFC-0001 SVBE + validador

- **Horizonte/Prioridad:** H1 / P1.
- **Dependencias:** B00.
- **Objetivo:** especificar el sobre verificable y un validador sin dependencias, compatible con el sobre v2.
- **Archivos a crear:** `docs/rfc/RFC-0001-svbe.md`, `packages/senda/src/svbe.mjs`, `packages/senda/tests/svbe.test.mjs`.
- **Archivos prohibidos:** `packages/senda/src/envelope.mjs` (no romper v2), `packages/senda/src/index.mjs` (activo; exportar solo desde el módulo en tests), `bundle.mjs`.
- **Implementación:**
  - `encodeSvbe(obj)`, `decodeSvbe(bytes)`, `validateSvbe(obj, {now})` con límites explícitos (versión, tamaños, TTL, prioridad, hop limit).
  - Serialización canónica determinista (array fijo o CBOR mínimo propio; documentar).
  - Compatibilidad: `validateSvbe(envelopeV2)` acepta v2 y lo mapea; nunca lo reescribe.
  - Errores con código (`BAD_VERSION`, `BAD_LENGTH`, `TTL_TOO_LONG`, …), sin lanzar en validación.
- **Tests exigidos:** round-trip; vectores límite; fuzz básico (bytes aleatorios no lanzan); rechazo de tamaños/TTL; compatibilidad v2; `decode` de entrada truncada.
- **Evidencia:** `node --test packages/senda/tests/svbe.test.mjs` con conteo; documento RFC con tabla de bytes.
- **DoD:** módulo sin imports npm; tests verdes; RFC revisado; sin cambios en v2.
- **Riesgo:** bajo (archivo nuevo).

---

## B04 · Máquina de estados extendida + invariantes

- **Horizonte/Prioridad:** H1 / P1.
- **Dependencias:** B03.
- **Objetivo:** añadir los estados `HOP_ACCEPTED`, `HOP_STORED`, `GATEWAY_RECEIVED`, `NETWORK_SUBMITTED`, `DESTINATION_RECEIVED` sin romper los 7 estados actuales.
- **Archivos a modificar:** `packages/senda/src/delivery-state.mjs` (compatible hacia atrás).
- **Archivos a crear:** `packages/senda/tests/delivery-state-invariants.test.mjs`.
- **Archivos prohibidos:** `packages/senda/src/custody-receipt.mjs` (usar, no cambiar), `index.mjs`.
- **Implementación:**
  - Nuevo registro `EXTENDED_STATES` y `transitionExtended(record, event, evidence)`.
  - Guards: `ackVerified` para `DESTINATION_VERIFIED`; `custodyVerified` para `CUSTODY`/`HOP_*`; `gatewaySignatureVerified` para `GATEWAY_RECEIVED`; `networkAckVerified` para `NETWORK_SUBMITTED`.
  - `112`/llamada telefónica: transición prohibida explícita.
  - Mantener `DELIVERY_STATES` y `transitionDelivery` intactos.
- **Tests exigidos (property-based/manual exhaustivo):** los 6 invariantes del masterplan §4.3; matriz de transiciones válidas/ inválidas; terminalidad; no rebaja de `DELIVERED`.
- **Evidencia:** conteo de tests + tabla de transiciones en el PR.
- **DoD:** 0 regresiones en tests existentes de `delivery-state`; invariantes cubiertos.
- **Riesgo:** medio (estado compartido con UI). No cambiar etiquetas/ticks existentes.

---

## B05 · Registro de clases epistémicas de ruta

- **Horizonte/Prioridad:** H1 / P1.
- **Dependencias:** B04.
- **Objetivo:** que el enrutador no pueda contar una ruta no verificada como conectividad.
- **Archivos a crear:** `packages/senda/src/route-class.mjs`, `packages/senda/tests/route-class.test.mjs`.
- **Archivos a modificar:** `packages/senda/src/bearers.mjs` (integración mínima; no está en colisión).
- **Archivos prohibidos:** `echo-gateway.mjs`, `multimodal-nexus.mjs`, `index.mjs`.
- **Implementación:**
  - `ROUTE_CLASSES` con 5 valores y orden de confianza.
  - `classifyRoute(evidence, now)` → clase + motivo + caducidad.
  - `canAdvertise(route)` → solo `VERIFIED_LIVE`/`OBSERVED_RECENT` dentro de ventana.
  - El planificador rechaza `SIMULATED_MODEL`/`UNVERIFIED` como conectividad disponible.
- **Tests:** decaimiento; ventana; rechazo de simulado; no promoción por suma de rutas débiles; integración con `bearers`.
- **Evidencia:** tests + ejemplo de plan rechazado.
- **DoD:** invariante cubierto; sin cambios de comportamiento en rutas verificadas.
- **Riesgo:** medio.

---

## B06 · Contrato CLA + adaptadores existentes

- **Horizonte/Prioridad:** H1 / P1.
- **Dependencias:** B05.
- **Objetivo:** interfaz única de transporte con capacidades, coste y clase epistémica, envolviendo lo ya existente.
- **Archivos a crear:** `packages/senda/src/cla.mjs`, `packages/senda/tests/cla.test.mjs`.
- **Archivos a modificar:** ninguno de los adaptadores existentes en esta fase (envolver por composición).
- **Archivos prohibidos:** `echo-gateway.mjs`, `bundle.mjs`, `physical-transcoders.mjs`, `multimodal-nexus.mjs`.
- **Implementación:**
  - `createTransportAdapter(impl)` con validación de `capabilities()`.
  - `registerAdapter`, `selectAdapters(message, policy)`, `probeAvailability`.
  - Adaptadores de referencia: `acoustic`, `qr`, `file`, `relay-ip`, `nostr`, `ble-bridge` (envoltorios finos).
  - `send()` no consume copias; `reserve/commit` sigue en `bundle.mjs`.
- **Tests:** contrato; `available` falso no se usa; `epistemic` se propaga; `send` sin enlace devuelve `{ok:false}`; no entrega final sin recibo.
- **Evidencia:** tests + diagrama de adaptadores.
- **DoD:** núcleo existente intacto; adaptadores envueltos; 0 deps.
- **Riesgo:** alto (punto de integración). Mantener cambios aditivos.

---

## B07 · Pipeline de evidencia de campo (9 ensayos)

- **Horizonte/Prioridad:** H1 / P1.
- **Dependencias:** B00.
- **Objetivo:** plantillas, esquema y validador para los 9 ensayos, sin inventar resultados.
- **Archivos a crear:** `docs/field/templates/ENSAYO_1..9.md`, `packages/senda/src/field-evidence.mjs`, `packages/senda/tests/field-evidence.test.mjs`.
- **Archivos prohibidos:** `scripts/validate-field-evidence.mjs` (activo), `docs/field/SE_NL_REAL_TEST_KIT.md` (activo).
- **Implementación:**
  - Esquema `senda-field-evidence/1` con campos del masterplan §9.
  - `validateFieldEvidence(obj)` → `{ok, errors[]}`; exige `basis:'MEASURED_FIELD'` y `artifacts[].sha256`.
  - Plantillas con hipótesis, métricas, PASS/FAIL y límites.
- **Tests:** evidencia válida; falta de hash; `basis` incorrecta; métricas negativas; JSON firmado simulado rechazado.
- **Evidencia:** tests + una plantilla rellenada **solo** si hay medición real; si no, queda vacía.
- **DoD:** 9 plantillas; validador sin deps; 0 resultados inventados.
- **Riesgo:** bajo.

---

## B08 · Wi-Fi Direct / Aware real (Android)

- **Horizonte/Prioridad:** H2 / P2.
- **Dependencias:** B06.
- **Objetivo:** transferencia real Android↔Android sin Internet, con detección honesta de disponibilidad.
- **Archivos a crear:** `apps/senda-android/app/src/main/java/eu/senda/field/WifiDirectLink.java`, `WifiDirectLinkTest.java`.
- **Archivos prohibidos:** `AppActivity.java`, `build.gradle.kts` (activos) hasta commit; `AndroidManifest.xml` se modifica solo si el fundador confirma que el trabajo activo está commiteado.
- **Implementación:** `WifiP2pManager` + `BroadcastReceiver`; descubrimiento, conexión, socket; timeout; `fail-closed` si el OEM no soporta. Sin `INTERNET` en el sabor `base`.
- **Tests:** JVM para parsing/estado; en dispositivo, evidencia real obligatoria.
- **Evidencia:** log de dos móviles + JSON firmado; si no hay hardware, `UNAVAILABLE`.
- **DoD:** funciona en 2 dispositivos o queda `fail-closed` con test; sin permisos nuevos injustificados.
- **Riesgo:** alto (OEM/permisos).

---

## B09 · Adaptador NTN fail-closed

- **Horizonte/Prioridad:** H2 / P2.
- **Dependencias:** B06.
- **Objetivo:** detectar disponibilidad real de NTN y adaptar payload, sin simular cobertura.
- **Archivos a crear:** `packages/senda/src/ntn-adapter.mjs`, `packages/senda/tests/ntn-adapter.test.mjs`.
- **Archivos prohibidos:** `multimodal-nexus.mjs` (usar `predictNextSatelliteBridge` si aplica, no modificar), `index.mjs`.
- **Implementación:**
  - `detectNtnAvailability(probe)` → `{available, basis, reason}`; sin probe → `UNAVAILABLE`.
  - `shapeForNtn(message, budget)` → fragmentación/compresión/prioridad; límite de bytes.
  - `selectTransport(...)` con coste/cuota.
  - Nunca `available:true` sin evidencia; tests con mock etiquetado `SIMULATED`.
- **Tests:** sin probe → no disponible; probe falso → no disponible; payload > budget → fragmenta; prioridad SOS; coste.
- **Evidencia:** tests + documento de límites.
- **DoD:** 0 promesas de cobertura; fail-closed cubierto.
- **Riesgo:** medio.

---

## B10 · Atestación Keystore/StrongBox

- **Horizonte/Prioridad:** H2 / P2.
- **Dependencias:** B06.
- **Objetivo:** anclar identidad en hardware cuando exista.
- **Archivos a crear:** `apps/senda-android/app/src/main/java/eu/senda/field/KeyAttestation.java`, `KeyAttestationTest.java`.
- **Archivos prohibidos:** `AppActivity.java`, `build.gradle.kts` (activos).
- **Implementación:** generar clave no exportable; certificado de atestación; verificación de la cadena; `fail-closed` si no hay StrongBox. No enviar el certificado a terceros sin consentimiento.
- **Tests:** JVM para parsing; en dispositivo, evidencia real.
- **Evidencia:** JSON con resultado y `basis:'MEASURED_FIELD'`; sin dispositivo → `UNAVAILABLE`.
- **DoD:** clave no exportable; verificación; fail-closed.
- **Riesgo:** medio.

---

## B11 · HIL + chaos engineering

- **Horizonte/Prioridad:** H2 / P2.
- **Dependencias:** B06.
- **Objetivo:** banco reproducible de red degradada y fuzzing.
- **Archivos a crear:** `scripts/hil/netem.sh`, `scripts/hil/chaos.mjs`, `docs/testing/HIL.md`, `packages/senda/tests/fuzz-svbe.test.mjs`.
- **Archivos prohibidos:** gates y tests existentes.
- **Implementación:** perfiles de latencia/pérdida; caída de backhaul; corrupción; relojes desincronizados; buffer lleno; ejecución local y en CI opcional.
- **Tests:** fuzz sin crash; property tests de invariantes; escenarios de caos con PASS/FAIL.
- **Evidencia:** salidas y logs; etiqueta `CONTROLLED_LAB`.
- **DoD:** reproducible con un comando; sin dependencias externas obligatorias.
- **Riesgo:** medio.

---

## B12 · Gemelo digital DEM

- **Horizonte/Prioridad:** H2 / P2.
- **Dependencias:** B06.
- **Objetivo:** simulación RF consciente del terreno para 10/100/1.000 nodos, etiquetada `SIMULATED`.
- **Archivos a crear:** `packages/senda/scripts/twin/` (generador, ITM/ray-tracing simplificado, CLI), `docs/research/TWIN_DEM.md`.
- **Archivos prohibidos:** `packages/senda/src/temporal-flow.mjs` (usar tal cual), `index.mjs`.
- **Implementación:** DEM local (fuente/licencia verificada; si no, `UNAVAILABLE`); parámetros declarados; salida JSON con `basis:'SIMULATED_DIGITAL_TWIN'`; integración con `temporal-flow` para evaluar rutas.
- **Tests:** conservación de unidades; caso plano; obstáculo simple; etiqueta obligatoria.
- **Evidencia:** resultados etiquetados; nunca en `evidence/field/`.
- **DoD:** reproducible; 10/100/1.000; sin red.
- **Riesgo:** alto (licencia DEM, calibración).

---

## B13 · Mula vehicular COTS (referencia)

- **Horizonte/Prioridad:** H2 / P3.
- **Dependencias:** B06.
- **Objetivo:** gateway vehicular instalable sin OEM.
- **Archivos a crear:** `docs/hardware/MULA_VEHICULAR_COTS.md`, `hardware/mula-vehicular/BOM.csv`, `docs/hardware/MULA_VEHICULAR_LIMITES.md`.
- **Archivos prohibidos:** `hardware/modules/*` existentes (no pisar).
- **Implementación:** 12/24 V, protección, batería, almacenamiento, BLE/Wi-Fi/LoRa/LTE/SAT, antena, registro firmado, operación y límites legales.
- **Tests:** checklist de seguridad eléctrica; simulación de ciclo de encendido; no hay test de radio sin hardware.
- **Evidencia:** BOM fechada con enlaces; precios `UNAVAILABLE` si no hay cotización.
- **DoD:** BOM y guía; límites explícitos; sin afirmar C-V2X.
- **Riesgo:** medio.

---

## B14 · Estudio C-V2X / ITS-G5

- **Horizonte/Prioridad:** H3 / P3.
- **Dependencias:** B13.
- **Objetivo:** posición técnica y regulatoria, sin prototipo que prometa espectro.
- **Archivos a crear:** `docs/research/CV2X_ITSG5_2026.md`, `docs/research/CV2X_LIMITES_LEGALES.md`.
- **Implementación:** estado del arte, bandas, requisitos, coste, TRL, dependencias `PARTNER_REQUIRED`.
- **Evidencia:** fuentes citadas con fecha; nada inventado.
- **DoD:** documento con decisiones y no-go.
- **Riesgo:** bajo (documento).

---

## B15 · Criptografía post-cuántica híbrida

- **Horizonte/Prioridad:** H3 / P3.
- **Dependencias:** B10.
- **Objetivo:** perfil de migración híbrida y pruebas, sin romper compatibilidad.
- **Archivos a crear:** `docs/security/PQ_MIGRATION.md`, `packages/senda/src/pq-profile.mjs`, `packages/senda/tests/pq-profile.test.mjs`.
- **Implementación:** selección de primitivas (según estándares vigentes), formato, versión, downgrade protegido; si no hay implementación auditada, `THEORETICAL_RESEARCH` y no se usa en producción.
- **Tests:** vectores; rechazo de downgrade; compatibilidad.
- **Evidencia:** documento + tests.
- **DoD:** no se activa en producción sin revisión criptográfica independiente.
- **Riesgo:** alto.

---

## B16 · Evaluación UniFFI/Rust (solo si métricas)

- **Horizonte/Prioridad:** H3 / P3.
- **Dependencias:** B01.
- **Objetivo:** decidir con datos si merece la pena portar el núcleo.
- **Archivos a crear:** `docs/architecture/ADR-UNIFFI-RUST.md`, benchmark en `scripts/bench/`.
- **Implementación:** medir CPU, memoria, batería, tamaño y latencia de las funciones críticas; comparar con JS; decidir.
- **Evidencia:** benchmarks reproducibles; sin cifras inventadas.
- **DoD:** ADR con decisión y datos; si no hay mejora, no se porta.
- **Riesgo:** alto (reescritura). Por defecto: **no** portar.

---

## 4. Definición de Done global (todos los lotes)

- [ ] `git status --short` revisado; solo archivos del lote.
- [ ] Tests del lote ejecutados y **citados** (comando + conteo).
- [ ] `node scripts/claims-lint.mjs` → PASS.
- [ ] `pnpm verify` (o el subconjunto justificado) → PASS, con tiempo medido.
- [ ] Sin dependencias npm nuevas en el núcleo.
- [ ] Sin secretos; sin datos personales.
- [ ] Etiquetas epistémicas correctas.
- [ ] `docs/continuity/SENDA_SESSION_HANDOFF.md` actualizado (≤40 líneas).
- [ ] Una frase honesta de lo que sigue sin demostrarse.

## 5. Lista de “no hacer” (líneas rojas)

- No presentar una simulación como red real.
- No marcar `DELIVERED`/`DESTINATION_VERIFIED` sin recibo del destinatario.
- No registrar una llamada al 112 como entrega.
- No usar un móvil ajeno como repetidor sin agente/consentimiento.
- No representar una torre/mástil pasivo como nodo operativo.
- No prometer cobertura NTN/satelital sin terminal y operador.
- No afirmar paridad iOS que no existe.
- No debilitar gates, tests, linters ni controles de seguridad.
- No fusionar ni desplegar sin autorización explícita.
- No tocar `master` directamente.

## 6. Evidencia mínima por PR

```
Rama: feat/bNN-...
SHA: <sha>
Comandos: <comando exacto>
Resultado: <tests pass/fail, tiempos>
claims-lint: PASS
Etiquetas: <OBSERVED_MEASURED / SIMULATED / ...>
Límites: <qué no se pudo probar>
Siguiente: <lote>
```