# SENDA · Universal Propagation Runtime (UF-02)

**Status:** executable software core + in-process and loopback-HTTP adapters. **Not** a field-validated
network service. **Base:** stacked on PR #168 (UF-01).
**Date:** 2026-12-05.

## 1. What changed

UF-01 introduced a capability model and a multi-segment planner. UF-02 adds the missing execution
foundation:

| Component | File | State |
|---|---|---|
| Evidence provenance | `packages/senda/src/evidence-model.mjs` | Implemented |
| Connectivity graph | `packages/senda/src/connectivity-graph.mjs` | Implemented |
| Universal information object | `packages/senda/src/information-object.mjs` | Implemented |
| Connectivity-first planner | `packages/senda/src/propagation-planner.mjs` | Implemented |
| Adapter registry + runtime | `packages/senda/src/propagation-runtime.mjs` | Implemented |
| In-process adapter | `createMemoryAdapter()` | Real software execution |
| HTTP JSON adapter | `createHttpJsonAdapter()` | Real HTTP; loopback test |
| Runtime benchmark | `packages/senda/scripts/benchmark-propagation-runtime.mjs` | Simulation + software execution |
| Operator page | `/senda/tejido` | Runtime observability/execution |

The UF-01 `gateway-fabric.planPropagation()` remains for backward compatibility and is **not** the
canonical executable planner. The canonical path is `propagation-planner.mjs` + `propagation-runtime.mjs`.

## 2. Non-negotiable distinction

```text
PROTOCOL COMPATIBILITY  = two participants have ingress/egress/transformation capability.
NETWORK REACHABILITY    = a link exists with evidence and state.
```

A compatible pair with no link produces **no route**. The runtime refuses to execute `DECLARED` or
`SIMULATED` links; planning may show them only under an explicit simulation policy.

## 3. Runtime lifecycle

```text
information object
   → requirements
   → capability registry
   → connectivity graph (states + evidence)
   → plan steps (transform / forward)
   → segment execution through adapter
   → receipt + evidence
   → re-plan/defer on failure
   → DELIVERED only on adapter confirmation
```

The runtime re-evaluates each link after every segment. A plan is never assumed to remain valid.

## 4. Contracts

| Contract | Purpose |
|---|---|
| `senda.capability/v1` | What a participant can do (UF-01). |
| `senda.evidence/v1` | Provenance, producer, method, scope, confidence, expiry. |
| `senda.link/v1` | Connectivity state + evidence + transport metrics. |
| `senda.information/v1` | Semantic identity, payload, representation, transform history. |
| `senda.runtime-plan/v1` | Ordered transform/forward steps with link IDs and bases. |
| `senda.propagation-execution/v1` | Execution status, receipts, failures, recovery plans. |
| `senda.delivery-receipt/v1` | Per-segment receipt, hash, evidence, delivered flag. |

Deterministic hashing uses BLAKE2b; receipts are **not** signatures in this phase. They prove integrity
of the record, not authenticity of an actor.

## 5. Adapters

### In-process (`createMemoryAdapter`)

- Executes a real handoff inside the same runtime.
- Produces `ACTIVE_PROBE` on success and `VERIFIED_TRANSFER` only when the adapter returns
  `delivered: true`.
- `executionScope: 'IN_PROCESS_HANDOFF'`; never presented as radio, WAN or field.

### HTTP JSON (`createHttpJsonAdapter`)

- Real `POST` with timeout and response validation.
- Rejects private payloads unless the representation is explicitly encrypted.
- `executionScope: 'HTTP_JSON'`; tested against a real loopback HTTP server.
- Does not claim interoperability with arbitrary external services.

Adding an adapter requires only `id`, `transportType`, `executionScope`, `direction`, `execute`; an
optional `probe` enables active probing.

## 6. Evidence provenance (P0-B)

```text
SIMULATION              scenario / test-only
DECLARED_CAPABILITY     operator or catalog declaration
DISCOVERED_CAPABILITY   discovery result, not reachability
PASSIVE_OBSERVATION     real passive observation
ACTIVE_PROBE            real adapter probe
VERIFIED_TRANSFER       real adapter transfer with confirmation
EXTERNAL_ATTESTATION    third-party attestation
```

A producer of kind `TEST` is always downgraded to `SIMULATION`. Only `ADAPTER` producers can create
`ACTIVE_PROBE` or `VERIFIED_TRANSFER`. This prevents the previous synthetic `LIVE_PROBE` pattern.

## 7. Integration map

| Existing subsystem | Relationship |
|---|---|
| Event Fabric | Event payloads can become information objects through adapters; no duplicate event contract. |
| SendaBundle / CBOR / COSE | Future signed envelope adapter; not coupled to `senda.information/v1`. |
| DTN durable store | Future durable queue behind the runtime's queue interface. |
| Adaptive Router | Per-segment fragment allocation; composition is a next step. |
| Route-class evidence | Reused via `evidence-model.mjs`; simulated/stale never advertised. |
| Trust & Evidence Engine | Authoritative trust remains there; runtime receipts are not truth. |
| Device Assist | Remote capability adapters would sit behind the adapter registry. |
| Operator page | `/senda/tejido` shows links, states, plans, executions, receipts and failures. |

## 8. Reproduce

```bash
node --test packages/senda/tests/evidence-model.test.mjs \
  packages/senda/tests/connectivity-graph.test.mjs \
  packages/senda/tests/information-object.test.mjs \
  packages/senda/tests/propagation-planner-connectivity.test.mjs \
  packages/senda/tests/propagation-runtime.test.mjs

node packages/senda/scripts/benchmark-propagation-runtime.mjs --seed 20261204 --scenarios 120
```

Browser: serve `investor-next/public` and open `/senda/tejido`; the page probes and executes
in-process links and shows the receipts.

## 9. Limits

- No physical radio, satellite, NAT, operator or WAN validation.
- No interoperability certification with MQTT, CAP, Matrix, XMPP, SMS or DTN peers.
- No durable queue, cross-region reconciliation or distributed registry yet.
- No signatures on receipts; hash integrity only.
- The HTTP adapter is tested on loopback, not against a third-party service.
- Benchmarks are synthetic; the in-process execution is software execution, not field measurement.

See [ADR-0001](ADR-0001-connectivity-vs-compatibility.md), [ADR-0002](ADR-0002-evidence-provenance.md),
[ADR-0003](ADR-0003-runtime-execution.md), [RUNTIME_CONTRACTS](RUNTIME_CONTRACTS.md),
[INTEGRATION_MAP](INTEGRATION_MAP.md), [BENCHMARKS](BENCHMARKS.md) and
[TECHNICAL_LIMITATIONS](TECHNICAL_LIMITATIONS.md).
