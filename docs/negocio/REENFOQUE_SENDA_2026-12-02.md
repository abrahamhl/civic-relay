# Reenfoque de SENDA · 02-12-2026

**Autor:** Claude (Asistente de Orquestación Senior), a petición del fundador.
**Regla:** nada inventado. Cada cifra sale de una prueba nombrada o de un fichero de `evidence/`, o se marca como hipótesis.
**Se mantienen todos los módulos.** Reenfocar no es borrar: es decidir qué se enseña primero y qué se vende primero.

## 1. Tesis en una frase

**SENDA es la capa de continuidad cívica cuando caen las redes: alertas oficiales verificables, censo de «estoy bien» y mensaje familiar, de móvil a móvil, sin Internet, cobertura ni SIM, y con garantías comprobables en lugar de promesas.**

Hoy hay 69 pantallas. Para un inversor o un 112 eso diluye el mensaje. El núcleo vendible son tres piezas que se apoyan entre sí:

| Pieza | Para quién | Qué resuelve | Estado |
|---|---|---|---|
| Alertas oficiales sin red (OAL1) | Protección Civil, ayuntamientos | ES-Alert no llega si caen las antenas; una alerta retirada sigue circulando | Software probado; falta clave de un organismo y medir el alcance BLE |
| Censo «Estoy bien» (`welfare-census`) | 112, Protección Civil, eventos masivos | Saber **cuántos** están bien en una zona sin servidor y sin saturar el 112 | Software probado; falta piloto |
| Mensaje familiar con acuse (SNA1, citas a ciegas) | Familias, aseguradoras | «¿Le ha llegado?» sin red, y días de batería | Software probado; falta medir en móviles |

## 2. Los cinco bloqueos de la descentralización sin red

No se afirma que las soluciones sean inéditas: no se ha hecho búsqueda de patentes. Lo que sí se afirma es lo que comprueban las pruebas (`packages/senda/tests/five-blockers.test.mjs`, 13 pruebas con oráculos y contrapruebas).

| Bloqueo | Por qué es duro | Reinterpretación | Garantía probada | Lo que no hace |
|---|---|---|---|---|
| Identidades falsas | Impedirlas sin autoridad es imposible (Douceur, IPTPS 2002) | **Antigüedad como moneda** (`seniority-buffer.mjs`) | Las claves nuevas ocupan ≤ ⌊f·B⌋ sean cuantas sean; cada veterana conserva su parte justa (300 ensayos aleatorios). Con 1000 claves falsas: un almacén normal conserva 0 de 120 mensajes de familias; con antigüedad, 120 de 120 | Frenar a un atacante paciente que gana antigüedad con encuentros reales |
| La hora sin red | Sin NTP todo deriva | **Reloj de testigos** (`witness-clock.mjs`, Marzullo 1984) | Con ≤ f mentirosos, la hora real queda en el intervalo (500 ensayos contra oráculo); sin quórum no da hora | Funcionar sin testigos honestos |
| ¿Cuántos están bien? | Contar sin servidor cuenta doble | **Censo HyperLogLog** de 256 B que se fusiona con máximos (`welfare-census.mjs`) | La fusión es idempotente, conmutativa y asociativa; 10 caminos no cuentan doble; ≥ 180 de 200 ensayos dentro de ±2σ | Autenticar personas (cuenta seudónimos) |
| Privacidad al encaminar | El destino fijo delata a la familia | **Buzones que rotan** (`rotating-mailbox.mjs`) | Mismo buzón en los dos lados, distinto en cada época, uniforme sin la clave (χ²) | Ocultar el tráfico por sonido o radio |
| Nadie activa el relé | Vaciaría su batería | **Relé con suelo de supervivencia** (`survival-relay.mjs`) | Energía ≥ mín(energía previa, reserva) tras cada contacto (2000 cargas aleatorias); el relé ingenuo, en cambio, se come la reserva | Medir julios reales (son declarados) |

Se ven funcionando en `/senda/sinred`, capítulo 07 (E2E en Chromium, escritorio y móvil).

## 3. Retorno más inmediato

1. **Piloto municipal de simulacro**, 30–60 días, con un ayuntamiento o una agrupación de Protección Civil: alerta de simulacro y su retirada por OAL1, con 20–50 voluntarios, desde 1 y desde 5 puntos de siembra, más un censo «Estoy bien». Se mide el alcance, el tiempo hasta la mitad de la población (frente a la predicción t½(k)) y el error del censo. **Coste: los móviles de los voluntarios. Resultado: la primera evidencia física del proyecto.**
2. **Eventos masivos** (conciertos, maratones, romerías), donde la red se satura sin catástrofe: el censo y el mensaje familiar aportan valor cualquier fin de semana. Comprador posible: organizadores y seguridad privada. **Hipótesis sin validar**: no hay contacto con ningún comprador.
3. **Financiación de I+D** con el portafolio ya escrito (`docs/investor/PORTFOLIO_10_CASOS_EUROPA_2026-11-30.md`) más estas cinco garantías.

Lo que **no** cambia el retorno ahora: más pantallas, más simulaciones o más módulos sin campo.

## 4. Valoración calibrada (no un 99 %)

| Dimensión | Confianza | Por qué |
|---|---|---|
| El software hace lo que dice | **95 %** | 1528 pruebas del núcleo, oráculos independientes en las garantías clave, E2E en navegador, CI completa |
| Las garantías matemáticas son correctas | **90 %** | Demostraciones sencillas y contrastadas; falta revisión independiente |
| Funciona en móviles reales | **No medido** | `evidence/field/latest.json` = `PENDING_REAL_DEVICES` |
| Originalidad de la combinación | **No verificada** | Sin búsqueda de patentes; los ladrillos (HLL, Marzullo, HMAC, Disco) son conocidos |
| Hay comprador dispuesto a pagar | **Hipótesis** | Ningún contacto comercial registrado en el repo |

Un 99 % global no se puede defender ante un auditor: dos de las cinco filas están sin medir. Lo que sube esa cifra es el piloto del punto 3.1, no más código.
