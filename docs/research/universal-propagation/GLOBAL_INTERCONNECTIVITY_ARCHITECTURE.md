# Global Interconnectivity Architecture

**Status:** PARTIAL. **Basis:** design + existing code; no inter-domain deployment.
**Code:** `gateway-fabric.mjs` (capability graph), `route-class.mjs` (evidence gate), `interop.mjs` (CAP export).

## 1. Problem

SENDA must coordinate information across independently administered networks: different addressing,
routing, authentication, transports and operators. It must not require a single central authority.

The practical question is not "can we run BGP?" but "which independent domain can accept this object
now, under which identity, and advance it without lying about the result?"

## 2. Domains and boundaries

A domain is a set of participants sharing an administrative and failure profile. Boundaries may be:

- Internet autonomous systems and enterprise networks.
- Mobile operators and carrier-grade NAT.
- Private Wi-Fi, community mesh and local-only LANs.
- Satellite operators and direct-to-device services.
- Amateur radio and licence-restricted bands.
- Institutional networks with their own trust anchors.

Crossing a boundary may require a **gateway participant** that declares:

- ingress and egress protocols,
- address/identity translation,
- allowed classifications and trust tier,
- whether it can forward encrypted bytes or needs plaintext,
- capacity, latency, cost, energy and evidence.

This is the `senda.capability/v1` descriptor.

## 3. Interconnection patterns

| Pattern | What it solves | Current state |
|---|---|---|
| Direct IP / IPv6 | Native global reachability | Not implemented end-to-end. |
| NAT traversal (STUN/TURN/ICE) | Reaching devices behind CGNAT | Design only; no live test. |
| Reverse / outbound connection | Device reachable without inbound port | Existing relay concepts; not generalised. |
| Overlay/tunnel | Logical network over unrelated underlays | Partial (existing relay/VPN ideas). |
| Federated gateway | Two domains cooperate without merging | Capability descriptor models it; no protocol. |
| Store-and-forward / DTN | Disconnected domains reconcile later | Existing durable store; no cross-region sync. |
| Protocol gateway | Different application protocols | `findTransformationChain` + adapters. |

## 4. Addressing and identity

SENDA must not assume that an address is a stable identity. The architecture separates:

1. **Cryptographic identity** (key material, credentials; existing `roles.mjs`).
2. **Network address** (IP, port, ephemeral identifier).
3. **Propagation identity** (bundle/event identifier).
4. **Ephemeral rendezvous** (rotating mailbox/beacon identifiers; `stranger-gateway.mjs`).

The capability descriptor carries `addressing.schemes`, `globallyRoutable` and `inboundReachable`, but
does not pretend that a declared address is reachable. Evidence gating decides whether it can be advertised.

## 5. What the planner does across domains

`planPropagation` treats every participant as a capability node, regardless of administration. A path can
cross:

```text
phone (HTTP) → community broker (HTTP→MQTT) → LoRa gateway (MQTT→LoRa) → field node (LoRa)
```

The plan exposes each transformation and its evidence class. It does not claim that the domains trust each
other; trust is a separate constraint (`maxTrustTier`) and the existing credential system remains authoritative.

## 6. Failure and independence

Domain availability is modelled per link. When interfaces declare `failureDomain` and
`domainAvailability`, the planner computes a series probability with correlated domains:

```text
P(path) = Π_domains [ q_d · Π_links_in_domain p_link ]
```

If those values are absent, the planner returns `deliveryProbability: null` instead of inventing one.
This is deliberate: an unknown probability is not a 0.5.

## 7. Not claimed

- No BGP/OSPF/IS-IS implementation.
- No tested NAT traversal.
- No cross-domain authentication protocol.
- No guarantee that a public Internet path is available, lawful or stable.
- No claim that the synthetic benchmark represents real inter-domain reachability.

## 8. Next steps

1. Define a federated gateway handshake (capability exchange + trust anchor + revocation).
2. Implement a loopback two-process federation test before any WAN test.
3. Add a NAT-traversal adapter (ICE/QUIC) with explicit failure reporting.
4. Add temporal capability updates so domain availability can change during a plan.
