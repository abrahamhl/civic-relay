# Adaptive Interdomain Routing

**Status:** PARTIAL. **Basis:** per-segment planner + existing adaptive router; no routing daemon.
**Code:** `planPropagation()`, `adaptive-router.mjs`, `route-class.mjs`, `opportunistic-routing.mjs`.

## 1. Routing is not one algorithm

Different segments need different strategies:

| Segment | Candidate strategy | Current support |
|---|---|---|
| Conventional IP | OSPF/BGP/static/policy routing | Not implemented; external. |
| Multipath | MPTCP/MP-QUIC/segment routing | Not implemented. |
| DTN | Bundle Protocol, contact graph routing, PRoPHET, spray-and-wait | Durable store + per-hop bundle exist; CGR not implemented. |
| Opportunistic | store-carry-forward, utility/geographic forwarding | `opportunistic-routing.mjs` partial. |
| Content-centric | NDN/CCN, caching, named data | Not implemented. |
| Adaptive hybrid | choose per segment, compose | `planPropagation` composes declared segments. |

The architecture explicitly allows **per-segment** choices. It does not require one routing algorithm
for the entire path.

## 2. How the fabric planner routes

`planPropagation` is a capability-level route planner:

1. Start from the origin's usable egress protocol(s).
2. At each `(node, protocol)` state, allow a declared transformation to another protocol.
3. Allow forwarding to another participant that can receive that protocol.
4. Enforce hard constraints at every step.
5. Return the best admissible plans, with each segment and transformation exposed.

It is not a replacement for IP routing. It decides **which capability to use next**, not how a router
forwards a packet inside a domain.

## 3. Relationship to `adaptive-router.mjs`

`adaptive-router.mjs` optimises fragment allocations across bearers with correlated failure domains,
epistemic gating, battery reserve and cost. It answers: *how should I split k-of-n fragments across
available bearers?*

`gateway-fabric.mjs` answers: *through which participants and protocol changes should the object travel?*

They are complementary. A future composition could:

1. use the fabric planner to find a multi-segment path;
2. use the adaptive router at each segment to allocate fragments across local bearers;
3. use the DTN store between segments.

This composition is **not** implemented end-to-end in this cycle.

## 4. Hard constraints and evidence

Every candidate segment must pass:

- availability and expiry;
- trust tier;
- payload size;
- encryption permission;
- plaintext policy;
- evidence advertisability (`route-class.mjs`);
- deadline, cost, energy.

A simulated link is never selected when `requireVerifiedEvidence` is true. This is the main protection
against optimistic routing.

## 5. Interdomain specifics

- Different domains may use different protocols; transformation chains bridge them.
- Different domains may not trust each other; `maxTrustTier` is a coarse gate, not a federation protocol.
- Different domains may be disconnected; DTN/store-and-forward is the fallback, not live routing.
- Regional coordination and state reconciliation are not implemented.

## 6. Not claimed

- No BGP/OSPF/IS-IS/segment-routing implementation.
- No contact graph routing or PRoPHET integration in the planner.
- No live multipath transport.
- No proof that lexicographic ordering is globally optimal.
- No measured interdomain performance.

## 7. Next steps

1. Add a DTN segment type: if no live path exists, plan a store-carry-forward path with expected contact time.
2. Integrate `adaptive-router` per segment and measure fragment overhead.
3. Add a temporal graph and a contact-window constraint.
4. Add a two-process federation test before any WAN claim.
