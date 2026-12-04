# SENDA Long-Term Research Roadmap

**Status:** PROPOSED. **Basis:** sequencing of experiments; no dates promised, no operational claims.

## 1. Principles

1. Evidence before claims: `SIMULATION` → `EMULATION` → `MEASURED`.
2. One integration at a time; no parallel architecture.
3. Every capability has tests, limits and an explicit status.
4. Security and authorisation are gates, not afterthoughts.
5. Hardware/institutional dependencies are marked `EXTERNAL` and never faked.

## 2. Phase 0 — Foundation (this cycle, done)

- Universal capability descriptor (`senda.capability/v1`).
- Generic gateway discovery and selection.
- Multi-segment propagation planner with hard constraints.
- Evidence-gated planning using `route-class.mjs`.
- Deterministic tests and a reproducible simulated benchmark.

Artifacts: `capability-model.mjs`, `gateway-fabric.mjs`, two test files, benchmark script, evidence JSON,
this research programme.

## 3. Phase 1 — Connect the existing pieces

Milestones:

1. Event Fabric ↔ SendaBundle bridge (pending protocol decision and ADR).
2. Planner ↔ adaptive router composition per segment.
3. Planner ↔ DTN store composition between segments.
4. Two-process loopback E2E with restart and recovery.
5. Signed capability descriptors (COSE) and revocation.

Success criteria: reproducible E2E, explicit custody states, no fabricated delivery.

## 4. Phase 2 — Real adapters

1. MQTT opaque adapter with a real broker.
2. HTTP/WebSocket adapter with evidence creation.
3. CAP export/ingest with fixture-based semantic tests.
4. One radio adapter (BLE or LoRa) on physical hardware, labelled `MEASURED`.
5. Overhead measurements: bytes, latency, energy per adapter.

Success criteria: documented conformance and measured overhead; failure paths tested.

## 5. Phase 3 — Temporal and probabilistic fabric

1. Temporal graph and contact windows.
2. Re-planning loop with failure detection.
3. Probability calibration from observations (Beta-Binomial), not invented priors.
4. Pareto multi-objective planning.
5. Node-removal resilience sweeps.

Success criteria: benchmark shows improvement over static planning under intermittent links.

## 6. Phase 4 — Federation and regions

1. Federated capability exchange and trust anchors.
2. Regional operation and later reconciliation.
3. Partition detection and merge policy.
4. Cross-domain authorisation and delegation.

Success criteria: two independently administered test domains cooperate without a central authority.

## 7. Phase 5 — Remote capability orchestration

1. Platform adapter specification (Android managed / Linux).
2. Authorised invocation with consent and revocation.
3. Audit events in the Event Fabric.
4. Supervised pilot only after security review.

Dependencies: institutional PKI, platform permissions, legal review. Marked `EXTERNAL`.

## 8. Phase 6 — Distributed computation

1. Task descriptor and placement filter.
2. Measured offloading decision (transmit vs. compute).
3. Sandboxed worker adapter.
4. Privacy-preserving options only if justified.

Success criteria: measurable benefit under explicit cost models.

## 9. Cross-cutting work

- Security: signed descriptors, replay/equivocation, key rotation.
- Privacy: opaque forwarding, plaintext boundaries, minimisation.
- Observability: plan records, evidence, audit trail.
- Documentation: every capability updated with status and limits.
- Standards: track IETF DTN, COSE, CAP, 3GPP/ETSI where relevant; no conformance claim without tests.

## 10. Explicit non-goals

- Replacing 112, EU-Alert or telecom operators.
- Intercepting third-party communications.
- Unlicensed transmission or privilege escalation.
- Claiming field results from simulations.
- Adding AI or exotic mathematics without a measurable baseline improvement.

## 11. Current gaps that must not be hidden

- No Event Fabric ↔ SendaBundle payload mapping yet.
- No real MQTT/CAP/radio adapter yet.
- No temporal graph or contact scheduling.
- No federation protocol.
- No distributed compute scheduler.
- No physical device validation in this cycle.
