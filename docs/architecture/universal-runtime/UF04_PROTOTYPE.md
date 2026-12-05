# UF-04 · Prototipo ejecutable de federación y propagación oportunista

**Fecha:** 2026-12-05 · **Base:** UF-03.1 (PR #171).

## Módulos

| Módulo | Qué ejecuta |
|---|---|
| `cross-domain-federation.mjs` | Sobres federados, resúmenes, oportunidades, alcanzabilidad, peticiones, recibos y disponibilidad; handler HTTP; intercambio real con un par. |
| `opportunistic-contact-graph.mjs` | Contactos con ventana temporal y Dijkstra temporal con espera store-carry-forward. |

## Contratos

- `senda.federation-envelope/v1`: `type`, `fromDomainId`, `generatedAtMs`, `expiresAtMs`, `payload`, `signed:false`, `envelopeId` (hash de contenido).
- Tipos: `DOMAIN_SUMMARY`, `ROUTE_OPPORTUNITY`, `REACHABILITY_OBSERVATION`, `PROPAGATION_REQUEST`, `RECEIPT`, `AVAILABILITY`.
- `PROPAGATION_REQUEST` no transporta el payload: solo `objectId`, destino, prioridad, plazo y tamaño declarado.
- `RECEIPT` valida `senda.delivery-receipt/v2`.
- `senda.contact/v1`: ventana, latencia, capacidad, coste, energía, fiabilidad, dominio de fallo y evidencia.
- `senda.contact-plan/v1`: llegada más temprana, espera, contactos y base epistémica.

## Rutas HTTP

- `GET /federation/summary`
- `POST /federation/exchange` (intercambio bidireccional de sobres)
- `POST /federation/request` (aceptar/delegar/rechazar)
- `POST /federation/receipt` (recibo canónico)

## Evidencia

- `evidence/universal-runtime/uf04-federation-prototype-2026-12-05.json`
- Pruebas: `cross-domain-federation.test.mjs`, `opportunistic-contact-graph.test.mjs`.
- Script: `packages/senda/scripts/verify-uf04.mjs`.

Base declarada: `LOOPBACK_NETWORK_SOFTWARE_EXECUTION`.

## Límites

- Sin firmas: el id es hash de contenido, no prueba de autoría. `signed:false` es obligatorio.
- Sin cuotas, reputación, anti-Sybil ni consenso.
- Sin horarios reales de vehículos/satélites; los contactos son declarados.
- Sin multi-path simultáneo ni entrega parcial en el plan temporal.
- Sin integración con infraestructura externa real (Mosquitto/EMQX, proxy, LoRaWAN, BLE, satélite).

## Siguiente frontera

1. Firmar sobres por dominio y verificar por par (decisión de gobernanza/PKI).
2. Cuotas y rate limiting HTTP.
3. Reconciliación por digest entre pares.
4. Incertidumbre de ventanas y capacidad en el grafo temporal.
5. Prueba real con broker MQTT y proxy inverso.
