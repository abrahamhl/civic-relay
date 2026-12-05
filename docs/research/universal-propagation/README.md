# SENDA · Universal Propagation Research Programme

**Status:** architecture + partial implementation. **Not** a field-tested communication service.
**Code added in this cycle:** `packages/senda/src/capability-model.mjs`, `packages/senda/src/gateway-fabric.mjs`.
**Tests:** `packages/senda/tests/capability-model.test.mjs`, `packages/senda/tests/gateway-fabric.test.mjs`.
**Reproducible benchmark (SIMULATION):** `packages/senda/scripts/benchmark-propagation-fabric.mjs`.

This directory turns the twenty requested research deliverables into one integrated programme. It
does not create a second architecture beside `master`: every document maps to existing modules
(Event Fabric, SendaBundle, DTN/WAL, adaptive router, route-evidence classes, bearers, trust engine)
and to the two new modules above.

## Reading order

1. [UNIVERSAL_PROPAGATION_RESEARCH.md](UNIVERSAL_PROPAGATION_RESEARCH.md) — the central problem.
2. [SENDA_UNIFIED_REFERENCE_ARCHITECTURE.md](SENDA_UNIFIED_REFERENCE_ARCHITECTURE.md) — the planes and contracts.
3. [UNIVERSAL_CAPABILITY_MODEL.md](UNIVERSAL_CAPABILITY_MODEL.md) — how a participant is described.
4. [UNIVERSAL_GATEWAY_ARCHITECTURE.md](UNIVERSAL_GATEWAY_ARCHITECTURE.md) — how information advances.
5. [MULTILAYER_NETWORK_GRAPH.md](MULTILAYER_NETWORK_GRAPH.md) — the executable graph model.
6. [PROPAGATION_BENCHMARKS.md](PROPAGATION_BENCHMARKS.md) — what the current code actually does.
7. [UF04_CROSS_DOMAIN_FEDERATION.md](UF04_CROSS_DOMAIN_FEDERATION.md) — independent-domain federation.
8. [UF04_OPPORTUNISTIC_PROPAGATION.md](UF04_OPPORTUNISTIC_PROPAGATION.md) — temporal contact graphs.
9. [UF04_INTEROPERABILITY_ADAPTER_MATRIX.md](UF04_INTEROPERABILITY_ADAPTER_MATRIX.md) — external infrastructure readiness.
10. [UF04_REMOTE_ORCHESTRATION.md](UF04_REMOTE_ORCHESTRATION.md) — capabilities, not the app.
11. [UF05_FORMAL_RESILIENCE_FRONTIER.md](UF05_FORMAL_RESILIENCE_FRONTIER.md) — invariants and bounded guarantees.
12. [UF06_SEMANTIC_RESILIENCE_ROUTING.md](UF06_SEMANTIC_RESILIENCE_ROUTING.md) — semantic budget + survivability.

## Status legend

| Status | Meaning |
|---|---|
| `IMPLEMENTED` | Code + tests exist in this repository and are reproducible. |
| `PARTIAL` | Some code exists; a material part is still missing or only simulated. |
| `PROPOSED` | Design only; no code in this cycle. Clearly not an operational capability. |
| `EXTERNAL` | Depends on a platform, institution, licence, hardware or agreement. |

## Truth rules applied here

- No field measurement is claimed. All synthetic results carry `basis: 'SIMULATION'`.
- A declared capability is not a measured link. `route-class.mjs` remains the evidence gate.
- A signature proves integrity/authenticity, not factual truth.
- A gateway that transforms encrypted payloads is not assumed to be able to read them.
- A one-way notification is not presented as bidirectional confirmation.
- References to standards describe the standard, not a tested interoperability claim.

## Reproduce

```bash
node --test packages/senda/tests/capability-model.test.mjs packages/senda/tests/gateway-fabric.test.mjs
node packages/senda/scripts/benchmark-propagation-fabric.mjs --seed 20261204 --scenarios 120
```

## UF-02 runtime

The execution foundation lives in `docs/architecture/universal-runtime/`:

- [ADR-0001](../../architecture/universal-runtime/ADR-0001-connectivity-vs-compatibility.md) — connectivity ≠ protocol compatibility.
- [ADR-0002](../../architecture/universal-runtime/ADR-0002-evidence-provenance.md) — provenance and the end of synthetic LIVE_PROBE.
- [ADR-0003](../../architecture/universal-runtime/ADR-0003-runtime-execution.md) — execution, receipts and recovery.
- [Runtime contracts](../../architecture/universal-runtime/RUNTIME_CONTRACTS.md).
- [Integration map](../../architecture/universal-runtime/INTEGRATION_MAP.md).
- [Runtime benchmarks](../../architecture/universal-runtime/BENCHMARKS.md).
- [Limitations](../../architecture/universal-runtime/TECHNICAL_LIMITATIONS.md).

Implementación: `evidence-model.mjs`, `connectivity-graph.mjs`, `information-object.mjs`,
`propagation-planner.mjs`, `propagation-runtime.mjs`.

## Web explanation (live)

- Page: `/senda/tejido` (`investor-next/public/senda/tejido.html` + `tejido.mjs`).
- It runs `planPropagation()` in the browser and lets the reader toggle evidence, losslessness,
  a simulated LoRa segment, encryption and deadline.
- Measured in Chromium on 2026-12-04: 0 console/page errors, 0 horizontal overflow, 0 small
  interactive targets, 0 axe serious/critical nodes, on 390×844 and 1440×900.
- Evidence: `evidence/web/tejido-qa-2026-12-04.json` and `audit/site-qa/site-qa-2026-12-04-tejido.md`.

The page labels its probabilities as `SIMULATION` and says explicitly that a plan is not a field
measurement.

## The twenty deliverables

| # | Document | Status |
|---|---|---|
| 1 | [UNIVERSAL_PROPAGATION_RESEARCH.md](UNIVERSAL_PROPAGATION_RESEARCH.md) | IMPLEMENTED (framework) |
| 2 | [GLOBAL_INTERCONNECTIVITY_ARCHITECTURE.md](GLOBAL_INTERCONNECTIVITY_ARCHITECTURE.md) | PARTIAL |
| 3 | [HETEROGENEOUS_NETWORK_FABRIC.md](HETEROGENEOUS_NETWORK_FABRIC.md) | PARTIAL |
| 4 | [UNIVERSAL_GATEWAY_ARCHITECTURE.md](UNIVERSAL_GATEWAY_ARCHITECTURE.md) | IMPLEMENTED (model) |
| 5 | [CROSS_PROTOCOL_TRANSFORMATION.md](CROSS_PROTOCOL_TRANSFORMATION.md) | PARTIAL |
| 6 | [REMOTE_DEVICE_ORCHESTRATION.md](REMOTE_DEVICE_ORCHESTRATION.md) | PARTIAL / EXTERNAL |
| 7 | [DISTRIBUTED_NODE_ECOSYSTEM.md](DISTRIBUTED_NODE_ECOSYSTEM.md) | IMPLEMENTED (registry) |
| 8 | [MULTILAYER_NETWORK_GRAPH.md](MULTILAYER_NETWORK_GRAPH.md) | IMPLEMENTED (bounded search) |
| 9 | [PROPAGATION_MATHEMATICAL_MODELS.md](PROPAGATION_MATHEMATICAL_MODELS.md) | PARTIAL |
| 10 | [ADAPTIVE_INTERDOMAIN_ROUTING.md](ADAPTIVE_INTERDOMAIN_ROUTING.md) | PARTIAL |
| 11 | [UNIVERSAL_CAPABILITY_MODEL.md](UNIVERSAL_CAPABILITY_MODEL.md) | IMPLEMENTED |
| 12 | [NETWORK_DISCOVERY_AND_ORCHESTRATION.md](NETWORK_DISCOVERY_AND_ORCHESTRATION.md) | PARTIAL |
| 13 | [DISTRIBUTED_COMPUTATION_ARCHITECTURE.md](DISTRIBUTED_COMPUTATION_ARCHITECTURE.md) | PROPOSED |
| 14 | [CROSS_PLATFORM_CONNECTIVITY.md](CROSS_PLATFORM_CONNECTIVITY.md) | PARTIAL / EXTERNAL |
| 15 | [GLOBAL_DTN_AND_ASYNCHRONOUS_DELIVERY.md](GLOBAL_DTN_AND_ASYNCHRONOUS_DELIVERY.md) | PARTIAL |
| 16 | [PROTOCOL_INTEROPERABILITY_MATRIX.md](PROTOCOL_INTEROPERABILITY_MATRIX.md) | PARTIAL |
| 17 | [TECHNOLOGY_RESEARCH_FRONTIER.md](TECHNOLOGY_RESEARCH_FRONTIER.md) | OPEN |
| 18 | [SENDA_UNIFIED_REFERENCE_ARCHITECTURE.md](SENDA_UNIFIED_REFERENCE_ARCHITECTURE.md) | IMPLEMENTED (reference) |
| 19 | [PROPAGATION_BENCHMARKS.md](PROPAGATION_BENCHMARKS.md) | IMPLEMENTED (simulation) |
| 20 | [SENDA_LONG_TERM_RESEARCH_ROADMAP.md](SENDA_LONG_TERM_RESEARCH_ROADMAP.md) | PROPOSED |
