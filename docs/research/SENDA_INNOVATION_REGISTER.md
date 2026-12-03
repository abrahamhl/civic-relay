# SENDA — Honest Innovation & Prior-Art Register

**Date:** 03 December 2026  
**Rule (`CLAUDE.md` §1 & Prompt §4):** Never call an established algorithm a SENDA invention. Clearly separate prior art, novel architectural combinations, and unverified originality (no formal patent search has been conducted).

---

## 1. Established Algorithms Used (Explicitly NOT SENDA Inventions)

| Component / Module | Underlying Algorithm / Standard | Prior Art / Citation |
|---|---|---|
| `erasure.mjs` | Systematic Cauchy Reed-Solomon over $\text{GF}(2^8)$ | Reed & Solomon (1960); Blömer et al. (1995) |
| `lt-fountain.mjs` (PR #150, borrador) | Luby Transform rateless codes + Robust Soliton + GF(2) Gaussian elimination | Luby, *LT Codes*, FOCS 2002 |
| `rlnc.mjs` (PR #150, borrador) | Random Linear Network Coding + multi-tag Homomorphic MAC | Ahlswede et al. (2000); Ho et al. (2006); Agrawal & Boneh, ACNS 2009 |
| `cbor-det.mjs`, `cose-sign1.mjs`, `blake2b.mjs` (PR #150, borrador) | Deterministic CBOR, COSE_Sign1, BLAKE2b | IETF RFC 8949, RFC 9052, RFC 7693, RFC 8032 |
| `shard-commit.mjs` (PR #150, borrador) | Merkle tree commitment with 0x00/0x01 domain separation | Merkle (1987); RFC 6962 §2.1 |
| `witness-clock.mjs` (PR #148) | Fault-tolerant interval intersection clock | Marzullo (1984) |
| `welfare-census.mjs` (PR #148) | HyperLogLog cardinality sketch with max-merge CRDT | Flajolet et al. (2007) |
| `rendezvous.mjs` (PR #144) | Asynchronous duty-cycle discovery (Disco) + HMAC schedule | Dutta & Culler, *Disco*, SenSys 2008 |
| `iblt` / diff-sync (PR #149) | Invertible Bloom Lookup Tables | Goodrich & Mitzenmacher, Allerton 2011 |
| `deadline-redundancy.mjs` / `delivery-assurance.mjs` | Poisson-binomial DP, FSD pruning, Beta-Binomial posterior, Nakagami-m / ITU-R P.838-3 | Standard probability & ITU-R propagation literature |
| `capture-recapture.mjs` (PR #149) | Lincoln-Petersen / Chapman estimator + delta-method variance | Chapman (1951) |
| `traffic-shockwave.mjs`, `fire-rothermel.mjs`, `shallow-water-fv.mjs` | LWR shockwaves, Rothermel fire spread, 2D shallow-water FV | Lighthill-Whitham-Richards (1955); Rothermel (1972) |

---

## 2. Genuine SENDA Engineering & Architectural Contributions

These are **system-level combinations, epistemic invariants, and verified implementations** (not claimed as patented inventions; freedom-to-operate / patent search = **not performed**):

| ID | Contribution | Modules | Measurable Software Evidence | Validation Limit |
|---|---|---|---|---|
| **INN-01** | **Correlated-Domain Epistemically-Gated Adaptive Multi-Network Router** | `adaptive-router.mjs`, `route-class.mjs`, `delivery-assurance.mjs`, `deadline-redundancy.mjs` | +12.27 pp delivery gain on S4 shared-tower trap (`0.8426` vs `0.7200`); eliminates +4.60 to +20.03 pp false-safety optimism gap; 20,000-trial MC error $\le 0.0021$. | Simulated (`basis: 'SIMULATION'`); needs field $q_d$ and energy $E_b$. |
| **INN-02** | **End-to-End Epistemic Truth Chain (CLA → Route Class → Delivery State → Promise Auditor)** | `cla.mjs`, `route-class.mjs`, `delivery-state.mjs`, `assurance-loop.mjs` | Structurally prevents UI/planner from displaying simulated routes as live or driver-accepted frames as delivered; promise auditor self-tightens credibility quantile on undercoverage (`76.6%` → `97.0%` simulated compliance). | Software & simulation only. |
| **INN-03** | **Foreign-Path Verified Delivery Over Unaware Networks (SN2 + DKIM/Network Evidence Taxonomy)** | `foreign-path.mjs` (PR #150) | Authenticated AES-GCM RS shards in Crockford Base32 + signed delivery reports + cryptographic intermediary proof (DKIM RFC 8463) vs network-declared metadata. | PR #150 sigue en borrador (no fusionada); necesita prueba real SMS/email/Meshtastic. |
| **INN-04** | **Offline Decentralization Five-Guarantee Suite** | `seniority-buffer.mjs`, `witness-clock.mjs`, `welfare-census.mjs`, `rotating-mailbox.mjs`, `survival-relay.mjs` | 13 oracle + counter-example tests (e.g., 1,000 Sybil keys leave 120/120 veteran family messages intact vs 0/120 naive; survival relay never breaches battery reserve across 2,000 random loads). | Software & simulation; energy costs declared, not measured. |
| **INN-05** | **Hardened Legacy Reassembler & Fail-Closed Reconstruction** | `erasure.mjs`, `bearers.mjs` (PR #151, fusionada) | Bounds orphan DoS to 64 groups / 4 MiB across 10,000-shard flood; fail-closed `verifyShard` / `verifyReconstructed` prevents permanent poisoning; 96.44% V8 line coverage. | Software only; sin validación de campo. |
| **INN-06** | **ICD 203 Analytic Dictamen + Conflict-Capped Evidence Graph** | `analytic-dictamen.mjs`, `evidence-graph.mjs`, `attribution-gate.mjs` | Prevents AI/fusion from reporting HIGH confidence under source conflict; enforces source attribution and detects shared upstream dependencies (`cross-source.mjs`: GDACS mirrors 537/555 USGS events). | Software & historical datasets; no institutional committee certification. |

---

## 3. Open Research Frontiers (Unresolved / Next Cycles)

1. **Authenticated Rateless Fountain Codes for Uncoordinated Multi-Channel Broadcast:** Combining `lt-fountain.mjs` with per-symbol lightweight authentication (e.g., epoch-keyed MAC or Merkle-chunked rateless blocks) to eliminate `n <= 255` RS ceiling while resisting pollution.
2. **In-Network Verification for RLNC:** `rlnc.mjs` currently verifies homomorphic MACs only at the destination (relays cannot drop polluted packets in-flight). Investigating compact homomorphic signatures vs. CPU/battery budget on mobile devices.
3. **Terrain-Aware Coupled RF + Correlated-Domain Availability ($q_d$):** Coupling `radio-planner.mjs` (ITU-R P.526 over Copernicus DEM) and `blackout.mjs` (cell tower battery survival) to derive physics-grounded priors for `adaptive-router.mjs` — followed by real field calibration.
4. **Crash-Consistent Atomic DTN Persistence:** Implementing and power-loss-testing SQLite WAL (`synchronous=FULL`) and transactional IndexedDB adapters for `dtn-state.mjs`.
