# UF-04 · Orquestación remota de infraestructura y capacidades

**Estado:** arquitectura y límites; no hay despliegue remoto real.

## Principio

La unidad no es «la app SENDA», sino la **capacidad** que un participante puede ejercer ahora:
recibir, transformar, almacenar, reenviar, descubrir, actuar. Un router, un broker, un vehículo o
un servidor pueden participar sin instalar SENDA.

## Plataformas y máxima capacidad honesta

| Plataforma | Capacidad potencial | Límite real |
|---|---|---|
| Android gestionado | cola local, notificaciones, BLE/Wi-Fi | permiso del SO, MDM, primer plano |
| Linux | agente, cola durable, HTTP/MQTT, systemd | root/permisos, hardening |
| Gateway industrial | Modbus/OPC-UA/CAN | segmentación, seguridad OT |
| Vehículo | telemetría, store-carry-forward | bus propietario, homologación |
| Router | reenvío, DNS, DHCP, firewall | firmware, acceso administrativo |
| Edge computer | transformación, caché, cómputo | energía, mantenimiento |
| Servicio externo | API, webhook, CAP | acuerdo, credenciales, cuotas |

## Modelo de agente desplegable

1. Identidad del dispositivo y del titular (PKI pendiente de decisión).
2. Política firmada por el titular (acciones permitidas, vigencia).
3. Orden firmada por autoridad acreditada y no revocada.
4. Puente nativo verificado para acciones físicas; si falta, estado `AWAITING_OS_PERMISSION_OR_GESTURE`.
5. Auditoría encadenada y revocación inmediata.

`PUBLIC_DEVICE_ASSIST_ENABLED` sigue en `false`: en compilaciones públicas solo se declara cola local
de estado, nunca actuación remota.

## Comparación

| Enfoque | Ventaja | Límite |
|---|---|---|
| MDM tradicional | inventario y políticas | no modela propagación ni evidencia |
| Agente propietario | control total | ecosistema cerrado |
| Zero-trust / mTLS | identidad fuerte | requiere PKI y operación |
| Este modelo | capacidades heterogéneas + evidencia | sin PKI ni despliegue real aún |

## Huecos

- No hay PKI ni emisión de credenciales.
- No hay aprovisionamiento remoto ni actualización firmada.
- No hay pruebas en dispositivos reales.
- No hay análisis de abuso de capacidades de actuación.
