# ADR-0005 · Ámbitos de ejecución y veracidad de sondas/identidad

**Estado:** aceptada (UF-03). **Fecha:** 2026-12-05.

## Contexto

La auditoría de UF-02 detectó tres problemas:

1. El adaptador en proceso declaraba `peerIdentityVerified: true` sin verificar ninguna identidad.
2. La evidencia no distinguía una sonda de software en proceso de una sonda de red real.
3. `transferEvidence` (helper histórico) declaraba identidad de par por el hecho de haber transferido.

## Decisión

1. Cada adaptador declara:
   - `executionScope`: `IN_PROCESS_HANDOFF`, `HTTP_JSON`, `WEBHOOK`, `MQTT_BROKER`, `CAP_MESSAGE`;
   - `networkScope`: `IN_PROCESS`, `LOOPBACK_NETWORK`, `EXTERNAL_NETWORK`.
2. La evidencia incluye `scope.networkScope` y `scope.executionScope`; `scope.domain` conserva el
   dominio de red.
3. Una sonda en proceso devuelve `peerIdentityVerified: false`. Solo se declara identidad de par si
   el extremo devuelve una atestación explícita (`identity.verified === true` con método).
4. El runtime usa `verifiedTransferEvidence`, que exige `peerIdentityVerified` explícito. El helper
   histórico `transferEvidence` se conserva por compatibilidad, marcado como optimista.
5. Una entrega solo se confirma (`confirmedDelivery`) si:
   - `ok === true`, `delivered === true`,
   - el estado no es ACCEPTED/QUEUED/DEFERRED/IN_TRANSIT/PROBED,
   - hay recibo/transferencia verificada, o es un handoff en proceso.
   En caso contrario se registra `DELIVERY_UNCONFIRMED` y **no** se marca DELIVERED.
6. Un PUBACK de MQTT prueba que el broker aceptó el paquete, no que el dispositivo final lo recibió.

## Consecuencias

- Las pruebas de auditoría cubren: sonda en proceso, sonda HTTP real con/sin atestación, timeout,
  enlace caducado y `delivered` sin recibo.
- El operador ve el ámbito real en cada recibo.
- Siguen sin existir firmas de recibo; una atestación puede ser falsa si el extremo miente.
