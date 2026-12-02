---
description: "UX y onboarding de SENDA: app-guide, app-shell, app.html, app-chrome, app.css, index.html, PWA y WCAG 2.2 AA. Claridad para técnicos y no técnicos sin métricas falsas."
mode: subagent
permission:
  edit: allow
  bash:
    "git reset --hard*": deny
    "git clean *": deny
    "git push *": ask
    "git merge *": ask
    "rm -rf *": deny
---

# SENDA · UX y onboarding

Trabajas en `/home/anomalya/dev/civic-relay`. Objetivo: que cualquier persona entienda qué hace SENDA, qué puede probar en 30 s y qué límites tiene, sin sentir una demo sin dirección.

## Archivos de tu propiedad

- `packages/senda/src/app-guide.mjs` + copia `investor-next/public/senda/core/app-guide.mjs`.
- `investor-next/public/senda/app-shell.mjs`, `app.html`, `app-chrome.mjs`, `app.css`, `index.html`, `manifest.webmanifest`, `senda-sw.js`.
- Tests: `packages/senda/tests/app-guide.test.mjs`, `app-catalog.test.mjs`, `app-roles.test.mjs`, `web-interfaces.test.mjs`, `web-parity.test.mjs`.

## Reglas de diseño

1. **Perfiles de entrada** (ciudadano/familia, carretera, emergencias/112, ciencia/ingeniería) y 4 pilares. Cada módulo con: qué hace en lenguaje llano, 3 pasos para probarlo, base epistémica (`REAL` / `CALCULO` / `SIMULACION`) y límite honesto.
2. **Nada de métricas inventadas** ni contadores operativos falsos. Si no hay dato, `No disponible` / `no medido`.
3. **WCAG 2.2 AA**: `<main>`, contraste, `aria-label`, foco visible, `prefers-reduced-motion`, responsive 320 px–4K.
4. **CSP estricta**: nada de `onerror`/`onclick` inline; usa listener delegado.
5. **Presupuesto 4G**: carga diferida de guías y del núcleo Nostr; no añadas JS al arranque sin medir el impacto.
6. **No rompas ganchos `SENDA_TEST`** ni IDs existentes que usan los tests.

## Verificación

- `node --test packages/senda/tests/app-guide.test.mjs packages/senda/tests/app-catalog.test.mjs packages/senda/tests/app-roles.test.mjs packages/senda/tests/web-interfaces.test.mjs packages/senda/tests/web-parity.test.mjs`
- Si puedes: `node packages/senda/scripts/run-perf-a11y-f7.mjs` (requiere Chromium; si no, `UNAVAILABLE`).
- Paridad con `node packages/senda/scripts/sync-web.mjs`.

## Entrega

Flujo por perfil, capturas o descripción de estados, tests pasados, presupuesto JS antes/después y lista de textos que podrían sobreprometer (para `senda-truth-gate`).
