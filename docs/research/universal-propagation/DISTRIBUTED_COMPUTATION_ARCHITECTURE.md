# Distributed Computation Architecture

**Status:** PROPOSED. **Basis:** design only; no scheduler implemented.
**Related code:** capability descriptor `compute`/`storage` fields; `osint-worker-sandbox.mjs` (isolation, not scheduling).

## 1. Why computation belongs in a propagation programme

Communication cost and computation cost are coupled. It may be cheaper to send:

- raw data,
- compressed data,
- a derived result,
- or an executable processing task.

A device that cannot carry much data may still contribute computation. The fabric should be able to decide,
under explicit constraints, which form advances the objective.

## 2. What is modelled today

The capability descriptor can declare:

```js
compute: { cpuCores, accelerators?, ... }
storage: { availableBytes, ... }
energy: { batteryJ, reserveJ?, ... }
```

`deriveCapabilityRoles` may label such a node `PROCESSOR` or `EDGE_INTELLIGENCE`. The propagation planner
reports these fields but **does not schedule work** onto compute nodes.

## 3. Proposed task model

A task descriptor should declare:

- task id and version;
- required inputs (references, hashes, classifications);
- resource requirements (CPU, memory, accelerator, storage);
- expected output and verification method;
- deadline and priority;
- allowed node classes/trust tiers;
- confidentiality constraints (may the node see plaintext?);
- determinism and reproducibility requirements.

A scheduler would match tasks to capability descriptors and produce an explainable placement decision.

## 4. Offloading decision

The decision should be explicit and measured:

```text
cost_transmit_raw vs cost_transmit_derived vs cost_transmit_task
```

Each option has bytes, latency, energy, trust and verification cost. No coefficient is invented; the
caller provides the cost model or the scheduler reports "not measured".

## 5. Security boundary

- A compute node that reads plaintext is a trusted processing boundary.
- A compute node that only processes opaque data cannot produce semantic derivations.
- Federated learning and distributed inference need privacy-preserving mechanisms (secure aggregation,
  differential privacy, TEE) that are not implemented here.
- The existing OSINT sandbox limits availability, not security; it must not be presented as a secure enclave.

## 6. Not claimed

- No distributed scheduler.
- No federated learning.
- No GPU orchestration.
- No distributed database or replicated state machine.
- No measured offloading benefit.

## 7. Next steps

1. Define the task descriptor and a mock placement test.
2. Add a cost model with explicit units and `basis` labels.
3. Add a capability filter for compute tasks (extends `discoverGatewayCandidates`).
4. Only then implement a sandboxed worker adapter.
