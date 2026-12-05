# Barrido de calidad /senda · 2026-12-05

Medido con scripts/senda-site-qa.mjs (Playwright Chromium; Pixel 7 y 1280×800; axe-core 4.14.1). Servidor local python3 http.server con reescrituras y cabeceras de investor-next/vercel.json (sin upgrade-insecure-requests ni HSTS). Service worker bloqueado para medir la página, no la caché. Peticiones a hosts externos no se cuentan como fallo (la red del entorno puede estar cortada); se listan en externalHostsBlocked. Objetivo pequeño: interactivo visible < 40×40 px, excluidos enlaces dentro de una frase (excepción WCAG 2.5.8).

## Totales

| Métrica | Valor |
|---|---|
| paginas | 1 |
| cargas | 2 |
| httpOErrorNavegacion | 0 |
| pageerror | 0 |
| consoleError | 0 |
| peticiones4xx5xx | 0 |
| enlacesInternosRotos | 0 |
| cargasConDesborde | 0 |
| cargasConDesbordeMovil | 0 |
| objetivosPequenosMovil | 0 |
| imagenesSinAlt | 0 |
| botonesSinNombre | 0 |
| textoRotoVisible | 0 |
| axeSeriousCriticalNodos | 0 |

## Por página (ordenado por gravedad)

| Página | Ventana | HTTP | pageerror | console.error | 4xx/5xx | Enlaces rotos | Desborde px | <40px | img sin alt | botón sin nombre | texto roto | axe serious/critical |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| tejido | movil | 200 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tejido | escritorio | 200 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | — |

## Detalle de fallos

