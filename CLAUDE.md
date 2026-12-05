# Reglas permanentes del proyecto SENDA / civic-relay

## 1. Veracidad (regla innegociable del fundador)

- **Jamás se inventa un dato.** Ninguna cifra, precio, disponibilidad, porcentaje, fuente, cliente o resultado se presenta si no está medido, calculado con código del repo o respaldado por una fuente citada.
- **Toda simulación se declara como simulación**, en el código (`basis: 'SIMULATION'` o equivalente), en la interfaz, en la documentación y en cualquier respuesta o material para inversores. Una simulación nunca se presenta como resultado real.
- **Un parámetro sin fuente no lleva valor por defecto.** Queda como `null` / «no medido» y el código exige que quien simula lo aporte explícitamente como escenario declarado.
- Si un dato no se puede verificar (red bloqueada, fuente no encontrada), se escribe **«no verificado»** o **«no encontrado»** y se dice qué falta.
- Las afirmaciones de la película y de las presentaciones se comprueban con `node scripts/prove.mjs` antes de publicarse. Si una afirmación depende de algo que no existe en el país del que se habla, se corrige.
- Antes de entregar cualquier trabajo: repasar cada cifra y preguntarse «¿de dónde sale?». Si la respuesta no es «medido», «calculado por este código» o «fuente X», se quita o se etiqueta.

## 2. Forma de trabajar

- Idioma con el fundador: español, directo, sin preguntas innecesarias cuando el objetivo está claro.
- Rama de trabajo: la que asigne cada sesión. No se fuerza el push salvo para reiniciar la rama desde master tras una fusión. Hoja de ruta de la app: `docs/ROADMAP_APP.md`; prompt de trabajo: `docs/prompts/SONNET_SENDA_APP_2026-11-23.md`.
- Pruebas: `node --test packages/senda/tests/*.test.mjs`; copia web con `node packages/senda/scripts/sync-web.mjs`.
- Seguimiento de compromisos: `docs/CUMPLIMIENTO.md` (se revisa cada hora mientras haya trabajo abierto). Cada entrada lleva la hora y el hash del commit que lo respalda; nunca una hora estimada.
- La bóveda de defensa queda separada de las superficies civiles.
- Toda web, página, presentación, vídeo o explicador sigue la skill `.claude/skills/senda-cinematic-web/SKILL.md` (dirección aprobada por el fundador el 20-11-2026; referencia: `/senda/explica`).

## 3. Mandato estratégico de investigación (addendum 2026-12-05)

El alcance de investigación de SENDA no queda limitado por el catálogo comercial actual, las APIs públicas, la estandarización, los acuerdos disponibles ni la hoja de ruta de un fabricante. Investiga el mecanismo subyacente, la física, la literatura, las patentes, las interfaces, los prototipos y los experimentos controlados antes de descartar una vía. Clasifica cada obstáculo como físico, plataforma/hardware, estándar/interoperabilidad, comercial, institucional, legal/seguridad, implementación o incertidumbre científica.

La tesis ampliada es **Universal Opportunistic Information Transport Infrastructure**: infraestructura que descubre, evalúa, compone y utiliza oportunidades de transporte de información a través de medios físicos, digitales, móviles e institucionales heterogéneos, sin asumir conectividad continua ni una malla SENDA preexistente. El mensaje busca su camino. El escenario inicial obligatorio es cero usuarios SENDA cercanos, cero gateways SENDA y ausencia de backend central.

No rebajes la ambición científica por facilidad comercial. Tampoco conviertas hipótesis en capacidades: toda afirmación debe llevar su clase de evidencia y sus limitaciones. Ningún agente puede afirmar que software transmite sin canal físico, que GNSS es uplink, que una ventana orbital equivale a servicio satelital o que detectar RF implica poder usarla.

La investigación de mecanismos no autoriza acceso no consentido, interceptación, interferencia, explotación o manipulación de sistemas ajenos. Los ensayos se realizan en equipos propios, laboratorios aislados o entornos expresamente autorizados. Se conservan íntegramente las reglas de seguridad, privacidad y cumplimiento.

El documento vinculante y detallado es [SENDA Research & Capability Charter](docs/governance/SENDA_RESEARCH_CAPABILITY_CHARTER_2026-12-05.md). La guía didáctica y técnica para el fundador y NotebookLM está en [SENDA NotebookLM Master Sourcebook](docs/learning/SENDA_NOTEBOOKLM_MASTER_SOURCEBOOK_2026-12-05.md).

## 4. Atribución humana e IA

El fundador define misión, problema, ambición, prioridades, redirecciones, restricciones, criterio de producto y aceptación. Los sistemas de IA pueden investigar, programar, probar, auditar y sintetizar. No atribuir al fundador la autoría manual de código generado por IA ni presentar la IA como responsable de la dirección estratégica humana. Registrar contribuciones y gates de revisión. La función del fundador es la de creador, director de producto e investigación y responsable de las decisiones; la certificación y validación de campo requieren especialistas y entidades competentes.
