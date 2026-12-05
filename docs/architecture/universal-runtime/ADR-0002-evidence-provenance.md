# ADR-0002 · Evidence provenance and the end of synthetic LIVE_PROBE

**Status:** Accepted (UF-02, 2026-12-05).

## Context

UF-01 tests and the `/senda/tejido` demo used helpers that produced `kind: 'LIVE_PROBE'` with
`probeVerified: true` from synthetic objects. Even when labelled in prose, the data shape was
indistinguishable from a real probe. That violates the truth rules and P0-B.

## Decision

Introduce `senda.evidence/v1` with explicit provenance:

| Provenance | Meaning | Who can produce it |
|---|---|---|
| `SIMULATION` | scenario or test | operator/TEST; always not real |
| `DECLARED_CAPABILITY` | declaration, not reachability | operator/catalog |
| `DISCOVERED_CAPABILITY` | discovery result | discovery adapter/operator |
| `PASSIVE_OBSERVATION` | real passive observation | ADAPTER/OPERATOR/EXTERNAL |
| `ACTIVE_PROBE` | real active probe | ADAPTER only |
| `VERIFIED_TRANSFER` | real transfer with confirmation | ADAPTER only |
| `EXTERNAL_ATTESTATION` | third party attestation | EXTERNAL |

Rules:

1. A producer of kind `TEST` is downgraded to `SIMULATION` by `effectiveProvenance`.
2. `probeEvidence()` throws unless `producer.kind === 'ADAPTER'`.
3. `transferEvidence()` throws unless `producer.kind === 'ADAPTER'`.
4. `observedEvidence()` rejects `TEST`.
5. Every observation carries: source, producer, observedAt, method, scope, confidence, optional expiry.
6. `evidenceToRouteClass()` maps provenance into the existing `route-class.mjs` classes:
   - simulation → `SIMULATED_MODEL`;
   - declared/discovered → `UNVERIFIED`;
   - passive/external → `OBSERVED_RECENT/STALE`;
   - active probe → `VERIFIED_LIVE` only with peer identity + link connected + result ok;
   - verified transfer → `VERIFIED_LIVE`.
7. The runtime only emits `ACTIVE_PROBE`/`VERIFIED_TRANSFER` inside an adapter execution path.

## Consequences

Positive:

- Synthetic evidence cannot masquerade as a real probe through the normal constructors.
- The UI can show provenance/scope/method, not just a boolean.
- A test that wants to exercise routing uses `SIMULATION` and the policy must allow it explicitly.

Negative / costs:

- Unit tests must construct explicit evidence; they can no longer reuse a `live()` helper.
- Adapter authors must declare an execution scope and method.
- A malicious caller can still forge an object outside the library; signatures/attestations are a
  future step. The model is a truthful engineering contract, not a security boundary by itself.

## Enforcement

- `packages/senda/tests/evidence-model.test.mjs` asserts TEST downgrade and adapter-only constructors.
- `connectivity-graph.mjs` rejects state/provenance mismatches.
- The runtime creates evidence only after an adapter result.
