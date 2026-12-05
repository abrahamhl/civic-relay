# SENDA — NotebookLM Master Sourcebook & Founder Learning Guide
**Snapshot:** 2026-12-05 · **Repository:** https://github.com/abrahamhl/civic-relay · **Purpose:** teach the founder, support technical due diligence and prepare a credible funding narrative.

## 1. What SENDA is

SENDA investigates a Universal Opportunistic Information Transport Infrastructure. Its purpose is to preserve the ability to move critical information through fragmented, intermittent, degraded or absent conventional connectivity. The system should discover opportunities, assess them, select or compose transport mechanisms, store information when no route exists, carry it across time and space, hand it to another compatible node/gateway, and provide verifiable custody and delivery evidence.

The core sentence is: **the message seeks its path**.

This is broader than an offline chat app, a mesh-network product, an alert dashboard or a satellite replacement. It is an orchestration layer across heterogeneous communication opportunities and evidence sources. It does not create energy, spectrum, a physical carrier or a radio path from nothing. If no communication channel, physical courier, gateway or later encounter exists, transfer cannot occur. SENDA's task is to find, create through authorized adapters, schedule, combine and exploit real opportunities without assuming they exist.

## 2. The origin of the strategic redirection

Earlier project language emphasized emergency routing over available alternative channels. The expanded research direction asks a more fundamental question: how can information move when no continuous route exists and the system cannot assume a pre-existing SENDA community?

That produces a key change:
- from “connect users to a network” to “discover and orchestrate opportunities for information transfer”;
- from “mesh first” to “zero-mesh initial condition”;
- from fixed bearer integrations to a transport-independent convergence architecture;
- from static coverage maps to space-time opportunity intelligence;
- from a message being sent to a staged chain of custody and evidence;
- from a catalogue of vendor integrations to research into physical, digital, mobile and infrastructure-mediated transport;
- from AI as an autonomous authority to AI as an instrument directed by a human founder and governed by evidence.

The research scope expands. Claims do not.

## 3. Four cooperating engines

### 3.1 Transport and continuity engine
Owns message envelopes, priority, expiry, fragmentation, encryption, persistence, deduplication, retry, store-carry-forward, transport adapters, custody transfer and acknowledgements. A message may be stored locally until an opportunity appears. A hop is not final delivery.

### 3.2 Connectivity Opportunity Intelligence Engine (COIE)
Builds a time-dependent, multi-layer graph of possible contacts. Each opportunity records endpoints, medium, location, time window, duration, throughput estimate, latency, energy cost, compatibility, permissions, provenance, confidence, uncertainty and whether it is measured, predicted, declared or simulated. It can rank possible next actions and estimate the probability of eventual delivery under explicit assumptions.

### 3.3 Evidence and situation intelligence engine
Combines sensor observations, official/public feeds, user reports, transport receipts and anomalies. It preserves source lineage and contradictions. It distinguishes integrity, authenticity, source reliability and factual confidence. AI may summarize evidence, but an attribution gate and human review govern consequential claims.

### 3.4 Human decision and presentation engine
Presents different views to citizen, field operator, institutional commander, administrator and research engineer. It should make uncertainty, provenance, stale feeds, unavailable channels and required actions visible. The human authority remains explicit.

## 4. System flow

1. Create a message/event with identity, priority, expiry, classification, source and authorization.
2. Canonicalize and protect it cryptographically.
3. Persist it durably before attempting transmission.
4. Discover local and remote bearer opportunities and gateways.
5. Evaluate the contact graph and route candidates.
6. Select a route according to deadline, delivery probability, energy, cost, privacy and policy.
7. Transmit only through a real, compatible and authorized adapter.
8. Record hop acceptance/custody and validate integrity.
9. If disconnected, retain and retry, change bearer, fragment/re-encode or wait for a courier.
10. Reconcile replicas and conflicts when contacts return.
11. Mark destination received only on a recipient-bound receipt; distinguish user acknowledgement.
12. Expose a reproducible evidence trail.

## 5. Taxonomy of physical and digital opportunity domains

- **Radio/RF:** BLE, Wi-Fi Direct/Aware, Wi-Fi, LoRa, cellular, private radio, V2X, licensed and unlicensed bands, gateways, antennas, spectrum sensing, propagation, interference and shielding.
- **Satellite/space:** GNSS for navigation/time; satellite communications for uplink/downlink; NTN and direct-to-device; orbital visibility and contact windows; compatible terminals and service authorizations.
- **Human/vehicle couriers:** people, vehicles, drones and autonomous platforms may carry stored data physically. The opportunity is an encounter and custody handoff, not magical long-range transmission.
- **Optical:** visible light communication, infrared, camera/LED signaling, QR and line-of-sight optical links.
- **Acoustic:** audible/ultrasonic signaling and underwater acoustic modems; medium, noise and transducer constraints dominate.
- **Inductive/near-field:** short-range magnetic coupling and NFC-like mechanisms.
- **Electrical/PLC:** data over suitable power conductors and gateways; ordinary power infrastructure is not automatically a communication network.
- **Infrastructure gateways:** routers, access points, vehicle units, road-side units, industrial gateways, satellite terminals and emergency-network endpoints, only where permission and compatibility exist.
- **Digital overlays:** IP, DTN, message brokers, store-and-forward relays, Nostr-like decentralized relays, CAP/EDXL and interoperable incident/event formats.

For every domain teach: physical principle, signal path, hardware, range/bandwidth, noise/attenuation, energy, access/authorization, threat model, adaptation point, test method and maturity.

## 6. Mathematical toolkit — explanations and equations

### 6.1 Graph theory and time-respecting paths
A conventional graph is G=(V,E), where vertices are nodes and edges are links. In an intermittent network, an edge only exists during a contact interval [t_start,t_end]. A route is valid only if the message reaches each node before the next contact ends. This is a temporal graph, not a static map.

For contact e=(u,v,[a,b]) with transmission duration τ, a message arriving at u at time t can use the edge only if max(t,a)+τ≤b. The next arrival time is max(t,a)+τ. A time-respecting path is a sequence of contacts whose times are nondecreasing and whose transfer durations fit. Earliest-arrival routing minimizes destination arrival time. Deadline routing asks whether arrival is ≤ deadline D.

Explain to listeners: two devices can be geographically close but unable to communicate now; two distant devices may exchange a message later through a vehicle or gateway. Time is part of the network topology.

### 6.2 Contact probability and survival
If contact opportunities arrive with constant hazard λ per unit time, the probability no contact has occurred by time t is S(t)=e^(−λt). Thus P(contact by t)=1−e^(−λt). For time-varying hazard λ(u), S(t)=exp(−∫₀ᵗ λ(u)du). This is a model, not an observed fact, unless λ is estimated from representative data and calibrated.

If an empirical contact process has rate λ=0.2 per hour, then P(at least one contact in 3 h)=1−e^(−0.6)≈0.451. This is an illustrative calculation only; it is not a SENDA performance claim.

### 6.3 Multiobjective routing
A route can be scored against delivery time, probability, energy, monetary cost, privacy exposure and policy risk. A weighted objective might be J(path)=w_t T + w_e E + w_c C + w_r R − w_p log(P_delivery), subject to hard constraints such as authorization, expiry and safety. Weights must be explicit and sensitivity-tested. Better than hiding trade-offs in one score is a Pareto frontier: a route is Pareto-dominated if another route is no worse on every objective and better on at least one.

### 6.4 Reliability and redundant paths
If two routes fail independently with probabilities q₁ and q₂, the probability both fail is q₁q₂, so success probability is 1−q₁q₂. Independence is a strong assumption: shared towers, power, geography, operators or gateways create common-cause failures. Model shared-risk link groups (SRLG) and correlated failure before claiming diversity.

For a chain of independent links with success probabilities p_i, end-to-end success is ∏p_i. For a graph with multiple paths, use exact reliability methods, dynamic programming or Monte Carlo; report assumptions, confidence intervals, seeds and validation.

### 6.5 Radio link budget and propagation
Free-space path loss:
FSPL(dB)=20 log₁₀(4πd/λ)=20 log₁₀(4πdf/c).
Here d is distance in metres, λ wavelength in metres, f frequency in hertz and c≈3×10⁸ m/s. Higher frequency or distance generally increases free-space loss. Real paths add obstruction, diffraction, reflection, absorption, antenna mismatch and interference.

Link budget:
P_r(dBm)=P_t+G_t+G_r−L_tx−L_rx−L_path−L_misc.
The receiver must exceed sensitivity with a margin. A predicted link budget is not proof of a link; field measurement is required.

First Fresnel-zone radius:
r₁=√(λ d₁d₂/(d₁+d₂)).
Obstacles intruding into the Fresnel zone can degrade a link even when visual line of sight exists.

Shannon-Hartley upper bound:
C=B log₂(1+S/N) bit/s, where B is bandwidth and S/N is linear signal-to-noise ratio. This is an idealized capacity bound, not real application throughput.

### 6.6 Satellite geometry
Satellite contact planning requires orbital state, observer position, coordinate transformations and elevation/azimuth. TLE + SGP4 estimates orbital position; elevation above a chosen mask gives a geometric visibility window. But visibility does not prove that the user has a compatible terminal, an authorized service, spectrum access, a working uplink/downlink or sufficient link margin. GNSS satellites provide navigation signals received by devices; ordinary GNSS reception does not send messages back.

### 6.7 Bayesian evidence
Bayes' rule:
P(H|E)=P(E|H)P(H)/P(E).
It updates a prior belief in hypothesis H after evidence E. The result depends on the likelihood model, prior and evidence dependence. Two websites copying one agency are one source lineage, not two independent confirmations. Cryptographic integrity does not make a claim true.

### 6.8 Sensor fusion and EKF
An Extended Kalman Filter estimates hidden state x from noisy sensor measurements z. Prediction: x̂⁻=f(x̂,u), P⁻=FPFᵀ+Q. Update: K=P⁻Hᵀ(HP⁻Hᵀ+R)⁻¹; x̂=x̂⁻+K(z−h(x̂⁻)); P=(I−KH)P⁻. F and H are Jacobians; Q and R are process and measurement noise covariance. Poor calibration or incorrect models create confident wrong estimates.

### 6.9 Coding and fragmentation
Reed–Solomon codes operate over finite fields such as GF(2⁸). An (n,k) erasure code can reconstruct the original k source symbols from any k valid symbols among n, assuming the code construction. Redundancy overhead is (n−k)/k. Fountain and network codes offer different trade-offs for uncertain delivery. Coding increases resilience but consumes bandwidth, energy and storage.

### 6.10 Cryptographic custody
A hash chain h_i=H(h_{i−1}∥canonical(record_i)) makes later tampering detectable relative to a trusted anchor. A digital signature binds a signer key to a canonical message. Neither proves the underlying observation is true. Trust needs key governance, revocation, source independence, hardware controls and audit.

## 7. Current repository snapshot — what can and cannot be said

Repository master inspected 2026-12-05. Root-level AGENTS.md says never push master, use a task branch/PR, pnpm only, preserve tests, no secrets/deploy. CLAUDE.md adds founder truthfulness rules. The repository has an extensive research and engineering footprint.

Recent convergence documents dated 2026-12-04 describe:
- Event Fabric v1 and typed event contract.
- Trust & Evidence Engine separating integrity, authenticity, source reliability, factual confidence and conflicts.
- Anomaly Intelligence connecting transport failures to events and operator summaries.
- Hop-authenticated bundles, Merkle shard evidence, custody receipts and anti-replay logic.
- DTN durable storage using SQLite WAL in Node ≥22.
- OSINT worker sandbox for availability isolation (not a security boundary against hostile native code).
- Device Assist Guard and consent controls, not a finished native platform.
- CBOR deterministic encoding, COSE_Sign1 and SendaBundle v1.
- E2E software harness and Chromium regression evidence.

The 2026-12-04 validation matrix reports software TRL 4 for selected laboratory-tested software subsystems, TRL 3 for SendaBundle/CBOR/COSE and other partial modules, and TRL 1 for field validation and institutional integration. These are subsystem-specific assessments, not a single platform TRL.

The 2026-12-04 limitations document states: no institutional PKI, no field/RF/hardware validation, E2E loopback does not use physical radio, SQLite WAL Node ≥22 differs from browser IndexedDB, no finished native Android/iOS Device Assist, and no validated institutional integration with 112, satellite or V2X. Verify latest evidence before repeating these statements.

The 2026-12-04 handoff records #162, #163 and #164 merged and reports 1,629 core tests (1,627 pass, 2 skipped), E2E 21/21 stages, build/type-check green. This is a historical handoff snapshot; rerun current CI before making a present-tense claim.

## 8. Agentic engineering — precise inventory

At the 2026-12-05 master snapshot there are **61 Markdown agent definition files** in .opencode/agents: 10 corridor-specific definitions and 51 SENDA specialist/coordination definitions. This is not a count of agents created during one session, agents currently executing, or concurrently active workers. The role matrix is docs/engineering-corps/MATRIZ_AGENTES.md.

High-value roles include:
- senda-cto: overall architecture and orchestration.
- senda-principal / senda-lead / senda-integrator: technical direction, continuity and integration.
- senda-scientific-redteam: adversarial scientific review.
- senda-mathematical-verification and senda-statistics-calibration: derivations, numerical verification and calibration.
- senda-dtn-multibearer / senda-offline-p2p: store-carry-forward and transport adapters.
- senda-rf-spectrum / senda-satellite-gnss / senda-acoustics: physical channels and propagation.
- senda-cyber-crypto / senda-security / senda-truth-gate: security, provenance and claim controls.
- senda-field-lab: physical test plans and evidence.
- senda-ux / senda-ux-onboarding: user/operator surfaces.
- senda-regulatory-funding / senda-rights-funding: institutional, licensing and financing pathways.
- senda-release-devsecops: reproducible releases and supply chain.

The repository defines roles and gates, but no single bespoke inter-agent wire protocol or evidence of 61 simultaneous agents was found in the reviewed documents. The documented workflow is specialist task delegation plus durable Markdown/Git artifacts, bounded file ownership, PR review and independent red-team gates. Treat runtime subagent messaging as tool-specific unless a concrete implementation is identified.

## 9. What an institutional command console should show

The command/administrator view is not a founder dashboard. It should be role-scoped and auditable:
1. Incident overview: event severity, geography, timeline, source freshness and confidence.
2. Transport fabric: nodes/gateways/bearers, last contact, state, capacity, queue depth, expiry, route candidates and unavailable links.
3. Opportunity map/time slider: measured vs predicted contacts, contact windows, uncertainty, route alternatives and safe mobility recommendations.
4. Message lifecycle: created, encrypted, stored, offered, hop accepted, custody transferred, gateway submitted, destination received, user acknowledged.
5. Evidence graph: source lineage, signatures, hashes, corroboration, contradictions, anomaly flags and revocation.
6. Infrastructure/source health: feed availability, latency, licensing, stale data and outage.
7. Resource coordination: human-approved tasks, unit status, constraints and escalation.
8. Security and governance: RBAC, consent, authorization, audit logs, retention and incident response.
9. Research quality: model version, assumptions, calibration, test status, evidence IDs and known limitations.
10. Exports: incident log, evidence bundle, chain-of-custody manifest and post-incident review.

A citizen sees a much simpler surface: what is happening, what is known, when it was updated, what action is safe, whether a message is merely queued or actually delivered, and how to ask for help. No false certainty.

## 10. Founder learning curriculum (non-engineer to technically fluent founder)

Teach in this order:
1. Mission, problem and why continuous connectivity is a false assumption.
2. Nodes, links, protocols, bearers, gateways and network layers.
3. Static graphs vs temporal graphs; why contact windows matter.
4. Store-carry-forward and custody states.
5. RF fundamentals, link budgets, Fresnel zones and propagation.
6. Satellite orbit visibility vs actual communications.
7. Bayesian inference, confidence, source lineage and calibration.
8. Cryptography: hashes, signatures, keys, receipts and threat models.
9. Event-driven architecture, adapters, APIs and data contracts.
10. Agentic engineering: task decomposition, specialist roles, integration and red-team review.
11. Validation ladder: unit, property, integration, E2E, simulation, bench, field, independent certification.
12. Funding: TRL per subsystem, work packages, procurement, IP and pilot design.

For each topic NotebookLM should create: a 5-minute explanation, a 15-minute deep dive, a glossary, one worked numerical example, a diagram description, three investor questions, three hostile technical questions, and a short answer the founder can defend honestly.

## 11. NotebookLM configuration and use

Create a Notebook titled **SENDA — Universal Opportunistic Information Transport Infrastructure**. Upload:
- this sourcebook;
- the Research & Capability Charter;
- current README.md;
- AGENTS.md and CLAUDE.md;
- docs/engineering-corps/MATRIZ_AGENTES.md;
- docs/architecture/convergence/{SYSTEM_ARCHITECTURE,INTEGRATION_MATRIX,VALIDATION_MATRIX,TECHNICAL_LIMITATIONS,INNOVATION_ROADMAP,TEST_EVIDENCE}.md;
- docs/architecture/SENDA_OPPORTUNISTIC_NETWORK_MASTERPLAN.md;
- docs/research/SENDA_SCIENTIFIC_FOUNDATIONS_AND_MATHEMATICAL_THEOREMS_2026.md;
- docs/research/INVESTIGACION_FRONTERA_2026-12-02.md;
- docs/continuity/HANDOFF_2026-12-04.md;
- relevant algorithm-specific research and field protocols.

Refresh sources whenever master changes materially. Keep dated snapshots; never silently replace evidence history.

## 12. Questions NotebookLM should be able to answer

- Explain SENDA to a 12-year-old, to a telecom engineer, to a civil-protection director and to a venture investor.
- What is the difference between a mesh network, DTN, opportunistic routing and SENDA's proposed convergence layer?
- What does zero-mesh mean operationally?
- What is physically possible without Internet, SIM, cellular coverage or a central server?
- What is the difference between GNSS and satellite communications?
- What are the 61 agent definitions? Which are coordination roles and which are domain specialists?
- Which agents are defined vs actually executed? What evidence proves execution?
- Is there a custom inter-agent protocol? What is documented vs proposed?
- Explain each algorithm and formula, define every variable and work a numerical example.
- Which capabilities are implemented, tested in software, physically validated, independently reviewed or merely proposed?
- What would an investor challenge? What evidence would answer the challenge?
- How should a 30/60/90-day field pilot be designed?
- What can a citizen see vs an operator vs an institutional administrator?
- How does the founder direct and validate AI-assisted engineering without claiming to be the author of every line of code?
- Prepare a sector-specific pitch while separating current proof from funded roadmap.

## 13. Required narrative discipline

Never say “SENDA can transmit through anything”, “works with no physical channel”, “guaranteed coverage”, “fully autonomous emergency response”, “certified”, “integrated with 112”, “satellite connected” or “field validated” unless current evidence directly supports the exact statement.

Say instead: “SENDA is researching and engineering a transport-independent orchestration layer for opportunistic information delivery. Its software core contains tested components and controlled demonstrations; physical multi-bearer and institutional capability remain validation work packages.”

## 14. Core source links
- Repository: https://github.com/abrahamhl/civic-relay
- README: https://github.com/abrahamhl/civic-relay/blob/master/README.md
- Agent matrix: https://github.com/abrahamhl/civic-relay/blob/master/docs/engineering-corps/MATRIZ_AGENTES.md
- Convergence architecture: https://github.com/abrahamhl/civic-relay/blob/master/docs/architecture/convergence/SYSTEM_ARCHITECTURE.md
- Validation matrix: https://github.com/abrahamhl/civic-relay/blob/master/docs/architecture/convergence/VALIDATION_MATRIX.md
- Technical limitations: https://github.com/abrahamhl/civic-relay/blob/master/docs/architecture/convergence/TECHNICAL_LIMITATIONS.md
- Scientific foundations: https://github.com/abrahamhl/civic-relay/blob/master/docs/research/SENDA_SCIENTIFIC_FOUNDATIONS_AND_MATHEMATICAL_THEOREMS_2026.md
- Frontier research: https://github.com/abrahamhl/civic-relay/blob/master/docs/research/INVESTIGACION_FRONTERA_2026-12-02.md
- Latest handoff: https://github.com/abrahamhl/civic-relay/blob/master/docs/continuity/HANDOFF_2026-12-04.md
