# SENDA — Modular Platform Architecture & Subsystem Contracts

**Date:** 03 December 2026  
**Scope:** Canonical target & current-state architecture unifying `packages/senda` (`@senda/core`), `packages/senda-relay`, `packages/senda-pci`, `packages/core`, `packages/api`, `apps/senda-android`, `apps/senda-ios`, `apps/command-center`, and `investor-next`.  
**Supersedes / Consolidates:** `docs/architecture/SENDA_UNIFIED_PLATFORM.md` (2026-11-08) by enforcing explicit epistemic contracts, fail-closed capability boundaries, and separation of civil vs. defense surfaces.

---

> **Estado de integración (2026-12-03):** PR #151, #152, #154, #155 y #156 están fusionadas en `master`. La PR #150 sigue en **borrador** y sus módulos (`SendaBundle v1`, `foreign-path.mjs`, `shard-commit.mjs`, `lt-fountain.mjs`, `rlnc.mjs`, `dtn-state.mjs`, `cap-xml.mjs`, `osint-sandbox.mjs`) **no están en `master`**. Este documento los cita como propuesta, no como capacidad desplegada.

---

## 1. Architectural Invariants (Non-Negotiable)

1. **Honest Capability Reporting:** No module may claim to transmit, sense, verify, or deliver when its underlying radio, OS permission, cryptographic anchor, or upstream feed is absent. Unavailable capabilities must return explicit machine-readable states (`HARDWARE_ABSENT`, `PERMISSION_REQUIRED`, `UNAVAILABLE`, `UNVERIFIED`, `NO_DATA`).
2. **Epistemic Non-Contamination:** A path or assessment is only as strong as its weakest link (`route-class.mjs`). Any simulated input forces `basis: 'SIMULATION'` on all downstream outputs.
3. **Cryptographic Validity $\neq$ Ground Truth:** A valid Ed25519/ECDSA signature proves key possession at signing time—never that the message content is factually true or institutionally authorized unless the key maps to an out-of-band pinned institutional root (`TRUST_TIER.OFFICIAL`).
4. **Strict Civil / Defense Separation:** `packages/senda/src/defense/` is isolated from civil bundles, PWAs, APKs, and desktop builds, enforced by automated tests and `sync-web.mjs`.
5. **Zero External Dependencies in Core:** `packages/senda/src/*.mjs` runs purely on WebCrypto + ES2022 standard library across Node.js 22+, modern browsers, and WebViews.

---

## 2. Five-Layer Modular Platform

```mermaid
flowchart TB
    subgraph E["E. MULTIPLATFORM ECOSYSTEM"]
        AND["Android (eu.senda.field)\nBLE Beacon/Mailbox, Wi-Fi Survey, USB-CDC"]
        IOS["iOS (SendaDrive)\nAutostart + Offline WebView"]
        PWA["PWA / Web (investor-next)\nOffline SW, WebCrypto, WebSerial"]
        DESK["Desktop Command Center\nTauri + Vite"]
        EDGE["Edge / Hardware (COTS)\nESP32, LoRa SX1262, Radar 24GHz"]
        API["Institutional APIs\nCAP 1.2, DATEX II, EMSI (planned)"]
    end

    subgraph D["D. OPERATIONAL COORDINATION"]
        MSG["Family & Emergency Messaging\n(courier.mjs, familiar-chat.mjs)"]
        CENSUS["Welfare Census\n(welfare-census.mjs, capture-recapture.mjs)"]
        CMD["Incident Triage & Command\n(triage.mjs, delivery-state.mjs)"]
        EVAC["Evacuation & RoadSafe\n(roadsafe-*, flood-isolation.mjs)"]
    end

    subgraph C["C. SITUATIONAL INTELLIGENCE"]
        FEEDS["Official Feeds & Geospatial\n(feeds.mjs, ndw-nl.mjs, dgt-infra.mjs, cap-xml.mjs)"]
        FUSION["Cross-Source Fusion & Contradictions\n(fusion.mjs, cross-source.mjs, evidence-graph.mjs)"]
        DICT["Analytic Dictamen & Uncertainty\n(analytic-dictamen.mjs, attribution-gate.mjs)"]
        SANDBOX["OSINT Isolation\n(osint-sandbox.mjs)"]
    end

    subgraph B["B. ADAPTIVE NETWORK ENGINE"]
        ADAPT["Correlated-Domain Adaptive Router\n(adaptive-router.mjs, deadline-redundancy.mjs)"]
        DTN["DTN Store-and-Forward & Custody\n(bundle.mjs, dtn-state.mjs, seniority-buffer.mjs)"]
        FEC["Erasure / Fountain / RLNC\n(erasure.mjs, foreign-path.mjs, shard-commit.mjs, lt-fountain.mjs, rlnc.mjs)"]
        CLA["Convergence Layer & Energy\n(cla.mjs, survival-relay.mjs, rendezvous.mjs)"]
    end

    subgraph A["A. SENDA CORE"]
        ID["Cryptographic Identity & Envelopes\n(envelope.mjs, senda-bundle.mjs, cose-sign1.mjs, cbor-det.mjs, blake2b.mjs)"]
        TRUST["Trust, Revocation & Witness Clock\n(roles.mjs, witness-clock.mjs, offline-alert.mjs)"]
        STORE["Durable Storage & Audit Trails\n(createMemoryStore; SQLite/IDB WAL pending)"]
        INTEROP["Interoperability & Schemas\n(interop.mjs, packages/schemas)"]
    end

    E --> D
    D --> C
    D --> B
    C --> A
    B --> A
```

---

## 3. Subsystem Contracts, Security Models, Limitations & Validation Status

### A. SENDA CORE
| Aspect | Specification |
|---|---|
| **Modules** | `envelope.mjs`, `svbe.mjs`, `offline-alert.mjs`, `roles.mjs`, `witness-clock.mjs`, `custody-receipt.mjs`, `interop.mjs`; PR #150 (borrador): `blake2b.mjs`, `cbor-det.mjs`, `cose-sign1.mjs`, `senda-bundle.mjs` |
| **Contract** | Deterministic serialization (RFC 8949 §4.2.1 in SendaBundle v1), fail-closed signature verification (Ed25519 / ECDSA P-256), monotonic time floor (`T_mono`), CRL revocation, chained SHA-256 audit log without PII. |
| **Dependencies** | WebCrypto (`globalThis.crypto.subtle`), zero npm packages. |
| **Security Model** | Protects against bit-flip tampering (AUD-01), algorithm confusion, replay (`msg_id` + `(kid, seq)`), equivocation, clock rollback (AUD-05), and unauthorized role escalation (`trust_tier` derived from local keyring, never header). |
| **Limitations** | 4 legacy/new envelope formats coexist; `dtn-state.mjs` lacks real SQLite/IndexedDB crash-consistent WAL adapter; JS GC cannot guarantee cryptographic key zeroization (`wipe()`). |
| **Validation Status** | **Tested in software** (RFC 7693 / RFC 8949 / RFC 9052 / RFC 8032 vectors on PR #150; 1,596+ core tests on `master`). **Not independently audited.** |

### B. ADAPTIVE NETWORK ENGINE
| Aspect | Specification |
|---|---|
| **Modules** | `adaptive-router.mjs` (ADAPT-01), `bearers.mjs`, `erasure.mjs` (hardened PR #151), `deadline-redundancy.mjs`, `delivery-assurance.mjs`, `assurance-loop.mjs`, `epistemic-routing.mjs`, `route-class.mjs`, `cla.mjs`, `bundle.mjs`, `survival-relay.mjs`, `rendezvous.mjs`, `seniority-buffer.mjs`, `rotating-mailbox.mjs`; PR #150 (borrador): `foreign-path.mjs`, `shard-commit.mjs`, `lt-fountain.mjs`, `rlnc.mjs`, `dtn-state.mjs`. |
| **Contract** | `planAdaptiveMultiNetwork()` accepts candidate bearers with explicit `domain`, `availability`, `evidence`, `observations`/`declaredP`, and hard budgets (`deadlineMs`, `remainingBatteryJ - reserveBatteryJ`, `maxCostEUR`, `privatePayload`, `minTrustTier`). Outputs `senda-adaptive-route-decision/v1` with exact correlated vs. naive independent delivery probability and `basis`. `createTransportAdapter()` (`cla.mjs`) enforces that `send()` never claims remote delivery without verified destination ACK. |
| **Dependencies** | SENDA Core (`route-class.mjs`, `erasure.mjs`, `delivery-assurance.mjs`). |
| **Security Model** | Epistemic fail-closed gating blocks simulated/stale routes; ITU RR Art. 25.2A blocks encrypted payloads on amateur bands; hardened reassembler (`erasure.mjs` PR #151) bounds memory (64 groups / 4 MiB) and supports fail-closed `verifyShard`/`verifyReconstructed`; `seniority-buffer.mjs` bounds Sybil storage impact. |
| **Limitations** | Domain availability $q_d$ and radio energy $E_b$ require field telemetry to transition from `SIMULATION` to `MEASURED`. No real BLE/Wi-Fi Direct/LoRa transport driver is yet wired end-to-end to `adaptive-router.mjs` on physical phones. |
| **Validation Status** | **Tested in software & simulated** (exact analytical oracles + 20,000-trial Monte Carlo + localhost tri-country lab). **0 physical RF trials.** |

### C. SITUATIONAL INTELLIGENCE
| Aspect | Specification |
|---|---|
| **Modules** | `fusion.mjs`, `cross-source.mjs`, `analytic-dictamen.mjs`, `evidence-graph.mjs`, `attribution-gate.mjs`, `capture-recapture.mjs`, `rogue-cell-detector.mjs`, `coordination-detector.mjs`, `feeds.mjs`, `ndw-nl.mjs`, `dgt-infra.mjs`, `flood-isolation.mjs`, `water-nl.mjs`, `fire-nowcast.mjs`, `atmos3d.mjs`; PR #150 (borrador): `cap-xml.mjs`, `osint-sandbox.mjs`. |
| **Contract** | Every observation carries `source` and `basis` (`OBSERVADO`, `FIRMADO_SIN_VERIFICAR`, `SIMULACION`). `cross-source.mjs` prevents counting dependent feeds (e.g., GDACS mirroring USGS) as independent corroboration. `analytic-dictamen.mjs` caps confidence at `MODERADA` whenever sources conflict. |
| **Dependencies** | Official open-data snapshots (DGT, NDW, Rijkswaterstaat, USGS, Copernicus EMS/DEM, NOAA GOES-16). |
| **Security Model** | Custom zero-DTD CAP 1.2 XML parser (`cap-xml.mjs`) blocks XXE and billion-laughs (5,000 fuzz mutations); `osint-sandbox.mjs` marks all OSINT `OSINT_NO_VERIFICADO` and blocks unsigned promotion to alerts. |
| **Limitations** | Most web views run on dated snapshots rather than live streams; `osint-sandbox.mjs` runs in the same JS thread (needs Web Worker / subprocess); CAP `<polygon>`/`<circle>` geohash quantization is pending. |
| **Validation Status** | **Tested in software** on real historical datasets (DANA EMSR773, Langtang USGS/S2, 652,224 road accidents ES/DE/NL/FR/GB). **Not operationally connected to 112/CAD.** |

### D. OPERATIONAL COORDINATION
| Aspect | Specification |
|---|---|
| **Modules** | `delivery-state.mjs`, `courier.mjs`, `welfare-census.mjs`, `triage.mjs`, `triage-governance.mjs`, `hazard-notice.mjs`, `roadsafe-*.mjs`, `remote-command.mjs` (`REMOTE_COMMANDS_PUBLIC_ENABLED = false`), PR #150 (borrador): `device-assist.mjs`. |
| **Contract** | UI delivery state machine (`delivery-state.mjs`) strictly enforces: 0 ticks (`LOCAL`/`NO_PATH`/`EXPIRED`/`FAILED`), 1 gray tick (`QUEUED_PATH`/`CUSTODY`), 2 blue ticks **ONLY** upon verified cryptographic destination ACK (`DELIVERED`). `canPublicWarn` requires official confirmation before public warning. |
| **Dependencies** | SENDA Core + Adaptive Network Engine + Situational Intelligence. |
| **Security Model** | `REMOTE_COMMANDS_PUBLIC_ENABLED = false` blocks remote device actions publicly; `CUSTODY` cannot be downgraded by `PATH_LOST`; `device-assist.mjs` requires 4 fail-closed locks. |
| **Limitations** | Zero real CAD/112 integration; no institutional operator training or SLA; `packages/api` CAD endpoint is a fail-closed simulation stub. |
| **Validation Status** | **Tested in software & Chromium E2E.** **Not institutionally authorised.** |

### E. MULTIPLATFORM ECOSYSTEM
| Surface | Entry Point | Real Capabilities Today | Hard OS / Deployment Limits | Validation Status |
|---|---|---|---|---|
| **PWA / Web** | `investor-next` (`https://civic-relay-investor.vercel.app`) | Offline SW, WebCrypto, WebSerial, acoustic modem, 70 screens | Cannot advertise BLE or run Wi-Fi Direct; no native Zstd; no hosted SENDA relay | **Deployed (web demo)**; 198 unit + E2E tests |
| **Android** | `apps/senda-android` (`eu.senda.field`) | BLE beacon/mailbox, Wi-Fi survey, USB-CDC, offline WebView | User tap required for radios; Android 9+ throttles Wi-Fi scans (4/2 min); test keystore only; BLE Company ID `0xFFFF` | **JVM tests + CI debug APK**; 0 field trials |
| **iOS** | `apps/senda-ios` (`SendaDrive`) | Drive autostart state machine + bundled web | No BLE background mesh validated; requires physical iPhone + "Always" location | **Simulator CI only** |
| **Desktop** | `apps/command-center` (Tauri + Vite) | Local command console + 3D/4D simulators | Not signed/notarized for institutional IT rollout | **59 unit tests + build** |
| **Relay Server** | `packages/senda-relay` | Federated `/sync`, SSE push, Nostr WS, per-IP rate/byte limits | **Not deployed in production**; JSON file persistence (not SQLite WAL) | **22 tests + localhost lab** |
| **Edge Hardware** | `hardware/modules/` (ESP32, SX1262, nRF52840, RD-03D) | Open CAD/BOM/firmware designs | **Not CE/RED certified; not for sale** | **Firmware compile only (Radar)** |

---

## 4. Protocol Consolidation Roadmap (Eliminating Fragmentation)

1. **Phase A (Immediate):** PR #151/#152/#154/#155/#156 ya están fusionadas. Queda resolver las 9 decisiones de `COMPLIANCE_MATRIX.md` §4 y decidir si se fusiona el borrador PR #150; solo entonces podría designarse **SendaBundle v1** como formato normativo. Hoy no lo es.
2. **Phase B (Next 30 days):** Wire `adaptive-router.mjs` as the single routing facade above `cla.mjs`, `delivery-state.mjs`, and `erasure.mjs`/`foreign-path.mjs`; deprecate unauthenticated `SF v1` for any non-local channel.
3. **Phase C (Pre-Pilot):** Implement real crash-consistent storage adapters (SQLite WAL `synchronous=FULL` for Node/Android; single-transaction IndexedDB for PWA) behind the `dtn-state.mjs` store contract, and move `osint-sandbox.mjs` into a dedicated Worker/subprocess.
