# Global DTN and Asynchronous Delivery

**Status:** PARTIAL. **Basis:** existing durable store + bundle; no global DTN deployment.
**Code:** `dtn-durable-store.mjs`, `hop-authenticated-bundle.mjs`, `bundle.mjs`, `erasure.mjs`,
`senda-bundle.mjs`; E2E harness `scripts/e2e/senda-transport-dtn-e2e.mjs`.

## 1. Why DTN is central

When connectivity is intermittent, the correct model is store-carry-forward, not a continuous session.
This is the natural fit for disaster, remote, maritime, satellite and vehicle scenarios.

## 2. What exists

- SQLite WAL durable store in Node with per-row SHA-256, monotonic clock, quota, equivocation and revocations.
- Per-hop authenticated bundle with Merkle fragment proofs, custody chain, monotonic TTL and replay logic.
- Erasure coding for k-of-n fragment delivery.
- Deterministic CBOR + COSE_Sign1 container (SendaBundle v1).
- E2E loopback harness between processes.

## 3. What is not a global DTN

- No Bundle Protocol RFC 9171 convergence-layer implementation.
- No contact graph routing (CGR).
- No inter-region synchronisation protocol.
- No store-and-forward across independently administered relays.
- No validated long-duration disconnection/reconciliation.

The existing store is a local durable building block, not a planetary network.

## 4. Asynchronous semantics

An asynchronous system must distinguish:

- accepted by a local store;
- custody transferred;
- received by a peer;
- reconstructed;
- delivered to an application;
- acknowledged by the destination;
- expired or revoked.

The project's delivery-state and custody modules already separate some of these. The fabric planner
does not yet model custody; it plans capability segments.

## 5. Regional operation

The target architecture allows regions to operate independently and synchronise later. That requires:

- region identity and trust anchors;
- conflict-free or causally consistent event reconciliation;
- expiry and revocation propagation;
- quotas and prioritisation;
- partition detection and merge policy.

None of this is implemented in this cycle. It must be designed before claiming regional autonomy.

## 6. Security

- DTN payloads should remain end-to-end encrypted; relays forward opaque bundles.
- Per-hop signatures prove hop custody, not content truth.
- Replay and equivocation must be rejected by the store (partial implementation).
- A store that can read plaintext is a trusted boundary.

## 7. Next steps

1. Add a two-region loopback synchronisation test.
2. Add custody transfer to the plan record.
3. Add contact-window-aware planning.
4. Add a reconciliation protocol with explicit conflict reporting.
