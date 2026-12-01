# Fuentes de tráfico en vivo · qué usa SENDA y cómo (revisado 2026-12-01)

Objetivo del fundador: que SENDA avise de lo que hay delante igual o antes que Waze, sumando todas las fuentes legítimas.
Regla CLAUDE.md §1: «medido» o «verificado» solo con evidencia; lo demás se etiqueta.

## Integradas en la app (PR #136)
| Fuente | Qué aporta | Acceso | Cadencia en SENDA | Estado |
|---|---|---|---|---|
| **DGT · NAP DATEX II v3.7** | Incidencias oficiales: accidentes, obras, cortes, meteorología **y balizas V16 conectadas** (DGT 3.0) | Abierto, sin clave ([nap.dgt.es](https://nap.dgt.es/datex2/v3/dgt/SituationPublication/datex2_v37.xml)) | 60 s conduciendo, 5 min parado | **Medido** 2026-12-01: 812 registros, 24 accidentes, 58 vehículos parados, 8 V16; 119 KB con gzip, `max-age=42` |
| **NDW (Países Bajos)** | Incidencias oficiales NL | Abierto | Copia en la app | Ya existente |
| **TomTom Traffic · Incident Details v5** | Incidencias de flota y crowdsourcing de TomTom | Clave propia; cuota gratuita en el [panel de precios](https://developer.tomtom.com/pricing) (la web habla de 2 500 peticiones no-tile al día; confirmar en tu panel) | 90 s conduciendo | Conector y pruebas con carga **de ejemplo**; **falta probar con clave real** |
| **HERE Traffic API v7 · /incidents** | Incidencias de HERE | Clave propia; [precios](https://developer.here.com/pricing) (nivel gratuito mensual, confirmar en tu panel) | 90 s conduciendo | Igual que TomTom |
| **Waze for Cities · Data Feed** | Avisos de usuarios de Waze (accidentes, peligros, coches parados, policía) y atascos; **actualiza cada 2 min**; máximo 5 000 eventos por polígono | Organismo socio (ayuntamiento, Diputación, Generalitat, DGT…): solicitud con correo institucional → Partner Hub → URL del feed por polígono ([guía de Waze](https://support.google.com/waze/partners/answer/10618035?hl=en)). Barcelona ya figura como socio | 90 s conduciendo | Conector listo: basta con pegar la URL del feed en Ajustes |
| **Comunidad SENDA** | Avisos de otros móviles SENDA (BLE / relé) | Propio | En vivo | Ya existente |

Todas se funden en una sola lista: misma causa a ≤ 150 m (radio declarado, no calibrado) = un aviso con la lista de fuentes que lo confirman. Cuando hay dato oficial, se muestra el texto oficial.

## Siguientes fuentes (investigadas, por integrar)
| Fuente | Valor | Acceso | Nota |
|---|---|---|---|
| València · estado del tráfico en tiempo real | Tramo urbano: fluido / denso / congestionado / cortado, cada 3 min | Datos abiertos del Ayuntamiento ([ficha](https://datos.gob.es/ca/catalogo/l01462508-estado-trafico-tiempo-real)) | Endpoint por confirmar; según un archivo de terceros estuvo estático en 2023-24 (**no verificado**) |
| Madrid · intensidad por tramos | Igual, para Madrid | Datos abiertos | Estructura publicada |
| Cámaras públicas DGT / Madrid / TfL | Imagen | Ya integradas | — |
| Afluencia de personas | Densidad de zonas | Opciones legítimas: datos de movilidad agregados de operadoras publicados por el INE (**por verificar**), APIs comerciales de afluencia | Nunca extraer perfiles de redes sociales: son datos personales de terceros |

## Camino para tener Waze sincronizado de verdad
1. Un organismo socio (p. ej. un ayuntamiento de l'Horta Sud o la Diputació de València) se da de alta en Waze for Cities.
2. Ese organismo genera la URL del feed de su polígono en el Partner Hub.
3. SENDA la consume (ya implementado) y además le devuelve valor al organismo: fusión con la DGT, V16 y comunidad SENDA.
