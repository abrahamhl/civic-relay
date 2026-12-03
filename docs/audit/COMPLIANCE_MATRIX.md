# Matriz de cumplimiento: Especificación Maestra SENDA / Civic Relay

**Fecha:** 03-12-2026 · **Rama:** `ccr-2c38b984-yaiu0m` · **Semilla:** 20261203
- **Origen de la especificación:** texto pegado por el fundador, redactado por otra IA. Se audita antes de implementarlo.
- **Regla:** nada figura como cumplido sin una prueba que lo ejecute y pase. Toda cifra de simulación es **SIMULACIÓN** (CLAUDE.md §1).

## 1. Mapa de brechas (paso 1): repo antes de este ciclo frente a la especificación

| Dominio pedido | Qué había en el repo | Brecha | Hecho en este ciclo |
|---|---|---|---|
| crypto/ (Ed25519, COSE_Sign1, CBOR determinista) | Firmas ECDSA P-256 propias (`offline-alert.mjs`, OAL1), DKIM Ed25519 en `foreign-path.mjs`; sin CBOR, COSE ni BLAKE2b | Total | `blake2b.mjs`, `cbor-det.mjs`, `cose-sign1.mjs`, `senda-bundle.mjs` |
| fec/ (RS k, m + BLAKE2b) | `erasure.mjs` (RS GF(256)), `shard-commit.mjs` (Merkle firmado), `lt-fountain.mjs`, `rlnc.mjs` | Faltaba la raíz BLAKE2b y el formato `RsShardPayload` | `RsShardPayload` + reconstrucción con raíz en `dtn-state.mjs` |
| cap/ (parser seguro, precedencia) | `alert-watch.mjs` (adaptadores CAP con expresiones regulares, sin control de DTD) | Parser seguro y forma canónica | `cap-xml.mjs` |
| dtn/ (máquina de estados, T_mono, P0–P3, Bloom) | `bundle.mjs` (antientropía, spray-and-wait, cuotas), `offline-alert.mjs` (retractación, tombstones, prioridad) | La máquina de estados de la especificación, T_mono, CRL epidémica y P0–P3 | `dtn-state.mjs` |
| storage/ (WAL atómico, purga) | IndexedDB y `wipe` en `bundle.mjs` | Contrato atómico | Contrato y adaptador de memoria probados. **SQLite/IndexedDB transaccional: pendiente** |
| osint_sandbox/ | `osint-feeds.mjs` (lectura de fuentes) | Aislamiento | `osint-sandbox.mjs` (a nivel de API; **Worker pendiente**) |
| audit_log/ (sin datos personales) | — | Total | Dentro de `dtn-state.mjs` |
| tests/adversarial + simulation | Muchas pruebas de otros módulos | AUD-01…07 y simulador | `audit-aud.test.mjs`, `dtn-sim.test.mjs`, `scripts/audit-sim.mjs` |

**Estructura de carpetas:** el texto pide `src/crypto/`, `src/fec/`, etc.
- Si se movieran los 293 módulos actuales, se romperían 1 667 pruebas y `sync-web.mjs`, que solo copia `src/*.mjs` de primer nivel.
- Por eso se mantienen archivos planos, y esta matriz hace de mapa de dominios.
- Los documentos van en `docs/audit/` y no en `/audit`, siguiendo la convención del repo.
- Las dos cosas son **pendientes de confirmación**.

## 2. Pruebas AUD (resultados de la ejecución del 03-12-2026)

| ID | Invariante | Prueba | Resultado |
|---|---|---|---|
| AUD-01 | Ningún bundle con 1 bit alterado llega a ACTIVE_VALIDATED; XML sin XXE | `audit-aud.test.mjs` (4 pruebas) | **PASA.** 0 de 1 536 alteraciones aceptadas (todas las posiciones fuera del TransportMeta, que no está firmado por diseño); XXE y «billion laughs» rechazados; 5 000 mutaciones XML sin excepción |
| AUD-02 | Una CRL con `crl_seq` mayor revoca en menos de 1 ciclo | partición de 48 h, clave robada, reconexión | **PASA con `RECEIVED_AT` y `ALL_FROM_KID`** (revocación en la misma ingesta). **Con el texto literal la alerta falsa antedatada sobrevive** (la prueba lo fija como fallo conocido) |
| AUD-03 | Recuperación exacta con m pérdidas en ráfaga; rechazo si falla la raíz | k = 8, m = 4, las 9 ráfagas posibles de 4 | **PASA.** Bytes idénticos en las 9; con 5 pérdidas no reconstruye; fragmento firmado con datos falsos da `ROOT_MISMATCH` |
| AUD-04 | 10 000 incompletos no saturan ni expulsan P1 | 10 000 objetos con k − 1 fragmentos, mitad con clave válida | **PASA.** Máx. 64 búferes, P3 ≤ cuota, alerta Extreme activa |
| AUD-05 | Retroceder el reloj no reinyecta caducadas | reinicio con reloj atrasado | **PASA** |
| AUD-06 | La caja OSINT no afecta a colas ni alertas | 6 fallos: sin red, basura, 2 MB, excepción, salida no lista, objetos con funciones y bytes | **PASA** (aislamiento a nivel de API; no de proceso) |
| AUD-07 | Sin identificadores persistentes tras 10 saltos | inspección binaria | **PASA.** Ninguna clave ni kid de relé en los bytes; 10 ids efímeros distintos |

**Totales de la batería:**
- Pruebas: `node --test packages/senda/tests/*.test.mjs` → **1 667 de 1 667** (antes del ciclo, 1 625). Las 42 nuevas:
  - `crypto-base` 9;
  - `senda-bundle` 9;
  - `dtn-state` 12;
  - `audit-aud` 10;
  - `dtn-sim` 2.
- Comprobaciones: claims-lint PASS; prove.mjs 21 de 21; `tsc` sin errores nuevos (los 7 que hay ya existían).
- `investor-next`: 198 de 199. La que falla (`test-locales.mjs`) exige la salida compilada `out/index.html`, que en este contenedor no existe, y falla igual sin los cambios de este ciclo.

## 3. Simulación (`docs/audit/SIMULATION_RESULTS.json`, regenerable con `node packages/senda/scripts/audit-sim.mjs`)

Esto es **SIMULACIÓN**. Los parámetros de escenario no tienen fuente de campo:
- 30 nodos;
- contactos aleatorios por pares con probabilidad 0,5 por ronda;
- 600 s por ronda;
- ráfagas Gilbert-Elliott con pGB = 0,0625 y pBG = 0,25 (pérdida media del 20 % y ráfaga media de 4).

**A. Enlace con RS k = 8, m = 4:** probabilidad de reconstruir.
- Monte Carlo: 200 000 ensayos.
- Nodos reales: 300 ensayos, con firma y máquina de estados.

| Canal | Monte Carlo | Binomial exacta | Nodos reales |
|---|---|---|---|
| Uniforme 10 % | 0,9955 | 0,9957 | 1,000 |
| Uniforme 20 % | 0,9287 | 0,9274 | 0,913 |
| Uniforme 33 % | 0,6400 | 0,6410 | 0,603 |
| Ráfagas GE (media 20 %) | 0,7880 | 0,9274 (uniforme con la misma media) | 0,787 |

- El simulador reproduce la binomial exacta, y los nodos reales coinciden dentro del error de muestreo.
- **Hallazgo:** con ráfagas de longitud media 4 (= m), la reconstrucción cae de 0,93 a 0,79 a igual pérdida media. Repartir los fragmentos en el tiempo o entre canales lo corrige; está pendiente.

**B. Red epidémica:** ronda en la que la alerta llega a todos los nodos. 20 semillas por escenario.

| Escenario | Mediana | p90 | Máx. | 50 % de nodos (mediana) |
|---|---|---|---|---|
| Uniforme 10 % | 15 | 20 | 21 | 8 |
| Uniforme 20 % | 18 | 26 | 27 | 9 |
| Uniforme 33 % | 22 | 30 | 31 | 10 |
| Ráfagas GE (media 20 %) | 20 | 27 | 27 | 10 |
| Partición de las rondas 0–30, clave robada en la ronda 5, CRL en la ronda 10 (p = 20 %) | 39 | 45 | 49 | 30 |

En el escenario de partición:
- La CRL llegó a todos los nodos en la ronda 42 (mediana; máximo 51).
- Desde ese momento no queda ninguna alerta falsa activa.
- Como máximo, 21 de 30 nodos llegaron a tener la falsa activa antes de recibir la CRL.
- **Lectura:** la revocación offline es tan rápida como la epidemia de la CRL, y no más. Durante una partición, la clave robada es válida en la mitad aislada.

## 4. Decisiones pendientes del fundador (el código exige elegir; no hay valor por defecto)

1. **Etiquetas de cabecera:** `SPEC_LITERAL` (10–13, en conflicto con IANA) o `PRIVATE_USE`. Recomendación: `PRIVATE_USE`.
2. **Revocación:** `SPEC_ISSUED_AT` (vulnerable, demostrado), `RECEIVED_AT` o `ALL_FROM_KID`. Recomendación: `RECEIVED_AT`.
3. **Fórmula S(b):** no llegó en el texto pegado. Hace falta el original.
4. **`maxFutureSkewSec`:** margen de reloj aceptado. Necesita una fuente o una decisión operativa.
5. **Firma por fragmento** (texto actual, 12 × 224 B para un objeto de 225 B) **o manifiesto Merkle** (`shard-commit.mjs`).
6. **Balizas efímeras:** esquema y forma de firma (la firma con una clave estable rompe la rotación de id).
7. **Estructura de carpetas** (`src/crypto/`…) y ubicación de `/audit`.
8. **Ed25519 en todo o convivencia** con el ECDSA P-256 de OAL1 y de los sobres existentes.
9. **Zstd:** nivel fijo, y qué hacer en el navegador, donde no hay Zstd nativo verificado.

— Asistente de Orquestación Senior (sesión de Claude Code), 03-12-2026
