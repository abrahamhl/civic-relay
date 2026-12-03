# Modelo de amenazas y OPSEC del protocolo SendaBundle

**Fecha:** 03-12-2026 · **Alcance:** lo que implementan `senda-bundle.mjs`, `dtn-state.mjs`, `cap-xml.mjs` y `osint-sandbox.mjs`.
- «Probado» significa que una prueba del repo lo ejecuta y pasa.
- «Residual» significa que no está cubierto, y se dice por qué.

## 1. Adversarios considerados

- **A1. Relevo hostil sin claves.** Altera, reordena, repite, inunda o retiene bundles.
- **A2. Relé comunitario legítimo que se porta mal** (insider de nivel 2).
- **A3. Clave operativa de autoridad robada** (nivel 1), antes de que llegue la CRL.
- **A4. Observador pasivo de la red de radio o malla** que quiere seguir nodos.
- **A5. Fuente OSINT corrupta o caída.**

## 2. Amenazas, controles y estado

| # | Amenaza | Control | Estado |
|---|---|---|---|
| T1 | A1 altera cualquier bit del sobre o del payload | Ed25519 sobre CBOR determinista; el decodificador estricto rechaza las codificaciones no canónicas antes de la firma | **Probado (AUD-01):** 0 de 1 536 alteraciones de un bit llegan a ACTIVE_VALIDATED (barrido exhaustivo fuera del TransportMeta) |
| T2 | A1 cambia `bundle_type` para que el payload se interprete con otro esquema | `external_aad = [version, bundle_type]` (desviación D3) | **Probado** |
| T3 | A3 firma alertas **antedatadas** para esquivar `revoked_from` | `revocationMode` `RECEIVED_AT` o `ALL_FROM_KID` | **Probado (AUD-02):** con el texto literal (`SPEC_ISSUED_AT`) la alerta falsa sobrevive a la CRL; con los otros dos modos se revoca. **Decisión pendiente** |
| T4 | A3 fecha un bundle en el futuro para adelantar T_mono y caducar todo | Límite `maxFutureSkewSec` (D7) | **Probado** |
| T5 | A1 o A2 inyectan fragmentos huérfanos para llenar memoria y expulsar alertas | P3 aislada: ≤ 64 objetos y cuota de bytes; la tabla anti-repetición no crece con fragmentos | **Probado (AUD-04):** 10 000 objetos huérfanos |
| T6 | A2 o A3 firman un fragmento con datos falsos y la raíz del objeto bueno | Raíz BLAKE2b-256 del objeto reconstruido; todos los fragmentos de un objeto deben venir del mismo kid | **Probado (AUD-03):** `ROOT_MISMATCH`, ninguna alerta activa |
| T7 | A2 se declara autoridad (`trust_tier = 1`) | El nivel sale del anillo local, no de la cabecera (D4) | **Probado** |
| T8 | A2 cancela una alerta oficial | Cancel y Update exigen un nivel igual o mejor que el original | **Probado** |
| T9 | Repetición del mismo bundle | Idempotencia por `msg_id` y por `(kid, seq)` | **Probado** |
| T10 | A3 equivoca (dos contenidos con el mismo `seq`) | `EQUIVOCATION`, queda en el registro | **Probado** |
| T11 | A1 retrocede el reloj del sistema para reinyectar alertas caducadas | T_mono persistido | **Probado (AUD-05)** |
| T12 | Documento CAP con XXE, «billion laughs» o entidades | Lector propio sin DTD ni entidades | **Probado (AUD-01):** XXE y expansión rechazadas; 5 000 mutaciones aleatorias sin excepción |
| T13 | A5 entrega datos corruptos o la red cae | La caja nunca lanza, devuelve datos congelados sin bytes y la API del nodo solo acepta bytes firmados | **Probado (AUD-06).** **Residual:** mismo hilo, así que un analizador con bucle infinito bloquearía. Falta un Worker |
| T14 | A4 sigue a un relevo por identificadores de red | El id efímero se sustituye en cada salto; el kid del relé no viaja porque solo firma la autoridad | **Probado (AUD-07):** tras 10 saltos no aparece ni la clave ni el kid de ningún relé, y hay 10 ids distintos |
| T15 | A1 pone `hop_count` a 0 o sube el `ttl` | **No se puede evitar:** TransportMeta no está firmado (lo dice el propio texto de la especificación) | **Residual.** La cota que no se falsifica es `expires_at`, que va firmado |
| T16 | Bloom de 128 bits saturado | — | **Residual matemático:** FP teórico de 0,147 con 32 saltos y k = 3 (medido: 0,130) |
| T17 | Balizas `NODE_BEACON_EPHEMERAL` firmadas con una clave estable | — | **Residual de diseño:** una firma con un kid fijo identifica al nodo y contradice el «ID rotativo». La especificación no da esquema; no se implementa hasta decidirlo (propuesta: firma con una clave de época o sin firma) |
| T18 | Bomba de descompresión en `cap_xml_zstd` | — | **Residual:** el nodo nunca descomprime; quien muestre el XML debe limitar el tamaño de salida |
| T19 | Puesta a cero de secretos en JS | `wipe()` sobrescribe los búferes accesibles | **Residual:** el recolector de basura puede conservar copias |
| T20 | Colisión de kid (64 bits) | El kid solo sirve para buscar la clave; la firma se verifica con la clave real | Una colisión fabricada cuesta del orden de 2^64 y solo produce `BAD_SIGNATURE` o un kid ambiguo en el anillo; el anillo debe rechazar altas duplicadas (**pendiente**) |

## 3. Minimización de datos (sin datos personales)

- El registro de auditoría solo guarda:
  - el hash del identificador del registro;
  - T_mono;
  - el estado de origen, el de destino y el motivo.
- No guarda ids efímeros, filtros de Bloom ni ningún dato del par que entregó el bundle.
- La caja OSINT marca todo como `OSINT_NO_VERIFICADO`, y nada de lo que produce puede convertirse en alerta sin una clave de firma.

## 4. Separación

- Ninguno de estos módulos importa la bóveda de defensa.
- `sync-web.mjs` los copia a la app civil (293 módulos civiles; bóveda excluida: 5).

— Asistente de Orquestación Senior (sesión de Claude Code), 03-12-2026
