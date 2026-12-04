# Propagation Benchmarks

**Status:** IMPLEMENTED (SIMULATION). **Not** a field measurement.
**Script:** `packages/senda/scripts/benchmark-propagation-fabric.mjs`.
**Artifact:** `evidence/universal-fabric/propagation-benchmark-2026-12-04.json`.
**Command:** `node packages/senda/scripts/benchmark-propagation-fabric.mjs --seed 20261204 --scenarios 120`.

## 1. What is measured

Two synthetic scenario families:

- **CHAIN** (60 scenarios): a chain of 2–5 gateways, each with one ingress and one egress protocol and a
  declared transformation. A single gateway cannot cover the whole route.
- **RANDOM** (60 scenarios): 12–22 gateways with random interfaces, transformations, evidence, trust,
  costs and availability.

Methods compared:

1. **Multi-segment, evidence-gated** — `planPropagation({ requireVerifiedEvidence: true, maxHops: 6 })`.
2. **Multi-segment, unverified** — same, `requireVerifiedEvidence: false`.
3. **Single gateway, evidence-gated** — `planPropagation({ maxHops: 2 })`, i.e. at most one intermediate.
4. **Single gateway, unverified** — same without the evidence gate.

Both planners use the same trust limit (`maxTrustTier: 2`) and the same payload/classification/deadline constraints.

## 2. Results (SIMULATION)

Seed `20261204`, 120 scenarios:

| Method | Reachability | Avg hops | Avg latency (ms) | Paths/scenario |
|---|---|---|---|---|
| Multi-segment, evidence-gated | 0.4417 | 2.0943 | 133.87 | 0.8583 |
| Multi-segment, unverified | 0.5833 | 2.2143 | 177.19 | 1.2667 |
| Single gateway, evidence-gated | 0.2917 | 1.4571 | 122.57 | 0.2917 |
| Single gateway, unverified | 0.3667 | 1.5000 | 169.39 | 0.3667 |

By family:

| Family | Method | Reachability | Avg hops |
|---|---|---|---|
| CHAIN | Multi-segment, verified | 0.7667 | 2.2391 |
| CHAIN | Multi-segment, unverified | 0.9333 | 2.3929 |
| CHAIN | Single gateway, verified | 0.4667 | 1.5357 |
| CHAIN | Single gateway, unverified | 0.5000 | 1.5667 |
| RANDOM | Multi-segment, verified | 0.1167 | 1.1429 |
| RANDOM | Multi-segment, unverified | 0.2333 | 1.5000 |
| RANDOM | Single gateway, verified | 0.1167 | 1.1429 |
| RANDOM | Single gateway, unverified | 0.2333 | 1.3571 |

Summary deltas (all scenarios):

- reachability gain of multi-segment over a single gateway: **+0.15**;
- reachability cost of the evidence gate: **0.1416**;
- average hops gained vs. single gateway: **+0.6372**.

## 3. Interpretation

- On **chain** topologies, multi-segment composition materially increases reachability
  (0.7667 vs. 0.4667 verified). This is the intended effect: a route that requires more than one gateway is
  unreachable for a single-gateway baseline.
- The **evidence gate** reduces reachability (0.9333 → 0.7667 on chains). That is the cost of refusing to
  advertise simulated or unverified links. It is a feature, not a regression.
- On **random** topologies, multi-segment does **not** improve reachability in this generator. The
  synthetic random graph rarely contains a verified multi-hop chain that a two-hop search misses. This is
  reported honestly rather than hidden.

## 4. What these numbers are not

- Not measured radio, satellite, operator or Internet performance.
- Not a model of a real disaster area.
- Not a prediction of field reachability.
- Not a comparison against external products or standards.
- Not proof of optimality: the search is bounded by `maxHops`, `maxTransformsPerNode` and `maxStates`.

## 5. Software tests

```bash
node --test packages/senda/tests/capability-model.test.mjs packages/senda/tests/gateway-fabric.test.mjs
```

They cover descriptor validation, deterministic fingerprints, role derivation, transformation chains,
plaintext policy, evidence gating, payload/trust/deadline constraints, multi-segment planning, path
diversity and event-derived requirements.

## 6. Next benchmarks

1. Physical two-process loopback with DTN store and restart, labelled `MEASURED` where applicable.
2. Real MQTT broker: HTTP → MQTT → HTTP with the Event Fabric payload.
3. Temporal graphs with contact windows.
4. Node-removal sweeps for resilience.
5. Composition with `adaptive-router` fragment allocation.

## 7. Web page verification (measured in browser)

The public explanation is `/senda/tejido` (`investor-next/public/senda/tejido.html` +
`tejido.mjs`). It runs the real `planPropagation()` in the browser and exposes four controls:
verified evidence, lossless transformations, a simulated LoRa segment, and MQTT encryption.

Measured with Playwright 1.51.1 + Chromium 134.0.6998.35 on 2026-12-04:

| Check | Mobile (390×844) | Desktop (1440×900) |
|---|---|---|
| HTTP status | 200 | 200 |
| Console errors / page errors | 0 / 0 | 0 / 0 |
| 4xx–5xx responses | 0 | 0 |
| Horizontal overflow | 0 px | 0 px |
| Interactive targets < 40×40 px | 0 | 0 |
| Images without `alt` | 0 | 0 |
| axe-core serious/critical nodes | 0 | 0 |

Interaction assertions (both viewports):

- default: route `phone → broker → lora → field`, protocols `HTTP → MQTT → LORA`, 4 nodes highlighted;
- require lossless: rejected (`NO_ADMISSIBLE_PATH`) because MQTT → LoRa is declared lossy;
- simulated LoRa + evidence gate: rejected; without the gate: route appears and is labelled `SIMULATION`;
- MQTT encryption removed with private payload: rejected;
- deadline below declared latency: rejected;
- restoring the defaults: route returns;
- science mode: detail blocks become visible.

Artifacts:

- `evidence/web/tejido-qa-2026-12-04.json` (interactions, axe, layout);
- `audit/site-qa/site-qa-2026-12-04-tejido.json` / `.md` (official site QA).

These results verify the page and the planner behaviour in a browser. They are **not** a field
test and do not measure radio, satellite or operator performance.

## 8. Software verification snapshot

| Suite | Result |
|---|---|
| `packages/senda` core (Node 22.23.5) | 1.683 pass, 0 fail, 2 skipped |
| New capability/fabric tests | 14 pass, 0 fail |
| `investor-next` (Node 22.23.5) | 200 pass, 0 fail |
| `packages/senda` type-check | 0 errors |
| Site QA `/senda/tejido` | 0 errors, 0 overflow, 0 small targets, 0 axe serious/critical |

Node 20 lacks `node:sqlite`, so the DTN SQLite tests require Node ≥ 22.13. The repository declares
that requirement; the validation above used Node 22.23.5.
