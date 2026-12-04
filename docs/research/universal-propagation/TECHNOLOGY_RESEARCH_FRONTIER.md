# Technology Research Frontier

**Status:** OPEN. **Basis:** literature/standards review; no exhaustive claim.
**Rule:** a technology enters the implementation backlog only with a scientific basis, a feasible adapter
path and a measurable experiment. Exotic names are not capabilities.

## 1. Screening criteria

For every candidate:

1. Scientific basis (papers, RFCs, standards).
2. Technical feasibility in this repository.
3. Integration cost and dependencies.
4. Expected effect on reach, probability, latency or cost.
5. Existing alternatives.
6. Required experiment and success metric.
7. Security/privacy impact.
8. Legal/regulatory constraints.

## 2. Frontier areas

### Internet and transport

- QUIC connection migration and multipath QUIC.
- Multipath TCP / MP-QUIC.
- Information-centric networking (NDN/CCN): named data, in-network caching.
- Content-addressed delivery (IPFS-like) and hash-linked objects.
- Delay-tolerant Bundle Protocol RFC 9171 and contact graph routing.
- Network coding, fountain codes, RaptorQ, random linear network coding.

### Wireless and space

- LEO satellite constellations and direct-to-device services.
- LoRa/Meshtastic duty-cycle and payload limits.
- BLE extended advertising and periodic advertising.
- Wi-Fi Aware / Wi-Fi Direct discovery.
- Amateur radio satellites (receive/transmit constraints, encryption prohibition).
- SDR-based passive sensing (ADS-B, AIS, weather satellites).

### Distributed systems

- CRDTs and causal consistency for regional reconciliation.
- Byzantine fault tolerance and equivocation detection.
- Distributed hash tables for capability discovery.
- Verifiable delay functions / proof-of-work as anti-abuse (already modelled in `stranger-gateway.mjs`).
- Trusted execution environments for plaintext transformations.

### Security and privacy

- Secure multi-party computation and homomorphic encryption (research only).
- Traffic-analysis resistance and cover traffic.
- Capability-based authorisation and delegation.
- Post-quantum signatures and key rotation.

### AI / optimisation

- Graph neural networks for path scoring (only if benchmarked).
- Reinforcement learning for switching policy (only if benchmarked).
- Distributed/federated inference with privacy constraints.
- Model predictive control for network selection.

## 3. Hypotheses worth testing

| Hypothesis | Experiment |
|---|---|
| Temporal contact-aware planning beats static planning under intermittent links | Simulate contact windows; compare reachability and delay. |
| Network coding improves delivery under correlated losses | Compare k-of-n erasure vs. RLNC on the same synthetic links. |
| Caching named objects reduces repeated propagation cost | Add an in-network cache layer and measure bytes saved. |
| A signed capability descriptor reduces false advertisements | Add signatures and test forgery/replay rejection. |
| Per-segment adaptive choice beats a single global algorithm | Reuse the benchmark with heterogeneous segment models. |

## 4. De-prioritised / rejected

- Intercepting third-party communications.
- Controlling foreign industrial systems.
- Unlicensed transmission or power limits.
- Presenting simulations as field measurements.
- Adding AI without a measurable baseline improvement.

## 5. Not claimed

This list is not exhaustive. Absence of a technology here is not a judgment that it is useless. The
programme is explicitly open to adjacent fields; new entries require evidence, not enthusiasm.

## 6. Next steps

1. Maintain this document as a living backlog with status and experiment results.
2. Add a `research/` index linking each experiment to code and evidence.
3. Require a reproducible benchmark before integrating any optimisation or AI method.
