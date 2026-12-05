# Integration map and responsibility ownership

## 1. Layers

```text
Management     operator page /senda/tejido · snapshots · receipts · limits
Intelligence   trust/evidence · anomaly correlation · adaptive shard allocation · multi-objective ranking
Service        Event Fabric · CAP export · information object · device services
Control        capability registry · connectivity graph · federated discovery · probe · planner
Data           adapters · runtime execution · durable queue · DTN store · SendaBundle · erasure
Trust          evidence provenance · credentials · signatures · authorisation
```

## 2. Ownership (do not duplicate)

| Responsibility | Owner |
|---|---|
| Event schema/identity/provenance | `event-fabric.mjs` |
| Signed binary envelope | `senda-bundle.mjs` + CBOR/COSE |
| Per-hop custody/Merkle | `hop-authenticated-bundle.mjs` |
| DTN message/shard persistence | `dtn-durable-store.mjs` |
| Durable propagation queue | `propagation-durable-queue.mjs` (UF-03.1) |
| Canonical delivery receipt | `delivery-receipt.mjs` (UF-03.1) |
| Identity claim vs verified | `identity-claim.mjs` (UF-03.1) |
| DTN↔queue authority bridge | `propagation-dtn-bridge.mjs` + ADR-0007 (UF-03.1) |
| Bearer probability/allocation | `adaptive-router.mjs`, `bearers.mjs`, `deadline-redundancy.mjs` |
| Route evidence classes | `route-class.mjs` |
| Capability schema/roles | `capability-model.mjs` (UF-01) |
| Evidence provenance | `evidence-model.mjs` (UF-02) |
| Connectivity/link state | `connectivity-graph.mjs` (UF-02) |
| Semantic information object | `information-object.mjs` (UF-02) |
| Runtime planning | `propagation-planner.mjs` (UF-02) |
| Execution/adapters/receipts | `propagation-runtime.mjs` (UF-02, hardened UF-03) |
| Real interoperability adapters | `propagation-adapters.mjs` + `cap-message.mjs` (UF-03) |
| Federated capability discovery | `propagation-discovery.mjs` (UF-03) |
| Multi-objective/temporal ranking | `propagation-intelligence.mjs` (UF-03) |
| Cross-engine contracts | `propagation-integration.mjs` (UF-03) |
| Trust/factual confidence | `trust-evidence-engine.mjs` |
| Anomaly correlation | `anomaly-intelligence.mjs` |
| Operator UI | `/senda/tejido` + `tejido.mjs` |

## 3. Executed data flow

```text
Event Fabric event
  → informationObjectFromEvent()                    [propagation-integration]
  → requirementsFromInformationObject()
  → capability registry + connectivity graph
  → planPropagationOnConnectivity()
  → rankRouteCandidates() / planAdaptiveAllocation() [propagation-intelligence]
  → createDurablePropagationRuntime().processNext()
  → adapter.execute()                               [webhook | HTTP | MQTT | CAP]
  → onSegment(): checkpoint + segment + receipt     [propagation-durable-queue]
  → markDelivered(receipt delivered===true)
  → assessPropagationEvidence()                     [trust-evidence-engine]
  → correlateRuntimeAnomalies()                     [anomaly-intelligence]
  → buildOperatorSnapshot()                         [/senda/tejido]
```

## 4. What is integrated now (executable + tested)

- Event → information object, preserving event id, integrity, confidence and provenance.
- Information object → CAP 1.2 XML; object → SendaBundle CAP descriptor and CBOR payload when a
  caller supplies a real compressor.
- Runtime → durable queue (file journal with fsync; SQLite WAL when `node:sqlite` exists).
- Restart recovery, checkpoints, partial delivery, retries, TTL, dedupe, receipts, priority.
- Journal crash consistency: torn-tail truncation + fsync; middle corruption is rejected.
- Canonical delivery receipt v2 for every DELIVERED transition; raw bodies and broker PUBACKs rejected.
- Identity claim/verified separation with an injected trust verifier.
- DTN owns payload/fragments and final cryptographic receipt; queue owns scheduling and transport receipts.
- Real HTTP/JSON, webhook, MQTT 3.1.1 and CAP adapters with timeouts, retries, backpressure,
  real probes and honest execution scopes.
- Federated discovery with expiring advertisements, gossip anti-entropy and reconciliation.
- Adaptive Router per-segment allocation driven by link failure domains and declared reliability.
- Trust engine evaluation of propagation evidence.
- Anomaly signals derived from runtime failures and correlated with situational observations.
- Device Assist capability descriptors that respect the public off-switch.
- Operator snapshot built from actual runtime/durable/discovery state.

## 5. What is not integrated yet

- External MQTT broker with TLS/auth; AMQP, XMPP, Matrix, SMS, SMTP, COAP peers.
- External CAP aggregator or authority acceptance.
- Distributed replication, consensus or multi-node receipt exchange.
- Signed capability advertisements and signed delivery receipts (PKI decision pending).
- Native Android/iOS/Linux deployment agents and OS-gated physical actions.
- Temporal contact prediction from real satellite/radio schedules.

## 6. Anti-duplication rules

1. Do not create a second event model; extend/adapt Event Fabric.
2. Do not create a second trust engine; receipts are records, not truth.
3. Do not create a second bearer probability model; reuse `adaptive-router`.
4. Do not let the legacy `gateway-fabric.planPropagation` be used for execution.
5. Do not infer reachability from capability compatibility.
6. Do not treat a local journal as distributed durability.
7. Do not claim peer identity verification without an explicit remote attestation.
