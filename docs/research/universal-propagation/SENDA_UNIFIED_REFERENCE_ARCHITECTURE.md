# SENDA Unified Reference Architecture

**Status:** IMPLEMENTED (reference) + PARTIAL. **Basis:** repository mapping; no operational certification.
**New in this cycle:** `capability-model.mjs`, `gateway-fabric.mjs`.

## 1. Planes

```text
┌─────────────────────────────────────────────────────────────────────┐
│ Management Plane                                                   │
│ administration · configuration · monitoring · lifecycle · audit   │
├─────────────────────────────────────────────────────────────────────┤
│ Intelligence Plane                                                 │
│ anomaly correlation · evidence graphs · optimisation · prediction  │
├─────────────────────────────────────────────────────────────────────┤
│ Service Plane                                                      │
│ Event Fabric · CAP export · device services · APIs · coordination  │
├─────────────────────────────────────────────────────────────────────┤
│ Control Plane                                                      │
│ capability registry · discovery · evidence classes · plan selection│
├─────────────────────────────────────────────────────────────────────┤
│ Data Plane                                                         │
│ forwarding · DTN store · bundle · fragmentation · adapters         │
├─────────────────────────────────────────────────────────────────────┤
│ Trust Plane (cross-cutting)                                        │
│ identity · credentials · signatures · revocation · authorisation   │
└─────────────────────────────────────────────────────────────────────┘
```

## 2. Mapping existing modules

| Module | Plane | Role |
|---|---|---|
| `event-fabric.mjs` | Service | canonical event contract, ids, expiry, provenance |
| `trust-evidence-engine.mjs` | Intelligence/Trust | integrity ≠ authenticity ≠ reliability ≠ confidence |
| `anomaly-intelligence.mjs` | Intelligence | transport anomaly → event → correlation |
| `evidence-graph.mjs`, `coordination-detector.mjs` | Intelligence | contradictions and independent roots |
| `senda-bundle.mjs`, `cbor-det.mjs`, `cose-sign1.mjs`, `blake2b.mjs` | Data/Trust | signed deterministic container |
| `hop-authenticated-bundle.mjs` | Data/Trust | per-hop signature, Merkle shards, custody |
| `dtn-durable-store.mjs` | Data | SQLite WAL store, replay/equivocation, quota |
| `erasure.mjs`, `courier.mjs`, `bearers.mjs` | Data | fragmentation and bearer framing |
| `route-class.mjs`, `cla.mjs` | Control | evidence classes and transport contract |
| `adaptive-router.mjs` | Control/Intelligence | multi-bearer shard allocation under correlated failure |
| `opportunistic-routing.mjs` | Control | store-carry-forward heuristics |
| `interop.mjs` | Service | CAP 1.2 export and audit chain |
| `device-assist-guard.mjs`, `remote-command.mjs` | Management/Trust | guarded device assistance (public remote commands disabled) |
| `platforms.mjs`, `app-roles.mjs` | Management | platform and integration access modes |
| **`capability-model.mjs`** | Control | universal descriptor, roles, transformation search, negotiation |
| **`gateway-fabric.mjs`** | Control | registry, gateway discovery, multi-segment propagation plan |
| **`evidence-model.mjs`** | Trust/Control | provenance, producer, method, scope; TEST never real |
| **`connectivity-graph.mjs`** | Control | link states, evidence, expiry, reachability policies |
| **`information-object.mjs`** | Service | semantic identity, representation, transformation history |
| **`propagation-planner.mjs`** | Control | connectivity-first planner with executable steps |
| **`propagation-runtime.mjs`** | Data/Control | adapter registry, segment execution, receipts, recovery |
| `index.mjs` | — | public exports |

## 3. End-to-end flow

```text
observation/event
   │
   ▼
Event Fabric (canonical, expiry, provenance, classification)
   │
   ▼
requirementsFromEvent() → payload size, classification, deadline
   │
   ▼
capability registry (participants, interfaces, transformations, evidence)
   │
   ▼
planPropagation() → segments + transformations + evidence + probability
   │
   ▼
adaptive-router / bearers (per-segment fragment allocation)  [composition pending]
   │
   ▼
DTN store + bundle + hop custody (persistence and transport)
   │
   ▼
destination Event Fabric / CAP export / operator view
```

The composition between `planPropagation` and `adaptive-router` is **not** wired end-to-end in this
cycle. Each side is tested separately.

## 4. Integration contracts

1. **Capability descriptor** — versioned object, deterministic fingerprint, no invented defaults.
2. **Plan record** — `senda.propagation-plan/v1`: nodes, protocols, forwards, transformations, latency,
   energy, cost, probability, evidence class, basis, explanation.
3. **Requirements** — derived from Event Fabric: payload, classification, expiry, role.
4. **Evidence** — `route-class.mjs` classes; simulated/stale/unknown never advertised as links.
5. **Trust** — coarse `trustTier` here; authoritative credentials remain in `roles.mjs`.

## 5. Missing components

- Federated capability exchange and revocation.
- Temporal/contact graph.
- Real adapters for MQTT, CAP ingestion, Matrix, XMPP, SMS.
- Cross-region reconciliation.
- Distributed compute scheduler.
- End-to-end composition of planner + adaptive router + DTN + bundle.
- Hardware/field validation.

## 6. Unnecessary duplication avoided

- Evidence logic reused from `route-class.mjs`, not reimplemented.
- Event canonicalisation reused from `event-fabric.mjs`.
- Probability models reused from `adaptive-router.mjs` where applicable; the new series model is specific
  to path composition and documented.
- No second event contract, no second trust engine, no second bundle format.

## 7. What is not claimed

- No operational readiness, certification or institutional integration.
- No proof that the planes are independent under all failures.
- No measured end-to-end performance.
- No claim that every existing module is fully integrated; the matrix above is explicit about gaps.
