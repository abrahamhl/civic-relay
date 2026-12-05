# ADR-0001 · Separate connectivity from protocol compatibility

**Status:** Accepted (UF-02, 2026-12-05).
**Supersedes:** the implicit UF-01 planner assumption that matching interfaces imply a usable path.

## Context

UF-01 planned over capability descriptors. Two participants with compatible egress/ingress and a
transformation were treated as connected. That is useful for capability discovery, but it is not
network reachability: the link may not exist, may be down, may be simulated, may have expired, or may
be observed by nobody.

The audit requirement (P0-A) is explicit: create a connectivity model and evaluate it independently
from protocol compatibility.

## Decision

1. **Capabilities** answer “can this participant emit/receive/transform?”.
2. **Links** answer “is there a path, with what state and evidence?”.
3. The canonical runtime planner (`propagation-planner.mjs`) forwards only over links from a
   `connectivity-graph`.
4. A compatible pair with no link produces `NO_ADMISSIBLE_PATH`.
5. Planning policies decide which link states are admissible:
   - `PLANNING`: OBSERVED/PROBED/CONNECTED (and DEGRADED if enabled);
   - `EXECUTABLE`: PROBED/CONNECTED only, real evidence only;
   - `SIMULATION`: allows SIMULATED/DECLARED, always labelled;
   - `DISCOVERY`: allows discovered/declared for inventory, never execution.
6. The UF-01 `gateway-fabric.planPropagation` remains for compatibility but is not used by the runtime
   or the operator execution page.

## Link model

```text
senda.link/v1
  id, fromNodeId, toNodeId, protocol, transportType, direction
  state: DECLARED | DISCOVERED | OBSERVED | PROBED | CONNECTED | DEGRADED | UNAVAILABLE | EXPIRED | SIMULATED
  latencyMs, bandwidthBps?, reliability?, failureDomain?, domainAvailability?
  observedAt, expiresAt?, availabilityWindow?, conditions?
  evidence: senda.evidence/v1
```

State and provenance must agree. `CONNECTED` requires `VERIFIED_TRANSFER`; `PROBED` requires
`ACTIVE_PROBE`; `OBSERVED` requires a passive observation or external attestation; `DECLARED` requires
a declaration; `SIMULATED` requires simulation. A state cannot be promoted above its evidence.

## Consequences

Positive:

- No false “connected” result from protocol matching.
- Plans expose link IDs, states and provenance.
- Runtime can refuse to execute an unprobed link.
- The operator page can show the exact difference between declared, simulated and real.

Negative / costs:

- More data to maintain (links + evidence).
- Existing UF-01 demo/tests needed a new path; the legacy planner remains for compatibility.
- A complete deployment needs a discovery/probe process to create links.

## Alternatives considered

| Alternative | Why rejected |
|---|---|
| Keep interface matching and add a boolean `reachable` | Still hides evidence and state; impossible to audit. |
| Use only global end-to-end probes | Does not model multi-domain links or per-segment states. |
| Treat all links as equally real | Repeats the synthetic `LIVE_PROBE` problem. |

## Enforcement

- `packages/senda/tests/propagation-planner-connectivity.test.mjs` asserts that compatible nodes with
  no link produce no route, and that simulated/declared links are rejected by the executable policy.
- `packages/senda/tests/connectivity-graph.test.mjs` asserts state/provenance compatibility and expiry.
