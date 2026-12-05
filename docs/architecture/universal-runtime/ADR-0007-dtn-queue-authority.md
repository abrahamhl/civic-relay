# ADR-0007 · Autoridad única de custodia DTN y cola de propagación

**Estado:** aceptada (UF-03.1). **Fecha:** 2026-12-05.

## Contexto

`dtn-durable-store.mjs` y `propagation-durable-queue.mjs` podían almacenar el mismo objeto y
recibos distintos. Eso duplica autoridad: ¿quién posee el payload? ¿quién posee los fragmentos?
¿qué recibo es la prueba final?

## Decisión

| Responsabilidad | Autoridad |
|---|---|
| Payload original y fragmentos | `dtn-durable-store.mjs` |
| Recibo criptográfico final de entrega | `dtn-durable-store.mjs` (`markDeliveredWithReceipt`) |
| Prioridad, checkpoints, historial de segmentos, recibos de transporte | `propagation-durable-queue.mjs` |
| Estado derivado (representación transformada) | cola, como estado de ejecución (no segunda custodia) |

`propagation-dtn-bridge.mjs`:

1. `stagePropagationObject()` deposita el objeto en DTN y devuelve `objectRef`.
2. `bridge.enqueue()` guarda en la cola **solo la referencia** (`storePayload:false`).
3. `bridge.hydrate()` lee el objeto desde DTN para planificar.
4. `bridge.recordFinalDelivery()` exige un recibo criptográfico verificado por DTN; después la cola
   registra una referencia (`authority: 'DTN_VERIFIED_RECEIPT'`) y marca DELIVERED.
5. `bridge.recoverOrphans()` reencola custodia DTN que quedó sin entrada de cola tras una caída.

## Consecuencias

- Una caída entre DTN y cola no pierde el objeto: se recupera desde `getPendingBundles`.
- Una caída antes de la transición final no marca DELIVERED en la cola.
- La cola no puede declarar entrega criptográfica por sí sola.
- DTN y cola siguen siendo locales; **no hay replicación distribuida**.
- El backend SQLite real se prueba en `p0-hop-dtn-sandbox-assist.test.mjs` (Node ≥ 22.5). El puente
  se prueba con un doble de test que respeta el mismo contrato y con una cola durable real.
