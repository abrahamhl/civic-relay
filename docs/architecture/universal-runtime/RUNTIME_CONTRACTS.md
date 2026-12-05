# Runtime contracts

## 1. `senda.evidence/v1`

```js
{
  schema, provenance, producer: { id, kind }, source,
  observedAt, method, scope: { fromNodeId?, toNodeId?, protocol?, linkId?, operation? },
  confidence, expiresAt|null,
  peerIdentityVerified, linkConnected, transferVerified,
  result|null, attestation|null, note|null
}
```

- `kind` ∈ `ADAPTER | OPERATOR | EXTERNAL | TEST`.
- `TEST` never yields real evidence.
- `ACTIVE_PROBE`/`VERIFIED_TRANSFER` require `kind: 'ADAPTER'`.

## 2. `senda.link/v1`

```js
{
  schema, id, fromNodeId, toNodeId, protocol, transportType, direction,
  state, latencyMs, energyJ, costEUR, bandwidthBps|null,
  reliability|null, failureDomain|null, domainAvailability|null, reliabilityBasis|null,
  availabilityWindow|null, observedAt, expiresAt|null, evidence, provenance,
  conditions|null, note|null
}
```

State requirements:

| State | Required effective provenance |
|---|---|
| DECLARED | `DECLARED_CAPABILITY` |
| DISCOVERED | `DISCOVERED_CAPABILITY` |
| OBSERVED | `PASSIVE_OBSERVATION` or `EXTERNAL_ATTESTATION` |
| PROBED | `ACTIVE_PROBE` |
| CONNECTED | `VERIFIED_TRANSFER` |
| DEGRADED/UNAVAILABLE | real observation |
| SIMULATED | `SIMULATION` |

`EXPIRED` is derived from `expiresAt`, never created directly.

## 3. `senda.information/v1`

Semantic identity is deterministic over:
`semanticType + source + destination + createdAtMs + classification + payload`.

Representation and transform history do not change the identity. A lossy transformation must list
`fieldsLost`; it sets `representation.semanticComplete = false`.

## 4. `senda.runtime-plan/v1`

```js
{
  schema, basis, feasible, reason,
  originId, targetId, initialProtocol, targetProtocol,
  best: {
    nodes, protocols, steps, forwards, transforms,
    latencyMs, energyJ, costEUR, hops, lossless,
    reachabilityBasis, transformationBasis, basis,
    evidenceClass, linkStates, provenance
  },
  paths, linkPolicy, exploredStates, explanation
}
```

`steps` are ordered `{kind:'transform'|'forward', ...}`. A forward carries `linkId`; a transform
carries `fromProtocol`, `toProtocol`, `lossless`, `fieldsPreserved`, `fieldsLost`.

## 5. `senda.propagation-execution/v1`

```js
{
  schema, status, basis, objectId, plan, planTargetId,
  executed, receipts, failures, recoveryPlans,
  finalNodeId, finalProtocol, finalObject, queued, summary, explanation
}
```

Status values: `DELIVERED`, `IN_TRANSIT`, `DEFERRED`, `FAILED`, `NO_PLAN`, `INVALID_OBJECT`.

`basis` is `SOFTWARE_EXECUTION` when a forward adapter ran; not a field measurement.

## 6. Adapter contract

```js
{
  id, protocol|protocols, transportType, direction: 'OUT'|'BIDIRECTIONAL',
  executionScope, description?,
  execute({ link, object, representation, now, options }) -> {
    ok, status, delivered, peerIdentityVerified?, linkConnected?,
    latencyMs?, bytesSent?, receiptId?, remoteReceipt?, error?
  },
  probe?({ link, now }) -> { ok, peerIdentityVerified, linkConnected, method?, latencyMs? }
}
```

The runtime maps:
- `delivered: true` → `VERIFIED_TRANSFER`, link `CONNECTED`;
- `ok: true, delivered: false` → `ACTIVE_PROBE`, link `PROBED`;
- `ok: false` → `ACTIVE_PROBE` with failure, link `UNAVAILABLE`.

## 7. Invariants

1. No plan without a connectivity graph.
2. No execution over a DECLARED/SIMULATED link.
3. No `DELIVERED` without adapter confirmation.
4. No lossy transformation without declared `fieldsLost`.
5. No receipt without evidence.
6. A plan is re-evaluated after each segment.
7. A test producer never becomes real evidence.
