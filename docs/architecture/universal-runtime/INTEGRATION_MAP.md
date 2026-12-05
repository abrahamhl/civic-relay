# Integration map and responsibility ownership

## 1. Layers

```text
Management     operator page /senda/tejido · snapshots · receipts · limits
Intelligence   trust/evidence · anomaly correlation · adaptive shard allocation
Service        Event Fabric · CAP export · information object · device services
Control        capability registry · connectivity graph · discovery/probe · planner
Data           adapters · runtime execution · DTN store · SendaBundle · erasure
Trust          evidence provenance · credentials · signatures · authorisation
```

## 2. Ownership

| Responsibility | Owner (do not duplicate) |
|---|---|
| Event schema/identity/provenance | `event-fabric.mjs` |
| Signed binary envelope | `senda-bundle.mjs` + CBOR/COSE |
| Per-hop custody/Merkle | `hop-authenticated-bundle.mjs` |
| Durable store | `dtn-durable-store.mjs` |
| Bearer probability/allocation | `adaptive-router.mjs`, `bearers.mjs`, `deadline-redundancy.mjs` |
| Route evidence classes | `route-class.mjs` |
| Capability schema/roles | `capability-model.mjs` (UF-01) |
| Evidence provenance | `evidence-model.mjs` (UF-02) |
| Connectivity/link state | `connectivity-graph.mjs` (UF-02) |
| Semantic information object | `information-object.mjs` (UF-02) |
| Runtime planning | `propagation-planner.mjs` (UF-02) |
| Execution/adapters/receipts | `propagation-runtime.mjs` (UF-02) |
| Trust/factual confidence | `trust-evidence-engine.mjs` |
| Anomaly correlation | `anomaly-intelligence.mjs` |
| Operator UI | `/senda/tejido` + `tejido.mjs` |

## 3. Data flow

```text
Event Fabric event
  → (future adapter) information object
  → requirementsFromInformationObject
  → capability registry + connectivity graph
  → planPropagationOnConnectivity
  → ordered steps
  → adapter.execute()
  → evidence + receipt + updated link
  → event/operator view (future)
```

## 4. What is integrated now

- Planner consults capability compatibility **and** connectivity.
- Runtime executes in-process and loopback HTTP adapters.
- Receipts and evidence are attached to the information object.
- The operator page uses the runtime; it does not use the UF-01 legacy planner.
- `route-class.mjs` remains the epistemic gate; `evidence-model.mjs` only adds provenance.

## 5. What is not integrated yet

- Event Fabric ↔ information object adapter (mapping exists only conceptually).
- SendaBundle ↔ information object signed envelope.
- DTN durable store as runtime queue.
- Adaptive Router per segment.
- Cross-region reconciliation.
- Remote device capability adapters.
- MQTT/CAP/Matrix/XMPP/SMS adapters.

## 6. Anti-duplication rules

1. Do not create a second event model; extend/adapt Event Fabric.
2. Do not create a second trust engine; receipts are records, not truth.
3. Do not create a second bearer probability model; reuse `adaptive-router`.
4. Do not let the legacy `gateway-fabric.planPropagation` be used for execution.
5. Do not infer reachability from capability compatibility.
