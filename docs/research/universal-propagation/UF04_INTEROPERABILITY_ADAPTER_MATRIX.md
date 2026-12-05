# UF-04 · Matriz de interoperabilidad y participación de infraestructura externa

**Estado:** investigación aplicada. Solo se marca IMPLEMENTADO lo que ejecuta una operación real.

| Infraestructura | Cómo participa sin SENDA | Estado | Siguiente paso real |
|---|---|---|---|
| Gateway HTTP genérico | POST JSON/CAP, sonda GET | IMPLEMENTADO (loopback) | probar contra gateway real con auth |
| Broker MQTT | publicar/suscribir, CONNACK/PUBACK | IMPLEMENTADO (broker local mínimo) | Mosquitto/EMQX con TLS/auth |
| Bridge MQTT↔HTTP | traducir topic a POST | PROTOTIPO (gateway de transporte) | bridge dedicado con reintentos persistentes |
| Reverse proxy | terminación TLS, cabeceras, ruta | NO IMPLEMENTADO | despliegue con Nginx/Caddy y evidencia |
| Relay de red | reenvío TCP/UDP | NO IMPLEMENTADO | evaluar seguridad y abuso |
| Enterprise gateway | APIs corporativas, colas | NO IMPLEMENTADO | acuerdo + credenciales (BLOCKED sin ellos) |
| Dispositivo gestionado | agente MDM, cola local | PARCIAL (Device Assist, apagado público) | decisión de PKI y consentimiento |
| Agente edge Linux | proceso local + cola durable | PROTOTIPO (runtime Node) | empaquetado systemd y permisos |
| API externa | webhook/consulta | IMPLEMENTADO (webhook) | API real con contrato y cuotas |
| Servicio de traducción | cambio de protocolo/semántica | PARCIAL (CAP, MQTT, HTTP) | LoRaWAN/BLE/satélite reales |

## Reglas

- No se añade un adaptador por registrar un nombre; debe ejecutar su operación.
- Una simulación se etiqueta; un loopback no es Internet.
- Sin credenciales/acuerdos, la tarea queda `BLOCKED:` y no se inventa integración.

## Prioridad de implementación

1. MQTT real (Mosquitto/EMQX) con TLS y auth.
2. Reverse proxy + cabeceras de identidad verificable.
3. LoRaWAN (gateway real) y BLE (hardware).
4. Satélite (API/proveedor) y gateway industrial (Modbus/OPC-UA).
5. Agente Linux gestionado con cola durable y actualización firmada.
