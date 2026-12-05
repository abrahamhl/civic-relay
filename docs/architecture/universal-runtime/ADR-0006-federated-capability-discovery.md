# ADR-0006 · Descubrimiento federado de capacidades sin servidor central

**Estado:** aceptada (UF-03). **Fecha:** 2026-12-05.

## Contexto

La integración no puede asumir que todos los participantes ejecutan SENDA ni que existe un registro
central. Tampoco puede convertir una capacidad declarada en conectividad probada.

## Decisión

1. Un anuncio (`senda.capability-advertisement/v1`) contiene:
   - descriptor `senda.capability/v1` con fingerprint determinista,
   - dominio de red (`domain`),
   - endpoints (`transport`, `address`, `protocol`),
   - `issuedAtMs`/`expiresAtMs` explícitos,
   - `adId` determinista.
2. El registro local (`createFederatedDiscoveryRegistry`) caduca anuncios, deduplica por `adId`,
   reconcilia versiones por fingerprint y expone conflictos sin borrar versiones.
3. Gossip anti-entropía: digest + anuncios frescos; `mergeGossip` acepta solo lo válido y no caducado.
4. Descubrimiento remoto real por HTTP en `/.well-known/senda-capabilities.json`; si un origen falla,
   se devuelve un error explícito y **no** se fabrica un anuncio.
5. La evidencia derivada es `DISCOVERED_CAPABILITY`. Nunca se promociona a `ACTIVE_PROBE`.

## Consecuencias

- Funciona con dominios independientes y pasarelas de federación.
- No hay consenso, reputación global ni prueba de conectividad.
- La confianza en un anuncio debe aportarse aparte (firma/PKI pendiente de decisión del titular).
- El registro es una vista local; no es un directorio global.
