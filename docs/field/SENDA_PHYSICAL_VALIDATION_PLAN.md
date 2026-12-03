# SENDA — Physical Validation Experimental Programme (Real Devices & RF)

**Date:** 03 December 2026  
**Overall Execution Status:** **BLOCKED: PHYSICAL_HARDWARE_AND_INSTITUTIONAL_ACCESS_UNAVAILABLE_IN_CLOUD_VM**  
**Existing Protocols Extended:** [`docs/field/PROTOCOLO_ENSAYO_CAMPO_2ANDROID_2LORA.md`](PROTOCOLO_ENSAYO_CAMPO_2ANDROID_2LORA.md), [`docs/field/SE_NL_REAL_TEST_KIT.md`](SE_NL_REAL_TEST_KIT.md)  
**Hard Truth Rule (`CLAUDE.md` §1):** Zero physical measurements have been executed in this VM. No physical result may be fabricated, extrapolated from localhost/emulators, or labeled `MEASURED`. Every experiment below is pre-registered for execution by the founder / partner lab with raw CSV/JSONL exports hashed with SHA-256.

---

## 1. Equipment & Software Baseline Specification

| ID | Equipment / Asset | Qty | Required Specification | Availability in Current Env |
|---|---|---:|---|---|
| **EQ-1** | Android smartphones | 3 | Android 12–15, ≥ 4 GB RAM, BLE 5.x + Wi-Fi Direct, `apps/senda-android` (`eu.senda.field`) signed build with exact Git SHA recorded | **BLOCKED (hardware absent)** |
| **EQ-2** | Authorised LoRa EU868 nodes | 2 | CE/RED-compliant SX1262 (e.g. Heltec/RAK/T-Beam), ETSI EN 300 220 duty-cycle governor active (1% / 10% sub-band), traceable firmware SHA | **BLOCKED (hardware absent)** |
| **EQ-3** | Linux/VPS Relay Server | 1 | `packages/senda-relay` behind TLS (Caddy), `TRUST_PROXY=1`, `DATA_DIR` on persistent disk | **BLOCKED (no production host provisioned)** |
| **EQ-4** | Reference Instrumentation | 1 set | USB power meter (mWh / mW logging) or Android `BatteryManager` + `adb dumpsys batterystats`, SPL meter (dBA) for acoustic modem, GNSS/NTP UTC reference clock | **BLOCKED (hardware absent)** |
| **EQ-5** | Institutional Sandbox / Key Anchor | 1 | Non-operational exercise key issued by a municipal Civil Protection / Proteccion Civil unit | **BLOCKED (requires institutional agreement)** |

---

## 2. Pre-Registered 13-Experiment Programme

Every experiment must record: `trial_id`, `timestamp_utc`, `git_sha`, `device_model`, `os_version`, `independent_var`, `outcome (PASS/FAIL)`, `latency_ms`, `rssi_dbm` (if RF), `battery_delta_mah`, `raw_error`. All failures and negative results must be retained unedited.

| # | Experiment | Independent Variables (IV) | Control Group | Repetitions ($N$) | Primary Metrics | Statistical Analysis | Hard Failure Condition | Status |
|---|---|---|---|---:|---|---|---|---|
| **EXP-01** | **Two-device Android E2E communication** (airplane mode + BLE/acoustic) | Distance (1 m, 10 m, 30 m), payload size (140 B, 512 B) | Direct USB/local loopback baseline | $N \ge 30$ per cell | PDR (%), E2E latency (p50/p95), verified ACK rate | Wilson 95% CI on PDR; Mann-Whitney U on latency | Any unverified message shown as `DELIVERED` (2 blue ticks) | **BLOCKED (EQ-1)** |
| **EXP-02** | **Multi-device 3-node relay** (A → B → C, A and C out of range) | Relay store dwell time (10 s, 5 min, 30 min) | 2-node direct baseline | $N \ge 30$ | Multi-hop PDR, custody-to-ACK latency, zero plaintext exposure on B | Wilson 95% CI; exact binomial test against target | Relay B decrypts payload or downgrades `CUSTODY` on `PATH_LOST` | **BLOCKED (EQ-1)** |
| **EXP-03** | **BLE discovery & GATT/mailbox transmission** | Distance (5 m, 20 m, 50 m), LOS vs 1 concrete wall | Static 1 m LOS reference | $N \ge 30$ per cell | Discovery time (s), throughput (B/s), RSSI (dBm), drop rate | Linear/log-distance OLS ($\hat{n}, \hat{\sigma}_{\text{sh}}$), 95% CI | Crash, unprompted background radio activation, or silent drop | **BLOCKED (EQ-1)** |
| **EXP-04** | **Wi-Fi Direct availability & throughput** | Peer OS pairs (Android 12/14/15), payload (12 KB photo, 256 KB) | Same-LAN Wi-Fi baseline | $N \ge 20$ | Group formation time (s), effective goodput (KB/s), failure rate | Median + IQR, failure mode taxonomy | Unhandled permission error or false `AVAILABLE` state | **BLOCKED (EQ-1)** |
| **EXP-05** | **Network disconnection & reconnection** | Outage duration (2 min, 15 min, 2 h) across Wi-Fi/LTE toggle | Continuous connectivity | $N \ge 20$ | Re-sync time after reconnect (s), duplicate rate, zero lost queued items | p50/p95 reconnect latency | Any queued envelope lost or sent after TTL expiry | **BLOCKED (EQ-1, EQ-3)** |
| **EXP-06** | **Durable storage after process kill (`SIGKILL` / `am force-stop`)** | Kill point (during enqueue, mid-sync, post-ACK, post-revoke) | Clean app close | $N \ge 30$ | Queue survival rate (%), tombstone retention (%), corruption detection | Exact pass rate (must be 100%) | Silent data loss, resurrected revoked message, or unflagged corruption | **BLOCKED (EQ-1)** |
| **EXP-07** | **Battery consumption under duty-cycled rendezvous** | Duty cycle (1%, 5%, 10%, always-on BLE scan) | Airplane-mode idle phone (control) | $N \ge 3$ runs × 4 h each | Drain rate (%/h and mW), delta vs idle control | Mean ± SD across runs; compare vs `rendezvous.mjs` model | `survival-relay.mjs` breaches declared reserve floor | **BLOCKED (EQ-1, EQ-4)** |
| **EXP-08** | **Clock drift & monotonic time (`T_mono`) under rollback** | Manual clock shift (−1 h, −24 h, +10 min) + 24 h offline drift | NTP-synced reference phone | $N \ge 15$ | Drift (ppm), expired alert re-injection count, witness-clock interval accuracy | Max absolute error vs UTC reference | Any expired alert re-activated after rollback (AUD-05 violation) | **BLOCKED (EQ-1, EQ-4)** |
| **EXP-09** | **Message duplication & multi-path deduplication** | Same envelope injected via BLE + QR + Relay simultaneously | Single-path delivery | $N \ge 30$ | Logical message count (must be 1), retained path metadata | Exact invariant check | Duplicate UI messages or double-counted HLL census entries | **BLOCKED (EQ-1)** |
| **EXP-10** | **Adversarial fragment injection over live radio** | 1-bit flip, forged shard index, 1,000 orphan shard flood over BLE/LoRa | Clean channel without attacker | $N \ge 30$ attacks | Legitimate recovery rate (%), RAM ceiling (MB), rejected shard count | Exact security invariant (0 forged deliveries) | Any forged/tampered payload accepted or app OOM crash | **BLOCKED (EQ-1, EQ-2)** |
| **EXP-11** | **Multi-hop epidemic alert + retraction race (OAL1 fusionado; SendaBundle v1 solo en PR #150)** | Seed count $k \in \{1, 3\}$ across 10–20 volunteer phones | Single-seed baseline | $N \ge 5$ drills | $t_{50}$ and $t_{90}$ reach time (min), retraction dominance | Compare measured $t_{50}(k)$ vs SI logistic prediction | Retracted alert reactivated after tombstone reception | **BLOCKED (EQ-1, EQ-5)** |
| **EXP-12** | **Cross-network gateway delivery** (BLE → Android GW → Relay → LoRa/SMS) | Bearer combinations (BLE+Relay, LoRa+SMS, SN2 email+SMS) | Single-bearer baseline | $N \ge 30$ | E2E PDR, measured `ADAPT-01` vs naive delivery, evidence class accuracy | Paired McNemar test on delivery; calibration Brier score | Unverified gateway hop promoted to `FIRMADO_POR_INTERMEDIARIO` | **BLOCKED (EQ-1, EQ-2, EQ-3)** |
| **EXP-13** | **Real-world RF signal propagation vs ITU-R P.526 DEM model** | Distance (300 m, 1 km, 2 km), LOS vs terrain/foliage NLOS (EU868) | Free-space Friis baseline | $N \ge 30$ packets/point | Measured path loss (dB) vs `radio-planner.mjs` predicted loss (dB) | MAE, RMSE, bias (dB), 95% prediction interval coverage | Model error unreported or negative links omitted | **BLOCKED (EQ-2, EQ-4)** |

---

## 3. Data Integrity & Publication Gate

1. Raw logs must be exported directly from devices (`field_trials.csv`, signed receipt JSONL, `batterystats.txt`) and committed under `evidence/field/<YYYY-MM-DD>/` with a SHA-256 manifest bound to the exact tested Git SHA.
2. Only after EXP-01 through EXP-10 pass with real hardware data may `evidence/field/latest.json` transition from `PENDING_REAL_DEVICES` to `PHYSICALLY_MEASURED_LIMITED_TRIAL` — and even then, results remain scoped strictly to the tested hardware, distances, and environments.
