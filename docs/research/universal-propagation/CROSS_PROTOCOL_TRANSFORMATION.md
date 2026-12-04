# Cross-Protocol Transformation

**Status:** PARTIAL. **Basis:** declared transformation chains; no claim of general semantic equivalence.
**Code:** `findTransformationChain()` in `capability-model.mjs`; `interop.mjs`; `physical-transcoders.mjs`.

## 1. The hard part is meaning, not bytes

Turning HTTP into MQTT is an engineering adapter. Preserving:

- identity and provenance,
- timestamps and expiry,
- classification and authorisation,
- delivery requirements,
- integrity and signature coverage,
- attachments and references,
- acknowledgement semantics,

is a semantic problem. A transformation is therefore classified, not assumed.

## 2. Transformation classes

| Class | Meaning | Example |
|---|---|---|
| `LOSSLESS` | The target representation can reconstruct the information object. | JSON event ↔ CBOR event with an explicit schema. |
| `LOSSY` | Some fields are dropped or approximated. | Event → SMS summary with a reference id. |
| `PLAINTEXT_REQUIRED` | The adapter must read the payload. | Re-writing natural language into CAP. |
| `OPAQUE` | Bytes are forwarded without interpretation. | Encrypted blob over an MQTT bridge. |
| `ONE_WAY` | Delivery becomes a notification; no confirmation. | Broadcast/push/SMS to a non-acknowledging receiver. |

The model records `lossless` and `requiresPlaintext`; the planner rejects lossy transformations when
`requireLossless` is set and rejects plaintext transformations for private payloads unless explicitly allowed.

## 3. Chain search

`findTransformationChain(descriptor, from, to, options)` explores simple chains up to
`maxTransforms`. It prefers lossless chains, then lower latency, energy, cost and fewer steps. It filters
by payload size, evidence and plaintext policy. It distinguishes:

- `NO_TRANSFORMATION` — no declared path;
- `PLAINTEXT_REQUIRED` — a path exists but needs plaintext;
- `EVIDENCE_NOT_ADVERTISABLE` — a path exists but its evidence is simulated/stale/missing.

## 4. Information representation

The Event Fabric is the canonical object in this repository (`senda.event/v1`). A transport-independent
representation requires:

- canonical serialization (JSON canónico / CBOR determinista);
- deterministic identifiers (`eventId` is content-derived);
- explicit timestamps and `expiresAtMs`;
- provenance and integrity separate from confidence;
- schema version and classification;
- a stable `payload` plus typed extensions.

SendaBundle v1 already provides a signed CBOR container. This cycle does **not** add an Event Fabric bundle
type; that remains a protocol decision requiring a specification change and an ADR.

## 5. Where transformations can happen

1. At the origin application.
2. At a gateway with plaintext access.
3. At a trusted execution boundary.
4. At the destination after opaque transport.

The best design for privacy is to keep the payload opaque and transform only its envelope. When semantic
transformation is required, the processing boundary must be explicit and authorised.

## 6. Not claimed

- No general proof that protocol conversion preserves semantics.
- No tested adapter for MQTT, Matrix, XMPP, CAP ingestion or SMS.
- No claim that encrypted payloads can be transformed without decryption.
- No claim that a lossy transformation is acceptable for every emergency use.

## 7. Next experiments

1. Event → CAP → Event round-trip with fixture-based semantic assertions.
2. HTTP → MQTT → HTTP opaque blob test with a real broker.
3. Measure conversion overhead (bytes, latency, energy) per adapter.
4. Add a schema registry and version negotiation before claiming cross-version compatibility.
