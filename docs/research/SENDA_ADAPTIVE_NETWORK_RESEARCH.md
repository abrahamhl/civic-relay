# SENDA — Adaptive Multi-Network Routing Under Correlated Failure Domains

**Date:** 03 December 2026
**Module:** [`packages/senda/src/adaptive-router.mjs`](../../packages/senda/src/adaptive-router.mjs) (`ADAPT-01`)
**Benchmark Script:** [`packages/senda/scripts/benchmark-adaptive-router.mjs`](../../packages/senda/scripts/benchmark-adaptive-router.mjs)
**Estado de integración:** ADAPT-01 está fusionado en `master` (PR #152, merge `4c71303`). Se añadió una prueba con **oráculo independiente** por enumeración exhaustiva de dominios/fragmentos y un **óptimo bruto** para instancias pequeñas (`packages/senda/tests/adaptive-router-independent.test.mjs`).
**Test Suite:** [`packages/senda/tests/adaptive-router.test.mjs`](../../packages/senda/tests/adaptive-router.test.mjs)
**Evidence Classification:** **Implemented, analytically verified, and simulated (seed `20261203`, 20,000 Monte Carlo trials per scenario). NOT measured with physical hardware.**

---

## 1. Problem Statement & Prior Art

In disaster communications, an emergency payload is erasure-coded into $n$ Reed-Solomon shards ($k$-of-$n$ MDS over $\text{GF}(2^8)$, `erasure.mjs`) and dispatched across heterogeneous channels (Cellular Data, SMS, Satellite D2C, Iridium SBD, LoRa/Meshtastic, BLE/Wi-Fi Direct).

### Established Algorithms & Prior Publications
- **Multi-path erasure coding & Poisson-binomial reliability:** Standard MDS coding (Reed & Solomon 1960; Cauchy matrices over $\text{GF}(2^8)$) combined with exact Poisson-binomial DP convolution (Hong 2013; already used in SENDA's `bearers.mjs` and `deadline-redundancy.mjs`).
- **Bayesian link reliability:** Conjugate Beta-Binomial posterior with credible lower quantile (used in `delivery-assurance.mjs` and `assurance-loop.mjs`).
- **Correlated network failures / Shared Risk Link Groups (SRLGs):** Well-established in optical and resilient network routing (e.g., Hu 2003, *Diverse Routing in Optical Mesh Networks*; Modiano & Narula-Tam 2002).
- **Non-submodularity of threshold-$k$ delivery:** Already documented in SENDA's `deadline-redundancy.mjs` and `RESOLUCION_2026-11-29_REDUNDANCIA_CON_PLAZO.md`.

**Attribution Rule:** None of the individual mathematical building blocks (Cauchy RS, Poisson-binomial DP, Beta-Binomial quantiles, SRLG total-probability mixture, multi-start local search) are claimed as SENDA inventions. SENDA's engineering contribution is their **deterministic, zero-dependency, epistemically-gated integration** with hard battery-reserve protection, regulatory encryption enforcement (ITU RR Art. 25.2A), and auditable decision records (`senda-adaptive-route-decision/v1`).

---

## 2. Mathematical Model

Let $\mathcal{B}$ be the set of candidate bearers admitted by the epistemic, availability, deadline ($L_b \le T$), trust-tier, and privacy/regulatory gate. Each bearer $b \in \mathcal{B}$ belongs to a physical **failure domain** $d(b) \in \mathcal{D}$ (e.g. `TERRESTRIAL_CELL`, `SATELLITE_SKYVIEW`, `SUBGHZ_LORA`, `PROXIMITY_SHORT_RANGE`, `BACKBONE_IP`, `PHYSICAL_MULE`, `AMATEUR_RADIO`).

### 2.1 Hierarchical Correlated-Domain Delivery Probability
Let $D_d \in \{0, 1\}$ be the operational indicator of failure domain $d \in \mathcal{D}$, with $P(D_d = 1) = q_d \in [0, 1]$, independent across distinct physical domains $d \neq d'$. Conditional on $D_d = 1$, let $X_b \in \{0, \dots, c_b\}$ be the number of shards delivered by bearer $b$ (with $c_b$ allocated shards and conditional per-shard success probability $p_b$).

1. **Within-domain conditional PMF** (truncated at $k$, length $k+1$):
   $$v_d = \bigstar_{b : d(b)=d} \text{PMF}(X_b \mid D_d = 1)$$
   computed via exact DP convolution (`INDEPENDENT_SHARDS` binomial or `CORRELATED_PATH_OUTAGE` all-or-nothing per bearer).
2. **Domain marginal PMF** (Law of Total Probability):
   $$\text{PMF}_d[0] = (1 - q_d) + q_d \cdot v_d[0], \qquad \text{PMF}_d[j] = q_d \cdot v_d[j] \quad (j = 1, \dots, k)$$
3. **Global exact delivery distribution:**
   $$G = \bigstar_{d \in \mathcal{D}} \text{PMF}_d, \qquad P_{\text{corr}}(\ge k) = G[k]$$

### 2.2 Correlation Optimism Gap
A naive independent planner treats each bearer as independent with marginal probability $p_b^{\text{marg}} = q_{d(b)} \cdot p_b$, yielding $P_{\text{indep}}(\ge k)$. We explicitly compute and report:
$$\Delta_{\text{opt}} = P_{\text{indep}}(\ge k) - P_{\text{corr}}(\ge k)$$
Whenever $\Delta_{\text{opt}} > 0$, an independent planner overstates delivery reliability (false safety).

### 2.3 Constrained Multi-Objective Optimization
Maximize $P_{\text{corr}}(\mathbf{c})$ subject to hard constraints:
- $\sum_b c_b \le N_{\max} \le 255$, $0 \le c_b \le c_b^{\max}$
- $\sum_b c_b E_b \le E_{\text{rem}} - E_{\text{reserve}}$ (survival battery floor; if $\le 0$, returns `BATTERY_RESERVE_PROTECTED`)
- $\sum_b c_b C_b \le C_{\max}$ (cost cap in EUR)
- $L_b \le T$ for all active $b$, and `encryptionAllowed === true` if `privatePayload === true`

Tie-breakers at equal $P_{\text{corr}}$ (within $10^{-9}$): minimum energy $E$, then minimum cost $C$, then minimum latency $L$ — **zero arbitrary scalarization weights**.

### 2.4 Escaping Non-Submodular Local Optima (Multi-Start Domain-Seeded Search)
Because $P_{\text{corr}}(\ge k)$ is non-submodular, greedy marginal gain + 1-swap can become trapped in a single high-marginal domain (moving 1 shard out of a saturated domain yields $\Delta P = 0$ until $k$ shards exist in orthogonal domains). `planAdaptiveMultiNetwork` runs $O(|\mathcal{D}|)$ deterministic restarts:
1. Standard constructive + 1-swap from empty allocation.
2. Round-robin domain-balanced seed of $k$ shards + constructive + 1-swap.
3. Leave-one-domain-out constructive starts ($|\mathcal{D}|$ starts) + unconstrained 1-swap refinement.

---

## 3. Assumptions & Boundary Conditions

1. **Cross-domain independence:** Distinct physical domains in $\mathcal{D}$ are assumed conditionally independent; if a catastrophic event (e.g., total regional EMP or device destruction) couples all domains simultaneously, $q_d$ must be conditioned on device survival.
2. **Explicit parameters:** Missing `domainAvailability[d]` or missing reliability data throws/rejects (`NO_RELIABILITY_DATA`) rather than inventing defaults.
3. **Uncertainty quantification:** When field observations (`successes`, `failures`) exist, $p_b$ is the **lower credible quantile** of $\text{Beta}(\alpha_0 + s, \beta_0 + f)$ (`posteriorReliability`), never the posterior mean.
4. **Epistemic labeling:** Output `basis` is `'MEASURED'` **if and only if** every allocated bearer has `VERIFIED_LIVE` or `OBSERVED_RECENT` evidence, $> 0$ real observations, AND `domainAvailabilityBasis === 'MEASURED'`. Otherwise `basis: 'SIMULATION'`.

---

## 4. Reproducible Comparative Experiment (`basis: 'SIMULATION'`)

**Command:** `node packages/senda/scripts/benchmark-adaptive-router.mjs`
**Seed:** `20261203` (Mulberry32 PRNG) · **Monte Carlo Trials:** 20,000 per scenario · **Target:** $k = 3$

| Scenario | Correlated Planner (ADAPT-01) Exact $P$ | ADAPT-01 MC $P$ (Error) | ADAPT-01 Allocation & Energy | Naive Independent Claimed $P$ | Naive Actual Correlated $P$ (MC) | Naive Overestimation Gap $\Delta_{\text{opt}}$ | **Actual Delivery Gain** |
|---|---:|---:|---|---:|---:|---:|---:|
| **S1 · Terrestrial Blackout** ($q_{\text{cell}}=0.55$, LoRa 0.90, Sat 0.85, BLE 0.80) | **0.9470** | 0.9476 (0.0005) | `MESHTASTIC:4, IRIDIUM_SBD:3, BLE_MESH:1` (**21.5 J**, 3 domains) | 0.9886 | 0.9426 (0.9403) (`MESHTASTIC:4, IRIDIUM_SBD:4`, 25.2 J) | **+0.0460** | **+0.0044** (−14.7% energy) |
| **S2 · Indoor/Rubble Sky-View Loss** ($q_{\text{sat}}=0.30$, Cell 0.50, BLE 0.88, LoRa 0.82) | **0.9149** | 0.9154 (0.0005) | `BLE_MESH:4, MESHTASTIC:4` (9.2 J, 2 domains) | 0.9739 | 0.9149 (0.9154) (same allocation) | **+0.0589** | **0.0000** (eliminates false safety) |
| **S3 · Negative Control** (All $q_d = 1.0$, independent) | **0.9941** | 0.9945 (0.0004) | `CELL_DATA:6` (6.0 J, 1 domain) | 0.9941 | 0.9941 (0.9947) | **0.0000** | **0.0000** (boundary verified) |
| **S4 · Shared-Tower Trap** (4G/SMS highest marginal $p$, shared $q_{\text{cell}}=0.72$) | **0.8426** | 0.8406 (0.0021) | `CELL_DATA:2, MESHTASTIC:3, BLE_MESH:1` (7.3 J, 3 domains) | 0.9203 | 0.7200 (0.7208) (`CELL_DATA:4, SMS:2`, 1 domain) | **+0.2003** | **+0.1227 (+12.27 pp)** |

### Key Scientific Takeaways & Negative Results
1. **Substantial measurable gain under shared-domain traps (S4):** When two bearers in the same failure domain (`CELL_DATA` + `SMS`) individually look stronger than orthogonal alternatives, a naive independent planner places all shards on the shared tower, hitting a hard ceiling at $q_{\text{cell}} = 0.72$ while falsely promising $0.9203$. ADAPT-01 escapes the non-submodular trap via multi-start search, achieving **0.8426 (+12.27 pp real delivery gain)**.
2. **Elimination of false safety (S1, S2, S4):** Even when allocations coincide (S2, negative result on delivery gain), the naive baseline overstates reliability by **+5.89 pp**; ADAPT-01 reports exact correlated probability (within $\le 0.0021$ of 20,000-trial Monte Carlo).
3. **Negative control confirmed (S3):** When domains do not suffer correlated outages ($q_d = 1.0$), ADAPT-01 reduces identically to exact independent optimization ($\Delta = 0.0000$).
4. **Independent solvers:** `adaptive-router-independent.test.mjs` compara la convolución con una enumeración exhaustiva de estados de dominio y fragmentos, y el planificador con el mejor reparto por fuerza bruta en instancias pequeñas. Las probabilidades `q_d` y `p_b` siguen siendo **escenarios declarados**, no medidas de campo.
4. **Energy efficiency (S1):** In S1, diversifying into `BLE_MESH` instead of a 4th `IRIDIUM_SBD` shard achieves higher correlated reliability (`0.9470` vs `0.9426`) with **14.7% less energy** (`21.5 J` vs `25.2 J`).

---

## 5. Computational Complexity & Hardware Requirements

- **Exact evaluation (`correlatedDomainDeliveryProbability`):** $O(|\mathcal{D}| \cdot k^2 + |\mathcal{B}| \cdot k^2)$ time, $O(k)$ memory. For $k \le 16$, $|\mathcal{B}| \le 10$, $|\mathcal{D}| \le 7$, a single evaluation takes $< 0.02\text{ ms}$ in Node.js 22.
- **Multi-start optimizer (`planAdaptiveMultiNetwork`):** $O(|\mathcal{D}| \cdot N_{\max} \cdot |\mathcal{B}|^2 \cdot k^2)$ worst-case; measured $< 4\text{ ms}$ per full 4-bearer, 8-shard plan in JS.
- **Hardware Requirements:** Runs on any JavaScript runtime (browser, Android WebView, Node.js, or ported to C/Rust on an ESP32/nRF52 with $< 8\text{ KiB}$ RAM). Physical deployment requires real per-domain outage telemetry and calibrated bearer energy profiles ($E_b$ in Joules) — currently **BLOCKED** pending physical device measurements (`SENDA_PHYSICAL_VALIDATION_PLAN.md`).
