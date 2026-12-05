# UF-04 · Federación entre dominios independientes

**Estado:** prototipo ejecutable (`cross-domain-federation.mjs`). **Fecha:** 2026-12-05.

## Problema

SENDA no puede asumir un registro central, una PKI global ni que todos los dominios ejecuten la
misma versión. Dos organizaciones (p. ej. dos países, dos operadores, dos ONG) deben poder
intercambiar lo mínimo para cooperar sin ceder soberanía ni duplicar payloads.

## Contrato del prototipo

Sobre `senda.federation-envelope/v1`:

- `DOMAIN_SUMMARY`: dominio, nodo, contadores, pares conocidos.
- `ROUTE_OPPORTUNITY`: ruta declarada hacia un dominio destino con evidencia, latencia, coste,
  energía, probabilidad y diversidad.
- `REACHABILITY_OBSERVATION`: enlace declarado/observado entre dominios, con procedencia.
- `PROPAGATION_REQUEST`: petición por `objectId` y dominio destino; **no incluye el payload**.
- `RECEIPT`: recibo canónico `senda.delivery-receipt/v2` reenviado.
- `AVAILABILITY`: ventana temporal (satélite, vehículo, enlace).

Todos los sobres caducan. El `envelopeId` es un hash de contenido; **no es una firma**. El prototipo
declara `signed:false` y marca la confianza como `UNVERIFIED_SIGNATURE`.

## Operaciones ejecutables

- `createFederationDomain()`: registro local, no global.
- `publishOpportunity/Reachability/Availability`, `createPropagationRequest`, `createReceiptEnvelope`.
- `acceptPropagationRequest()`: acepta, delega o rechaza según oportunidades frescas.
- `createFederationHttpHandler()`: `GET /federation/summary`, `POST /federation/exchange`,
  `POST /federation/request`, `POST /federation/receipt`.
- `exchangeWithPeer()`: intercambio HTTP real con un par, sin descubrimiento central.

## Comparación con alternativas

| Alternativa | Qué aporta | Por qué no basta |
|---|---|---|
| Registro central | descubrimiento simple | punto único de fallo y de control |
| DNS / BGP / anycast | enrutamiento de infraestructura | no modela capacidades ni evidencia ciudadana |
| MQTT bridge | fan-out entre brokers | no hay rutas multi-salto ni recibos semánticos |
| Blockchain / ledger | auditoría compartida | coste, gobernanza, no resuelve capacidades físicas |
| DTN Bundle Protocol | store-and-forward | exige pila DTN en cada nodo |

## Huecos científicos

- Sin firmas ni reputación: Sybil/eclipse y spam de peticiones no están resueltos.
- Sin calibración de probabilidades entre dominios.
- Sin negociación de versiones de esquema.
- Sin política de admisión ni cuotas por par.
- Sin pruebas de campo entre organizaciones reales.

## Siguiente paso implementable

1. Firmas Ed25519 de sobres con claves de dominio y verificación por par (decisión de gobernanza).
2. Cuotas y rate limiting por par en el handler HTTP.
3. Negociación de versión y catálogo de tipos.
4. Reconciliación por digest entre pares (anti-entropía) reutilizando `propagation-discovery.mjs`.
5. Prueba entre dos procesos/dominios reales con broker MQTT y HTTP.
