# SENDA — Integración y verificación 2026-12-04

**Repositorio:** `https://github.com/abrahamhl/civic-relay`
**Rama final:** `master`
**SHA final observado:** `0045949a6f758b0145891c9b66cec9436e2af22a`
**Baseline inicial de esta sesión:** local `6e528ced`, remoto `2bc92d599b8a7244781021cf7370430ef303c60d`
**Entorno de verificación:** Node.js 22.23.5 (la versión usada por CI), pnpm 9.12.3, SQLite nativo `node:sqlite`.

---

## 1. Estado inicial real (no asumido)

| Elemento | Estado medido al inicio |
|---|---|
| `git status` local | limpio |
| `master` local | `6e528ced` (25 commits por detrás del remoto) |
| `origin/master` | `2bc92d599b` (merge de PR #158) |
| PR #159 | abierta, no borrador, `MERGEABLE/CLEAN`, CI verde, base `2bc92d59` |
| PR #160 | abierta, no borrador, `MERGEABLE/CLEAN`, CI verde, base `2bc92d59` |
| PR #161 | abierta, no borrador, `MERGEABLE/CLEAN`, CI verde, base `2bc92d59` |
| PR #150 | **borrador**, `CONFLICTING/DIRTY`, sin checks, 11 commits propios y ~49 por detrás de `master` |
| PRs #151–#158 | fusionadas |

Las tres PR objetivo (#159, #160, #161) tenían exactamente el mismo merge-base que el `master` remoto, por lo que su integración no exigía rebase y no había commits de `master` ausentes en ellas.

---

## 2. Inventario y clasificación de ramas

Se inspeccionaron las ~80 ramas remotas. La mayoría son ramas históricas de investigación, auditoría o misiones con fechas de noviembre de 2026 y **más de 900 commits por detrás** de `master`; no son candidatas de fusión sin reconciliación y no contienen PR abierta.

Clasificación aplicada:

- **A. Listas para integrar:** #159, #160, #161.
- **B. Listas tras correcciones menores:** ninguna adicional.
- **C. Necesitan dividirse:** PR #150 (84 archivos, 8 990 líneas; mezcla protocolo, Device Assist, cripto y UI).
- **D. Experimentales/incompletas:** `feat/senda-funding-mission-day1` (+90/−1120), `research/senda-h15-evidence-routing-council-20261117` (+89/−1120), `audit/senda-robust-scenario-uncertainty-20261117` (+70/−1120), `feat/web-pro-20261120` (+19/−996).
- **E. Obsoletas/duplicadas:** ramas con 0–3 commits por delante y cientos por detrás; su contenido ya está en `master` o fue sustituido.
- **F. No integrar aún:** PR #150 por conflicto, retraso y solapamiento con #160.

### PR #150 — decisión

Se mantiene **abierta y sin fusionar**. Motivos verificables:

1. Está en borrador y GitHub la marca como conflictiva.
2. Su bloque P0/P1 (transporte, DTN, sandbox, Device Assist) ya fue descompuesto y superado por #160, que está en `master`.
3. Contiene además un formato de bundle propio y cambios de UI no cubiertos por esta integración.
4. Fusionarla exigiría reconciliar 84 archivos contra 49 commits de `master` y volver a auditar contratos.

No se cerró la PR ni se borró su rama: sus commits siguen recuperables.

---

## 3. Orden de integración y justificación

Orden aplicado: **#159 → #160 → #161**, integrados conjuntamente en la PR #162.

- #159 toca el núcleo Purple Team y una copia web; es independiente y de bajo riesgo.
- #160 añade módulos nuevos y sincroniza `packages/senda/src` con `/senda/core`; depende del estado canónico actual.
- #161 solo cambia cabeceras y pruebas de framing; se aplica al final para que la política global quede fijada sobre el árbol ya integrado.
- Las tres comparten `fichas.json` y la copia web del núcleo, por lo que se verificó el **resultado combinado**, no solo cada PR por separado.

La PR de integración #162 tuvo **19 checks verdes** en GitHub Actions, incluidos `build (22.x/24.x)`, `senda`, `senda-adversarial`, `senda-pci`, `canonical-gate`, `coverage`, `investor-next`, `Real browser geospatial QA` y `trilingual-browser-smoke`.

---

## 4. Verificación local ejecutada

| Comprobación | Resultado |
|---|---|
| `pnpm install --frozen-lockfile` | OK |
| `pnpm type-check` | OK (10/10 proyectos) |
| `pnpm --filter @senda/core test` | 1 629 tests: 1 627 pass, 2 skipped, 0 fail |
| `@senda/relay` | 22/22 |
| `@senda/command-center` | 59/59 |
| `@civic-relay/api` | 8/8 |
| `@senda/live` | 154/154 |
| `pnpm build` | OK |
| Tests nuevos P0/PT/seguridad/Ojo/claims/paridad | todos verdes |
| Arnés E2E nuevo | 21/21 etapas |

Nota de entorno: con el Node 20 del sistema, el test de `@senda/relay` que usa `WebSocket` global falla y deja el runner colgado; con Node 22 (CI) pasa. Se verificó con un runtime Node 22.23.5 descargado, no se cambió el test para ocultar la diferencia de entorno.

---

## 5. Arnés E2E de transporte y persistencia

Archivo: `scripts/e2e/senda-transport-dtn-e2e.mjs`
Test de CI: `packages/senda/tests/e2e-transport-dtn-harness.test.mjs`
Evidencia: `evidence/e2e/transport-dtn-2026-12-04.json`

Base declarada: `SOFTWARE_E2E_LOOPBACK_HTTP_AND_SQLITE_WAL`.
No es prueba de campo, ni de hardware, ni de radio real.

Ciclo cubierto:

1. Emisión firmada en A (ECDSA P-256, cabecera canónica, raíz de Merkle).
2. Fragmentación k=3 de n=5.
3. Transporte por HTTP real sobre `127.0.0.1` a un primer relé.
4. Persistencia en SQLite WAL con sellos SHA-256 por fila.
5. Interrupción y reinicio del relé; recuperación íntegra de fragmentos.
6. Reenvío al segundo relé, que añade su recibo de salto y rebaja el TTL.
7. Reconstrucción en B y verificación criptográfica completa.
8. Recibo firmado por B; verificación en A; prohibición de auto-ACK.
9. Estado terminal `DELIVERED` con recibo verificado.
10. Exportación de evidencia serializada.

Inyecciones de fallo verificadas: fragmento corrupto, duplicado, TTL inflado, relé no autorizado, replay/equivocación `(sender, seq)`, caducidad durante desconexión y terminación abrupta de un proceso hijo que escribe en SQLite.

---

## 6. Web: Ojo de SENDA y estado real de producción

**Medición directa de producción el 2026-12-04** (`https://civic-relay-investor.vercel.app`):

- `/` → HTTP 200 con `X-Frame-Options: DENY` y CSP `frame-ancestors 'none'`.
- `/senda/ojo?embed=1` → HTTP 200 con las mismas cabeceras de bloqueo.
- `/senda/ojo` → igual.

Conclusión de la medición pre-fix: el iframe estaba bloqueado en producción en ese momento. **Actualización posterior:** una segunda medición HTTP el 2026-12-04, tras el despliegue de `abd2a6bc`, devuelve `X-Frame-Options: SAMEORIGIN` y `frame-ancestors 'self'` en `/`, `/senda/ojo?embed=1` y `/senda/ojo`. Evidencia: `evidence/web/production-headers-2026-12-04-post-fix.json`.

La corrección mantiene el bloqueo cross-origin: las superficies operativas estrictas conservan `frame-ancestors 'none'` y solo el origen propio puede enmarcar el Ojo. La prueba de regresión añadida comprueba `SAMEORIGIN`, `frame-ancestors 'self'`, la reescritura de `/senda/ojo`, el iframe del inicio y el canvas del Ojo.

Además, la PR #164 añade una prueba **en Chromium real** que sirve el export estático con las cabeceras reales de `vercel.json` y demuestra:

- iframe same-origin cargado con canvas de 338×277 px (móvil 390×844) y 750×615 px (escritorio 1440×900);
- 47 498 y 220 846 píxeles no-fondo respectivamente;
- cero `console.error` y cero `pageerror`;
- bloqueo efectivo de un iframe cross-origin (otro puerto).

Evidencia: `evidence/browser-release/senda-eye-embed-browser.json` y capturas `senda-eye-embed-*.png`. Sigue sin ser una prueba del despliegue en Vercel ni de un móvil físico.

---

## 7. Capacidades: estado honesto

| Capacidad | Implementada | Probada en software | Simulada | Hardware | Producción |
|---|---|---|---|---|---|
| Transporte autenticado por salto | Sí | Sí (unit + E2E loopback) | No aplica | No | No desplegado |
| DTN durable SQLite WAL | Sí | Sí (unit + E2E, reinicio y corrupción) | No aplica | No | No desplegado |
| Sandbox OSINT Worker | Sí | Sí (timeout, tamaño, `require` bloqueado) | No aplica | No | No |
| Device Assist 4 candados | Sí | Sí (unit, simulación) | Sí | No | No |
| Ojo de SENDA same-origin | Sí (repo) | Sí (regresión de política) | No aplica | No | **Pendiente de despliegue** |
| Arnés E2E transporte/DTN | Sí | Sí (21/21) | No aplica | No | N/A |

Límites que no se ocultan:

- El sandbox OSINT es un Worker de Node con límites de tiempo y tamaño; **no** es una frontera de seguridad frente a código nativo hostil.
- Device Assist no es una app Android/iOS nativa; no se ejercitaron permisos reales del sistema operativo.
- El adaptador IndexedDB del almacén DTN es transaccional, pero no tiene paridad completa con SQLite WAL (no hay `node:sqlite` en navegador).
- El transporte E2E usa HTTP loopback, no radios, meshtastic, satélite ni teléfonos físicos.

---

## 8. Riesgos residuales

1. **Renderizado en móviles físicos y navegadores no verificado**; el despliegue HTTP del fix del Ojo sí quedó verificado el 2026-12-04.
2. **PR #150 abierta** con conflicto y contenido parcialmente duplicado; puede generar confusión si se retoma sin reconciliar.
3. **Node < 22** no puede ejecutar `node:sqlite`; el paquete DTN debe documentar ese requisito y mantener IndexedDB como adaptador separado.
4. **Sin validación física**: cero ensayos con hardware, radio o dispositivos reales.
5. **Ramas históricas** muy retrasadas; no deben fusionarse sin reconciliación y revisión de contratos.

---

## 9. TRL justificado

- Núcleo software, pruebas automatizadas y arnés E2E loopback: **TRL 4** (validación en laboratorio).
- Transporte y persistencia sobre hardware/radio real: **no acreditado**.
- Integración institucional, certificación o piloto operativo: **no acreditado**.
- No se reclama TRL ≥6 ni despliegue operativo.

---

## 10. Próximos cinco hitos técnicos

1. Desplegar `master` en Vercel y verificar por HTTP que `/senda/ojo?embed=1` responde `SAMEORIGIN` y `frame-ancestors 'self'`, con captura de móvil y escritorio.
2. Ejecutar el arnés E2E en un entorno con dos procesos separados y un relé real de `packages/senda-relay` (no solo nodos de prueba).
3. Probar el almacén DTN con corrupción física inducida y recuperación desde copia, midiendo pérdida y tiempos.
4. Reconciliar o archivar formalmente PR #150, dejando un mapa de qué commits se conservan y cuáles se descartan.
5. Diseñar el primer ensayo de campo reproducible con dos teléfonos y un canal sin infraestructura, con criterios de aceptación y evidencia firmada.

---

## 11. Estado final

- SHA de código verificado antes de este documento: `46fb229bfa648e54d352d4c65874cb98beba0551`.
- PR #159, #160 y #161 fusionadas mediante #162; PR #163 (arnés E2E + documentación) y PR #164 (regresión Chromium del Ojo) fusionadas después.
- PR #150 sigue abierta y sin fusionar.
- CI de los commits de integración: verde.
- Evidencia E2E: `evidence/e2e/transport-dtn-2026-12-04.json`.
- Evidencia web de producción pre-fix: `evidence/web/production-headers-2026-12-04.json`.
- Evidencia Chromium del Ojo: `evidence/browser-release/senda-eye-embed-browser.json`.

## 12. Anexo · secuencia de PRs de esta sesión

| PR | Contenido | Estado |
|---|---|---|
| #162 | Integración combinada de #159 + #160 + #161 | Fusionada (`0045949a`) |
| #163 | Arnés E2E loopback, evidencia y documentación de integración | Fusionada (`066346bc`) |
| #164 | Regresión real en Chromium del Ojo same-origin y bloqueo cross-origin | Fusionada (`46fb229b`) |

El fallo de producción del Ojo sigue siendo un asunto de **despliegue**, no de código: mientras Vercel no publique el nuevo `master`, las cabeceras medidas seguirán siendo las antiguas.
