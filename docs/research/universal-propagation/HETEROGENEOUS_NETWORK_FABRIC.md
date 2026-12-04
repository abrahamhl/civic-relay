# Heterogeneous Network Fabric

**Status:** PARTIAL. **Basis:** executable capability model; no cross-technology field test.
**Code:** `capability-model.mjs`, `gateway-fabric.mjs`, `platforms.mjs`, `bearers.mjs`.

## 1. Fabric, not application

SENDA is modelled as a fabric of participants and capabilities. An application is one interface to the
fabric. A participant is anything that can accept, transform, store, forward or compute:

- SENDA-native phones, relays and servers;
- external gateways (MQTT broker, HTTP endpoint, SMS gateway, Matrix bridge);
- infrastructure (routers, access points, satellite terminals, vehicle systems);
- computational nodes (edge servers, phones contributing processing).

The fabric does not require a shared protocol below the application layer. It requires a shared
**description** of what each participant can do.

## 2. Composition rules

A plan is admissible only if every segment satisfies all hard constraints:

1. The participant is available and not expired.
2. Trust tier is within the caller's limit.
3. Payload size fits every ingress, egress and transformation.
4. Private payloads only cross interfaces that allow encryption.
5. A transformation that needs plaintext is rejected for private payloads unless explicitly allowed.
6. Evidence is fresh and advertisable when the caller requires it.
7. Deadline, cost and energy budgets are respected.

There are no soft "magic" weights. Among admissible plans, ordering is lexicographic: losslessness,
declared probability, latency, cost, energy, hops, deterministic key.

## 3. Planes

```text
Control     discovery · capability registry · evidence classes · plan selection
Data        forwarding · fragmentation · DTN store · bundle transport
Service     Event Fabric · CAP export · device services · APIs
Intelligence prediction · anomaly correlation · optimisation (partial)
Management  administration · configuration · diagnostics
Trust       identity · authorisation · integrity · revocation
```

The new modules live mainly in the **Control** plane and expose contracts used by Data and Service.
They do not replace `event-fabric.mjs`, `dtn-durable-store.mjs` or `adaptive-router.mjs`.

## 4. What the fabric can express today

- A phone with an HTTP egress.
- A broker with HTTP ingress, MQTT egress and a declared transformation.
- A LoRa gateway with MQTT ingress, LoRa egress and a lossy transformation.
- A field node with only a LoRa ingress.
- A storage node with capacity but no interfaces.
- A compute node with CPU/accelerator metadata.

The planner can compose the first four into a path. It can report the storage/compute metadata but does
not yet schedule work onto those nodes.

## 5. What it cannot express yet

- Time-varying links (a link that exists only during a satellite pass).
- Multi-party coordination and simultaneous multipath.
- Probabilistic contact graphs with contact schedules.
- Cross-domain identity delegation.
- Bidirectional acknowledgement guarantees across one-way transports.
- Actual routing daemons and kernel interfaces.

## 6. Honest limit

The fabric is a **model**. It does not create connectivity. It makes explicit which connectivity claims
are supported by evidence and which are simulations. That is the precondition for safe composition.
