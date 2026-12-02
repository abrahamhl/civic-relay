# Investigación de frontera para un comité de certificación · 02-12-2026

**Autor:** Claude (Asistente de Orquestación Senior), por encargo del fundador.
**Naturaleza:** investigación. **No** es un sistema operativo ni está certificado. **No** se afirma conformidad con el ENS, las guías CCN-STIC, ICD 203 ni ninguna otra norma: esas normas se citan como referencia de formato y rigor, y la conformidad solo la puede declarar el organismo competente.
**Principio de gobierno:** los límites de uso los fija un comité certificado, no el equipo. Por eso cada módulo devuelve `committeeReview`, la lista de las decisiones que le corresponden.
**Criterio de diseño:** las entidades son zonas, infraestructuras, eventos, fuentes y seudónimos. Ningún módulo identifica, perfila ni rastrea a una persona.
**Pantalla:** `/senda/inteligencia` · **Pruebas:** `packages/senda/tests/frontier-intel.test.mjs` (15) · **E2E:** `investor-next/scripts/senda-inteligencia-e2e.mjs`.

## 0. Formato de salida: el dictamen analítico (`analytic-dictamen.mjs`)

Toda conclusión se emite como un dictamen con estos elementos:
1. La pregunta y el hallazgo.
2. Un **término de estimación** según las siete bandas de probabilidad de ICD 203 (ODNI, 2015), traducidas.
3. Las fuentes con **calificación del Almirantazgo** (A–F × 1–6, ya en `intel-core.mjs`).
4. Una **confianza derivada**, nunca elegida a mano: ALTA solo con ≥ 2 raíces independientes A/B 1–2. Una afirmación **en disputa** no pasa de MODERADA.
5. Los supuestos, las alternativas y las decisiones reservadas al comité.
6. Una **cadena de custodia**: SHA-256 del contenido canónico enlazado con el dictamen anterior.

Tipos de estimación: probabilidad, intervalo o comprobación determinista. Sin fuentes no hay estimación (`SIN_BASE`).

Pruebas: límites exactos de las bandas; la confianza derivada (dos copias de una agencia no dan ALTA); la disputa limita la confianza; cualquier alteración o reenlace de un dictamen rompe la cadena.

## 1. Los que faltan: captura-recaptura sobre bocetos (`capture-recapture.mjs`)

- **Problema:** el censo cuenta a quien respondió; el rescate necesita saber cuántos faltan.
- **Antecedentes:** Lincoln-Petersen; Chapman (1951); varianza de Seber (1970). En estimación de víctimas con varias listas trabaja, por ejemplo, el Human Rights Data Analysis Group.
- **Aporte:** aplicar el método sobre bocetos HyperLogLog fusionables, sin red y sin juntar listas de seudónimos.
- **Resultados medidos** (400 ensayos simulados, N = 2000, canales al 45 % y al 50 %):
  - sesgo medio +2,1 %;
  - cobertura del IC del 95 % del total: 99,8 %;
  - cobertura del IC del 95 % de los que faltan: 100 %;
  - error absoluto medio: 10,4 %;
  - ancho del IC: ±45 % del total.
  - Contar solo a quien respondió subestima el total en más de un 20 %.
- **Error corregido durante la investigación:** la primera versión infravaloraba la varianza (cobertura del 71 %) porque no propagaba el error de la intersección por inclusión-exclusión. Se corrigió con el método delta.
- **Conclusión demostrada:** con bocetos de 256 B, el estimador está calibrado pero es impreciso. Para priorizar el rescate, el punto de coordinación necesita bocetos mayores. Es una decisión de diseño pendiente de validar.
- **Para el comité:**
  - independencia de los canales (con canales correlacionados el total se subestima, y una prueba lo documenta);
  - que la población esté cerrada durante la ventana;
  - umbral de solapamiento;
  - uso solo para priorizar, nunca para dar por desaparecida a nadie.

## 2. Antenas falsas o clonadas (`rogue-cell-detector.mjs`)

- **Problema:** una estación base falsa (IMSI catcher) imita el identificador de una celda real.
- **Antecedente:** SeaGlass (Ney et al., PETS 2017).
- **Aporte:** contraste de verosimilitud entre «un transmisor» y «dos con el mismo identificador», con modelo de pérdida log-distancia y asignación iterativa de las medidas. Además, una regla de imposibilidad espacial.
- **Resultados medidos (simulación):**
  - con la semilla de las pruebas: ≥ 22 de 25 detecciones y ≤ 2 de 25 falsas alarmas;
  - en validación con otra semilla: **91 de 100 clones detectados y 0 de 100 falsas alarmas**.
  - La primera versión, con cortes rectos por un eje, detectaba 19 de 25; se mejoró y se volvió a validar fuera de muestra.
- **Para el comité:** umbral del cociente de verosimilitud; η y alcance por entorno; procedimiento de confirmación con el operador o el regulador. Una marca es una alerta para revisión, no una acusación.

## 3. IA que no inventa: puerta de atribución (`attribution-gate.mjs`)

- **Problema:** un modelo de lenguaje puede inventar cifras al resumir boletines de emergencia.
- **Antecedente:** evaluación de atribución AIS (Rashkin et al., 2021) y generación con citas.
- **Aporte:** regla mecánica independiente del modelo y sin otra IA de juez. Cada campo debe señalar el tramo exacto del texto fuente que lo contiene, y toda cifra de la salida ausente en la fuente se marca como inventada.
- **Resultados:** 500 de 500 alteraciones aleatorias de una cifra detectadas. Un campo sin cita nunca es publicable.
- **Para el comité:** qué campos pueden mostrarse con verificación parcial y si las cifras de víctimas o evacuaciones exigen revisión humana.

## 4. Campañas coordinadas (`coordination-detector.mjs`)

- **Problema:** bulos coordinados en plena emergencia («se ha roto la presa»).
- **Antecedentes:** MinHash (Broder, 1997); LSH; detección de comportamiento inauténtico coordinado.
- **Aporte:** aplicación a reportes ciudadanos sin red, con una regla de sincronía por claves distintas dentro de una ventana.
- **Resultados:** LSH recupera ≥ 95 % de los pares similares del cálculo exacto. La campaña simulada (25 textos de 25 claves) se marca como un único grupo, y un aviso real reenviado por pocas claves no se marca.
- **Para el comité:** umbral de similitud, número mínimo de claves y ventana. Un grupo marcado nunca se borra automáticamente.

## 5. Grafo de evidencia (`evidence-graph.mjs`)

- **Problema:** ¿por qué creemos algo, con cuántas fuentes de verdad independientes y quién lo contradice?
- **Antecedentes:** ontologías de análisis (Palantir Gotham como referencia del sector) y sistemas de mantenimiento de la verdad (ATMS, de Kleer, 1986).
- **Aporte:**
  - independencia por **linaje de la fuente**: dos periódicos que copian a una agencia cuentan como una raíz;
  - justificación mínima, con una observación por raíz;
  - contradicciones visibles sin elegir ganador;
  - estados CONFIRMED_INDEPENDENT, SINGLE_ROOT y CONTESTED.
- **Resultados:** 100 grafos aleatorios contra un cálculo de raíces por fuerza bruta, sin discrepancias.
- **Para el comité:** número de raíces para dar algo por confirmado y qué predicados admiten un solo valor verdadero.

## 6. Conclusiones aplicables al alcance de SENDA

1. **El censo «Estoy bien» se convierte en una cifra operativa de «los que faltan»**, pero hacen falta bocetos mayores en el punto de coordinación. Siguiente experimento: medir el ancho del IC con bocetos de 1, 4 y 16 KB.
2. **El grafo de evidencia y el dictamen son la capa de presentación al 112**: cada estado de una infraestructura viene con sus raíces, sus contradicciones y su cadena de custodia.
3. **La puerta de atribución permite usar modelos de lenguaje sin delegarles la verdad.** Es condición previa para cualquier asistente de IA en la sala.
4. **El detector de antenas y el de campañas son defensa del propio sistema**: protegen a la población que usa SENDA frente a la suplantación y la desinformación.

## 7. Lo que no está hecho

- Sin datos de campo: todos los escenarios son simulados.
- Sin revisión independiente de las pruebas y sin búsqueda de patentes.
- Sin evaluación de impacto en protección de datos (EIPD) de estas capacidades, que el comité debería exigir antes de cualquier piloto.
