# Máquina de estados DTN, reloj monótono, revocación offline y colas P0–P3

**Fecha:** 03-12-2026
- **Código:** `packages/senda/src/dtn-state.mjs`.
- **Pruebas:**
  - `tests/dtn-state.test.mjs` (12);
  - `tests/audit-aud.test.mjs` (10, AUD-01…AUD-07);
  - `tests/dtn-sim.test.mjs` (2).
- **Simulación:** `scripts/audit-sim.mjs` genera `SIMULATION_RESULTS.json`.

## 1. Transiciones implementadas

```
INGESTED ─┬─ esquema CBOR/CDDL, TTL = 0, hop_count > 32 ─────────────► DROPPED_INVALID
          ├─ kid desconocido, firma, nivel ≠ anillo, CRL no raíz ─────► DROPPED_UNTRUSTED
          ├─ issued_at > T + maxFutureSkewSec (desviación D7) ─────────► DROPPED_UNTRUSTED
          ├─ T_mono > expires_at ───────────────────────────────────────► DROPPED_UNTRUSTED (EXPIRED_AT_INGEST)
          ├─ kid revocado según revocationMode ───────────────────────► DROPPED_UNTRUSTED (KID_REVOKED)
          ├─ mismo (kid, seq) con otro contenido ─────────────────────► DROPPED_UNTRUSTED (EQUIVOCATION)
          ├─ RS_SHARD_BLOCK ──► AUTHENTICATED_SHARD ─┬─ cuota P3 / 64 objetos ─► EVICTED_QUOTA
          │                                          ├─ min(expires_at, llegada + ttl) vencido ─► EXPIRED
          │                                          ├─ ≥ k índices + raíz BLAKE2b-256 correcta ─► RECONSTRUCTED
          │                                          │      └─ el objeto es un SendaBundle firmado: se vuelve a ingerir
          │                                          └─ raíz distinta ─► DROPPED_INVALID (ROOT_MISMATCH)
          └─ CAP / CRL válidos ─► ACTIVE_VALIDATED ─┬─ CRL posterior ─► REVOKED
                                                    ├─ T_mono > expires_at ─► EXPIRED
                                                    ├─ Cancel/Update válido ─► SUPERSEDED_OR_CANCELED
                                                    └─ cuota de su partición ─► EVICTED_QUOTA
```

- **Repetición exacta** (mismo `msg_id` o mismo `(kid, seq)` y mismos bytes): devuelve `DUPLICATE` sin cambiar el estado. Es idempotente.
- **Registro de auditoría:** cada transición deja una entrada con:
  - número de orden;
  - T_mono;
  - BLAKE2b-64 de la clave del registro;
  - estado de origen, estado de destino y motivo.
- **Lo que no se registra:** nada del TransportMeta (ni id efímero ni filtro de Bloom), y ningún identificador del par que entregó el bundle.

## 2. Reloj monótono

- `T_mono = max(T_mono persistido, reloj local, issued_at de autoridad oficial válida)`.
- **D7 (desviación):** un `issued_at` mayor que `max(T_mono, reloj) + maxFutureSkewSec` se rechaza y **no** adelanta el reloj.
  - Con el texto literal, un solo bundle fechado en el futuro (firmado por una clave oficial, o por una robada) adelantaría T_mono y haría caducar todas las alertas del nodo.
  - `maxFutureSkewSec` **no tiene valor por defecto**: no hay fuente que lo fije. Las pruebas usan 300 s y lo declaran.
- **AUD-05:** el nodo se reinicia con el reloj del sistema atrasado y T_mono sigue siendo el persistido. La alerta caducada se rechaza.

## 3. Precedencia CAP y tombstones

- **Clave de un registro:** `sender_uri` + `msg_id`.
- **Cancel o Update que llega antes que su alerta:** se guarda un tombstone hasta el `expires_at` del Cancel. Cuando la alerta llega tarde, nace `SUPERSEDED_OR_CANCELED`.
- **Interpretación declarada:** Cancel y Update solo actúan si el firmante tiene un nivel igual o mejor que el del original. Un relé comunitario no cancela una alerta oficial; está probado.

## 4. Revocación offline (CRL epidémica)

- Solo se acepta una CRL firmada por una clave `ROOT` del anillo y con `crl_seq` mayor que la actual. Una CRL antigua devuelve `CRL_STALE` y no hace nada.
- Al aplicarla se revocan **en la misma ingesta** las alertas activas y los búferes de fragmentos del kid revocado, y la CRL queda en P0 para reenviarse.
- **`revocationMode` es obligatorio** (decisión pendiente del fundador; ver `THREAT_MODEL_OPSEC.md` T3):

| Modo | Regla | AUD-02: alerta falsa antedatada con la clave robada |
|---|---|---|
| `SPEC_ISSUED_AT` (texto literal) | revoca si `issued_at ≥ revoked_from` | **sobrevive** (la prueba lo demuestra) |
| `RECEIVED_AT` | además revoca si se recibió con `T_mono ≥ revoked_from` | revocada; la alerta legítima anterior sigue activa |
| `ALL_FROM_KID` | revoca todo lo de ese kid | revocada, y también la legítima |

## 5. Colas y cuotas

| Partición | Contenido | Cuota (de la especificación) | Expulsión implementada |
|---|---|---|---|
| P0 | CRL vigente y Cancel con severidad Extreme o Severe | 15 % | Una CRL nueva sustituye a la anterior; si no, menor S(b) |
| P1 | CAP Extreme o Severe con urgencia Immediate | 45 % | menor S(b) |
| P2 | resto de CAP verificadas | 25 % | menor S(b) |
| P3 | búfer de ensamblaje RS | 15 % y máx. 64 objetos | menor recibidos/k y, a igualdad, el más antiguo (interpretación del «o» del texto) |

- **S(b):** la fórmula **no llegó** en el texto pegado. Solo se conserva que W_tier vale 10 para la autoridad y 2 para el relé. Por eso `score` es un parámetro obligatorio.
  - Las pruebas usan `S(b) = W_tier`, declarado como escenario de prueba en `tests/_senda-fixtures.mjs`.
- **Cola de reenvío:** P0, luego P1, luego P2; dentro de cada partición, S(b) descendente. Cada salto aplica:
  - `hop_count + 1`;
  - el TTL se rebaja con el tiempo retenido;
  - el id efímero del nodo sustituye al anterior;
  - el filtro de Bloom se actualiza.
  - Si el salto pasa de 32 o el TTL llega a 0, el bundle no sale.
- **Protección de P1 frente a inundaciones (AUD-04):** 10 000 objetos huérfanos (k − 1 fragmentos), la mitad con una clave de relé válida y la otra mitad con una clave desconocida.
  - Nunca hubo más de 64 búferes.
  - P3 no pasó de su cuota.
  - La alerta Extreme siguió en `ACTIVE_VALIDATED`.
  - El crecimiento de heap observado varió entre 3,0 y 35,3 MB en tres ejecuciones. Depende de cuándo actúa el recolector e incluye el registro de auditoría (una o dos entradas por cada objeto huérfano con clave válida). **No es una medida fiable del pico de memoria:** lo acotado y probado es el número de búferes y los bytes de P3.

## 6. Persistencia y purga

- **Contrato del almacén:** `commit(estado, nuevasEntradasDeRegistro)` es atómico, o se escribe todo o nada.
  - El nodo trabaja sobre una copia y solo la adopta después de un commit correcto.
  - Probado: con un fallo de escritura simulado, el estado anterior sigue vigente y un reinicio lo recupera junto con el registro.
- **Adaptadores:**
  - Hoy solo existe el de memoria.
  - **Pendiente:** SQLite (`journal_mode=WAL`, `synchronous=FULL`) en Node, e IndexedDB con una transacción por commit en el navegador. SQLite no existe en una PWA sin wasm.
- **`wipe()`:** sobrescribe con ceros los búferes de bytes que el motor permite tocar y confirma un estado vacío. Conserva T_mono para que no se pueda retroceder el reloj tras una purga.
  - **Límite:** en JavaScript la puesta a cero es parcial, porque el recolector de basura puede haber copiado memoria.

## 7. Filtro de Bloom de ruta (128 bits)

- k es obligatorio: la especificación no lo fija.
- Con 32 inserciones y k = 3:
  - FP teórico: (1 − e^(−3·32/128))^3 = 0,147;
  - FP medido: 0,130 en 20 000 consultas;
  - con 10 inserciones, el teórico baja a 0,009.
- **Consecuencia:** en rutas largas el filtro suprime reenvíos legítimos en más del 10 % de los casos. Es un límite matemático de 128 bits, no un fallo del código.

— Asistente de Orquestación Senior (sesión de Claude Code), 03-12-2026
