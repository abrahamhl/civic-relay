# Multilayer Network Graph

**Status:** IMPLEMENTED as a bounded state graph; PARTIAL temporal/probabilistic layers.
**Code:** `planPropagation()` in `gateway-fabric.mjs`; `route-class.mjs`; `adaptive-router.mjs`.

## 1. Why a plain graph is not enough

A node can speak several protocols; a link exists only for a protocol; a transformation changes the
representation inside a node; evidence and availability change over time. A single untyped graph hides
these distinctions and produces false "connected" results.

## 2. Executable graph

The planner state is:

```text
S = (participant n, current protocol p)
```

Transitions:

```text
T1 (transform):  (n, p) → (n, q)   if n declares a transformation chain p→q
T2 (forward):    (n, p) → (m, p)   if n has a usable egress p and m a usable ingress p
```

Start states are all usable egress protocols of the origin (or one explicit `initialProtocol`).
Goal states are `(target, targetProtocol)` or any `(target, p)` if no target protocol is required.

## 3. Multilayer interpretation

The graph is a multiplex/multilayer network:

- **participant layer** — nodes and capabilities;
- **protocol layer** — links labelled by protocol family;
- **failure-domain layer** — links grouped by correlated availability;
- **evidence layer** — each edge has a route-evidence class;
- **administrative layer** — trust tier and authorisation (partial).

The planner currently uses participant, protocol, failure-domain and evidence layers. Administrative and
temporal layers are declared but not fully exploited.

## 4. Constraints as hard filters

- maximum hops,
- maximum transformations per participant,
- maximum explored states,
- payload size per interface/transformation,
- encryption permission,
- plaintext policy,
- trust tier,
- deadline, cost, energy,
- evidence advertisability.

Paths violating any constraint are not returned. There is no "best effort" that silently drops a hard constraint.

## 5. Ordering, not arbitrary weights

Admissible plans are ordered lexicographically:

1. lossless before lossy;
2. higher declared delivery probability (unknown last);
3. lower latency;
4. lower cost;
5. lower energy;
6. fewer hops;
7. deterministic path key.

This avoids invented coefficients such as "latency weight = 0.3".

## 6. Complexity

The search is a depth-bounded DFS over `(participant, protocol)` states with simple-path and state-cycle
protection. It is exact within the bounds, not globally optimal for unbounded graphs. The benchmark uses
`maxHops = 6`, `maxTransformsPerNode = 2`, `maxStates = 20000` by default.

## 7. Probability model

For a series path, when every forwarding link declares `successProbability`, `failureDomain` and
`domainAvailability`:

```text
P(path) = Π_domains [ q_d · Π_{links in domain} p_link ]
```

This treats links in the same failure domain as correlated at the domain level and conditionally
independent inside it. If declarations are missing or inconsistent, the result is `null`, not a guess.

## 8. Not claimed

- No temporal graph with scheduled contacts.
- No hypergraph or community-detection layer.
- No global optimality.
- No Bayesian posterior over link reliability in this planner (that lives in `delivery-assurance.mjs`).
- No measured probabilities.

## 9. Next steps

1. Add time-indexed states `(n, p, t)` and contact windows.
2. Add a Pareto frontier instead of a single lexicographic order.
3. Add multi-path selection with disjoint failure domains.
4. Add graph metrics: reachability, articulation points, resilience under node removal.
