# UF-10 · Infraestructura externa real (preflight)

**Fecha:** 2026-12-05 · **Base:** UF-09 · **Estado:** `BLOCKED` (sin infraestructura ejecutable).

## Resultado

El entorno local de esta sesión **no** dispone de broker MQTT, proxy inverso, Docker ni
credenciales aportadas por el operador. Por tanto no se implementa ni se declara ninguna
integración externa como funcional. No se añadieron adaptadores *placeholder*.

Script reproducible: `node packages/senda/scripts/preflight-uf10.mjs`.
Evidencia: `evidence/universal-runtime/uf10-external-infra-preflight-2026-12-05.json`.
Base: `EXTERNAL_PREFLIGHT_NO_NETWORK` (`networkUsed: false`).

| Integración | Estado | Motivo |
|---|---|---|
| MQTT real con TLS/auth | `BLOCKED` | Sin broker Mosquitto/EMQX/Docker y/o sin `SENDA_MQTT_URL` + credenciales. |
| Proxy inverso (Nginx/Caddy) + identidad | `BLOCKED` | Sin binario ni configuración reproducible autorizada. |
| Gateway HTTP externo con auth | `BLOCKED` | Sin `SENDA_GATEWAY_URL` + `SENDA_GATEWAY_TOKEN` aportados. |
| LoRaWAN / BLE / satélite | `BLOCKED` | Sin hardware ni credenciales; no se simula la integración. |

`PREFLIGHT_OK_NOT_EXECUTED` (si apareciera) **no** significa implementado ni probado: solo indica
que el binario o la variable existe y que falta un paso autorizado para ejecutar y medir.

## Qué haría falta para cambiar el estado

1. Un broker Mosquitto/EMQX real con TLS y autenticación, más credenciales inyectadas por el
   operador, y una ejecución medida (bytes, latencia, reconexión).
2. Un binario Nginx/Caddy con configuración reproducible y cabeceras de identidad verificadas.
3. Un gateway HTTP externo autorizado con token; solo entonces `EXTERNAL_NETWORK`.
4. Hardware de radio y credenciales para LoRaWAN/BLE/satélite.

## Lo que NO se afirma

- No hay conectividad externa medida, ni certificaciones, ni acuerdos con operadores.
- No hay métricas de red real; cualquier cifra de latencia/bytes de sesiones anteriores es
  loopback/software y se etiqueta como tal.
- No se ha creado ningún adaptador falso para «registrar» una capacidad inexistente.
