# Barrido de calidad /senda · 2026-12-01 · antes-app-sin-previews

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
| enlacesInternosRotos | 8 |
| cargasConDesborde | 0 |
| cargasConDesbordeMovil | 0 |
| objetivosPequenosMovil | 5 |
| imagenesSinAlt | 0 |
| botonesSinNombre | 0 |
| textoRotoVisible | 0 |
| axeSeriousCriticalNodos | 0 |

## Por página (ordenado por gravedad)

| Página | Ventana | HTTP | pageerror | console.error | 4xx/5xx | Enlaces rotos | Desborde px | <40px | img sin alt | botón sin nombre | texto roto | axe serious/critical |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| app | movil | 200 | 0 | 0 | 0 | 4 | 0 | 5 | 0 | 0 | 0 | 0 |
| app | escritorio | 200 | 0 | 0 | 0 | 4 | 0 | 5 | 0 | 0 | 0 | — |

## Detalle de fallos

### app · movil

- enlace interno inexistente: /senda/previews/alrededor.webp
- enlace interno inexistente: /senda/previews/escaner.webp
- enlace interno inexistente: /senda/previews/medir.webp
- enlace interno inexistente: /senda/previews/redundancia.webp
- objetivos <40px: 5 (p. ej. a#role-pill.role-chip «Ciudadano» 106×32; button.prof-btn.on «Ciudadano y familia» 161×38; button.prof-btn «En carretera» 111×38; button.prof-btn «Emergencias / 112» 149×38)

### app · escritorio

- enlace interno inexistente: /senda/previews/alrededor.webp
- enlace interno inexistente: /senda/previews/escaner.webp
- enlace interno inexistente: /senda/previews/medir.webp
- enlace interno inexistente: /senda/previews/redundancia.webp
- objetivos <40px: 5 (p. ej. a#role-pill.role-chip «Ciudadano» 106×32; button.prof-btn.on «Ciudadano y familia» 161×38; button.prof-btn «En carretera» 111×38; button.prof-btn «Emergencias / 112» 149×38)

