# Network Discovery and Orchestration

**Status:** PARTIAL. **Basis:** registry + evidence-gated discovery; no live scanning daemon.
**Code:** `createCapabilityRegistry()`, `discoverGatewayCandidates()`, `route-class.mjs`, `cla.mjs`, `beacon.mjs`.

## 1. What discovery must answer

Not just "is there a network?" but:

- is it reachable?
- is it usable for this classification and payload?
- can it forward?
- can it transform?
- does it provide global or only local reach?
- is it currently unavailable but expected later?
- what evidence supports the claim?

The capability registry stores the declarations; `discoverGatewayCandidates` applies the constraints.

## 2. Evidence classes

`route-class.mjs` defines:

| Class | Advertisable | Meaning |
|---|---|---|
| `VERIFIED_LIVE` | yes | fresh live probe with peer and link verified |
| `OBSERVED_RECENT` | yes | recent observation, not a live probe |
| `OBSERVED_STALE` | no | too old to advertise |
| `SIMULATED_MODEL` | no | simulator/digital twin |
| `UNVERIFIED` | no | declaration without sufficient evidence |
| `UNKNOWN` | no | no evidence |

Discovery and planning reject non-advertisable classes when `requireVerifiedEvidence` is true. This is the
main defense against presenting a model as a real link.

## 3. Discovery pipeline (current)

1. A descriptor is registered.
2. `discoverGatewayCandidates({ sourceId, fromProtocol, toProtocol, ... })` checks availability, trust,
   ingress, transformation, egress, payload, encryption and evidence.
3. Accepted candidates are sorted deterministically.
4. `planPropagation` composes them into multi-segment paths.

## 4. Discovery pipeline (proposed)

1. Active probing through supported interfaces (BLE/Wi-Fi/LoRa/HTTP/MQTT).
2. Capability advertisement and neighbour discovery.
3. Link-quality estimation and evidence update.
4. Topology reconstruction and temporal graph.
5. Orchestrator selects paths and switches on failure.

Only steps based on already-declared descriptors exist. Active probing is not implemented in this cycle.

## 5. Orchestration states

The model distinguishes:

- a network that is reachable;
- a network that is reachable but unusable for this payload/classification;
- a gateway that can forward;
- a gateway that can transform;
- a path providing global reach;
- a path providing only local connectivity;
- a path temporarily unavailable;
- a path expected to become available later.

The current planner expresses the first six through constraints and plan output. "Temporarily unavailable"
and "expected later" require a temporal model, which is not implemented.

## 6. Not claimed

- No live network scanner.
- No automatic topology reconstruction from raw radio.
- No predictive contact model.
- No continuous re-planning loop.
- No guarantee that a discovered gateway is honest.

## 7. Next steps

1. Add a probe adapter contract with explicit evidence creation.
2. Add a temporal registry (availability windows).
3. Add a re-planning loop with hysteresis and failure detection.
4. Add a discovery audit trail through the Event Fabric.
