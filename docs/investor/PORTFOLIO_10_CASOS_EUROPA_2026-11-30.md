# SENDA · Portafolio de 10 casos para Europa (defensa y protección civil)

**Fecha:** 2026-11-30
**Estado:** portafolio de I+D para financiación. **No hay subvención, contrato, convenio ni certificación concedidos.**
**Página viva:** `/senda/europa` · **Datos:** `investor-next/public/senda/data/defense-cases.json`
**Regla:** cada caso separa lo que está **resuelto en código**, lo que es **referencia ejecutable**, lo que es **prototipo/simulación** y lo que exige **socio, campo o certificación**. No se inventan importes ni resultados.

## 0. Resumen

| Grupo | Nº | Lectura |
|---|---:|---|
| Resuelto / referencia | **3** | 1 algoritmo resuelto y 2 referencias ejecutables con pruebas |
| Prototipo / simulación / parcial | **4** | Hay código y escenarios, falta campo o certificación |
| Socio / campo / brecha | **3** | Sin socio satelital, sin calibración real o sin criptografía PQ |

La propuesta a un organismo no es «financie una app». Es: **financie la maduración de 10 capacidades críticas, con hitos verificables, piloto y revisión independiente.** Lo que ya existe se puede enseñar; lo que falta se dice.

## 1. Los 10 casos

### 1. C2 offline con custodia y plazo · `PROTOTIPO_EN_CODIGO`
- **Problema:** cuando cae la red, la cadena de mando civil queda ciega y no se sabe quién tiene cada mensaje.
- **Por qué Europa:** protección civil y defensa necesitan un canal degradado con trazabilidad, no otro chat.
- **Resuelto hoy:** flujo temporal max-flow/min-cut, custodia ECDSA P-256, redundancia con plazo, Reed-Solomon y probabilidad de entrega bajo contactos inciertos (grupos correlacionados + Monte Carlo); 36 pruebas nuevas; laboratorio SE⇄NL⇄ES.
- **Brecha:** radio real, energía, adversario y prueba con una mula.
- **Siguiente hito:** piloto de campo con dos Android y una mula; JSON de evidencia validado.
- **Evidencia:** `temporal-flow.mjs`, `contact-uncertainty.mjs`, `custody-receipt.mjs`, `deadline-redundancy.mjs`, `RESOLUCION_2026-11-30_SIN_COBERTURA_Y_CUSTODIA.md`, `RESOLUCION_2026-11-30_INCERTIDUMBRE_CONTACTOS.md`.
- **Encaje:** Horizon Europe Cluster 3 (SSRI), UCPM, EDF.

### 2. Puente autenticado 112 / CAP Actual / EMSI / NG112 · `REFERENCIA_EN_CODIGO`
- **Problema:** los reportes que no llegan al 112 no existen para la sala; integrarlos sin autenticidad sería peligroso.
- **Resuelto hoy:** caso reproducible reporte→CAP Exercise/Restricted→auditoría SHA-256; CAP Actual bloqueado; EMSI mapeado, no validado.
- **Brecha:** adaptador institucional autenticado, CAP Actual, EMSI/NG112, convenio y certificación.
- **Siguiente hito:** piloto 30/60/90 con un organismo observador y un adaptador firmado por la autoridad.
- **Evidencia:** `scripts/demo-112-case.mjs`, `interop.mjs`, `PILOTO_112_2026-11-30.md`, `/senda/112`.
- **Encaje:** UCPM, CEF Digital, Horizon Europe Cluster 3.

### 3. Criptografía post-cuántica y agilidad · `NO_RESUELTO_DISENO`
- **Problema:** P-256 protege hoy, pero un adversario cuántico futuro puede cosechar y descifrar después.
- **Resuelto hoy:** envelope E2EE P-256/ECDH/ECDSA/AES-GCM y pruebas.
- **Brecha:** ML-KEM/ML-DSA verificados, envelope híbrido, rotación, Keystore/StrongBox y revisión criptográfica.
- **Siguiente hito:** diseño de suite híbrida v3 + integración de biblioteca auditada + vectores de prueba.
- **Evidencia:** `envelope.mjs`.
- **Encaje:** Horizon Europe Cluster 3, EDF, ESA.

### 4. Integridad GNSS y defensa ante spoofing · `PROTOTIPO`
- **Problema:** una posición falsa en una emergencia es peor que no tener posición.
- **Resuelto hoy:** módulo de integridad GNSS y catálogo de constelaciones con fuentes.
- **Brecha:** jamming/spoofing real, receptores compatibles, OSNMA y certificación.
- **Siguiente hito:** laboratorio RF con grabaciones reales y receptor compatible.
- **Evidencia:** `gnss-integrity.mjs`, `satellites.mjs`.
- **Encaje:** ESA, Horizon Europe, EDF.

### 5. Balizas de pasarela firmadas y anti-replay · `REFERENCIA_EN_CODIGO`
- **Problema:** una pasarela falsa puede captar tráfico o negar servicio.
- **Resuelto hoy:** baliza ECDSA P-256 con tarjeta esperada, caducidad, nonce anti-replay y geocerca; 6/6 pruebas.
- **Brecha:** radio real, jamming, colusión y hardware.
- **Siguiente hito:** integrar en Android/ESP32 y probar con un atacante controlado.
- **Evidencia:** `signed-beacon.mjs`, `signed-beacon.test.mjs`.
- **Encaje:** EDF, Horizon Europe Cluster 3, NIS2.

### 6. Satélite/NTN y puente EUCCS/IRIS² · `REQUIERE_SOCIO`
- **Problema:** el satélite directo al móvil depende de hardware, espectro y operador; no es ubicuo.
- **Resuelto hoy:** catálogo de plataformas con fuentes y planificador de contactos en el grafo temporal.
- **Brecha:** terminal, operador, espectro, API y pruebas de enlace reales.
- **Siguiente hito:** acuerdo con operador/ESA y banco de pruebas NTN; medir latencia y disponibilidad.
- **Evidencia:** `satellites.mjs`, `temporal-flow.mjs`, `PROCUREMENT_GAP_2026.md`.
- **Encaje:** ESA, IRIS², EUCCS, Horizon Europe.

### 7. Calibración real BLE / Wi-Fi Direct / acústico · `PENDIENTE_CAMPO`
- **Problema:** las probabilidades de portador son hipótesis; sin campo no hay promesa defendible.
- **Resuelto hoy:** kit de campo, validador de evidencia, simulador tri-país y push-on-ingest medido en localhost.
- **Brecha:** dos Android reales, radios reales, mula, trazas WAN y revisión independiente.
- **Siguiente hito:** ejecutar `SE_NL_REAL_TEST_KIT.md` y publicar el JSON validado.
- **Evidencia:** `docs/field/SE_NL_REAL_TEST_KIT.md`, `validate-field-evidence.mjs`, `tri-country-lab.mjs`.
- **Encaje:** UCPM, Horizon Europe, CEF Digital.

### 8. Rutas con presupuesto de energía para mulas y drones · `RESUELTO_EN_CODIGO`
- **Problema:** la mejor ruta no es la más corta; es la que cabe en la batería.
- **Resuelto hoy:** flujo máximo con coste lineal por byte y presupuesto; camino barato antes que caro; 17/17 pruebas de flujo temporal.
- **Brecha:** consumo real por radio/mula y validación de campo.
- **Siguiente hito:** medir J/byte en BLE/Wi-Fi Direct y calibrar con una mula real.
- **Evidencia:** `temporal-flow.mjs` (`temporalEnergyFlow`), `temporal-flow.test.mjs`.
- **Encaje:** EDF, Horizon Europe, ESA.

### 9. Localización bajo escombros e interior · `SIMULADO`
- **Problema:** bajo escombros no hay GPS; el móvil de la víctima puede no tener red.
- **Resuelto hoy:** modelos de localización, AR y CSI con etiquetas de incertidumbre; escenarios reproducibles.
- **Brecha:** calibración con escombros reales, falsos positivos y validación independiente.
- **Siguiente hito:** banco de pruebas con escombros controlados y receptor CSI; publicar errores.
- **Evidencia:** `rubble.mjs`, `through-wall.mjs`.
- **Encaje:** UCPM, Horizon Europe, EDF.

### 10. Evidencia y cumplimiento para compra europea · `PARCIAL`
- **Problema:** un organismo no compra un prototipo sin trazabilidad, seguridad y cumplimiento.
- **Resuelto hoy:** cadena de auditoría SHA-256, procedencia de release, pruebas y límites declarados.
- **Brecha:** ENS/ENI, NIS2, CRA, SBOM completo, análisis de terceros y certificación.
- **Siguiente hito:** auditoría independiente y matriz de cumplimiento con un organismo piloto.
- **Evidencia:** `interop.mjs`, `evidence/proof/proof-2026-11-29.json`, `DEPENDENCY_AND_LICENSE_AUDIT.md`.
- **Encaje:** CEF Digital, Horizon Europe, NIS2.

## 2. Qué se puede financiar sin mentir

Un programa europeo puede financiar **maduración**, no una promesa:
1. **Campo y calibración** (caso 7): dos Android, radios, mula, WAN, intervalos de confianza.
2. **Adaptador 112 autenticado** (caso 2): convenio, CAP Actual, EMSI, NG112, certificación.
3. **Criptografía PQ** (caso 3): suite híbrida auditada, Keystore, vectores y revisión.
4. **Pasarelas firmadas y anti-spoofing** (caso 5): hardware, atacante controlado, RF.
5. **Satélite/NTN** (caso 6): operador, terminal, ventanas de contacto y medidas.
6. **Energía** (caso 8): J/byte medidos, batería y mula/dron.
7. **Rescate** (caso 9): escombros controlados, CSI, falsos positivos.
8. **Cumplimiento** (caso 10): ENS/NIS2/CRA, SBOM y auditoría independiente.

## 3. Lo que NO se afirma

- No hay subvención, contrato, convenio ni certificación concedidos.
- No hay CAP Actual, conexión al 112, EMSI/NG112 validado ni aviso público automático.
- No hay criptografía post-cuántica implementada; es una brecha de diseño.
- No hay medición real BLE/Wi-Fi Direct/WAN, ni prueba con mula, ni validación bajo escombros.
- No hay acuerdo con Motorola, Airbus, AirDefense, ESA, IRIS², EUCCS ni la UE.
- No se prometen «millones»: se ofrece un portafolio con hitos, evidencia y brechas para que un organismo decida financiar la maduración.

## 4. Por qué este portafolio es serio

- Cada caso tiene **un problema complejo**, un **activo existente**, una **brecha declarada** y un **hito medible**.
- Tres casos ya tienen **código/pruebas** que se pueden ejecutar; el resto tiene diseño, módulos parciales o simulaciones, no una diapositiva.
- La página `/senda/europa` y el JSON permiten que un evaluador vea el estado sin que se lo cuenten.
- El siguiente paso no es «más marketing»: es un piloto con un organismo, un socio satelital o una revisión independiente.

## 5. Referencias internas

- `docs/research/PROCUREMENT_GAP_2026.md` (qué compran los Estados y qué falló).
- `docs/research/RESOLUCION_2026-11-30_SIN_COBERTURA_Y_CUSTODIA.md` (teorema y custodia).
- `docs/research/RESOLUCION_2026-11-29_REDUNDANCIA_CON_PLAZO.md` (redundancia con plazo).
- `docs/research/NL_SE_DEMO_2026-11-30.md` (NL↔SE condicional).
- `docs/product/PILOTO_112_2026-11-30.md` (piloto 30/60/90).
- `docs/field/SE_NL_REAL_TEST_KIT.md` (campo).
- `docs/security/THREAT_MODEL.md`, `DEPENDENCY_AND_LICENSE_AUDIT.md` (seguridad y licencias).

No se citan importes de subvención ni compromisos que no existan.
