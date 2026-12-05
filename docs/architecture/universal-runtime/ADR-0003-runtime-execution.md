# ADR-0003 · Runtime execution, receipts and recovery

**Status:** Accepted (UF-02, 2026-12-05).

## Context

A plan is not a delivery. The previous work could plan across protocols but did not execute a
segment, record a receipt, or adapt after a link failed. The runtime must not assume that the planned
path remains available.

## Decision

Implement `createPropagationRuntime` with:

1. A plan of ordered **steps**: `transform` or `forward`.
2. For each forward:
   - re-read the link from the connectivity graph;
   - require an executable state (PROBED/CONNECTED, real evidence);
   - resolve an adapter by `protocol` + `transportType`;
   - execute the adapter;
   - emit `ACTIVE_PROBE` (accepted/failed) or `VERIFIED_TRANSFER` (delivered);
   - update the link state from the observation;
   - create a `senda.delivery-receipt/v1` with BLAKE2b hash.
3. For each transform:
   - apply `senda.information/v1` transformation history;
   - a lossy transform must declare `fieldsLost`; otherwise fail with
     `LOSSY_WITHOUT_DECLARED_LOSS`.
4. Delivery:
   - `DELIVERED` only when the adapter returns `delivered: true` and the final link reaches the
     target;
   - `ACCEPTED`/`QUEUED` is not delivery;
   - `DEFERRED` if no executable path remains; the object is queued.
5. Recovery:
   - on a failed or unavailable segment, re-plan from the current node;
   - `maxRecoveries` bounds the loop;
   - recovery plans are recorded in the result.

## Receipt model

```text
senda.delivery-receipt/v1
  id (BLAKE2b-256 of canonical subject)
  objectId, linkId, fromNodeId, toNodeId, protocol, adapterId
  status, delivered, at, latencyMs
  evidence (senda.evidence/v1)
  result (error/receipt reference)
```

Receipts prove **record integrity**, not actor authenticity. Signatures are a future layer; do not
present a receipt as an institutional signature.

## Consequences

Positive:

- A runtime attempt has an auditable trail.
- A failure can be recovered without restarting from the origin.
- In-process execution can be demonstrated without pretending it is a network.

Negative / costs:

- The runtime is local; it has no distributed consensus, durable queue or cross-process receipt
  exchange yet.
- Adapter semantics (accepted vs delivered) must be honest; the runtime trusts the adapter's
  `delivered` flag, so adapter tests are security-relevant.
- A failed adapter may leave the link UNAVAILABLE until re-probed.

## Enforcement

- `packages/senda/tests/propagation-runtime.test.mjs` covers direct execution, multi-segment
  transformation, recovery, deferral, lossy-without-loss failure and a real loopback HTTP transfer.
