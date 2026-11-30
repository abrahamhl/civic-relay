# AGENTS.md — reglas para cualquier agente de programación (OpenCode, DeepSeek, Claude, Codex…)

Este fichero manda sobre cualquier otro prompt de agente del repositorio. Las reglas de veracidad
del fundador están en [`CLAUDE.md`](CLAUDE.md) y también son obligatorias.

## Reglas innegociables

1. **Nunca hagas push a `master`.** Una rama por tarea: `fix/<ID>-<slug>` o `feat/<ID>-<slug>`. Una PR por tarea.
2. **Solo pnpm.** No crees `package-lock.json` ni `yarn.lock`. No añadas dependencias sin justificarlo en la PR.
3. **No borres, saltes ni debilites tests.** No bajes umbrales de cobertura ni de mutación. Si un test falla, arregla la causa.
4. **Ningún dato sin fuente.** Si no existe: `null` y «no medido». Toda simulación se etiqueta (`basis: 'SIMULATION'` o equivalente).
5. **No inventes** APIs, endpoints, acuerdos, certificaciones, clientes ni resultados. No escribas «MEDIDO» sobre una autoprueba en memoria.
6. Antes de abrir la PR ejecuta y pega la salida en la descripción:
   ```bash
   pnpm install --frozen-lockfile && pnpm build && pnpm type-check && pnpm test
   ```
7. Si tocas `packages/senda/src`, ejecuta `node packages/senda/scripts/sync-web.mjs` y sube también la copia web.
8. **No despliegues.** No toques secretos. No reescribas el historial de Git. No fuerces pushes.
9. Si una tarea necesita hardware, credenciales, acuerdos o una decisión humana: **para** y escribe `BLOCKED: <motivo>` en la PR.
10. Commits pequeños (≤ 400 líneas de diff salvo renombrados o datos) y mensaje con el ID de la tarea.

## Interruptores de seguridad que no se pueden encender en una PR

- `REMOTE_COMMANDS_PUBLIC_ENABLED` (`packages/senda/src/remote-command.mjs`) debe seguir en `false` hasta que exista una PKI institucional.
- Los TLE ilustrativos no se pueden renombrar a «auténticos»: `parseTle` exige checksum salvo `allowIllustrative`.

## No crees más agentes

En `.opencode/agents` ya hay más de 40. Trabaja con un ejecutor y un revisor.

## Documento de referencia

`docs/audits/AUDITORIA_DD_2026-11-30.md`: defectos con ID, tareas y criterios de aceptación.
