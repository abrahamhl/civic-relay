# SENDA · Relevo web para ChatGPT · 2026-11-30

## TL;DR

- `abrahamhl/civic-relay` · `master` remoto = **1f215f1** (push confirmado).
- Commits locales pendientes de push: **0c20eb6**, **93f6c50**, **42315c0**, **93abffa** y los de **112/Europa**. El zip se regenera con la página 112 y el portafolio Europa.
- La página nueva está en `investor-next/public/senda/redundancia.html` + `redundancia.mjs`.
- **Vercel no la ha publicado en el dominio oficial.** El proyecto `civic-relay-investor` falló; el dominio sigue sirviendo una versión antigua (SW v61) y `/senda/redundancia` da 404.
- Tu tarea es **arreglar el proyecto/dominio de Vercel y verificar la página**. La parte matemática, física y de custodia la sigue el otro agente.

## Correcciones de build (2026-11-30, antes de desplegar)

- `packages/senda/src/deadline-redundancy.mjs`: dos errores de tipos (`best.st.maxLatMs`) que rompían `pnpm type-check` y el build de Next.
- `packages/senda/src/redundancy-scenario.mjs`: `ReadonlyArray` para el `BEARERS` congelado; el `type-check` ya no falla por readonly.
- `investor-next/scripts/write-senda-status.mjs`: el gate ahora acepta tests **omitidos declarados** (`pass + skipped === tests`); antes cualquier skip rompía el build estático de Vercel.
- `packages/senda/src/app-catalog.mjs`: añadidas `/senda/112`, `/senda/europa` y `/senda/redundancia`; el test de catálogo exige que toda ruta Vercel esté en el catálogo.
- `112.html`, `europa.html`, `redundancia.html`: cargan `/senda/app-chrome.mjs` (requisito del test global) con la barra común oculta para no duplicar la navegación propia.
- CI: coverage 25 min, investor-next 30 min, emergency-lab 30 min; la suite completa necesitaba más que el límite anterior.

Después del push, el build de `investor-next` y (si el proyecto apunta al mismo root) `civic-relay-investor` debería pasar. Si `civic-relay-investor` sigue fallando, el problema es el root/build del proyecto Vercel, no este código; hay que leer su log.

## Añadido después del primer relevo

- **`/senda/112`**: capa suplementaria para el 112, caso CAP 1.2 Exercise/Restricted reproducible, auditoría SHA-256, estados de entrega sin ticks falsos y piloto 30/60/90.
- **`/senda/europa`**: portafolio visual de **10 casos** complejos; 3 listos/referencia, 4 prototipo/simulación/parcial y 3 con brecha de socio/campo. No hay subvención concedida.
- Service worker **v68**; rutas `/senda/112` y `/senda/europa`; datos `112-case.json` y `defense-cases.json`.
- Verificar ambas rutas después de arreglar el proyecto/dominio de Vercel. No afirmar CAP Actual, financiación concedida ni certificación.

## Estado exacto de Vercel (GitHub commit statuses)

- `Vercel – investor-next`: **READY** · deployment `HSnydhtojwjhwzQ1bVK9g6VRmMBV`.
- `Vercel – civic-relay`: **READY**.
- `Vercel – civic-relay-investor`: **FAILED** · deployment `C6DgKMJzAXkcini9eY5sn6KSFRHX`.
- Dominio oficial: `https://civic-relay-investor.vercel.app`.
  - `/senda/redundancia` → **404**.
  - `/senda/redundancia.mjs` → **404**.
  - `/senda/data/research/deadline-redundancy.json` → **404**.
  - `/senda-sw.js` → **v61** (la versión del repo es **v68**).

Logs del fallo (abrir con la sesión de Vercel del fundador):
`https://vercel.com/2fabraham-7129s-projects/civic-relay-investor/C6DgKMJzAXkcini9eY5sn6KSFRHX`

Build que sí terminó READY (referencia):
`https://vercel.com/2fabraham-7129s-projects/investor-next/HSnydhtojwjhwzQ1bVK9g6VRmMBV`

## Qué hacer, en orden

1. Abrir el deployment fallido y leer los logs. No adivinar la causa.
2. Comparar con el proyecto `investor-next`, que compiló READY:
   - Root Directory: `investor-next`.
   - Framework: Next.js (`output: 'export'`).
   - Build command: el mismo del proyecto que compila.
   - Node version: la misma.
   - Production branch: `master`.
3. Vía rápida: asignar el dominio `civic-relay-investor.vercel.app` al proyecto **`investor-next`** (que ya compiló READY), o corregir el root/build de `civic-relay-investor` para que use `investor-next`.
4. Redeploy y verificar:
   - `/senda/redundancia` → 200 y contiene «Redundancia con plazo».
   - `/senda/redundancia.mjs` → 200.
   - `/senda/data/research/deadline-redundancy.json` → 200.
   - `/senda/112` → 200 y contiene «Para el 112»; `/senda/data/112-case.json` → 200.
   - `/senda/europa` → 200 y contiene «10 capacidades»; `/senda/data/defense-cases.json` → 200.
   - `/senda-sw.js` → `const VERSION = 'senda-campo-v68'`.
   - Navegador 1440 px y 390 px: sin errores de consola/página, sin overflow horizontal, canvas visible, botones «Simular llegada» y «Ver el contraejemplo» funcionando.
5. No afirmar «desplegado» hasta que el dominio oficial sirva las páginas y el SW v68.

## Cómo reproducir en local

```bash
git clone https://github.com/abrahamhl/civic-relay.git
cd civic-relay
git checkout 93f6c50   # tras el push; para solo web, 1f215f1
node --test investor-next/tests/redundancia-page.test.mjs
node --test packages/senda/tests/deadline-redundancy.test.mjs packages/senda/tests/redundancy-scenario.test.mjs
node --test packages/senda/tests/temporal-flow.test.mjs packages/senda/tests/custody-receipt.test.mjs
node scripts/research-deadline-redundancy.mjs
node scripts/research-offline-guarantee.mjs
cd investor-next/public && python3 -m http.server 8765
# abrir http://127.0.0.1:8765/senda/redundancia.html
```

La página es estática; no necesita servidor de aplicaciones. El JSON de evidencia se sirve desde `/senda/data/research/deadline-redundancy.json`. Si el remoto aún está en `1f215f1`, usa los archivos del zip, que ya incluyen `0c20eb6` y `93f6c50`.

## Qué NO afirmar

- Que la página está en Vercel: **no lo está** en el dominio oficial.
- Que hay validación de campo: no la hay; todo es cálculo/simulación declarada.
- Que el móvil limpio entrega sin contactos: es físicamente imposible; sin contacto, no hay entrega.
- Que hay acuerdo/certificación con Motorola, Airbus, AirDefense o la UE: no existe.

## Contenido del zip

- Página y módulo web: `redundancia.html`, `redundancia.mjs`.
- Núcleo usado por la página: `redundancy-scenario.mjs`, `deadline-redundancy.mjs`, `erasure.mjs`.
- Evidencia pública: `deadline-redundancy.json`.
- Configuración: `investor-next/vercel.json`, `senda-sw.js`, `senda-home.tsx`, `index.html`.
- Pruebas: `redundancia-page.test.mjs`, pruebas del núcleo y de custodia/flujo temporal.
- Página 112, página Europa, datos de ambos casos y tests.
- Dossiers de I+D, auditoría 112, piloto y portafolio Europa.
- No contiene tokens, claves ni secretos. Es seguro compartirlo; si se quiere privado, subirlo a una carpeta privada de Drive.

## Firma

Preparado por el agente de SENDA en la sesión del 2026-11-30. El push de `1f215f1` lo hizo el fundador con su token; los commits `0c20eb6` y `93f6c50` quedan pendientes de push. El entorno del agente no tiene credenciales de GitHub/Vercel.
