# SENDA — Master Engineering Audit, Independent Red Team & Funding Readiness Assessment

**Date:** 03 December 2026
**Repository:** `https://github.com/abrahamhl/civic-relay`
**Audited Baseline (`master`):** `e74cbd42ed722a91042c62f8ff0997fc2c00f394` (merge de PR #156, tras #151/#152/#154/#155; `2026-12-03`)
**Baseline anterior citado en la primera pasada:** `2a8f059` (PR #149). Se conserva para trazabilidad; las cifras de esta revisión usan el baseline nuevo cuando se indica.
**Audited Production (`https://civic-relay-investor.vercel.app`):** `2a8f0596d22d745f02a96747e3369db0e3730fae` (`workingTree: "MODIFIED"`, deployed `2026-12-02T22:54:05Z` by `vercel[bot]`, `physicalValidation: "NOT_PERFORMED"`, `emergencyService: false`)
**Open Draft PR Inspected:** PR #150 (`ccr-2c38b984-yaiu0m`, 84 files, **NOT merged to `master` and NOT deployed**).
**Merged after the first pass:** PR #151 (`c8ffc8d`), PR #154 (`0744cce`), PR #152 (`4c71303`), PR #155 (`352d1fb`), PR #156 (`e74cbd4`). **Cierre:** PR #153 (`e4a7da3`) y PR #157 (`2eef1e2`, evidencia `proof-2026-12-03.json`) fusionadas; el baseline de código auditado sigue siendo `e74cbd4` y los cambios posteriores son documentación/evidencia.
**Reference Prior Audit:** [`docs/audits/AUDITORIA_DD_2026-11-30.md`](AUDITORIA_DD_2026-11-30.md)
**Epistemic Rule (`CLAUDE.md` §1):** Every number is measured by executed code/CI or cited from a verified artifact; unmeasured values are marked `null` / "no medido"; every simulation is labeled `SIMULATION`.

---

## 0. Revisión posterior a las fusiones (#151–#156)

Esta sección corrige la primera pasada. Las PR #151, #154, #152, #155 y #156 están en `master`; sus CI quedaron verdes y sus suites se ejecutaron localmente con Node 22. La PR #153 (este documento) sigue pendiente de fusión.

| PR | SHA de merge | Qué aporta | Estado real |
|---|---|---|---|
| #151 | `c8ffc8d` | Endurecimiento del reassembler Reed-Solomon y `splitShards` | Fusionada; pruebas adversariales |
| #154 | `0744cce` | Meshtastic WebBluetooth fail-closed y `verifyLedger` con `expectedHeadHash`/`minRecords` | Fusionada; 31 core + 14 PCI |
| #152 | `4c71303` | ADAPT-01: dominios correlacionados, puerta epistémica, batería/coste y LP independiente | Fusionada; oráculo exacto y benchmark |
| #155 | `352d1fb` | Árbol Maestro C01–C10 y `/senda/arbol` | Fusionada; 10/10 y E2E |
| #156 | `e74cbd4` | Purple Team PT01–PT05 **remediado** y `/senda/purple` | Fusionada; main + adversarial + E2E |

**Corrección explícita de la primera pasada:** la PR #152 y la PR #155 no estaban fusionadas cuando se escribió el primer borrador; ahora sí. Las cifras de la primera pasada que decían «PR open» quedan obsoletas. El estado físico sigue siendo **0 ensayos reales**.

---

## 1. Executive Summary (Unvarnished)

SENDA has built an unusually broad, mathematically disciplined software research core (**278 civil modules** on `master`, **293** on draft PR #150; **5 defense modules** strictly isolated in `packages/senda/src/defense/`), backed by **1,600+ passing Node.js tests** (núcleo + adversarial; el conteo exacto depende de la suite y se cita abajo), strict epistemic gating (`route-class.mjs`, `cla.mjs`, `delivery-state.mjs`), and a live public web showcase (`https://civic-relay-investor.vercel.app`).

However, **software maturity is not operational readiness**:
1. **Zero physical RF/device validation exists.** `evidence/field/latest.json` is `SIMULATED_VALIDATED` on `HTTP_LOCALHOST` (`PENDING_REAL_DEVICES`). `evidence/device-field/summary.json` is `REAL_CHROMIUM_BROWSER_APIS_NOT_PHONE_D2D` (`sha: "LOCAL"`, `2026-10-24`).
2. **Protocol & architecture fragmentation is high.** Across PRs #144, #146, #148, #149, and draft PR #150, there are **four overlapping envelope/alert formats** (`envelope.mjs` v2, `svbe.mjs` SVB1, `offline-alert.mjs` OAL1, `senda-bundle.mjs` SendaBundle v1) and **four overlapping fragmentation/FEC stacks** (`erasure.mjs` SF v1, `foreign-path.mjs` SN2, `shard-commit.mjs` Merkle C1/M1, `lt-fountain.mjs` L1 / `rlnc.mjs`).
3. **Evidence SHA drift.** Key quality artifacts (`coverage-report.json`, `mutation-report.json` at `265b76e9`, `proof-2026-12-02.json` at `a29403b`) lag behind `master` (`2a8f059`).
4. **No institutional integration, no PKI anchor agreement, no CE/RED certification, no independent human security audit, and no signed commercial/pilot contract.**

---

## 2. Strict Capability Classification Matrix (Never Conflated)

| Capability / PR | Implemented | Tested in Software | Simulated | Measured w/ Physical Hardware | Independently Validated | Institutionally Authorised | Deployed (Prod Web) |
|---|---|---|---|---|---|---|---|
| **PR #144** (`ddbff2e`) — Offline alerts OAL1, rendezvous, outage tomography, assurance loop, `/senda/sinred` | Yes | Yes (unit + Chromium E2E) | Yes (declared) | **No** (`PENDING_REAL_DEVICES`) | **No** | **No** | Yes (`/senda/sinred` HTTP 200) |
| **PR #146** (`e2563e8`) — Durable custody (`CUSTODY`), extended delivery states, epistemic routing, CLA, SVBE v1, SSE backpressure | Yes | Yes (unit + contract) | Yes (declared) | **No** | **No** | **No** | Partial (core synced; no hosted relay server) |
| **PR #148** (`a29403b`) — 5 decentralization guarantees (seniority buffer, Marzullo witness clock, HLL welfare census, rotating mailbox, survival relay) | Yes | Yes (unit + oracles) | Yes (declared) | **No** | **No** | **No** | Yes (in `/senda/sinred` ch. 07) |
| **PR #149** (`2a8f059`) — Analytic dictamen (ICD 203), capture-recapture, rogue-cell detector, attribution gate, coordination detector, evidence graph, IBLT, goal planner, `/senda/inteligencia` | Yes | Yes (unit + E2E) | Yes (declared) | **No** | **No** | **No** | Yes (`/senda/inteligencia` HTTP 200) |
| **PR #150 (DRAFT)** (`ccr-2c38b984-yaiu0m`) — Device assist, `foreign-path.mjs` (SN2 + DKIM), `shard-commit.mjs`, `lt-fountain.mjs`, `rlnc.mjs`, `SendaBundle v1` (CBOR+COSE+BLAKE2b), `dtn-state.mjs`, `cap-xml.mjs`, `osint-sandbox.mjs`, AUD-01–07 | Yes (branch only) | Yes (19/19 CI checks on branch) | Yes (`SIMULATION_RESULTS.json`) | **No** | **No** | **No** | **No** (`/senda/asistencia` HTTP 404) |
| **PR #151** (`c8ffc8d`) — Legacy RS reassembler (`erasure.mjs`) & `splitShards` (`bearers.mjs`) hardening against poisoning, OOM DoS, `k=0` | Yes | Yes (8 new adversarial tests, 96.44% line cov) | N/A | **No** | **No** | **No** | Merged in `master` |
| **ADAPT-01 / PR #152** (`4c71303`) — Correlated-domain multi-objective epistemically-gated adaptive router | Yes | Yes (unit + exact oracle + independent brute-force test + 20k MC benchmark) | Yes (declared, seed 20261203) | **No** | **No** | **No** | Merged in `master` |
| **PR #154** (`0744cce`) — Meshtastic GATT fail-closed + PCI ledger head pinning | Yes | Yes (31 core + 14 PCI tests) | Yes (declared) | **No** | **No** | **No** | Merged in `master` |
| **PR #155** (`352d1fb`) — Árbol Maestro C01–C10 + `/senda/arbol` | Yes | Yes (10/10 unit + Chromium E2E in CI) | Yes (declared) | **No** | **No** | **No** | Merged in `master` |
| **PR #156** (`e74cbd4`) — Purple Team PT01–PT05 remediado + `/senda/purple` | Yes | Yes (main + adversarial + Chromium E2E in CI) | Yes (declared) | **No** | **No** | **No** | Merged in `master` |
| **Android App** (`apps/senda-android`, `eu.senda.field`) — BLE beacon/mailbox, Wi-Fi survey, USB-CDC, offline WebView | Yes | Yes (JVM tests + debug APK CI) | N/A | **No** (test keystore; no field log) | **No** | **No** | **No** (no Play Store release; `SENDA_UPLOAD_KEYSTORE_B64` missing) |
| **iOS App** (`apps/senda-ios`) — Drive autostart + bundled web | Yes (minimal) | Yes (CI simulator) | N/A | **No** | **No** | **No** | **No** |
| **Desktop Command Center** (`apps/command-center`, Tauri + Vite) | Yes | Yes (59 tests) | Yes | **No** | **No** | **No** | Tag `senda-desktop-latest` only |
| **Federated Relay** (`packages/senda-relay`) — HTTP `/sync`, SSE, Nostr WS | Yes | Yes (22 tests + localhost tri-country lab) | Yes (localhost) | **No** | **No** | **No** | **No** (no hosted production relay) |
| **Hardware Modules** (`hardware/modules/`: Radar, LoRa, BLE, Hydrometeo) | CAD/BOM/Firmware | Firmware CI compile (Radar) | Yes | **No** | **No** | **No** (no CE/RED) | **No** (NOT for sale) |

---

## 3. Baseline Repository, Dependency, Evidence & Safety Verification

### 3.1 Safety Switches (Verified Intact)
- `REMOTE_COMMANDS_PUBLIC_ENABLED = false` in [`packages/senda/src/remote-command.mjs`](../../packages/senda/src/remote-command.mjs) (line 27). Public remote actions remain disabled pending institutional PKI.
- Defense vault (`packages/senda/src/defense/`, 5 files) is strictly excluded from civil `index.mjs` and from `investor-next/public/senda/core/` via `sync-web.mjs`, verified by automated boundary tests.
- Illustrative TLEs remain explicitly labeled `basis: 'ILLUSTRATIVE'` and fail authentic checksum verification.

### 3.2 Evidence SHA Drift Audit
| Evidence Artifact | Recorded SHA / Date | Current `master` (`2a8f059`) Parity | Status |
|---|---|---|---|
| `evidence/proof/proof-2026-12-02.json` | `a29403b` (`2026-12-02T22:29Z`) | Behind by 1 merge (PR #149) | **STALE** |
| `evidence/quality/coverage-report.json` | `265b76e9` (`2026-11-26T00:45Z`) | Behind by 7 days / 62 civil modules | **STALE** |
| `evidence/quality/mutation-report.json` | `265b76e9` (`2026-11-26T00:41Z`) | Behind by 7 days | **STALE** |
| `evidence/field/latest.json` | `9aca7bc` (`2026-11-29T21:55Z`, `worktreeDirty: true`) | Localhost simulation only | **SIMULATED_VALIDATED / PENDING_REAL_DEVICES** |
| `evidence/device-field/summary.json` | `"LOCAL"` (`2026-10-24`), hardcoded Windows path | Browser APIs only, not D2D | **STALE / NON-PHYSICAL** |
| Production `/release-provenance.json` | `2a8f059` (`workingTree: "MODIFIED"`) | Matches `master` HEAD (dirty during Vercel build) | **DEPLOYED (WEB ONLY)** |

### 3.3 Duplicated & Competing Implementations Identified
1. **Envelope / Alert Formats (4 parallel formats):**
   - `envelope.mjs` (v2, P-256 ECDH+ECDSA+AES-GCM) — used by `bundle.mjs`, `courier.mjs`, `senda-relay`.
   - `svbe.mjs` (SVB1, 54 B binary header + CRC-32) — transport wrapper without crypto.
   - `offline-alert.mjs` (OAL1, ≤ 223 B ECDSA P-256 signed alert + tombstone).
   - `senda-bundle.mjs` (PR #150: SendaBundle v1, deterministic CBOR + COSE_Sign1 Ed25519 + BLAKE2b).
2. **Fragmentation & Erasure Coding (5 modules):**
   - `erasure.mjs` (GF(256) Cauchy RS + legacy unauthenticated SF v1 `createReassembler` — **hardened in PR #151**).
   - `foreign-path.mjs` (PR #150: SN2 AES-256-GCM sealed RS shards + Crockford Base32 + DKIM verification).
   - `shard-commit.mjs` (PR #150: Merkle-committed RS shards with ECDSA P-256 signed manifest).
   - `lt-fountain.mjs` (PR #150: Luby Transform rateless code over GF(2), unauthenticated).
   - `rlnc.mjs` (PR #150: GF(256) RLNC + Agrawal-Boneh homomorphic MAC).
3. **Routing & Redundancy Planners (5 modules):**
   - `router.mjs` (CGR earliest arrival) + `epistemic-routing.mjs` (epistemic gate wrapper).
   - `bearers.mjs` (`planMultiBearer` greedy heuristic with unsourced priors and magic `1e-9` weights).
   - `deadline-redundancy.mjs` (exact FSD-pruned DP, single-path or independent shards, no cross-bearer shared failure domains).
   - `delivery-assurance.mjs` (hazard-state mixture + Beta-Binomial posterior + Nakagami-m/rain physics).
   - `adaptive-router.mjs` (**NEW — ADAPT-01**: unifies epistemic gate, CLA availability, Beta-Binomial lower quantile, exact hierarchical correlated failure-domain convolution, hard battery/cost/privacy/trust constraints, and explainable decision records).

---

## 4. Protocol & Security Review: SendaBundle v1 (`COMPLIANCE_MATRIX.md` §4)

Reviewing the 9 unresolved founder decisions in PR #150's `docs/audit/COMPLIANCE_MATRIX.md`:

| # | Decision | Recommended Engineering Resolution | Security Rationale |
|---|---|---|---|
| 1 | COSE header profile (`SPEC_LITERAL` 10–13 vs `PRIVATE_USE` −65537…−65540) | **Select `PRIVATE_USE` as sole normative v1 profile** | Labels 10–13 collide with IANA-registered COSE Header Parameters (`kid context`, `Countersignature v2`, `kcwt`), breaking external COSE library interoperability. |
| 2 | Revocation mode (`SPEC_ISSUED_AT` vs `RECEIVED_AT` vs `ALL_FROM_KID`) | **Select `RECEIVED_AT` (minimum) or `ALL_FROM_KID` for key compromise** | `SPEC_ISSUED_AT` is demonstrably broken (AUD-02): a stolen key can backdate `issued_at < revoked_from` and survive CRL ingestion. |
| 3 | Missing priority scoring formula `S(b)` | **Define deterministic lexicographic tuple `(trust_tier, severity, urgency, -expires_at)`** | Avoids arbitrary uncalibrated float weights while preserving P0/P1/P2/P3 partition ordering. |
| 4 | `maxFutureSkewSec` | **Require explicit deployment profile parameter (recommended operational baseline: `300 s` when NTP/GNSS available, or Marzullo witness-clock interval bound offline)** | Prevents future-dated bundle from advancing `T_mono` and expiring valid alerts. |
| 5 | Per-shard COSE signature (224 B/shard) vs Merkle manifest (`shard-commit.mjs`) | **Adopt Merkle manifest (`shard-commit.mjs`) with Ed25519 over CBOR for `RS_SHARD_BLOCK` v1.1** | Signing every shard inflates a 225 B alert into 12 × 224 B = 2,688 B (12× overhead), prohibitive for SMS/LoRa/acoustic MTU. |
| 6 | `NODE_BEACON_EPHEMERAL` (type 4) | **Keep disabled until epoch-keyed or unsigned-anonymous beacon spec is ratified** | Signing beacons with a stable `kid` destroys relay unlinkability (T17). |
| 7 | Folder layout (`src/crypto/` vs flat `src/*.mjs`) | **Keep flat `src/*.mjs` until `sync-web.mjs` and package exports support nested barrels** | Avoids breaking 1,600+ imports and web parity; document domain map in `SENDA_MODULAR_PLATFORM.md`. |
| 8 | Ed25519 vs ECDSA P-256 coexistence | **Mandate Ed25519 for SendaBundle v1; retain P-256 only for legacy OAL1/envelope v2 with explicit version tag** | Clear deprecation path without breaking existing web/Android demos. |
| 9 | `cap_xml_zstd` in browser | **Make Zstd optional (compression enum: `0=NONE`, `1=DEFLATE_RAW`, `2=ZSTD`)** | Browser `DecompressionStream('deflate-raw')` is universally supported natively; Zstd is not natively verified in browsers. |

---

## 5. Phase 7 — Independent Red Team (Adversarial Falsification)

Attempting to break SENDA's claims, protocols, and architecture:

1. **RT-01 (CRITICAL — Legacy Reassembler Poisoning & OOM DoS):** Before PR #151, `erasure.mjs:createReassembler()` accepted unauthenticated shards with unbounded `groups` Map, no parameter consistency check, and permanent `g.done = true` lock on poisoned reconstruction; `bearers.mjs:splitShards` divided by `k=0`. **Status:** Fixed and adversarially verified in PR #151 (8 new tests, 10,000-orphan flood bounded to 64 groups).
2. **RT-02 (HIGH — Non-Submodular Shared-Tower Trap in Adaptive Routing):** During ADAPT-01 development, greedy + 1-swap fell into a single-domain local optimum on `S4_SHARED_TOWER_TRAP` (`CELL_DATA:4, SMS:2`, `P = 0.72`) because moving 1 shard out of a saturated domain yields $\Delta P = 0$ until $k$ shards accumulate in orthogonal domains. **Status:** Falsified by our own benchmark and fixed via multi-start domain-seeded optimization, raising delivery from `0.7200` to `0.8426` (+12.27 pp).
3. **RT-03 (HIGH — Persistence Crash Consistency):** `dtn-state.mjs` (PR #150) only implements `createMemoryStore()`. Real crash consistency (SQLite WAL with `synchronous=FULL` on Node/Android, atomic IndexedDB transactions on browser) is **not implemented**.
4. **RT-04 (HIGH — OSINT Sandbox Process Isolation):** `osint-sandbox.mjs` (PR #150) isolates at the JS API layer in the same event loop. A ReDoS or infinite loop in an untrusted parser still freezes the main thread; true Worker/subprocess isolation is **pending**.
5. **RT-05 (HIGH — Unsigned `TransportMeta` & Hop/TTL Reset):** In SendaBundle v1, `hop_count` and `ttl_remaining_sec` are unsigned; a hostile relay can reset `hop_count = 0` to amplify flooding until `expires_at` (signed) is reached. Mitigated only by `expires_at` and per-peer rate limiting.
6. **RT-06 (MEDIUM — Keyring Duplicate `kid` Collision & TOFU Window):** 64-bit `kid` truncation requires the keyring to reject duplicate `kid` registrations (T20, still pending in PR #150). Web alert verification uses TOFU pinning, which does not protect if the server is compromised on first visit.
7. **RT-07 (MEDIUM — Production Build Dirty Tree & Missing Hosted Relay):** Vercel production `/release-provenance.json` reports `"workingTree": "MODIFIED"` because build scripts mutate tracked files during build. Furthermore, `packages/senda-relay` has **no hosted production deployment**, meaning public PWA users have no SENDA-operated relay endpoint.
8. **RT-08 (MEDIUM — Android Test Keystore & Unregistered BLE Company ID `0xFFFF`):** `apps/senda-android/senda-test.keystore` is committed to Git; BLE frames use Bluetooth SIG test ID `0xFFFF` (not permitted in commercial products).

---

## 6. Phase 8 — Final Funding Readiness Audit (Candid Verdict)

| Dimension | Current Maturity | Verdict | Blocking Requirement to Advance |
|---|---|---|---|
| **Software Core & Verification** | High (1,596+ tests, zero-dep core, strict epistemic gates) | **READY for R&D grant / technical due diligence** | PR #151/#152/#154/#155/#156 ya están en `master`; queda PR #150 (borrador) y refrescar coverage/mutation/proof SHAs |
| **Physical Field Validation (TRL)** | **TRL 3** (analytical & software proof-of-concept; 0 physical trials) | **NOT READY for institutional procurement or Series A** | Execute ≥ 30-trial 2-Android + 2-LoRa field campaign (`SENDA_PHYSICAL_VALIDATION_PLAN.md`) |
| **Security & Regulatory Readiness** | Pre-audit (no external pentest, no DPIA signed by DPO, no CE/RED) | **BLOCKED for operational emergency deployment** | Independent cryptographic/code audit, DPO-reviewed DPIA, CE/RED lab testing for hardware |
| **Commercial & Institutional Traction** | Zero signed pilots, zero LoIs, zero revenue | **PRE-COMMERCIAL (Grant / Pre-Seed R&D stage only)** | Secure 1 municipal Civil Protection / Proteccion Civil drill pilot (30–60 days, zero-fee or grant-funded) |
| **Funding Eligibility** | Strong fit for **WBSO / MIT (NL)**, **CDTI NEOTEC / Proyectos I+D (ES)**, **Horizon Europe Cluster 3 (as consortium partner)**; **BLOCKED for NLnet v2.0** (GenAI policy) | **ACTIONABLE with legal entity + consortium** | Incorporate SME / legal entity; resolve AI-provenance boundaries per funder rules |

**Candid Bottom Line:** SENDA is **NOT** ready for operational 112 deployment or institutional SaaS sales today. It **IS** a credible, technically differentiated TRL 3 R&D platform ready for **public R&D grants (ES/NL/EU)** and **controlled, non-operational municipal drill pilots**—provided the next 60 days focus strictly on (1) merging and unifying the core protocol, (2) executing physical 2-Android + 2-LoRa measurements, and (3) signing one institutional pilot partner rather than adding more web screens.
