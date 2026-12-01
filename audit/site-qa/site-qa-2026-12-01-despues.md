# Barrido de calidad /senda · 2026-12-01 · despues

Medido con scripts/senda-site-qa.mjs (Playwright Chromium; Pixel 7 y 1280×800; axe-core 4.14.1). Servidor local python3 http.server con reescrituras y cabeceras de investor-next/vercel.json (sin upgrade-insecure-requests ni HSTS). Service worker bloqueado para medir la página, no la caché. Peticiones a hosts externos no se cuentan como fallo (la red del entorno puede estar cortada); se listan en externalHostsBlocked. Objetivo pequeño: interactivo visible < 40×40 px, excluidos enlaces dentro de una frase (excepción WCAG 2.5.8).

## Totales

| Métrica | Valor |
|---|---|
| paginas | 67 |
| cargas | 134 |
| httpOErrorNavegacion | 0 |
| pageerror | 0 |
| consoleError | 0 |
| peticiones4xx5xx | 8 |
| enlacesInternosRotos | 0 |
| cargasConDesborde | 0 |
| cargasConDesbordeMovil | 0 |
| objetivosPequenosMovil | 623 |
| imagenesSinAlt | 0 |
| botonesSinNombre | 0 |
| textoRotoVisible | 0 |
| axeSeriousCriticalNodos | 179 |

## Por página (ordenado por gravedad)

| Página | Ventana | HTTP | pageerror | console.error | 4xx/5xx | Enlaces rotos | Desborde px | <40px | img sin alt | botón sin nombre | texto roto | axe serious/critical |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| conducir | movil | 200 | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | 0 | 175 |
| arquitectura | escritorio | 200 | 0 | 0 | 2 | 0 | 0 | 15 | 0 | 0 | 0 | — |
| arquitectura | movil | 200 | 0 | 0 | 2 | 0 | 0 | 13 | 0 | 0 | 0 | 0 |
| europa | escritorio | 200 | 0 | 0 | 1 | 0 | 0 | 12 | 0 | 0 | 0 | — |
| carretera | movil | 200 | 0 | 0 | 1 | 0 | 0 | 10 | 0 | 0 | 0 | 0 |
| carretera | escritorio | 200 | 0 | 0 | 1 | 0 | 0 | 10 | 0 | 0 | 0 | — |
| europa | movil | 200 | 0 | 0 | 1 | 0 | 0 | 7 | 0 | 0 | 0 | 0 |
| explica | movil | 200 | 0 | 0 | 0 | 0 | 0 | 30 | 0 | 0 | 0 | 1 |
| explica | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 31 | 0 | 0 | 0 | — |
| camaras | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 30 | 0 | 0 | 0 | — |
| radar | movil | 200 | 0 | 0 | 0 | 0 | 0 | 20 | 0 | 0 | 0 | 1 |
| simulador | movil | 200 | 0 | 0 | 0 | 0 | 0 | 30 | 0 | 0 | 0 | 0 |
| simulador | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 30 | 0 | 0 | 0 | — |
| sala | movil | 200 | 0 | 0 | 0 | 0 | 0 | 27 | 0 | 0 | 0 | 0 |
| edificios | movil | 200 | 0 | 0 | 0 | 0 | 0 | 26 | 0 | 0 | 0 | 0 |
| edificios | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 26 | 0 | 0 | 0 | — |
| ojo | movil | 200 | 0 | 0 | 0 | 0 | 0 | 24 | 0 | 0 | 0 | 0 |
| ojo | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 24 | 0 | 0 | 0 | — |
| ruta | movil | 200 | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | 0 | 1 |
| comite | movil | 200 | 0 | 0 | 0 | 0 | 0 | 22 | 0 | 0 | 0 | 0 |
| comite | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 22 | 0 | 0 | 0 | — |
| consola | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 22 | 0 | 0 | 0 | — |
| viaje | movil | 200 | 0 | 0 | 0 | 0 | 0 | 22 | 0 | 0 | 0 | 0 |
| viaje | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 22 | 0 | 0 | 0 | — |
| fuego3d | movil | 200 | 0 | 0 | 0 | 0 | 0 | 21 | 0 | 0 | 0 | 0 |
| redundancia | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 21 | 0 | 0 | 0 | — |
| sala | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 21 | 0 | 0 | 0 | — |
| camaras | movil | 200 | 0 | 0 | 0 | 0 | 0 | 20 | 0 | 0 | 0 | 0 |
| personas | movil | 200 | 0 | 0 | 0 | 0 | 0 | 18 | 0 | 0 | 0 | 0 |
| personas | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 18 | 0 | 0 | 0 | — |
| explorador | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 17 | 0 | 0 | 0 | — |
| referencias | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 17 | 0 | 0 | 0 | — |
| consola | movil | 200 | 0 | 0 | 0 | 0 | 0 | 16 | 0 | 0 | 0 | 0 |
| fuego | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 16 | 0 | 0 | 0 | — |
| fuego3d | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 16 | 0 | 0 | 0 | — |
| radar | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 16 | 0 | 0 | 0 | — |
| visor | movil | 200 | 0 | 0 | 0 | 0 | 0 | 16 | 0 | 0 | 0 | 0 |
| visor | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 16 | 0 | 0 | 0 | — |
| red | movil | 200 | 0 | 0 | 0 | 0 | 0 | 15 | 0 | 0 | 0 | 0 |
| red | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 15 | 0 | 0 | 0 | — |
| ciclo | movil | 200 | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | 0 | 0 |
| explorador | movil | 200 | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | 0 | 0 |
| redundancia | movil | 200 | 0 | 0 | 0 | 0 | 0 | 14 | 0 | 0 | 0 | 0 |
| ruta | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | 0 | — |
| tren4d | movil | 200 | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | 0 | 0 |
| tren4d | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 13 | 0 | 0 | 0 | — |
| dana4d | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 0 | 0 | — |
| fuego | movil | 200 | 0 | 0 | 0 | 0 | 0 | 12 | 0 | 0 | 0 | 0 |
| 112 | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 0 | 0 | — |
| centro | movil | 200 | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 0 | 0 | 0 |
| centro | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 0 | 0 | — |
| copiloto | movil | 200 | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 0 | 0 | 0 |
| copiloto | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 11 | 0 | 0 | 0 | — |
| ciclo | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 10 | 0 | 0 | 0 | — |
| escaner | movil | 200 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| aislamiento | movil | 200 | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 0 |
| aislamiento | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | — |
| dana4d | movil | 200 | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 0 |
| incendio4d | movil | 200 | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | 0 |
| incendio4d | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 9 | 0 | 0 | 0 | — |
| alrededor | movil | 200 | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | 0 | 0 |
| alrededor | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | 0 | — |
| conducir | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | 0 | — |
| estado | movil | 200 | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | 0 | 0 |
| estado | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | 0 | — |
| radio | movil | 200 | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | 0 | 0 |
| radio | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | 0 | — |
| reportar | movil | 200 | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | 0 | 0 |
| reportar | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | 0 | — |
| roadsafe | movil | 200 | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | 0 | 0 |
| roadsafe | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | 0 | — |
| vuelo | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 8 | 0 | 0 | 0 | — |
| mulas | movil | 200 | 0 | 0 | 0 | 0 | 0 | 7 | 0 | 0 | 0 | 0 |
| mulas | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 7 | 0 | 0 | 0 | — |
| incendio | movil | 200 | 0 | 0 | 0 | 0 | 0 | 6 | 0 | 0 | 0 | 0 |
| incendio | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 6 | 0 | 0 | 0 | — |
| incidente | movil | 200 | 0 | 0 | 0 | 0 | 0 | 6 | 0 | 0 | 0 | 0 |
| incidente | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 6 | 0 | 0 | 0 | — |
| agua-nl | movil | 200 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 |
| agua-nl | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | — |
| app | movil | 200 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 |
| app | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | — |
| medir | movil | 200 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 |
| medir | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | — |
| reserva | movil | 200 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | 0 |
| reserva | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 5 | 0 | 0 | 0 | — |
| dgt | movil | 200 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 |
| dgt | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | — |
| dron | movil | 200 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 |
| dron | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | — |
| index | movil | 200 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 |
| index | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | — |
| mensaje | movil | 200 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 |
| mensaje | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | — |
| vuelo | movil | 200 | 0 | 0 | 0 | 0 | 0 | 4 | 0 | 0 | 0 | 0 |
| 112 | movil | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | 0 |
| agua | movil | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | 0 |
| agua | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | — |
| atlas | movil | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | 0 |
| atlas | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | — |
| avisos | movil | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | 0 |
| avisos | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | — |
| demo | movil | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | 0 |
| demo | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | — |
| evacuacion | movil | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | 0 |
| evacuacion | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | — |
| llamada | movil | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | 0 |
| llamada | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | — |
| monte | movil | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | 0 |
| monte | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | — |
| organismo | movil | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | 0 |
| organismo | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | — |
| referencias | movil | 200 | 0 | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 0 | 0 |
| barrido | movil | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 |
| barrido | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | — |
| descargas | movil | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 |
| descargas | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | — |
| paises | movil | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 |
| paises | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | — |
| paper | movil | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 |
| paper | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | — |
| plataforma | movil | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 |
| plataforma | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | — |
| sentidos | movil | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 |
| sentidos | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | — |
| trafico | movil | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 |
| trafico | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | — |
| triaje | movil | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 |
| triaje | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | — |
| vehiculos | movil | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 |
| vehiculos | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | — |
| via | movil | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 0 |
| via | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 0 | — |
| escaner | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |

## Detalle de fallos

### conducir · movil

- axe serious aria-prohibited-attr (175 nodos): div[data-cat="CORTE"] , div[data-cat="PARADO"] , .maplibregl-marker.maplibregl-marker-anchor-center[data-cat="TRAFICO"]:nth-child(4)
- objetivos <40px: 8 (p. ej. button.maplibregl-ctrl-compass «Reset bearing to north» 29×29; summary.maplibregl-ctrl-attrib-button «Toggle attribution» 24×24; input#q «Destino» 336×24; button.chip.mode «En coche» 42×36)

### arquitectura · escritorio

- petición: 404 /media/m95/senda-m95-film-en.mp4
- petición: 404 /media/m95/senda-m95-ruta-en.mp4
- objetivos <40px: 15 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; summary «Cortes breves (90s / 60s / 30s), vertica» 1214×23; summary «Simulaciones explicadas (15–40 s) y vers» 1214×23)

### arquitectura · movil

- petición: 404 /media/m95/senda-m95-film-en.mp4
- petición: 404 /media/m95/senda-m95-ruta-en.mp4
- objetivos <40px: 13 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input 13×13; input 13×13)

### europa · escritorio

- petición: 404 /senda/data/defense-cases.json
- objetivos <40px: 12 (p. ej. a «App» 25×21; a «Para el 112» 71×21; a «Los 10» 42×21; a «Por qué Europa» 95×21)

### carretera · movil

- petición: 404 /media/m95/senda-m95-ruta-en.mp4
- objetivos <40px: 10 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#c-g «Separación en segundos» 129×16; input#c-p «Porcentaje de coches con SENDA» 129×16)

### carretera · escritorio

- petición: 404 /media/m95/senda-m95-ruta-en.mp4
- objetivos <40px: 10 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#c-g «Separación en segundos» 129×16; input#c-p «Porcentaje de coches con SENDA» 129×16)

### europa · movil

- petición: 404 /senda/data/defense-cases.json
- objetivos <40px: 7 (p. ej. button.on «Todos» 64×36; button «Resuelto / referencia» 153×36; button «Prototipo» 82×36; button «Brecha / socio / campo» 168×36)

### explica · movil

- axe critical aria-required-attr (1 nodos): #s2-cmp
- objetivos <40px: 30 (p. ej. a «El ojo» 33×21; a «La cámara» 64×21; a «El camino» 59×21; a «El mando» 57×21)

### explica · escritorio

- objetivos <40px: 31 (p. ej. a «El ojo» 33×21; a «La cámara» 64×21; a «El camino» 59×21; a «El mando» 57×21)

### camaras · escritorio

- objetivos <40px: 30 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#n-v «Visibilidad real en metros» 129×16; a «DGT (red estatal salvo País Vasco y Cata» 234×39)

### radar · movil

- axe serious color-contrast (1 nodos): #credit
- objetivos <40px: 20 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input 13×13; input 13×13)

### simulador · movil

- objetivos <40px: 30 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button «Incendio» 75×34; button «Agua» 54×34)

### simulador · escritorio

- objetivos <40px: 30 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button «Incendio» 75×34; button «Agua» 54×34)

### sala · movil

- objetivos <40px: 27 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «El ciclo» 42×18; a «Simulador 3D» 80×18)

### edificios · movil

- objetivos <40px: 26 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input 13×13; input 13×13)

### edificios · escritorio

- objetivos <40px: 26 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input 13×13; input 13×13)

### ojo · movil

- objetivos <40px: 24 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button «Pausa» 61×38; input «Velocidad» 129×16)

### ojo · escritorio

- objetivos <40px: 24 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button «Pausa» 61×38; input «Velocidad» 129×16)

### ruta · movil

- axe critical aria-required-children (1 nodos): #tool
- objetivos <40px: 13 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button «Origen» 61×35; button «Destino» 61×35)

### comite · movil

- objetivos <40px: 22 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button#btn-demo «Cargar ejercicio Poyo (SIMULACIÓN)» 259×36; button#btn-server «Conectar servidor local» 173×36)

### comite · escritorio

- objetivos <40px: 22 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button#btn-demo «Cargar ejercicio Poyo (SIMULACIÓN)» 259×36; button#btn-server «Conectar servidor local» 173×36)

### consola · escritorio

- objetivos <40px: 22 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button#tourBtn «▶ Recorrido» 91×26; a «Atlas» 47×26)

### viaje · movil

- objetivos <40px: 22 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «Cifrar» 37×22; a «Última milla» 76×22)

### viaje · escritorio

- objetivos <40px: 22 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «Cifrar» 37×22; a «Última milla» 76×22)

### fuego3d · movil

- objetivos <40px: 21 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button#v-top «Vista cenital» 93×36; button#v-tilt «Vista 3D inclinada» 93×36)

### redundancia · escritorio

- objetivos <40px: 21 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «App» 25×21; a «Explicador» 65×21)

### sala · escritorio

- objetivos <40px: 21 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «El ciclo» 42×18; a «Simulador 3D» 80×18)

### camaras · movil

- objetivos <40px: 20 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#n-v «Visibilidad real en metros» 129×16; a «Ayuntamiento de Madrid (Informo)» 112×39)

### personas · movil

- objetivos <40px: 18 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a.back «SENDA» 47×21; select#fScenario «Una persona caminando hacia el radar Una» 376×34)

### personas · escritorio

- objetivos <40px: 18 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a.back «SENDA» 47×21; select#fScenario «Una persona caminando hacia el radar Una» 466×34)

### explorador · escritorio

- objetivos <40px: 17 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button.maplibregl-ctrl-zoom-in «Zoom in» 29×29; button.maplibregl-ctrl-zoom-out «Zoom out» 29×29)

### referencias · escritorio

- objetivos <40px: 17 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#t «Instante de la reconstrucción» 379×16; summary «Camp Fire · EE. UU. · California · 2018-» 1134×23)

### consola · movil

- objetivos <40px: 16 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «Atlas» 20×62; button «Atlas» 47×26)

### fuego · escritorio

- objetivos <40px: 16 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#t «Minuto desde el inicio del incendio» 868×16; input#w-t 310×16)

### fuego3d · escritorio

- objetivos <40px: 16 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#t «Minutos desde la ignición calibrada» 793×16; input#l-sev 13×13)

### radar · escritorio

- objetivos <40px: 16 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input 13×13; input 13×13)

### visor · movil

- objetivos <40px: 16 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a.pill «← SENDA» 80×38; a.pill «Centro» 63×38)

### visor · escritorio

- objetivos <40px: 16 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a.pill «← SENDA» 80×38; a.pill «Centro» 63×38)

### red · movil

- objetivos <40px: 15 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input 13×13; input 13×13)

### red · escritorio

- objetivos <40px: 15 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input 13×13; input 13×13)

### ciclo · movil

- objetivos <40px: 14 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «Siete verbos» 83×22; a «Malla de verificadores» 146×22)

### explorador · movil

- objetivos <40px: 14 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button.maplibregl-ctrl-zoom-in «Zoom in» 29×29; button.maplibregl-ctrl-zoom-out «Zoom out» 29×29)

### redundancia · movil

- objetivos <40px: 14 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button#mode.modebtn «Modo: Guía» 96×36; input#k 372×32)

### ruta · escritorio

- objetivos <40px: 13 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button «Origen» 119×35; button «Destino» 119×35)

### tren4d · movil

- objetivos <40px: 13 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button.maplibregl-ctrl-zoom-in «Zoom in» 29×29; button.maplibregl-ctrl-zoom-out «Zoom out» 29×29)

### tren4d · escritorio

- objetivos <40px: 13 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button.maplibregl-ctrl-zoom-in «Zoom in» 29×29; button.maplibregl-ctrl-zoom-out «Zoom out» 29×29)

### dana4d · escritorio

- objetivos <40px: 12 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button.maplibregl-ctrl-zoom-in «Zoom in» 29×29; button.maplibregl-ctrl-zoom-out «Zoom out» 29×29)

### fuego · movil

- objetivos <40px: 12 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#t «Minuto desde el inicio del incendio» 198×16; input#w-t 129×16)

### 112 · escritorio

- objetivos <40px: 11 (p. ej. a «App» 25×21; a «Consola» 50×21; a «Avisos» 40×21; a «Caso» 31×21)

### centro · movil

- objetivos <40px: 11 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button.on «ES» 37×36; button «EN» 38×36)

### centro · escritorio

- objetivos <40px: 11 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button.on «ES» 37×36; button «EN» 38×36)

### copiloto · movil

- objetivos <40px: 11 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a.icon-btn «Ir al mapa Conducir» 53×34; button#voiceToggle.icon-btn «Activar o silenciar voz» 43×34)

### copiloto · escritorio

- objetivos <40px: 11 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a.icon-btn «Ir al mapa Conducir» 53×34; button#voiceToggle.icon-btn «Activar o silenciar voz» 43×34)

### ciclo · escritorio

- objetivos <40px: 10 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «Siete verbos» 83×22; a «Malla de verificadores» 146×22)

### escaner · movil

- axe serious color-contrast (1 nodos): #sim

### aislamiento · movil

- objetivos <40px: 9 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «Consola» 50×19; a «Radio» 35×19)

### aislamiento · escritorio

- objetivos <40px: 9 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «Consola» 50×19; a «Radio» 35×19)

### dana4d · movil

- objetivos <40px: 9 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button.maplibregl-ctrl-zoom-in «Zoom in» 29×29; button.maplibregl-ctrl-zoom-out «Zoom out» 29×29)

### incendio4d · movil

- objetivos <40px: 9 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button.maplibregl-ctrl-zoom-in «Zoom in» 29×29; button.maplibregl-ctrl-zoom-out «Zoom out» 29×29)

### incendio4d · escritorio

- objetivos <40px: 9 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button.maplibregl-ctrl-zoom-in «Zoom in» 29×29; button.maplibregl-ctrl-zoom-out «Zoom out» 29×29)

### alrededor · movil

- objetivos <40px: 8 (p. ej. a.back «← Conducir» 78×20; input 13×13; input 13×13; input 13×13)

### alrededor · escritorio

- objetivos <40px: 8 (p. ej. a.back «← Conducir» 78×20; input 13×13; input 13×13; input 13×13)

### conducir · escritorio

- objetivos <40px: 8 (p. ej. button.maplibregl-ctrl-compass «Reset bearing to north» 29×29; summary.maplibregl-ctrl-attrib-button «Toggle attribution» 24×24; input#q «Destino» 1204×24; button.chip.mode «En coche» 42×36)

### estado · movil

- objetivos <40px: 8 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «Campo» 54×26; a «Centro» 51×26)

### estado · escritorio

- objetivos <40px: 8 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «Campo» 54×26; a «Centro» 51×26)

### radio · movil

- objetivos <40px: 8 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «Consola» 50×19; a «Aislamiento» 71×19)

### radio · escritorio

- objetivos <40px: 8 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «Consola» 50×19; a «Aislamiento» 71×19)

### reportar · movil

- objetivos <40px: 8 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a.bar-pill «Copiloto» 71×32; a.bar-pill «Comité» 64×32)

### reportar · escritorio

- objetivos <40px: 8 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a.bar-pill «Copiloto» 71×32; a.bar-pill «Comité» 64×32)

### roadsafe · movil

- objetivos <40px: 8 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#q-out 13×13; input#q-lane 13×13)

### roadsafe · escritorio

- objetivos <40px: 8 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#q-out 13×13; input#q-lane 13×13)

### vuelo · escritorio

- objetivos <40px: 8 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «Consola» 50×19; a «Atlas» 30×19)

### mulas · movil

- objetivos <40px: 7 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «Consola» 29×19; a «Sobrevuelo» 41×19)

### mulas · escritorio

- objetivos <40px: 7 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «Consola» 50×19; a «Sobrevuelo» 70×19)

### incendio · movil

- objetivos <40px: 6 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button#play «Pausa» 63×38; input#t «Minutos desde la ignición» 230×16)

### incendio · escritorio

- objetivos <40px: 6 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; button#play «Pausa» 63×38; input#t «Minutos desde la ignición» 243×16)

### incidente · movil

- objetivos <40px: 6 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#t «Segundo de la simulación» 102×16; select#adoption «5 %10 %25 %50 %» 53×19)

### incidente · escritorio

- objetivos <40px: 6 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#t «Segundo de la simulación» 870×16; select#adoption «5 %10 %25 %50 %» 53×19)

### agua-nl · movil

- objetivos <40px: 5 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «Consola» 50×19; a «Aislamiento» 71×19)

### agua-nl · escritorio

- objetivos <40px: 5 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «Consola» 50×19; a «Aislamiento» 71×19)

### app · movil

- objetivos <40px: 5 (p. ej. a#role-pill.role-chip «Ciudadano» 106×32; button.prof-btn.on «Ciudadano y familia» 161×38; button.prof-btn «En carretera» 111×38; button.prof-btn «Emergencias / 112» 149×38)

### app · escritorio

- objetivos <40px: 5 (p. ej. a#role-pill.role-chip «Ciudadano» 106×32; button.prof-btn.on «Ciudadano y familia» 161×38; button.prof-btn «En carretera» 111×38; button.prof-btn «Emergencias / 112» 149×38)

### medir · movil

- objetivos <40px: 5 (p. ej. summary «Ciencia» 350×26; summary «Ciencia» 350×26; input#dist 160×16; input#thermo 13×13)

### medir · escritorio

- objetivos <40px: 5 (p. ej. summary «Ciencia» 413×26; summary «Ciencia» 413×26; input#dist 160×16; input#thermo 13×13)

### reserva · movil

- objetivos <40px: 5 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#r-b «Tamaño de la reserva en megas» 129×16; input#e-p «Porcentaje de vecinos al alcance» 129×16)

### reserva · escritorio

- objetivos <40px: 5 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#r-b «Tamaño de la reserva en megas» 129×16; input#e-p «Porcentaje de vecinos al alcance» 129×16)

### dgt · movil

- objetivos <40px: 4 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#r-v «Tu velocidad en km/h» 129×16; input#r-t «Segundos para recorrer el tramo» 129×16)

### dgt · escritorio

- objetivos <40px: 4 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#r-v «Tu velocidad en km/h» 129×16; input#r-t «Segundos para recorrer el tramo» 129×16)

### dron · movil

- objetivos <40px: 4 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#t «Tiempo de misión» 342×16; input#truth 13×13)

### dron · escritorio

- objetivos <40px: 4 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#t «Tiempo de misión» 423×16; input#truth 13×13)

### index · movil

- objetivos <40px: 4 (p. ej. a.back-app «‹ Inicio App» 87×30; button.guide-btn «? Guía: cómo usar esta pantalla» 58×32; button.guide-btn «Guía: cómo usar esta pantalla» 61×32; input#ob-relay 22×22)

### index · escritorio

- objetivos <40px: 4 (p. ej. a.back-app «‹ Inicio App» 87×30; button.guide-btn «? Guía: cómo usar esta pantalla» 58×32; button.guide-btn «Guía: cómo usar esta pantalla» 61×32; input#ob-relay 22×22)

### mensaje · movil

- objetivos <40px: 4 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «← SENDA» 69×19; input#peer-name 346×38)

### mensaje · escritorio

- objetivos <40px: 4 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «← SENDA» 69×19; input#peer-name 493×38)

### vuelo · movil

- objetivos <40px: 4 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «Consola» 50×19; a «Atlas» 30×19)

### 112 · movil

- objetivos <40px: 3 (p. ej. a «/senda/data/112-case.json» 170×21; a «Dossier de piloto» 103×21; a «Demo NL↔SE» 90×21)

### agua · movil

- objetivos <40px: 3 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#r-t «Hora del escenario» 129×16)

### agua · escritorio

- objetivos <40px: 3 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#r-t «Hora del escenario» 129×16)

### atlas · movil

- objetivos <40px: 3 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#t «Instante» 350×16)

### atlas · escritorio

- objetivos <40px: 3 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#t «Instante» 864×16)

### avisos · movil

- objetivos <40px: 3 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «← SENDA» 69×19)

### avisos · escritorio

- objetivos <40px: 3 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «← SENDA» 69×19)

### demo · movil

- objetivos <40px: 3 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «← SENDA» 74×20)

### demo · escritorio

- objetivos <40px: 3 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a «← SENDA» 74×20)

### evacuacion · movil

- objetivos <40px: 3 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#t «Minuto desde la primera detección del sa» 198×16)

### evacuacion · escritorio

- objetivos <40px: 3 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#t «Minuto desde la primera detección del sa» 929×16)

### llamada · movil

- objetivos <40px: 3 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#demo-hear 13×13)

### llamada · escritorio

- objetivos <40px: 3 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#demo-hear 13×13)

### monte · movil

- objetivos <40px: 3 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#m-sig «Error de la brújula en grados» 129×16)

### monte · escritorio

- objetivos <40px: 3 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#m-sig «Error de la brújula en grados» 129×16)

### organismo · movil

- objetivos <40px: 3 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a.pill «App» 38×24)

### organismo · escritorio

- objetivos <40px: 3 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; a.pill «App» 38×24)

### referencias · movil

- objetivos <40px: 3 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30; input#t «Instante de la reconstrucción» 162×16)

### barrido · movil

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### barrido · escritorio

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### descargas · movil

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### descargas · escritorio

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### paises · movil

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### paises · escritorio

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### paper · movil

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### paper · escritorio

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### plataforma · movil

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### plataforma · escritorio

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### sentidos · movil

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### sentidos · escritorio

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### trafico · movil

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### trafico · escritorio

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### triaje · movil

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### triaje · escritorio

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### vehiculos · movil

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### vehiculos · escritorio

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### via · movil

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

### via · escritorio

- objetivos <40px: 2 (p. ej. a.back «Inicio» 71×34; button.gbtn «? Guía» 61×30)

