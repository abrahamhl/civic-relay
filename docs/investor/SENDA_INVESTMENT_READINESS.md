# SENDA — Evidence-Based Investment Readiness Dossier

**Date:** 03 December 2026
**Baseline Commit:** `e74cbd4` (`master`, tras PR #151/#152/#154/#155/#156) + PR #150 (borrador, **NO fusionada**) + PR #153 (`e4a7da3`, fusionada) + PR #157 (`2eef1e2`, evidencia).
**Current Maturity:** **TRL 3** (analytical & software proof-of-concept; **0 physical RF/device trials**, **0 signed institutional customers**).
**Epistemic Guarantee:** No fabricated market figures, customer letters, certifications, or revenue projections. All funding allocations below are **illustrative planning scenarios (`ESCENARIO`)**, not quotes or forecasts.

---

## 1. The Problem
During severe natural disasters (e.g., 2024 Valencia DANA floods, 2025 Iberian power blackout) or critical infrastructure disruptions:
1. **Correlated infrastructure collapse:** Terrestrial 4G/5G, SMS, and fiber share power/backhaul failure domains and degrade together within hours.
2. **One-way alerts fail silently:** Cell Broadcast (ES-Alert / NL-Alert / DE-Alert) cannot reach areas with dead towers, cannot be retracted cleanly offline, and gives authorities zero feedback on who is safe.
3. **False safety in emergency apps:** Existing tools conflate "queued locally" with "delivered" and overestimate multi-channel reliability by assuming independent bearer failures.

## 2. Why Existing Solutions Do Not Completely Solve It
- **Cellular broadcast (ES-Alert / NL-Alert):** Requires live mobile towers; unidirectional; no offline relay or welfare feedback.
- **OEM Satellite SOS (Apple / Skylo / Starlink D2C):** Proprietary, hardware/carrier-locked, fails indoors/under rubble (sky-view correlated outage), and lacks local mesh/institutional CAP federation.
- **Raw mesh apps (Meshtastic / Briar / Bridgefy):** Single-transport (LoRa-only or BLE-only), lack correlated multi-network erasure optimization, lack official CAP 1.2 / ICD 203 epistemic gating, or use proprietary non-auditable stacks.
- **Mission-critical radio (TETRA / C2000 / BOSNet):** Responder-only, capital-intensive, does not bridge to citizen smartphones.

## 3. SENDA's Architecture
A zero-dependency, five-layer modular platform (`docs/architecture/SENDA_MODULAR_PLATFORM.md`):
- **SENDA Core:** Cryptographic identity (`envelope.mjs` v2, SVBE v1), monotonic time, CRL revocation, audit trails. `SendaBundle v1` (CBOR/COSE/BLAKE2b) está **solo en el borrador PR #150**, no en `master`.
- **Adaptive Network Engine:** Correlated-domain multi-objective router (`ADAPT-01`, fusionado), hardened Cauchy Reed-Solomon (`erasure.mjs`, #151), DTN custody & Sybil-bounded buffers. SN2 (`foreign-path.mjs`) está **solo en el borrador PR #150**.
- **Situational Intelligence:** Dependency-aware multi-source fusion (`cross-source.mjs`), ICD 203 conflict-capped dictamen (`analytic-dictamen.mjs`), XXE-hardened CAP 1.2 parser.
- **Operational Coordination:** Fail-closed delivery state machine (2 blue ticks only with verified destination ACK), 256 B HyperLogLog welfare census, RoadSafe corridor suite.
- **Multiplatform Ecosystem:** PWA, Android (`eu.senda.field`), iOS (`SendaDrive`), Tauri Desktop Command Center, federated relay (`packages/senda-relay`), and open COTS hardware designs.

## 4. Technical Differentiation
1. **Correlated-Domain Adaptive Routing (`ADAPT-01`):** Exact hierarchical failure-domain convolution + multi-start search beats naive independent planning by **+12.27 pp** on shared-tower traps (`0.8426` vs `0.7200`, seed `20261203`, `SIMULATION`) while eliminating up to **+20.03 pp** of false-safety overestimation.
2. **Strict Epistemic Truth Chain:** Code-enforced separation of `VERIFIED_LIVE` / `OBSERVED_RECENT` vs `SIMULATED_MODEL` (`route-class.mjs`, `cla.mjs`, `delivery-state.mjs`, `assurance-loop.mjs`).
3. **Verifiable Foreign-Path Delivery:** Authenticated RS shards (`SN2`) traversing networks that do not run SENDA (SMS, email/DKIM, Meshtastic, QR) with classified intermediary proof.
4. **Zero-Dependency Portable Core:** 278+ civil modules runnable identically in browser, Android WebView, and Node.js.

## 5. Demonstrated Capabilities (Strict Software Boundary)
- **1,600+ passing core/adversarial tests** (el CI de #156 ejecutó núcleo + adversarial; 198 web, 59 desktop, 22 relay, 31 `@civic-relay/core`, 8 API, 21/21 `prove.mjs`, 0 `claims-lint` overclaims).
- **96.44% V8 line coverage** on hardened `erasure.mjs` (PR #151, fusionada); suites adversariales de bit-flips, flood de 10.000 fragmentos (acotado a 64 grupos) y mutaciones XML. Las pruebas de `SendaBundle`/SN2 citadas en la primera pasada pertenecen al borrador PR #150, no a `master`.
- **Real historical datasets analyzed:** 652,224 official road crashes (ES/DE/NL/FR/GB), Copernicus EMSR773 Valencia floods, USGS/Sentinel-2 Langtang landslide, 25 Rijkswaterstaat stations.
- **Explicitly NOT demonstrated:** Physical radio range, real Android↔Android BLE/Wi-Fi Direct delivery, real battery drain, independent human security audit, or live 112 integration.

## 6. Remaining Research & Engineering Risks
1. **Physical RF & OS background limits (CRITICAL):** Android/iOS background BLE throttling, Wi-Fi Direct pairing friction, and real urban NLOS attenuation are unmeasured.
2. **Protocol consolidation (HIGH):** 4 overlapping envelope formats and 9 unresolved decisions in `COMPLIANCE_MATRIX.md` §4 must be unified before external pilots.
3. **Storage crash consistency & OSINT isolation (HIGH):** SQLite WAL (`synchronous=FULL`) / transactional IndexedDB and Worker/subprocess OSINT isolation remain pending.
4. **AI-provenance grant restrictions (MEDIUM):** Heavy AI-assisted development blocks NLnet v2.0 eligibility and requires full transparency with institutional reviewers.
5. **Commercial adoption cycle (HIGH):** Public-sector emergency procurement is slow (12–24 months) and requires accredited pilots and certifications.

## 7. Target Customers (Sequenced)
1. **Phase 1 (0–6 mo, non-operational drills):** Municipal Civil Protection (*Protección Civil* ES, *Veiligheidsregio's* NL), university resilience labs, and mass-event safety organizers.
2. **Phase 2 (6–18 mo):** Regional emergency agencies, road/mobility operators (DGT 3.0 / NDW ecosystem), and humanitarian NGOs.
3. **Phase 3 (18–36 mo):** Critical infrastructure operators (ports, rail, utilities) and European civil-protection consortia.

## 8. Commercial Model
Open-core protocol + commercial institutional licensing, sovereign relay hosting, CAD/feed integration contracts, training/drills, and (only post-CE/RED) certified COTS hardware kits (`docs/business/SENDA_COMMERCIAL_ARCHITECTURE.md`).

## 9. Development Roadmap (TRL 3 → TRL 6)
- **M1 (Days 1–30 — Protocol & Persistence Lock):** #151, #152, #154, #155 y #156 ya están fusionadas; queda resolver/mergear el borrador PR #150 (9 decisiones de `COMPLIANCE_MATRIX.md` §4), implementar SQLite WAL + IndexedDB atómico + Worker OSINT y desplegar 1 relé soberano de prueba.
- **M2 (Days 31–60 — Physical Validation TRL 4):** Execute EXP-01 through EXP-10 (`SENDA_PHYSICAL_VALIDATION_PLAN.md`) on 3 real Android phones + 2 CE-marked EU868 LoRa nodes; publish raw SHA-256 field evidence.
- **M3 (Days 61–120 — Independent Audit & Municipal Drill TRL 5):** Commission third-party cryptographic/security review; complete DPO-reviewed DPIA; run 30-day non-operational drill with 20–50 volunteers.
- **M4 (Months 5–12 — Institutional Pilot & Certification Track TRL 6):** Signed pilot with 1 municipal/regional partner; initiate ENS/BIO compliance & CE/RED lab testing if hardware units are commercialized.

## 10. Funding Requirements & 11. Illustrative Budget Allocation (`ESCENARIO`, Unverified Quotes)
Consistent with [`docs/investor/FINANCIAL_SCENARIOS.md`](FINANCIAL_SCENARIOS.md), exact vendor quotes for audits and labs are `no verificado`. Illustrative 12-month R&D validation runway (**Scenario A — Non-Dilutive Grant / Pre-Seed €150k–€250k `ESCENARIO`**):
- **Core & Mobile Systems Engineering (Android/iOS/SQLite/Relay):** ~45%
- **Physical Field Validation & COTS Test Hardware (phones, LoRa, power/RF meters, drill logistics):** ~10%
- **Independent External Security Audit & DPO/Legal (GDPR DPIA, IP/FTO check):** ~25%
- **Regulatory Pre-Compliance (ENS/BIO gap assessment, CE/RED pre-scan) & Cloud/Operations:** ~15%
- **Contingency:** ~5%

## 12. Measurable Go/No-Go Milestones
- **G1 (Day 30):** Protocolo de cable unificado (decisión sobre `SendaBundle v1`, hoy solo en PR #150), SHAs de evidencia frescos, pruebas de almacenamiento crash-consistent y relé de prueba desplegado.
- **G2 (Day 60):** ≥ 30 physical trials/experiment (EXP-01..10) published with raw logs; measured BLE/LoRa PDR and battery drain replace simulation priors in `ADAPT-01`.
- **G3 (Day 120):** Independent external security audit report with zero open Critical/High findings + 1 signed municipal/regional drill report.

## 13. Intellectual Property & Licensing Position
- Current repository license: **MIT** (`package.json`, `README.md`).
- **AI Attribution:** Explicitly documented (`README.md`, `CLAUDE.md`); code and docs are human-directed, AI-assisted, and machine-verified. Copyright/IP implications of AI-assisted code require legal counsel prior to institutional licensing or patent filings.
- **Patent / Freedom-to-Operate (FTO) Search:** **Not performed.** No patentability claims are made.
- **Trademarks:** `TRADEMARKS.md` tracks name-protection considerations; formal EUIPO registration status is unverified/pending founder action.

## 14. Regulatory & Certification Roadmap (No Compliance Claimed Today)

| Regulation / Standard | Applicability to SENDA | Current Status | Required Actions |
|---|---|---|---|
| **GDPR (EU 2016/679)** | Location, device identifiers, welfare reports, dashcam notes | **Not compliant/certified** (data minimization designed; DPIA draft not DPO-signed) | Formal DPIA reviewed by DPO; lawful basis per deployment (consent vs vital interest / public task); retention & erasure verification. |
| **NIS2 Directive (EU 2022/2555)** | Applies to essential/important entity customers (utilities, transport, public admin) & their ICT supply chain | **Not assessed** | Supply-chain SBOM (CycloneDX already in CI), vulnerability disclosure (`SECURITY.txt`), incident reporting SLA, sovereign hosting. |
| **Cyber Resilience Act (CRA, EU 2024/2847)** | Applies to commercial products with digital elements placed on EU market (phased 2026–2027) | **Not certified** | Security-by-design technical file, 5-year vulnerability handling, SBOM, conformity assessment before commercial release. |
| **Radio Equipment Directive (RED 2014/53/EU) + RoHS + WEEE** | Mandatory before selling/placing on market any SENDA hardware unit or complete RF kit | **NOT CERTIFIED (hardware NOT for sale)** | Accredited lab EMC/RF/safety testing, EU Declaration of Conformity, CE marking, Bluetooth SIG qualification (replace `0xFFFF`), WEEE registration. |
| **National Cybersecurity Frameworks: ENS (ES), BIO (NL), BSI IT-Grundschutz (DE)** | Required for public-sector production deployments in Spain, Netherlands, and Germany | **Not certified** | Gap assessment against ENS Medio/Alto (RD 311/2022), BIO (NL), or BSI; external audit prior to institutional production. |
