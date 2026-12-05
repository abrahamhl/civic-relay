# SENDA Research & Capability Charter — 2026-12-05

**Status:** binding research-governance addendum. This document supplements, and does not erase, the existing safety, security, privacy, truthfulness, testing, licensing and release rules in `AGENTS.md`, `CLAUDE.md`, `docs/architecture/convergence/` and subsystem specifications. Where wording conflicts, preserve the stricter safety/quality gate while applying the expanded research mandate below.

## 1. Canonical thesis

SENDA investigates a **Universal Opportunistic Information Transport Infrastructure**: a transport-independent system that discovers, evaluates, composes, schedules and uses communication opportunities across heterogeneous physical, digital, mobile and institutional environments when continuous connectivity cannot be assumed.

Core principle: **the message seeks its path**.

SENDA is not defined by a pre-existing user mesh, one radio, one vendor, one cloud, one operator, one standard, or one commercial API. Design and research must explicitly include the initial condition of zero nearby SENDA users, zero SENDA gateways and no central service. It must still identify what can be done locally, what can be preloaded, what can be stored, what opportunities may appear later, what human/vehicle couriers could carry, and what cannot physically be transmitted without a carrier or channel.

This is an expanded research thesis, not a claim that every transport or capability already exists in code.

## 2. Research freedom: do not inherit today's market boundary

Every agent MUST distinguish:
- **Physical impossibility / law of nature:** e.g. no information transfer without a physical carrier/channel; software cannot make a fully isolated device transmit.
- **Platform or hardware limitation:** OS permissions, radio chipset, firmware, antenna, battery, sensor, driver, supported frequency.
- **Standards / interoperability limitation:** protocol, certification, spectrum, interface or compatibility gap.
- **Commercial / institutional limitation:** API not sold, vendor agreement absent, operator access unavailable, procurement or licensing barrier.
- **Legal / safety / privacy constraint:** permission and controlled-experiment boundary.
- **Current implementation gap:** not built, not integrated, not tested or not measured in this repository.
- **Scientific uncertainty:** plausible hypothesis requiring a falsifiable experiment.

No agent may reject a research avenue merely because it is not commercialized, standardized, exposed through a public API, supported by a vendor, or currently implemented. First investigate underlying physics, published literature, patents/prior art, hardware interfaces, prototypes, controlled experiments, failure modes and potential adapters. A commercial barrier is not a scientific refutation.

Equally, research freedom never authorizes unauthorized access, interference, interception, exploitation, manipulation of third-party infrastructure, unsafe RF transmission, privacy-invasive tracking, or bypass of access controls. Study mechanisms in simulation, owned equipment, shielded/low-power labs, test networks and explicitly authorized environments. Preserve the existing security rules.

## 3. Zero-mesh design requirement

Every architecture and use-case review must answer:
1. What works with no nearby SENDA user?
2. What works with all Internet links absent?
3. What works with SIM removed but local radios enabled?
4. What requires a physical peer, gateway, courier or infrastructure?
5. What can be preloaded (maps, routing policy, keys, software, datasets, emergency playbooks)?
6. What can wait, retry, change bearer, fragment, transcode or be physically carried?
7. What event proves custody, hop acceptance, gateway submission and final delivery?
8. What happens when no future contact exists?

GNSS reception is not an uplink. A satellite pass/visibility calculation is not a communications link. A detected RF signal is not automatically decodable, addressable, authorized or usable as a transport. A radio being present in a capability list is not proof of an active bearer.

## 4. Universal transport research architecture

Investigate and converge the following conceptual capabilities; do not imply all are implemented:
- Universal Message Envelope and transport-independent delivery intent.
- Transport Capability Descriptor: frequency/band, modulation, range model, throughput, latency, MTU, energy, availability, directionality, security, permissions, hardware and confidence.
- Dynamic Transport Adapter / Convergence Layer Architecture.
- Connectivity Opportunity Intelligence Engine (COIE).
- Space-Time Contact Graph (STCG) and contact-plan scheduling.
- Opportunity-Aware Routing and temporal path planning.
- Store-Carry-Forward / DTN custody.
- Cross-Medium Message Handoff and adaptive encoding.
- Persistent delivery intent, expiry, priority, retry and deduplication.
- Transport-independent acknowledgement and staged delivery receipts.
- Evidence-carrying messages, provenance and multi-party attestations.
- Predictive Connectivity Scheduling and Mobility-Assisted Routing.
- Gateway discovery, capability negotiation and trust evaluation.

Compare standards and baselines before claiming novelty: Bundle Protocol v7 (RFC 9171), BPSec (RFC 9172), Contact Graph Routing, PRoPHET, Epidemic, Spray-and-Wait, IPN, MQTT, CoAP, QUIC, MPTCP, BLE, Wi-Fi Direct/Aware, LoRa/LoRaWAN, cellular, NTN, V2X/C-ITS, CAP/EDXL and relevant optical/acoustic/inductive systems. Novelty requires prior-art search and precise differentiation.

## 5. Research domains — mandatory taxonomy

A. **DTN and opportunistic networks:** custody transfer, intermittent links, temporal graphs, replication control, erasure coding, convergence layers, routing under uncertain contacts.

B. **Connectivity Opportunity Intelligence:** multi-layer space-time graph of candidate links, with measured/predicted/declared status, confidence, provenance, freshness, duration, capacity, latency, energy, compatibility, authorization and uncertainty.

C. **RF and electromagnetic propagation:** spectrum observability, antenna characteristics, link budget, Friis/FSPL, Fresnel zones, diffraction (ITU-R P.526), clutter, multipath, fading, Doppler, interference, shielding and controlled RF experiments.

D. **Satellite/orbital/NTN:** TLE provenance, SGP4 propagation, azimuth/elevation, line-of-sight windows, link budget, terminal compatibility, service footprint, D2D/NTN and store-and-forward. Separate navigation reception from bidirectional communications.

E. **Human/vehicle mobility:** mobile couriers, encounter probability, route recommendations, safe movement, cost/energy, urgency, privacy and temporal contact windows. Never direct people toward hazardous or restricted infrastructure.

F. **Geospatial/visual sensing:** GNSS/IMU/camera, terrain/buildings/bridges/roads, DEM, line-of-sight, camera calibration, uncertainty propagation, map freshness, visual observation and digital twins.

G. **Electrical infrastructure and PLC:** narrowband/broadband PLC, coupling, grid gateways and smart-grid interfaces. A power line or pylon is not inherently a data gateway. Prototype only on isolated, safe, low-voltage test rigs or authorized equipment.

H. **Cross-physical media:** acoustic/ultrasonic, optical/VLC, infrared, induction/near-field, magnetic and other physically plausible channels. For each, quantify medium attenuation, bandwidth, noise, range, alignment, energy, transducer requirements, safety and conversion gateways. Never imply direct water-to-satellite or other physically unsupported transitions.

I. **Edge and COTS:** Android/iOS, ESP32, Raspberry Pi, LoRa, BLE, Wi-Fi, UWB, sensors, power management, firmware, secure boot and hardware attestation.

J. **Trust, security and evidence:** canonical serialization, signatures, key custody, anti-replay, revocation, Sybil/eclipsing/collusion, provenance lineage, Merkle evidence, privacy and threat modelling. Hash integrity is not authenticity; authenticity is not truth; source reliability is not independent corroboration.

K. **Situation intelligence:** Event Fabric, evidence graph, anomaly correlation, temporal/spatial fusion, contradiction preservation, source independence, uncertainty and human decision support.

L. **AI and agentic engineering:** specialist research, coding, verification, adversarial review and integration; provenance of AI contributions; deterministic gates around safety-critical claims; human direction and accountability.

M. **Institutional interoperability:** emergency command, CAP/EDXL, C-ITS/DATEX II, 112/PSAP, public data, infrastructure operators and regulated interfaces. Partner/API absence is a blocker for deployment, not for protocol research.

## 6. Epistemic and evidence contract

Every material claim, module and UI state must use an explicit evidence class:
- `OBSERVED_MEASURED`: instrumented measurement with method, equipment, environment, timestamp and raw evidence.
- `REPRODUCIBLE_COMPUTATION`: output calculated by committed code from identified inputs.
- `IMPLEMENTED_UNVALIDATED`: code exists; no adequate end-to-end/physical validation.
- `INTEGRATION_TESTED`: modules interact in a controlled software environment.
- `SIMULATED`: model output with declared assumptions/seed; never field evidence.
- `INFERRED_STOCHASTIC`: probabilistic inference with model, calibration and uncertainty disclosed.
- `THEORETICAL_RESEARCH`: equation, concept or proposal not implemented.
- `PARTNER_REQUIRED`, `AUTHORIZATION_REQUIRED`, `HARDWARE_REQUIRED`, `UNAVAILABLE`, `NOT_MEASURED`.

For each evidence item record: claim ID, source/code SHA, input dataset and license, method, environment, parameters, random seed, raw output, test command, result, reviewer, timestamp, limitations and reproducibility instructions.

Never label an event DELIVERED unless the defined recipient acknowledgement is cryptographically/operationally bound to the message. Distinguish STORED, HOP_ACCEPTED, CUSTODY_TRANSFERRED, GATEWAY_SUBMITTED, DESTINATION_RECEIVED and USER_ACKNOWLEDGED. No physical bearer means no physical delivery claim.

## 7. Mathematics and scientific verification

For each algorithm, document: problem statement; variables and units; assumptions; derivation; algorithm/pseudocode; complexity; numerical stability; boundary cases; uncertainty; baseline comparison; synthetic and real-data evaluation; falsification test; implementation mapping; limitations.

Core mathematical families to investigate:
- Temporal graph reachability: time-respecting paths; earliest-arrival and deadline-constrained paths.
- Contact probability: survival/hazard models, encounter processes, Bayesian updates and calibration.
- Routing: multiobjective shortest paths, constrained optimization, Pareto fronts, robust/stochastic optimization.
- Redundancy: exact dynamic programming, reliability polynomials, max-flow/min-cut and Monte Carlo with confidence intervals.
- Coding: Reed–Solomon over GF(2^8), fountain codes, network coding; overhead and decoding thresholds.
- RF: Friis/FSPL, link budget, Fresnel clearance, ITU diffraction, Shannon-Hartley capacity as an upper bound (not throughput guarantee).
- Satellite: SGP4 orbital state, coordinate transforms, elevation masks, link budget and contact windows.
- Sensor fusion: Bayesian filtering, EKF/UKF, covariance propagation, observability and calibration.
- Evidence: likelihood ratios, Bayesian networks, source lineage, capture-recapture, multiple-hypothesis control.
- Cryptography: hash chains, Merkle trees, signatures, canonical encoding, threshold trust and revocation.
- Fire/flood/CFD: conservation laws, PDEs, numerical convergence, sensitivity and data assimilation.

Important baseline equations (always define units and assumptions):
1. Free-space path loss: FSPL(dB)=20log10(4πd/λ)=20log10(4πdf/c).
2. Link budget: Pr(dBm)=Pt+Gt+Gr−Ltx−Lrx−Lpath−Lmisc.
3. Fresnel radius: r_n=√(n λ d1 d2/(d1+d2)).
4. Shannon upper bound: C=B log2(1+S/N) bit/s; real goodput is lower.
5. Bayesian update: P(H|E)=P(E|H)P(H)/P(E).
6. Exponential contact survival: S(t)=exp(−∫0^t λ(u)du); constant hazard gives S(t)=e^(−λt).
7. Expected time-dependent path must respect temporal ordering: for every edge (u,v,t), arrival at u ≤ t and arrival at v = t + transmission_delay.
8. Monte Carlo estimate p̂=k/n; report confidence interval, seed, n and sampling model; a point estimate alone is insufficient.
9. EKF: x̂−=f(x̂,u), P−=FPFᵀ+Q; K=P−Hᵀ(HP−Hᵀ+R)⁻¹; x̂=x̂−+K(z−h(x̂−)); P=(I−KH)P−. Validate model assumptions and sensor calibration.
10. Hash chain: h_i=H(h_{i−1}∥canonical(record_i)); this detects alteration relative to a trusted anchor but does not by itself prove who created the records.

The current scientific foundations monograph contains derivations that require independent mathematical review. Do not silently repeat a derivation as correct: check dimensions, radians/degrees, parameterization, boundary conditions, assumptions and numerical reproducibility. A theorem is not “original” until prior art and proof review establish novelty and correctness.

## 8. Agentic engineering and communication

Repository inventory at 2026-12-05: **61 markdown agent definitions** in `.opencode/agents/`, including 10 corridor agents and 51 SENDA specialist/coordination definitions. This is a count of definitions, not proof that 61 agents ran, are concurrently available, or have independent execution. The matrix in `docs/engineering-corps/MATRIZ_AGENTES.md` is the role/gate index.

Core coordination roles include CTO/orchestrator, principal/lead, integrator, architecture/performance, scientific red team, mathematical verification/statistics, security/crypto, DTN/multibearer, RF/satellite, field lab, data provenance, UX, regulatory/funding and release/DevSecOps. The most important roles vary by task; never claim an agent is active without execution logs.

**Do not create agents by default.** Reuse the 61 definitions. A new specialist is justified only by a documented capability gap, non-overlapping mandate, file ownership, input/output contract and acceptance gate; add it by PR. Parallelize bounded, non-conflicting tasks, not broad uncontrolled edits.

Inter-agent contract for each assignment:
- Mission ID, objective, scope and non-goals.
- Hypothesis/question and falsification criterion.
- Files permitted to read/write; explicit collision ownership.
- Inputs, sources and evidence baseline.
- Deliverables: findings, proposed diff/commit, tests, evidence, limitations, unresolved questions.
- Status: `PROPOSED`, `IN_PROGRESS`, `BLOCKED`, `READY_FOR_REVIEW`, `REJECTED`, `ACCEPTED`.
- Handoff in a durable Markdown artifact; cite exact paths, line ranges, SHA and commands.
- Integrator reconciles conflicts; independent red team reviews claims; human founder approves scope/merge/release.

The repository does not currently establish a single bespoke inter-agent wire protocol or prove simultaneous agent execution. Treat OpenCode orchestration and Git/Markdown handoffs as tooling/workflow unless a concrete runtime protocol is found and tested. Do not invent a protocol name, message bus, agent count running, or coordination capability.

## 9. Product surfaces and human authority

SENDA has distinct surfaces:
- Citizen/user: accessible, low cognitive load, consent, clear source/freshness/confidence, offline status and safe action.
- Field operator: incident timeline, map, transport opportunities, custody, equipment status, uncertainty and recommended next actions.
- Institutional command/administrator: role-scoped COP, evidence lineage, source health, network topology/opportunities, delivery states, resource/task allocation, audit log, policy/authorization, incident escalation and export.
- Research/engineering: module health, test/evidence ledger, model assumptions, calibration, telemetry and reproducibility.

The creator/founder is not automatically an operational authority. Institutional roles, permissions, separation of duties and auditability must be explicit. Human commanders retain authority for consequential actions; AI recommends and explains, never silently exercises emergency command.

## 10. Funding readiness

Do not compress the scientific vision into a narrow commercial feature. Build a layered funding case:
1. Mission and systemic gap.
2. Architecture and why existing approaches do not cover the whole problem.
3. Differentiated research hypotheses and prior art.
4. Existing code and reproducible evidence.
5. Capability maturity per subsystem (not one global TRL).
6. Field-validation plan, hardware, partners, safety, privacy and certification pathway.
7. Work packages, milestones, budget, risks and independent evaluation.
8. Licensing/IP and modular procurement paths.
9. Claims register separating proven, implemented, modeled and proposed.

Potential sectors: civil protection, emergency services, telecom, transport, critical infrastructure, humanitarian operations, industrial resilience, research institutions and government/defence where lawful and appropriate. Sector fit must be researched, not assumed.

## 11. Founder and AI attribution

The founder supplies the mission, problem framing, strategic ambition, prioritization, constraints, redirection, product judgement and acceptance decisions. AI systems may research, draft, code, test, critique and synthesize. Human ownership of direction does not make AI-generated implementation human-authored; record contributions honestly. The founder need not claim to be a telecom engineer: the defensible role is founder/product architect/research director who can explain the mission, decisions, evidence and limits and bring in qualified domain experts for certification and field validation.

## 12. Operating rules retained

All existing rules remain: no direct push to master; branch and PR workflow; pnpm only; no secrets; no weakening tests; no unsupported claims; no deployment without approval; hardware/credentials/agreements blocked until authorized; privacy by design; no unsafe/unauthorized radio or infrastructure interaction. Research breadth does not override release gates.

## 13. Required outputs for major research cycles

1. Executive brief for founder (plain language).
2. Technical dossier with equations, algorithms and citations.
3. Taxonomy/module dependency graph.
4. Existing-code map with exact file paths and integration status.
5. Hypothesis register with falsification tests.
6. Evidence and validation matrix.
7. Adversarial review.
8. Field/lab protocol and bill of materials where relevant.
9. Funding narrative by target sector.
10. NotebookLM source pack and learning questions.
11. PR with additive changes and CI evidence.

**North star:** never let today's product catalogue define the boundary of tomorrow's research; never let tomorrow's hypothesis masquerade as today's validated capability.
