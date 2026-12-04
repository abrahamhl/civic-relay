# Universal Gateway Architecture

**Status:** IMPLEMENTED as a capability/selection model. **Not** a deployed gateway daemon.
**Code:** `capability-model.mjs`, `gateway-fabric.mjs`.
**Tests:** `gateway-fabric.test.mjs`, `capability-model.test.mjs`.

## 1. Definition

A gateway is any participant that can **advance** information from one interface/protocol to another,
with or without running SENDA. A participant becomes a gateway by declaring:

```js
{
  nodeId, nodeClass, platform,
  interfaces: [{ id, protocol, direction, maxPayloadBytes, latencyMs, energyJ, costEUR,
                 availability, encryptionAllowed, evidence, failureDomain?, ... }],
  transformations: [{ id, from, to, lossless, maxPayloadBytes?, requiresPlaintext?,
                      latencyMs, energyJ, costEUR, evidence }],
  availability, trustTier, validUntilMs?, evidence
}
```

The full schema is `senda.capability/v1` (see `UNIVERSAL_CAPABILITY_MODEL.md`).

## 2. Why this is not "a list of ports"

A list of ports says what a device supports. A capability descriptor says:

- whether it is available **now**;
- how large a payload it can carry;
- how much latency, energy and money it costs;
- whether it permits encryption;
- which transformations are **lossless**, **lossy**, or **require plaintext**;
- what evidence supports the claim, and whether that evidence is advertisable;
- what trust tier it has;
- when the claim expires.

The selection function uses these facts, not geographic proximity.

## 3. Discovery and selection

`discoverGatewayCandidates()` answers: which participants can take `fromProtocol`, transform it to
`toProtocol` and emit it, under the caller's constraints?

It returns accepted candidates sorted by:

1. lossless before lossy;
2. lower latency;
3. lower cost;
4. lower energy;
5. better trust tier;
6. deterministic node id.

Rejected candidates carry a reason (`NO_TRANSFORMATION`, `PAYLOAD_TOO_LARGE`, `ENCRYPTION_PROHIBITED`,
`EVIDENCE_NOT_ADVERTISABLE`, `DEADLINE_EXCEEDED`, ...). This makes a gateway failure explainable.

## 4. One-way and broadcast transports

The model distinguishes direction (`IN`, `OUT`, `BIDIRECTIONAL`) and a descriptive `broadcast` flag.
A broadcast interface may propagate information, but the planner does **not** infer an acknowledgement.
This prevents presenting an SMS-like or radio-broadcast hop as a confirmed bidirectional link.

## 5. Encrypted forwarding

A gateway can forward opaque bytes without plaintext access. The model enforces:

- if `privatePayload` is true, both sides must allow encryption;
- if a transformation sets `requiresPlaintext: true`, it is rejected for private payloads unless the caller
  explicitly sets `allowPlaintextTransforms: true`;
- a transformation that reads plaintext must be treated as a trusted processing boundary, not as a blind relay.

This is a design constraint, not a claim that every gateway implementation is trustworthy.

## 6. Gateway roles

`deriveCapabilityRoles()` derives roles from current capabilities:

- `ENDPOINT` if it can receive;
- `GATEWAY` if it can receive and emit;
- `RELAY` if it has a bidirectional interface or declares relayed connectivity;
- `TRANSLATOR` if it has transformations;
- `STORAGE` if it has available storage;
- `PROCESSOR` / `EDGE_INTELLIGENCE` for computational nodes;
- `BROKER`, `CACHE`, `DISCOVERY`, `REGIONAL_COORDINATOR` from declared services/capabilities.

Roles are dynamic: changing the descriptor changes the roles. There is no permanent "gateway" label.

## 7. What is missing

- A runtime gateway daemon that actually executes the declared transformations.
- Authentication and revocation of gateway claims (currently trust tier + existing credential system).
- Rate limiting, abuse control and accounting.
- A standard wire format for capability exchange between domains.
- Measurement of real gateway latency/energy/cost.

## 8. Test evidence

The tests cover:

- a direct HTTP→MQTT gateway being accepted;
- a gateway without transformation being rejected;
- a simulated gateway being rejected by the evidence gate;
- payload, deadline, encryption and trust constraints;
- a multi-segment chain HTTP→MQTT→LoRa;
- deterministic ordering and path diversity.

These are software tests, not hardware or network measurements.
