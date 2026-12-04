# Universal Propagation Research

**Status:** IMPLEMENTED framework; PARTIAL ecosystem. **Basis:** architecture + software, not field data.
**Central code:** `capability-model.mjs`, `gateway-fabric.mjs`, `event-fabric.mjs`, `dtn-durable-store.mjs`,
`adaptive-router.mjs`, `route-class.mjs`, `bearers.mjs`, `interop.mjs`.

## 1. The question, stated precisely

> How can information originating at any accessible point advance through the largest achievable set of
> heterogeneous technological environments until it reaches its destination, or produces its intended
> operational effect, without assuming that every participant runs SENDA, that every segment uses the same
> protocol, or that information keeps one technical representation?

This is not a messaging-app question. It is a **capability-composition** question: which participants,
interfaces, transformations, stores and evidence can be combined, under real constraints, to move a
semantic object forward.

## 2. What SENDA already had before this cycle

| Capability | Module | Honest state |
|---|---|---|
| Versioned event contract | `event-fabric.mjs` | Implemented, tested. |
| Signed bundle container | `senda-bundle.mjs`, `cbor-det.mjs`, `cose-sign1.mjs`, `blake2b.mjs` | Implemented; no external interop claim. |
| DTN durable store | `dtn-durable-store.mjs` | Implemented with SQLite WAL in Node; E2E loopback. |
| Per-hop authenticated bundle | `hop-authenticated-bundle.mjs` | Implemented, tested. |
| Multi-bearer fragment planning | `bearers.mjs`, `adaptive-router.mjs` | Implemented with exact probability models. |
| Route evidence classes | `route-class.mjs` | Implemented; fail-closed. |
| Protocol adapters | `interop.mjs`, `physical-transcoders.mjs`, `sdp-compact.mjs` | Partial, domain-specific. |
| Trust / anomaly chain | `trust-evidence-engine.mjs`, `anomaly-intelligence.mjs` | Implemented in software. |

## 3. What was missing

1. A **single capability description** valid for phones, brokers, routers, LoRa nodes, servers and compute nodes.
2. A **generic gateway contract** declaring inputs, outputs, transformations, limits, evidence and trust.
3. A **multi-segment planner** that can change protocol per segment and compose participants that do not run SENDA.
4. An explicit statement of **what is lossless, lossy, one-way or plaintext-dependent**.
5. A reproducible way to compare multi-segment composition against a single-gateway baseline.

These five gaps are addressed by the two new modules and the benchmark. They do **not** claim to solve
the whole programme; they create the executable skeleton on which the rest can be measured.

## 4. Layer model

SENDA must not collapse distinct layers into one "connectivity" boolean.

| Layer | Question | Current artefact |
|---|---|---|
| Physical | Is there a medium? | Capability interface availability; evidence class. |
| Link | Can two peers exchange a frame? | Interface pair, MTU, latency, energy, cost. |
| Network | Is there an address path? | `addressing`, `connectivity`, NAT notes (declared, not solved). |
| Transport | Is there a usable session? | Protocol families; `cla.mjs` contract. |
| Application | Can the receiving service act? | `services[]`, Event Fabric payload. |
| Overlay | Can independent domains cooperate? | Federated gateway descriptors; not implemented end-to-end. |
| Identity | Who is this participant? | `trustTier`, existing credential system (`roles.mjs`). |
| Routing | Which next participant advances the object? | `planPropagation`. |
| Discovery | What is reachable now? | `createCapabilityRegistry`, `discoverGatewayCandidates`. |
| Coordination | Who does what? | Event Fabric + trust engine; human authority preserved. |
| Propagation | Can the object cross boundaries? | Transformation chains + bundles + DTN store. |

The planner deliberately exposes **per-segment characteristics** instead of hiding them: latency, energy,
cost, losslessness, plaintext requirement and evidence class remain visible in the plan.

## 5. The executable model

A plan is a sequence of states `(participant, protocol)`. Two transitions exist:

1. **Internal transformation** at a participant: `(n, p) → (n, q)` using declared transformations.
2. **Forwarding** to another participant: `(n, p) → (m, p)` using an egress/ingress interface pair.

The search is exact within explicit bounds (`maxHops`, `maxTransformsPerNode`, `maxStates`) and orders
admissible plans by semantic loss, declared delivery probability, latency, cost, energy, hops and a
deterministic key. There are no arbitrary scoring coefficients.

## 6. What the benchmark says (SIMULATION)

From `evidence/universal-fabric/propagation-benchmark-2026-12-04.json`, seed `20261204`, 120 synthetic
graphs (60 chain, 60 random):

| Method | Reachability | Avg hops |
|---|---|---|
| Multi-segment, evidence-gated | 0.4417 | 2.0943 |
| Cumulative unverified | 0.5833 | 2.2143 |
| Single gateway, evidence-gated | 0.2917 | 1.4571 |
| Single gateway, unverified | 0.3667 | 1.5000 |

Interpretation: on **chain** graphs, multi-segment reaches 0.7667 vs 0.4667 for a single gateway; the
evidence gate reduces reachability from 0.9333 to 0.7667. On **random** graphs the planner does not
improve reachability in this generator. These are synthetic results, not field measurements.

## 7. Mechanisms investigated but not implemented in this cycle

- Federated identity and authorisation across independently administered domains.
- Reverse-connection rendezvous (STUN/TURN/ICE, QUIC migration) with real NAT traversal.
- NDN/ICN naming, content addressing and in-network caching as first-class transport.
- Network coding, fountain/RaptorQ and random linear network coding over heterogeneous segments.
- Remote capability invocation with platform-specific permissions.
- Cross-region state reconciliation after partition.
- Distributed computation scheduling tied to transport cost.

Each has a dedicated document and an explicit status. None is presented as working.

## 8. What is not claimed

- Not a replacement for telecom operators, 112, EU-Alert or CAP issuers.
- Not a field-validated radio or satellite system.
- Not proof that one protocol can be transformed into another losslessly in general.
- Not a guarantee that a gateway can read or transform end-to-end encrypted content.
- Not a claim that a synthetic benchmark predicts real-world reachability.

## 9. Next experiments

1. Run the planner against two real processes over loopback with DTN store and restart (extends the existing E2E harness).
2. Add a real MQTT broker adapter and test HTTP → MQTT → HTTP with the Event Fabric as payload.
3. Measure a real Bluetooth/LoRa gateway on hardware, labelling results `MEASURED`.
4. Add an external protocol (CAP, Matrix, XMPP) and verify semantic mapping with fixtures.
5. Add a temporal graph variant where interface availability changes over time.
