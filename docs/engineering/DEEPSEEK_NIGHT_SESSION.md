# DEEPSEEK · sesión nocturna SENDA/civic-relay — ledger reanudable

**Fecha:** 2026-12-02 (UTC). **Modo:** ejecución local, sin push, sin commit, sin releases.
**Base:** rama `feat/ux-guided-app`, HEAD `262322808ff9692de73955e4a48a3236be89290c` (2026-11-30 20:52 +0100).
**Árbol inicial:** 38 `M` + 18 `??` de sesiones anteriores (OpenCode/DeepSeek). No se hizo reset/clean/rebase.
**Regla:** todo resultado de este ledger es unitario/local. No hay medición de campo ni hardware nuevo.

## 0. Alcance realmente ejecutado

No se intentó revisar todo el monorepo. Se atacó la línea prioritaria **entrega/custodia + admisión epistémica de rutas + contrato de portadores**, con módulos nuevos y un archivo caliente no listado en la colisión (`delivery-state.mjs`). Los archivos marcados como calientes por `SENDA_OPPORTUNISTIC_NETWORK_MASTERPLAN.md` §1.4 no se tocaron.

## 1. Defecto reproducido y corregido (Bloque 1/2)

**Defecto:** `transitionDelivery` permitía `CUSTODY → NO_PATH` con `PATH_LOST` y `CUSTODY → QUEUED_PATH` con `PATH_FOUND`. La prueba de custodia firmada se perdía y la UI volvía a "sin camino" o "en cola", como si nadie hubiera aceptado el mensaje.

**Reproducción (antes del cambio):**
```bash
node -e "import('./packages/senda/src/delivery-state.mjs').then(({createDeliveryRecord,transitionDelivery})=>{const T=1700000000000;let r=createDeliveryRecord({messageId:'m1',now:T});r=transitionDelivery(r,'PATH_FOUND',{now:T+1,pathFeasible:true}).record;r=transitionDelivery(r,'CUSTODY_RECEIPT',{now:T+2,custodyVerified:true}).record;const o=transitionDelivery(r,'PATH_LOST',{now:T+3});console.log(o.ok,o.record.state);})"
# salida observada: true NO_PATH
```

**Cambio:** `packages/senda/src/delivery-state.mjs` — conjunto `DURABLE`; `PATH_FOUND`/`PATH_LOST` desde `CUSTODY` devuelven `{ok:false, reason:'CUSTODY_IS_DURABLE'}` sin tocar el registro.

**Regresión:** `packages/senda/tests/delivery-state-invariants.test.mjs` (10 pruebas, incluida la regresión explícita y la entrega directa). La suite previa `delivery-state.test.mjs` sigue 10/10.

## 2. B04 · Ciclo de vida extendido (aditivo)

En `delivery-state.mjs`, sin cambiar los 7 estados ni sus etiquetas/ticks:

`HOP_ACCEPTED → HOP_STORED → GATEWAY_RECEIVED → NETWORK_SUBMITTED → DESTINATION_RECEIVED`.

Invariantes implementadas y probadas:
- custodia/peer/storage/firma de pasarela/ACK de red exigidos por separado;
- `DELIVERY_ACK` solo con `ackVerified` **y** alcance remoto (`remoteAckVerified` o `ackScope:'DESTINATION'`); un ACK `LOCAL`/`NETWORK` devuelve `ACK_NOT_REMOTE`;
- `NETWORK_SUBMITTED` no da dos ticks azules ni `canConfirmDelivery`;
- custodia tardía no rebaja un estado superior;
- reloj que retrocede → `CLOCK_ROLLBACK`; `eventId` repetido → idempotente;
- `CALL_112` → `CALL_112_NOT_A_SENDA_DELIVERY` (no cambia estado);
- `checkExtendedInvariants` detecta historial discontinuo, regresión temporal, estado sin prueba de custodia/pasarela/red y ACK no remoto.

## 3. B05 · Clases epistémicas de ruta

Nuevo `packages/senda/src/route-class.mjs`.

- Clases: `VERIFIED_LIVE` > `OBSERVED_RECENT` > `OBSERVED_STALE` > `SIMULATED_MODEL` > `UNVERIFIED` > `UNKNOWN`.
- Política declarada: sonda viva ≤ 2 min; observación ≤ 15 min; caducada ≤ 24 h; reloj futuro > 60 s → `UNVERIFIED`.
- `SIMULATION`/`basis:'SIMULATED_DIGITAL_TWIN'` **nunca** es anunciable, aunque venga con flags.
- `classifyPath` toma el **peor salto**; `aggregateRouteClass` no promociona por suma de rutas débiles.
- `canAdvertise`/`filterAdvertisableRoutes`/`explainRouteClass` para que la UI no diga "conectado" sin prueba.

## 4. B06 · Contrato CLA

Nuevo `packages/senda/src/cla.mjs`.

- `createTransportAdapter` valida `maxPayloadBytes`, `mtuBytes`, `rateBps`, `latencyMs`, `energy`, `supported`, `availability`, `epistemicClass`.
- Separación de estados: `SUPPORTED` … `REMOTE_CONFIRMED`; `deriveBearerState` no promociona si faltan prerrequisitos y marca `consistent:false`.
- `probe`/`send` ausentes → `NO_PROBE_IMPLEMENTED` / `NOT_IMPLEMENTED`; una sonda que lanza → `PROBE_THREW` (no éxito).
- `send()` no puede devolver `remoteConfirmed:true` ni `delivered:true` → `ADAPTER_MAY_NOT_CLAIM_REMOTE_DELIVERY`; `acceptedByDriver` es solo un salto.
- `selectAdapters` exige disponibilidad **ahora**, tamaño, cifrado permitido y, si la política lo pide, clase epistémica verificable.
- `createReferenceAdapters`: `acoustic`, `qr`, `file`, `relay-ip`, `nostr`, `ble-bridge` con capacidades declaradas y **sin sonda real → no disponibles**. No sustituyen hardware ausente.

## 5. Algoritmo diferencial de esta sesión

Nuevo `packages/senda/src/epistemic-routing.mjs` (**Epistemic-Gated CGR**), comparado con dos baselines sobre los mismos contactos:

| Estrategia | Qué mira | Resultado esperado |
|---|---|---|
| `earliest` (CGR puro) | solo tiempo | puede elegir una ruta 100 % simulada |
| `confidence` | `confidence` declarada | una simulación con `confidence=1` pasa |
| `epistemic-gate` | evidencia por salto + frescura | solo rutas con todos los saltos anunciables |

Clasificación del diferencial: `MODEL_AND_EVIDENCE_AGREE`, `EVIDENCE_REJECTS_FASTER_MODEL_ROUTE`, `MODEL_ROUTE_NOT_ADVERTISABLE`, `NO_MODEL_ROUTE`.

**Complejidad:** O(C log C + E) por llamada a `gateContactsByEvidence` + el Dijkstra temporal existente de `router.mjs`; memoria O(C). No es un protocolo nuevo: es una política de admisión sobre CGR/DTN ya existente. **No hay reclamación de novedad científica.**

Límite: las ventanas de frescura son política, no calibración. Con evidencia real de campo habría que estimar tasas de falsos "vivo" y ajustar umbrales.

## 6. Comandos y resultados ejecutados (reales)

```bash
# Defecto antes del cambio: true NO_PATH (arriba).
node --test packages/senda/tests/delivery-state.test.mjs \
  packages/senda/tests/delivery-state-invariants.test.mjs \
  packages/senda/tests/route-class.test.mjs \
  packages/senda/tests/cla.test.mjs \
  packages/senda/tests/epistemic-routing.test.mjs \
  packages/senda/tests/multipath-contract-adversarial.test.mjs
# => 46 tests, 46 pass, 0 fail (3.8 s)

node --test packages/senda/tests/delivery-state.test.mjs \
  packages/senda/tests/delivery-state-invariants.test.mjs \
  packages/senda/tests/route-class.test.mjs \
  packages/senda/tests/cla.test.mjs \
  packages/senda/tests/epistemic-routing.test.mjs \
  packages/senda/tests/failure-domain-cuts.test.mjs \
  packages/senda/tests/shared-risk-topology.test.mjs \
  packages/senda/tests/custody-receipt.test.mjs \
  packages/senda/tests/temporal-flow.test.mjs
# => 84 tests, 84 pass, 0 fail (6.6 s)

node --test packages/senda/tests/opportunistic-routing.test.mjs \
  packages/senda/tests/eaor-routing.test.mjs \
  packages/senda/tests/routing-benchmark-v2.test.mjs
# => 29 tests, 29 pass (80.6 s; el benchmark tarda ~65 s)

node --test packages/senda/tests/dtn.test.mjs \
  packages/senda/tests/dtn-hardening.test.mjs \
  packages/senda/tests/echo-gateway.test.mjs
# => 23 tests, 23 pass (13.1 s)

node --test packages/senda-relay/tests/relay.test.mjs
# => 4 tests, 4 pass (2.9 s)

node scripts/claims-lint.mjs
# => PASS: 0 sobreafirmaciones no calificadas

node --check packages/senda/src/route-class.mjs
node --check packages/senda/src/cla.mjs
node --check packages/senda/src/epistemic-routing.mjs
node --check packages/senda/src/delivery-state.mjs
# => sin salida (sintaxis OK)
```

**No ejecutado (y por qué):**
- Suite completa `packages/senda/tests/*.test.mjs`: no se ejecutó; `delivery-assurance` tarda cientos de segundos y requeriría un presupuesto mayor. No se lista como pasada.
- `pnpm verify`, type-check global, Android/Gradle y pruebas en dispositivos: no ejecutados.
- `scripts/prove.mjs`: no ejecutado (no hay publicación en esta sesión).

## 7. Hallazgos de auditoría revalidados (muestra, no exhaustiva)

| Hallazgo | Estado en esta sesión | Evidencia |
|---|---|---|
| ACK local confundible con remoto | **Confirmado y mitigado en el estado extendido** | `ACK_NOT_REMOTE` en `delivery-state.mjs` + pruebas |
| Custodia rebajada al perder ruta | **Confirmado y corregido** | reproducción + `CUSTODY_IS_DURABLE` |
| Rutas simuladas presentadas como conectividad | **Confirmado a nivel de planificador; mitigado** | `route-class.mjs`, `epistemic-routing.mjs`, pruebas |
| Adaptador que declara entrega remota | **Confirmado a nivel de contrato; cerrado** | `cla.mjs` `ADAPTER_MAY_NOT_CLAIM_REMOTE_DELIVERY` |
| Relé sin CORS/auth y cuerpos sin límite | **Parcialmente corregido por trabajo previo no propio** (no modificado) | `server.mjs`: CORS denegado por defecto, `PEER_TOKENS`, `MAX_BODY`, `MAX_SSE_CLIENTS`, cuota por emisor |
| SSE sin backpressure explícito | **Confirmado por lectura; NO modificado** (`server.mjs` es archivo caliente de otra sesión) | `broadcastActivity` escribe sin mirar `res.writableLength`; el límite de clientes existe, el de buffer no |
| ACK multipath que no corresponde a rutas disponibles | **No revalidado en esta sesión** | requiere seguir el flujo de `bundle`/`echo-gateway` con trazas; fuera del alcance ejecutado |
| Colisiones de sincronización no confluentes | **No revalidado en esta sesión** | requiere pruebas de convergencia multi-nodo; no ejecutadas |
| Fuentes sin linaje contadas como corroboración | **No revalidado en esta sesión** | fuera del alcance de entrega/CLA |
| `0,0` como fallback de ubicación | **No reproducido** en el código inspeccionado | `roadsafe-dataset-analysis.mjs` usa acumulador y devuelve `centroid:null` sin coords |
| Rutas que asumen independencia | **No resuelto por esta sesión**; ya existen H13/H15 y `failure-domain-cuts` | tests previos 84/84 incluyen ambos |

## 8. Archivos de esta sesión

- `packages/senda/src/delivery-state.mjs` (M, aditivo + fix).
- `packages/senda/src/route-class.mjs` (nuevo).
- `packages/senda/src/cla.mjs` (nuevo).
- `packages/senda/src/epistemic-routing.mjs` (nuevo).
- `packages/senda/tests/delivery-state-invariants.test.mjs` (nuevo).
- `packages/senda/tests/route-class.test.mjs` (nuevo).
- `packages/senda/tests/cla.test.mjs` (nuevo).
- `packages/senda/tests/epistemic-routing.test.mjs` (nuevo).
- `packages/senda/tests/multipath-contract-adversarial.test.mjs` (nuevo, fuzz determinista).
- `docs/engineering/DEEPSEEK_NIGHT_SESSION.md` (este ledger).

No se modificó `index.mjs` (caliente). Los módulos nuevos se importan directamente en tests; exportarlos es una decisión de integración posterior.

## 9. Lo que sigue sin demostrarse

- **No hay ninguna medición de radio, BLE, Wi-Fi Direct, acústica, LoRa ni satélite** en esta sesión.
- La puerta epistémica no ha visto evidencia de campo: sus umbrales (2/15/24 min, 60 s de skew) son política declarada.
- No hay prueba de dos procesos aislados sin Internet ni de hardware Android.
- B03 (SVBE + RFC-0001) no se implementó.
- La reconciliación B00 con `master` remoto no se hizo: rama divergente, sin autorización de commit/push.
- El benchmark EAOR v2 ya existía; esta sesión lo ejecutó (29/29) pero no añadió nuevas trazas de campo.

## 10. Siguiente unidad concreta

1. Integrar (con revisión) `route-class` en `bearers.mjs`/planificador para que un plan con clase `SIMULATED_MODEL` devuelva `feasible:false` con motivo, sin tocar `index.mjs`.
2. Ejecutar la suite completa en un entorno con presupuesto (o separar `delivery-assurance` como slow) y type-check global.
3. B03 SVBE: sobre canónico + validador con vectores límite, sin tocar `envelope.mjs`.
4. Reconciliar B00 con `master` remoto cuando el fundador autorice; el árbol actual no debe publicarse tal cual.
5. Campo: dos Android reales para BLE GATT y sonda de enlace; sin eso, cualquier clase `VERIFIED_LIVE` sigue siendo una prueba de laboratorio, no de campo.

---

## 11. Segunda pasada (2026-12-02, tras petición de cerrar objetivos y publicar)

Se completaron los objetivos que faltaban y se ejecutó la batería completa. El entorno trae Node 20.19.2; `apps/senda-live` exige `node:sqlite` (engines `>=22.13`). Se descargó un Node 22.23.5 portátil a `/tmp` (sin tocar el sistema) para ejecutar la verificación con la misma versión que la CI.

### 11.1 B03 · SVBE implementado

- `packages/senda/src/svbe.mjs`: cabecera fija de 54 B + carga + CRC-32, codificación determinista, `validateSvbe`, `encodeSvbe`, `decodeSvbe` (nunca lanza con bytes arbitrarios) y `validateSvbeOrEnvelopeV2` (acepta el sobre v2 real sin reescribirlo).
- `docs/rfc/RFC-0001-svbe.md`: tabla de bytes, códigos de error y límites (CRC no autentica; el v2 sigue siendo la fuente de autenticidad).
- `packages/senda/tests/svbe.test.mjs`: 5/5, incluido fuzz de bytes y compatibilidad con un sobre v2 real generado con WebCrypto.

### 11.2 Integración en planificación

- `packages/senda/src/bearers.mjs`: nuevo `planMultiBearerVerified`, que exige evidencia anunciable por portador y devuelve `NO_VERIFIED_BEARER` si no queda ninguno. `requireVerified:false` conserva el baseline pero lo etiqueta explícitamente como no verificado.
- `packages/senda/tests/bearers-epistemic.test.mjs`: 4/4.
- `packages/senda/src/index.mjs`: exporta `route-class`, `cla`, `epistemic-routing` y `svbe`; la prueba de choques del índice sigue 2/2.

### 11.3 SSE con backpressure explícito

- `packages/senda-relay/server.mjs`: nueva opción `maxSseBufferBytes` (`MAX_SSE_BUFFER_BYTES`, 1 MiB por defecto) y helper exportado `sseBacklogged`. Un cliente SSE por encima del buffer se corta antes de seguir escribiendo; el heartbeat también lo comprueba. `/health` publica el límite.
- `packages/senda-relay/tests/relay.test.mjs`: prueba adicional; relé 17/17.

### 11.4 Paridad web y snapshots

- `node packages/senda/scripts/sync-web.mjs`: 246 módulos civiles + 5 de defensa sincronizados.
- `investor-next/public/senda-sw.js`: v69 y precarga de `route-class`, `cla`, `epistemic-routing` y `svbe`.
- `investor-next/tests/{112,europa,redundancia}-page.test.mjs`: la comprobación de versión del SW ya no está clavada a v68; acepta `senda-campo-v\d+`.
- `apps/command-center/scripts/sync-evidence.mjs`: snapshot de evidencia regenerado; command-center 52/52.
- `investor-next`: 185/185.

### 11.5 Batería completa ejecutada (Node 22.23.5 portátil)

```bash
node --test packages/senda/tests/*.test.mjs packages/senda/tests/defense/*.test.mjs packages/senda/tests/contracts/*.test.mjs
# 1395 tests · 1394 pass · 0 fail · 1 skip · 153 s

# paquetes y apps restantes, cada uno con node --test tests/*.test.mjs
packages/core            26/26
packages/senda-pci       13/13
packages/senda-relay     17/17
apps/command-center      52/52
apps/senda-live         130/130   (requiere Node >= 22.13)
investor-next           185/185
```

`node scripts/prove.mjs` → 21/21 afirmaciones, exit 0, informe `evidence/proof/proof-2026-12-02.json`.
`node scripts/claims-lint.mjs` → PASS.

**Nota de equidad:** el entorno base (Node 20.19.2) no puede ejecutar `apps/senda-live` por `node:sqlite`. No se modificó el código para simular esa compatibilidad; se ejecutó con Node 22, que es la versión de la CI (`.github/workflows/*` usan 22/24).

### 11.6 Publicación

- Se hará commit y push de la rama `feat/ux-guided-app`. `origin/master` está 1231 commits por delante y el merge directo tiene 11 conflictos (docs y web) que requieren revisión humana; no se fuerza ni se reescribe master.
