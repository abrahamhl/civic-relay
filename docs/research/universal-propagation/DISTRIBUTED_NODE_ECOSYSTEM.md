# Distributed Node Ecosystem

**Status:** IMPLEMENTED (registry + roles); PARTIAL ecosystem. **Basis:** software model.
**Code:** `createCapabilityRegistry()`, `deriveCapabilityRoles()`, `createCapabilityDescriptor()`.

## 1. Node classes

| Class | Examples | What it can contribute |
|---|---|---|
| `SENDA_NATIVE` | phone, relay server, field node | create, verify, route, store, coordinate |
| `EXTERNAL_GATEWAY` | MQTT broker, HTTP endpoint, SMS bridge | protocol conversion and forwarding |
| `INFRASTRUCTURE` | router, access point, satellite terminal, vehicle system | connectivity and reach |
| `COMPUTATIONAL` | edge server, workstation, phone contributing compute | processing, inference, caching |

A node is **not** defined by application installation. It is defined by declared capabilities.

## 2. Dynamic participation

A participant may join, leave, disappear, reappear, change network or change capabilities. The registry
supports `upsert`, `remove`, `get`, `has`, `list`, `snapshot`. Each `upsert` rebuilds the descriptor and
recomputes roles.

Important limits:

- The registry is in-memory in this cycle; there is no distributed consensus.
- Two nodes may disagree about the same participant; reconciliation is not implemented.
- A removed node is not globally revoked; revocation must go through the trust/credential system.

## 3. Roles are derivable, not assigned

`deriveCapabilityRoles()` derives roles from current capabilities. Examples:

- receive + emit → `GATEWAY`;
- transformations → `TRANSLATOR`;
- storage capacity → `STORAGE`;
- compute node → `PROCESSOR`;
- accelerated compute node → `EDGE_INTELLIGENCE`;
- relayed connectivity → `RELAY`;
- declared broker/cache/regional service → `BROKER`, `CACHE`, `REGIONAL_COORDINATOR`.

A device may be an endpoint at one moment and a relay later, if its interfaces, battery, permissions and
evidence change. The model supports that because roles are recomputed from the descriptor.

## 4. Capability negotiation

`negotiateCapabilities(source, gateway, requirements)` answers whether a specific gateway can take what the
source emits and advance it. It checks availability, trust, protocol, transformation, payload, encryption,
evidence, deadline and budgets. It returns the interface pair, transformation chain and evidence class.

This is a one-hop negotiation. Multi-hop composition is done by `planPropagation`.

## 5. Lifecycle

1. Declare capabilities (with evidence).
2. Register (local or federated).
3. Discover/negotiate.
4. Plan and forward.
5. Update or expire.
6. Remove/revoke.

Steps 1–6 exist as software functions, but not as a distributed protocol. The registry is a local
building block, not a global directory.

## 6. Not claimed

- No global node directory.
- No Byzantine-fault-tolerant membership.
- No automatic trust anchor distribution.
- No proof that a node is honest because it declared a capability.

## 7. Next steps

- Add a signed capability descriptor (reuse COSE/BLAKE2b) so claims are attributable.
- Add a federation handshake with revocation.
- Add a temporal registry that models availability windows.
- Add a reconciliation test after partition.
