# SENDA · Test Evidence

**Fecha:** 2026-12-04
**Entorno:** Node.js 22.23.5, pnpm 9.12.3.
**Regla:** solo se documenta lo ejecutado; lo no ejecutado se marca como pendiente.

## 1. Comandos reproducibles

```bash
# Dependencias
pnpm install --frozen-lockfile

# Tipo
pnpm type-check

# Nuevos tests de convergencia + protocolo portado
node --test \
  packages/senda/tests/event-fabric.test.mjs \
  packages/senda/tests/trust-evidence-engine.test.mjs \
  packages/senda/tests/anomaly-intelligence.test.mjs \
  packages/senda/tests/crypto-base.test.mjs \
  packages/senda/tests/senda-bundle.test.mjs

# E2E de transporte + DTN
node scripts/e2e/senda-transport-dtn-e2e.mjs

# Demo de convergencia cross-module
node scripts/convergence/demo-incident-anomaly.mjs

# Paridad núcleo ↔ web
node --test packages/senda/tests/web-parity.test.mjs

# Claims / honestidad
node scripts/claims-lint.mjs
```

## 2. Resultados locales

| Comando | Resultado |
|---|---|
| `node --test` (5 suites nuevas/portadas) | 41 tests, 41 pass, 0 fail |
| `scripts/convergence/demo-incident-anomaly.mjs` | 1 anomalía, 1 fuente afectada, 1 incidente contestado, 2 observaciones preservadas |
| `scripts/e2e/senda-transport-dtn-e2e.mjs` | 21/21 etapas, 6 fallos esperados |
| `pnpm type-check` | OK (10/10 proyectos) |
| `pnpm build` | OK |
| `pnpm --filter @senda/core test` | 1 671 tests: 1 669 pass, 2 skipped, 0 fail |
| `node --test packages/senda/tests/web-parity.test.mjs` | 2/2 |
| `node scripts/claims-lint.mjs` | 0 sobreafirmaciones |

## 3. Evidencia generada

- `evidence/convergence/anomaly-correlation-2026-12-04.json`
- `evidence/e2e/transport-dtn-2026-12-04.json`
- `evidence/browser-release/senda-eye-embed-browser.json`
- `evidence/web/production-headers-2026-12-04.json` (pre-fix)
- `evidence/web/production-headers-2026-12-04-post-fix.json` (post-fix verificado)

## 4. Qué demuestra cada artefacto

| Artefacto | Demuestra | No demuestra |
|---|---|---|
| `anomaly-correlation-2026-12-04.json` | Cadena transporte → evento → confianza → resumen | Veracidad del incidente |
| `transport-dtn-2026-12-04.json` | Ciclo A→relé→B con SQLite WAL en loopback | Radio, campo, hardware |
| `senda-eye-embed-browser.json` | Renderizado same-origin y bloqueo cross-origin en Chromium | Despliegue en Vercel |
| `production-headers-2026-12-04.json` | Cabeceras reales de producción antes del fix | Que el fix esté desplegado |
| `production-headers-2026-12-04-post-fix.json` | Cabeceras reales de producción después del fix | Renderizado en móvil físico |

## 5. Pendiente de ejecutar en CI

- `build (22.x/24.x)`
- `senda`, `senda-adversarial`, `senda-pci`
- `coverage`
- `investor-next`
- `Browser release QA` y `trilingual-browser-smoke`

Los resultados finales se enlazan en la PR de este ciclo.
