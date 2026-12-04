# Universal Capability Model (`senda.capability/v1`)

**Status:** IMPLEMENTED. **Basis:** software + tests; no distributed deployment.
**Code:** `packages/senda/src/capability-model.mjs`.
**Tests:** `packages/senda/tests/capability-model.test.mjs`.

## 1. Purpose

Describe any participant — phone, gateway, router, broker, satellite terminal, compute node — with the
same versioned structure, without pretending that a declared capability is a measured availability.

## 2. Schema

```js
{
  schema: 'senda.capability/v1',
  nodeId: 'broker-01',
  nodeClass: 'EXTERNAL_GATEWAY',       // SENDA_NATIVE | EXTERNAL_GATEWAY | INFRASTRUCTURE | COMPUTATIONAL
  label: 'Community MQTT broker' | null,
  platform: { os, runtime, hardware|null },
  interfaces: [{
    id, protocol, direction,           // direction: IN | OUT | BIDIRECTIONAL
    maxPayloadBytes, mtuBytes|null, rateBps|null,
    latencyMs, energyJ, costEUR,
    availability,                      // AVAILABLE | UNAVAILABLE | PERMISSION_REQUIRED | HARDWARE_ABSENT | UNVERIFIED
    encryptionAllowed,
    successProbability|null, successProbabilityBasis|null,
    failureDomain|null, domainAvailability|null,
    broadcast, evidence|null, note|null
  }],
  transformations: [{
    id, from, to, lossless,
    maxPayloadBytes|null, requiresPlaintext,
    latencyMs, energyJ, costEUR,
    evidence|null, note|null
  }],
  declaredRoles: [...],
  addressing: { schemes: [...], globallyRoutable, inboundReachable },
  connectivity: { inbound, outbound, relayed, mobility|null },
  storage: { availableBytes|... }|null,
  compute: { cpuCores|accelerators|... }|null,
  energy: { batteryJ|... }|null,
  geography: { lat, lon }|null,
  services: [{ id, capability, classification|null }],
  availability,
  status,
  trustTier,                           // 1 = highest, 3 = lowest
  validUntilMs|null,
  evidence|null,
  fingerprint                          // BLAKE2b-256 of canonical descriptor
}
```

## 3. Validation rules

- Required: `nodeId`, `nodeClass`, `platform.os`, `platform.runtime`, at least one interface, `availability`, `trustTier`.
- Interface ids are unique; directions and availability are enumerated.
- `maxPayloadBytes > 0`, `mtuBytes ∈ (0, maxPayloadBytes]`, numeric costs are non-negative.
- If a probability is declared, a `failureDomain` is required. A probability without a domain is ambiguous
  and rejected.
- `transformations[].lossless` is mandatory: no transformation is silently assumed lossless.
- No default probability, latency, energy or cost is invented. Optional fields stay `null`.
- `fingerprint` is deterministic: same content → same hash; any change → different hash.

## 4. Roles are derived

`deriveCapabilityRoles(descriptor)` computes roles from current capabilities and availability. Examples:

```text
receive + emit              → GATEWAY
bidirectional interface     → RELAY
transformations             → TRANSLATOR
storage.availableBytes > 0  → STORAGE
computational node          → PROCESSOR / EDGE_INTELLIGENCE
declared broker service     → BROKER
```

An unavailable node exercises no operational roles, even if its interfaces are still declared.

## 5. Transformation search

`findTransformationChain(descriptor, from, to, options)`:

- explores simple chains up to `maxTransforms` (default 2);
- prefers lossless chains, then lower latency/energy/cost/steps;
- filters by payload size, evidence and plaintext policy;
- returns a specific reason when blocked:
  - `NO_TRANSFORMATION`,
  - `PLAINTEXT_REQUIRED`,
  - `EVIDENCE_NOT_ADVERTISABLE`.

## 6. One-hop negotiation

`negotiateCapabilities(source, gateway, requirements)` verifies that:

1. source and gateway are available and not expired;
2. gateway trust tier is acceptable;
3. source can emit `fromProtocol`;
4. gateway can receive `fromProtocol`;
5. payload fits both, and the transformation fits;
6. encryption is allowed on both sides for private payloads;
7. the transformation chain exists and respects plaintext policy;
8. gateway can emit `toProtocol`;
9. evidence is advertisable when required;
10. latency, cost and energy budgets are respected.

It returns the interface pair, transformation chain, lossless flag, plaintext requirement, latency, energy,
cost and evidence class.

## 7. Example

```js
const gateway = createCapabilityDescriptor({
  nodeId: 'gw-1', nodeClass: 'EXTERNAL_GATEWAY',
  platform: { os: 'Linux', runtime: 'Node.js' },
  interfaces: [
    { id: 'in', protocol: 'HTTP', direction: 'IN', maxPayloadBytes: 65536,
      latencyMs: 40, energyJ: 1, costEUR: 0, availability: 'AVAILABLE',
      encryptionAllowed: true, evidence: liveEvidence },
    { id: 'out', protocol: 'MQTT', direction: 'OUT', maxPayloadBytes: 65536,
      latencyMs: 30, energyJ: 1, costEUR: 0, availability: 'AVAILABLE',
      encryptionAllowed: true, evidence: liveEvidence },
  ],
  transformations: [
    { id: 'h2m', from: 'HTTP', to: 'MQTT', lossless: true,
      latencyMs: 5, energyJ: 0.1, costEUR: 0, evidence: liveEvidence },
  ],
  availability: 'AVAILABLE', trustTier: 2,
});

const r = negotiateCapabilities(source, gateway, {
  fromProtocol: 'HTTP', toProtocol: 'MQTT', payloadBytes: 1024,
  privatePayload: true, requireVerifiedEvidence: true, maxTrustTier: 2,
});
```

## 8. Not claimed

- The registry is local and in-memory; there is no global capability directory.
- Descriptors are not signed in this cycle (fingerprint is integrity of content, not authenticity).
- No proof that a participant telling the truth about capabilities will behave correctly.
- No measured latency/energy/cost; all such values are declared by the caller.

## 9. Next steps

- Sign descriptors with COSE_Sign1 and publish trust anchors.
- Add a capability-exchange protocol between domains.
- Add temporal validity windows and automatic expiry events.
- Add a schema registry and version negotiation.
