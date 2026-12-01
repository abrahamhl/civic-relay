# Núcleo de inteligencia y verificación · adaptación del handoff «Zelda» a SENDA (2026-12-01)

El handoff propone una arquitectura de 5 capas (recolección → ontología → entidades/grafo → análisis epistémico →
detección verificada). **Fase 0 hecha**: SENDA es JS/ESM sin dependencias en el núcleo (`packages/senda/src`, copia
exacta en la web y dentro del APK). No se impone otro stack: todo entra como módulos del núcleo, probados.

## Mapa de reutilización
| Capa del handoff | En SENDA antes | Ahora |
|---|---|---|
| Estados epistémicos | `evidence-contract.mjs` (OBSERVADO/SIMULADO/PREDICHO/HIPÓTESIS/NO VERIFICADO) | Se mantiene; `intel-core` añade RAW → VERIFIED_PRIMARY / CORROBORATED / HYPOTHESIS / REFUTED |
| Anti cámara de eco | `source-evidence.mjs` (grafo de dependencias), `cross-source.mjs` | `verificationGate` agrupa por origen canónico y acepta `dependsOn` para reutilizar ese grafo |
| Almirantazgo 6×6 | — | `intel-core.makeStatement` lo exige en dos campos; fuentes de tráfico valoradas (`traffic-feeds.SOURCE_ADMIRALTY`, valoración del analista) |
| Declaraciones FtM | — | `makeStatement`: id SHA-256 determinista (fuente, entidad, propiedad, valor), idempotente |
| ACH (Heuer) | — | `achEvaluate`: inconsistencias ponderadas por diagnosticidad, sensibilidad *leave-one-out*, filas no diagnósticas |
| Red-team gate | — | `redTeamGate`: las N afirmaciones más débiles y qué falta para cerrarlas |
| SSVC + KEV + EPSS | — | `ssvc.mjs` con la **tabla oficial** de CISA (CERT/CC, 36 filas, comprobada fila a fila); `scripts/ssvc-triage.mjs` sobre `pnpm audit` con KEV y EPSS en vivo. EPSS solo contexto (no está en el árbol de CISA) |
| Scope Guard | `NetAllow` (Android), CSP (web) | `createScopeGuard`: pasivo por defecto; activo solo en lista blanca de dominios/CIDR (para el laboratorio: eco GATT, RTT, escáner) |
| Secretos / SCA | CI `senda-security-ci` (gitleaks, osv-scanner, pnpm audit) | + triaje SSVC del resultado |

## Resultado medido hoy
- `cross-spawn` GHSA-ghv9-86vm-4v8m (crítica) → corregido a 7.1.2 (PR #138).
- `qs` CVE-2026-110816: SSVC **track** (no está en KEV; EPSS 0,00418) y aun así corregido: el `package.json` fijaba
  exactamente una versión vulnerable (6.16.0) → 6.16.2. `pnpm audit --prod`: **0 vulnerabilidades**.

## Lo que queda del handoff (y dónde encaja en SENDA)
| Pieza | Encaje | Prioridad |
|---|---|---|
| Resolución de entidades (Splink 4 / Fellegi-Sunter) | Unir avisos y emisores vistos por varias fuentes/sesiones; hoy la fusión de tráfico es por radio y causa | Media |
| Grafo embebido (LadybugDB WASM) | Procedencia multisalto en la sala de decisión | Baja (SQLite/IndexedDB bastan hoy) |
| YARA-X / Sigma / Nuclei / TruffleHog / Semgrep | Cadena de seguridad del propio repo y del relé; Nuclei/BBOT solo con Scope Guard y fuera del núcleo (licencias) | Media |
| STIX 2.1 | Intercambio con CERT/112 junto a CAP | Media |
| Panel de casos (matriz ACH, cola SSVC) | Módulo nuevo en la consola de escritorio | Alta para organismos |
