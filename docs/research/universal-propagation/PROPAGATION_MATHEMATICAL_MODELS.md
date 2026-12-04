# Propagation Mathematical Models

**Status:** PARTIAL. **Basis:** known mathematics + implemented subsets; no new theorem claimed.
**Code:** `gateway-fabric.mjs` (series probability), `adaptive-router.mjs` (correlated domains),
`delivery-assurance.mjs` (Beta-Binomial lower quantile), `deadline-redundancy.mjs` (convolutions).

## 1. Graph theory

Used now:

- weighted directed graph of capabilities;
- simple-path search with cycle protection;
- reachability under hard constraints;
- per-link failure-domain grouping.

Proposed:

- temporal graphs with contact windows;
- multilayer/multiplex metrics;
- hypergraphs for multi-party links;
- articulation points and minimum cuts for resilience;
- graph partitioning for regional coordination;
- community detection for administrative domains.

## 2. Probability and stochastic systems

Used now:

- series probability with correlated domain availability;
- Beta-Binomial lower credible quantile for bearer reliability (`adaptive-router`);
- exact Poisson-binomial convolutions for fragment delivery (`deadline-redundancy`).

Proposed:

- semi-Markov contact processes;
- Bayesian updating of link reliability from observations;
- expected delivery time under contact schedules;
- reliability theory for node failure and repair.

The project does not invent prior probabilities. A missing prior yields `null` or demands an explicit
scenario input.

## 3. Information theory

Investigated:

- Shannon capacity and rate-distortion as planning bounds, not as measured radio capacity;
- fountain/Raptor codes and random linear network coding for lossy broadcast;
- redundancy optimisation under energy/bandwidth constraints;
- compression vs. transmission trade-offs.

Implemented in the wider repo: erasure coding (`erasure.mjs`) and redundancy planning. Not implemented:
network coding and fountain codes in the new fabric planner.

## 4. Percolation and diffusion

Investigated:

- percolation thresholds under node/edge removal;
- epidemic/rumour spreading as a propagation analogue;
- replication and fragmentation strategies;
- cascading failures across correlated domains.

Not implemented as a validated model. The benchmark can be extended to sweep node-removal rates and
measure reachability, but that would still be simulation.

## 5. Optimisation and adaptive intelligence

Used now:

- exact-ish combinatorial allocation in `planAdaptiveMultiNetwork` (constructive + 1-swap, multi-start);
- lexicographic multi-objective ordering in `planPropagation`;
- no machine learning in the planner.

Proposed, but not justified yet:

- reinforcement learning for per-segment policy;
- graph neural networks for path scoring;
- model predictive control for network switching;
- game-theoretic resource allocation.

Rule: no AI technique is integrated unless it produces a measurable improvement over the deterministic
baseline on a reproducible benchmark.

## 6. What is not claimed

- No new mathematical result.
- No proof of optimality beyond explicit bounds.
- No measured probability distributions.
- No claim that a synthetic generator resembles a real disaster network.

## 7. Next experiments

1. Add a temporal contact graph and compare greedy vs. time-aware planning.
2. Add a Pareto frontier and measure the cost of collapsing it to one plan.
3. Sweep failure-domain correlation and measure the optimism gap against an independent model.
4. Add network coding to the fragment layer and benchmark bytes-over-air vs. delivery probability.
