# Runtime propagation benchmarks

**Status:** SIMULATION for planning; SOFTWARE_EXECUTION for in-process adapters.
**Artifact:** `evidence/universal-runtime/propagation-runtime-benchmark-2026-12-05.json`.
**Command:**

```bash
node packages/senda/scripts/benchmark-propagation-runtime.mjs --seed 20261204 --scenarios 120
```

## 1. Dataset

- 120 synthetic scenarios, deterministic seed `20261204`.
- 60 `CHAIN` scenarios: 3–5 gateways in series, each with one ingress and one egress protocol.
- 60 `RANDOM` scenarios: 6–12 gateways, a guaranteed 3-gateway backbone plus random links.
- Link states sampled from OBSERVED, PROBED, CONNECTED, SIMULATED, DECLARED.
- Payloads 64–512 B; deadlines 5 s–∞.
- No external data, no radio, no field measurement.

## 2. Strategies

| Strategy | Meaning |
|---|---|
| `singleTransport` | At most one direct link, no intermediate. |
| `singleGateway` | At most one intermediate (≤ 2 forwards). |
| `multiSegment` | Up to 6 hops, planning policy OBSERVED+. |
| `strictExecutable` | Up to 6 hops, only PROBED/CONNECTED links. |
| `optimisticSimulation` | Allows SIMULATED/DECLARED; labelled, never executed. |
| `storeForward` | If no strict plan, simulate future OBSERVED links and retry. |
| `inProcessExecution` | Execute strict plans with the memory adapter. |

## 3. Results

### Overall

| Strategy | Reachability | Avg hops | Avg latency |
|---|---:|---:|---:|
| singleTransport | 0.0250 | 1.0000 | 366 ms |
| singleGateway | 0.1083 | 1.7692 | 522 ms |
| multiSegment | **0.8167** | 4.1633 | 1102 ms |
| strictExecutable | 0.4417 | 4.2075 | 1173 ms |
| optimisticSimulation | 1.0000 | 4.3000 | 1136 ms |

- **multi vs single gateway:** +0.7084 reachability.
- **strict vs planning:** −0.3750 (the honest cost of requiring PROBED/CONNECTED links).
- **optimistic vs strict:** +0.5583 (why simulated plans must not be executed).

### Store-and-forward

- Eventual reachability after simulating a future OBSERVED window: **1.0000**.
- Scenarios deferred before that window: **67 / 120**.
- This is a simulated future, not a contact schedule or a physical retry.

### In-process execution

- Strict plans attempted: **53**.
- Delivered by the memory adapter: **53**.
- Delivery ratio: **1.0000**.
- Average receipts per delivered plan: **4.2075**.
- Basis: `SOFTWARE_EXECUTION_IN_PROCESS`, **not** a network or field result.

### By family

| Family | Multi | Strict | Executed |
|---|---:|---:|---:|
| CHAIN | 0.7667 | 0.4000 | 24/24 attempted |
| RANDOM | 0.8667 | 0.4833 | 29/29 attempted |

## 4. Interpretation

- Multi-segment composition is the dominant factor in these topologies: a single gateway cannot
  cover chains that require three or more protocol transitions.
- The executable policy is deliberately stricter. Its lower reachability is a feature: it refuses
  declared or simulated links for execution.
- The optimistic policy reaches 1.0 because it counts links that no adapter has probed. It is useful
  for research only; the runtime never executes it.
- Store-and-forward shows that deferred objects can eventually be delivered in the model, but the
  future window is synthetic.
- The in-process delivery ratio of 1.0 is expected for a deterministic memory adapter on plans that
  already passed the strict policy. It is not evidence about real networks.

## 5. What these numbers are not

- Not radio, satellite, NAT, operator or WAN measurements.
- Not a model of a real disaster area.
- Not a comparison with external products.
- Not a proof that a strategy is best in the field.
- Not a claim that store-and-forward will deliver 100% in reality.

## 6. Next experiments

1. Durable queue (SQLite WAL) behind the runtime; restart and recovery.
2. Real MQTT/CAP adapter over a local broker with measured overhead.
3. Temporal contact graph and contact-window planning.
4. Adaptive router composition per segment.
5. Node-removal and congestion sweeps.
6. Two-process loopback federation with signed capability descriptors.
