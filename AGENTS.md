# AGENTS.md — reglas para cualquier agente de programación (OpenCode, DeepSeek, Claude, Codex…)

Este fichero manda sobre cualquier otro prompt de agente del repositorio. Las reglas de veracidad
del fundador están en [`CLAUDE.md`](CLAUDE.md) y también son obligatorias. El mandato de investigación
ampliada está en [`docs/governance/SENDA_RESEARCH_CAPABILITY_CHARTER_2026-12-05.md`](docs/governance/SENDA_RESEARCH_CAPABILITY_CHARTER_2026-12-05.md)
y es obligatorio para todo agente, subagente, modelo y colaborador.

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
9. Si una tarea necesita hardware, credenciales, acuerdos o una decisión humana: **para** y escribe `BLOCKED: <motivo>` en la PR. Continúa con trabajo de investigación, simulación o diseño que no dependa de ese bloqueo.
10. Commits pequeños (≤ 400 líneas de diff salvo renombrados o datos) y mensaje con el ID de la tarea.

## Interruptores de seguridad que no se pueden encender en una PR

- `REMOTE_COMMANDS_PUBLIC_ENABLED` (`packages/senda/src/remote-command.mjs`) debe seguir en `false` hasta que exista una PKI institucional.
- Los TLE ilustrativos no se pueden renombrar a «auténticos»: `parseTle` exige checksum salvo `allowIllustrative`.

## Investigación sin techo comercial — mandato obligatorio

No limites la investigación a APIs públicas, productos comercializados, estándares vigentes, acuerdos ya firmados o capacidades que estén disponibles hoy. Investiga mecanismos físicos, protocolos, interfaces, literatura, patentes, hardware, prototipos y experimentos controlados. La falta de oferta comercial, API o convenio no refuta una hipótesis científica: clasifícala como barrera comercial/institucional y define qué prueba permitiría avanzar.

Aplica siempre el escenario **cero malla SENDA**: cero usuarios cercanos, cero gateways SENDA y sin servidor central. Analiza qué puede operar localmente, qué puede precargarse, qué puede almacenarse/transportarse físicamente y qué exige una oportunidad de contacto futura. No confundas GNSS con uplink, visibilidad satelital con servicio de comunicaciones, detección RF con capacidad de transporte ni presencia de una radio con bearer activo.

Esta libertad de investigación no autoriza acceso, interceptación, interferencia, explotación, manipulación o uso de infraestructura ajena sin autorización. Prototipos en hardware propio, entornos aislados y redes de prueba autorizadas. La seguridad, privacidad, legislación y límites físicos siguen siendo obligatorios.

Consulta el charter para la taxonomía, ecuaciones, niveles de evidencia, arquitectura universal, requisitos de validación y entregables.

## Agentes: no proliferar, pero tampoco bloquear especialización justificada

El inventario de 2026-12-05 contiene 61 definiciones Markdown en `.opencode/agents/`; no significa que estén ejecutándose simultáneamente. **Reutiliza las definiciones existentes por defecto.** La regla anterior de “no crear más agentes” se interpreta como prohibición de proliferación redundante, no como veto absoluto a una nueva especialidad. Solo se añade un agente si el CTO documenta un vacío de competencia, mandato no solapado, archivos de propiedad, contrato de entrada/salida y gate de aceptación; siempre mediante PR.

Toda delegación debe producir un artefacto durable, estado, evidencia, pruebas, limitaciones y handoff. No afirmes que un agente se ejecutó sin log verificable. La matriz de roles es `docs/engineering-corps/MATRIZ_AGENTES.md`. No se ha acreditado un protocolo wire interagéntico propietario: no inventes uno; documenta el mecanismo real de la herramienta y los handoffs Git/Markdown.

## Documento de referencia

`docs/audits/AUDITORIA_DD_2026-11-30.md`: defectos con ID, tareas y criterios de aceptación.
