# UF-06 · Enrutamiento por resiliencia semántica

**Estado:** prototipo ejecutable. **Fecha:** 2026-12-05.

## Idea diferenciadora

La mayoría de routers optimizan latencia/coste o, como mucho, diversidad de rutas. SENDA añade una
pregunta previa: **¿qué significado sobrevive a la ruta?** Una transformación HTTP→MQTT→LoRa puede
llegar, pero perder `location` o `attachments`. UF-06 trata la pérdida semántica como una restricción
dura y la combina con cortes de fallo declarados (SRLG) y ventanas temporales.

## Comparación

| Enfoque | Optimiza | No modela |
|---|---|---|
| OSPF/BGP | coste/política | semántica de la información |
| SD-WAN | latencia/pérdida | pérdida de campos entre protocolos |
| DTN routing | contactos/almacenamiento | presupuesto semántico |
| SRLG/N-1 | diversidad física | transformación de contenido |
| Este prototipo | semántica + SRLG + tiempo | física real, PKI, campo |

## Hipótesis abiertas

- **H1**: presupuesto semántico multi-objetivo con probabilidades (no solo campos booleanos).
- **H2**: supervivencia N-k con recuperación parcial y recodificación.
- **H3**: unir esto con `opportunistic-contact-graph` para rutas semánticamente válidas en ventanas
  temporales (vehículos/satélites).
- **H4**: certificados de preservación semántica por transformación (requiere PKI).
- **H5**: cuantificar “bits semánticos” en lugar de solo nombres de campos.

## Límites actuales

- Campos y dominios declarados; sin validación de campo.
- Sin probabilidades de pérdida por transformación.
- Sin multi-path simultáneo ni entrega parcial semántica.
- Sin autorización de operador ni PKI.
