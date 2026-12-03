# SENDA — Institutional Product & Commercial Architecture

**Date:** 03 December 2026  
**Related Internal Docs:** [`docs/negocio/REENFOQUE_SENDA_2026-12-02.md`](../negocio/REENFOQUE_SENDA_2026-12-02.md), [`docs/negocio/MODULOS_SENDA.md`](../negocio/MODULOS_SENDA.md), [`docs/investor/FUNDING_OPPORTUNITIES.md`](../investor/FUNDING_OPPORTUNITIES.md)  
**Truthfulness Rule (`CLAUDE.md` §1):** Zero invented customer interest, market size, market share, signed contracts, or fabricated ARR forecasts. All pricing structures are **methodologies**, not validated market prices. Hardware modules are **NOT for sale** pending CE/RED certification.

---

## 1. Open-Core vs. Proprietary Strategy

| Layer | Licensing Model | Rationale |
|---|---|---|
| **Protocol Specs & Wire Formats** (`OAL1` y `ADAPT-01`, fusionados; `SendaBundle v1`/`SN2` solo en el borrador PR #150; adaptadores `CAP 1.2`) | **Open Source (MIT / Apache-2.0)** | Public-sector interoperability, independent cryptographic scrutiny, and avoiding vendor lock-in during life-safety emergencies. Citizens must never pay to verify an official emergency alert. |
| **Institutional Operations, Multi-Agency Connectors, Managed Relays & Compliance Tooling** | **Commercial Institutional License / Support & Integration Contract** | Public administrations and infrastructure operators pay for SLA-backed deployment, sovereign hosting, CAD/112/DGT/NDW connectors, key-management (HSM/PKI) integration, training, and regulatory compliance packs (ENS/BIO/BSI/NIS2). |
| **COTS Hardware Kits / Certified Units** | **Open CAD/BOM (MIT) for DIY R&D; Commercial Units ONLY post-CE/RED** | Prevents illegal placing-on-the-market under EU RED 2014/53/EU while enabling university/Civil Protection self-build trials. |

---

## 2. Five-Package Modular Purchasing Architecture

### Package 1: **SENDA Core** (Protocol & Offline Continuity SDK)
- **Target Customer:** Municipal civil protection, NGOs, telecom/app integrators, research consortia.
- **Problem Solved:** Standard messaging and broadcast alerts fail when cellular towers or backhaul collapse, and offer no verifiable delivery proof or offline revocation.
- **Technical Capabilities:** Signed offline alerts (`OAL1`, fusionado; `SendaBundle v1` solo en PR #150), cryptographic delivery receipts (`delivery-state.mjs`), `welfare-census.mjs` (256 B HLL), `witness-clock.mjs`, `seniority-buffer.mjs`, zero-dependency JS/TS SDK.
- **Dependencies:** Node.js 22+ / WebCrypto / Android companion (`eu.senda.field`).
- **Deployment Model:** Embedded library + self-hosted `packages/senda-relay` (Docker/Caddy) or air-gapped local deployment.
- **Security Requirements:** Out-of-band institutional root key provisioning; independent code audit required before operational use.
- **Pricing Methodology:** Open-source core (0 EUR) + optional annual institutional support & security maintenance contract (cost-plus engineering hours; exact tariff: `no medido / sin validar`).
- **Procurement Route:** Direct minor public contract (*contrato menor* in Spain, < 15,000 EUR ex-VAT for services under LCSP) for pilot/integration, or open-source R&D grant.
- **Competitive Alternatives:** Briar, Meshtastic (raw), Bridgefy (proprietary BLE mesh), Apple/Android Satellite SOS (carrier/OEM locked).

### Package 2: **SENDA Resilience** (Adaptive Multi-Network & Sovereign Relay Suite)
- **Target Customer:** Regional civil protection (e.g. Spanish *Comunidades Autónomas*, Dutch *Veiligheidsregio's*, German *BBK / Katastrophenschutz*), energy/water utilities, humanitarian logistics.
- **Problem Solved:** Correlated infrastructure blackouts knock out primary and backup terrestrial links simultaneously; operators lack quantitative delivery assurance across heterogeneous bearers.
- **Technical Capabilities:** `adaptive-router.mjs` (`ADAPT-01` correlated-domain optimizer), `erasure.mjs` (hardened RS), `foreign-path.mjs` (SN2 + DKIM), `assurance-loop.mjs` (promise auditor), federated `packages/senda-relay` cluster, `blackout.mjs` gateway placement.
- **Dependencies:** SENDA Core + authorized bearer gateways (LoRa EU868, satellite SBD/NTN, SMS gateways) + physical calibration data.
- **Deployment Model:** Sovereign on-premise / private EU cloud relay federation + mobile/edge clients.
- **Security Requirements:** HSM-backed root keys, mTLS/Bearer peer federation, ENS Medio/Alto (ES), BIO (NL), BSI IT-Grundschutz (DE), NIS2 supply-chain logging.
- **Pricing Methodology:** Per-deployment sovereign license + per-relay/gateway SLA tier + professional integration services (exact pricing: `no medido`).
- **Procurement Route:** Public tender (*procedimiento abierto / innovación* — Compra Pública de Innovación, CPI), EU framework agreements, or utility RFP.
- **Competitive Alternatives:** TETRA/Tetrapol/C2000/BOSNet (mission-critical voice/narrowband), Starlink/Iridium standalone hardware, Reticulum (R&D).

### Package 3: **SENDA Intelligence** (Multi-Source Situational Fusion & Analytic Dictamen)
- **Target Customer:** Emergency coordination centers (112/CECOP/MEL/Leitstelle), flood/wildfire agencies, insurance/risk analysts.
- **Problem Solved:** Fragmented feeds (satellite, traffic, river gauges, citizen reports) produce uncorroborated noise and false confidence when dependent feeds mirror each other.
- **Technical Capabilities:** `fusion.mjs`, `cross-source.mjs` (dependency-aware corroboration), `analytic-dictamen.mjs` (ICD 203 confidence capping), `evidence-graph.mjs`, `cap-xml.mjs` (XXE-hardened CAP 1.2), `flood-isolation.mjs`, `water-nl.mjs`, `fire-nowcast.mjs`, `osint-sandbox.mjs` (Worker isolation pending).
- **Dependencies:** Official feed credentials/agreements (DGT 3.0, NDW, Rijkswaterstaat, Copernicus EMS, AEMET/KNMI/DWD).
- **Deployment Model:** Desktop Command Center (`apps/command-center`, Tauri) or air-gapped sovereign web console.
- **Security Requirements:** Strict process isolation for untrusted OSINT, RBAC fail-closed, immutable SHA-256 audit trails, GDPR DPIA.
- **Pricing Methodology:** Annual institutional seat/center license + custom feed-connector integration fee (exact pricing: `no medido`).
- **Procurement Route:** Public innovation procurement (CPI / SBIR-NL) or subcontract to prime emergency-room integrators (e.g. Indra, Airbus, Frequentis, Motorola).
- **Competitive Alternatives:** Esri ArcGIS Mission, Palantir Foundry, Everbridge, proprietary 112 CAD suites.

### Package 4: **SENDA Mobility** (RoadSafe Secondary-Collision & Corridor Suite)
- **Target Customer:** Road operators, fleet/logistics operators, insurers/roadside assistance, municipal traffic authorities.
- **Problem Solved:** Secondary collisions at immobilized vehicles (shoulder/live lane) and delayed hazard propagation in dark/low-visibility corridors.
- **Technical Capabilities:** `roadsafe-*.mjs` (calibrated severity model on 652,224 official ES/DE/NL/FR/GB crashes, AUC 0.78), `cits-denm.mjs` (ETSI EN 302 637-3), `drive-corridor.mjs`, `ndw-nl.mjs`, `drive-blackbox.mjs`, `hazard-notice.mjs`.
- **Dependencies:** DGT 3.0 / NDW DATEX II feeds, automotive/fleet partner sandbox, physical in-vehicle calibration.
- **Deployment Model:** Mobile SDK / companion app (`apps/senda-android`, `apps/senda-ios`) + corridor gateway API.
- **Security Requirements:** Zero covert police-trap reporting (hard legal gate), privacy-preserving blackbox (no raw faces/plates), GDPR data minimization.
- **Pricing Methodology:** B2B per-fleet/per-vehicle SDK license or white-label integration with roadside-assistance/insurers (exact pricing: `no medido`).
- **Procurement Route:** Commercial B2B pilot agreement or road-operator innovation sandbox (DGT 3.0 / NDW).
- **Competitive Alternatives:** Waze for Cities, TomTom/HERE hazard APIs, OEM C-V2X / eCall.

### Package 5: **SENDA Enterprise** (Turnkey Sovereign Resilience + Hardware Integration)
- **Target Customer:** Critical infrastructure operators (ports, railways, energy grids, airports) and national civil protection agencies.
- **Problem Solved:** End-to-end continuity combining offline communications, situational fusion, edge sensors, and compliance governance.
- **Technical Capabilities:** Full bundle of Core + Resilience + Intelligence + Mobility + certified COTS sensor/gateway integrations (only post-CE/RED) + dedicated training, drills, and 24/7 SLA.
- **Dependencies:** All upstream certifications, multi-site physical field validation (currently unvalidated; prerequisite not yet met), and a legal entity audited against ISO 27001 / ENS.
- **Pricing Methodology:** Multi-year enterprise/public-sector framework contract (base platform + integration + hardware pass-through + annual SLA).

---

## 3. Verified Public Funding & Procurement Routes (ES / NL / DE / EU)

| Jurisdiction | Programme | Eligibility & Real Fit (No Unverified Claims) |
|---|---|---|
| **Netherlands** | **RVO WBSO** (R&D tax credit) | Requires Dutch legal entity / self-employed (*zelfstandige* ≥ 500 R&D hrs/yr) performing original technical software/protocol R&D. **High fit.** |
| **Netherlands** | **RVO MIT** (Feasibility / R&D Collaboration) | Dutch SMEs; feasibility grants (~40%, up to €20k) and collaborative R&D (€50k–€350k). **High fit** for TRL 3 → 5 field validation with a Dutch safety partner. |
| **Netherlands** | **SBIR** (Small Business Innovation Research) | Challenge-based public procurement run by RVO / Rijkswaterstaat / Veiligheidsregio's. Fits flood/mobility/resilience challenges when published. |
| **Spain** | **CDTI NEOTEC / Proyectos I+D** | Requires Spanish innovative SME (*pyme* < 3 yrs for NEOTEC) with solid tech plan & co-financing. **Medium-High fit** once incorporated. |
| **Spain** | **INCIBE / Compra Pública de Innovación (CPI)** | Cybersecurity & civil-protection innovation tenders; requires Spanish/EU legal entity and solvency criteria (often via consortium/UTE). |
| **Germany** | **BMBF *Forschung für die zivile Sicherheit*** / **EXIST** / **ZIM** | Collaborative civil-security R&D requires German research institution / SME partner (e.g., Fraunhofer, THW, BBK practitioner partner). |
| **European Union** | **Horizon Europe Cluster 3** (Civil Security for Society — DRS / SSRI) | Multi-beneficiary consortium (≥ 3 entities in ≥ 3 countries) + mandatory practitioner/responder participation. **Viable as technical work-package partner**, not solo coordinator. |
| **European Union** | **UCPM KAPP** (2027 call) | Civil protection preparedness grants with municipal/national authorities for cross-border exercises (TRL 5–6). |
| **BLOCKED / CAUTION** | **NLnet Foundation (v2.0 GenAI Policy, effective 20-10-2026)** | **PROHIBITS** GenAI for proposal writing and for generating funded code/design/docs. Heavy prior AI-assisted codebase is a material eligibility barrier; **do not submit** without human-authored clean-room scoping and full disclosure. |
