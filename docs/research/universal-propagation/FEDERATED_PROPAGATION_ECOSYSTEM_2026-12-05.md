# Federated propagation ecosystem — research frontier after UF-03

**Date:** 2026-12-05 · **Status:** research notes, not validated results.

## 1. What is established technology

- **Store-and-forward / DTN** (Bundle Protocol, Epidemic Routing, Spray-and-Wait, PRoPHET) is a mature
  family. SENDA reuses the store-and-forward idea; it does not claim to have invented it.
- **Publish/subscribe brokers** (MQTT, AMQP), **CAP 1.2** alerting, HTTP webhooks and SMTP/SMS
  gateways are established interoperability surfaces.
- **Anti-entropy gossip**, CRDTs and Merkle DAGs are established mechanisms for eventual
  reconciliation.
- **Multi-objective shortest path** and **temporal graphs** are established algorithmic tools.
- **Reed–Solomon / fountain codes** and Bayesian reliability posteriors are established.

## 2. Original combinations implemented here

- A **single semantic information object** whose identity survives protocol changes, with declared
  loss and transform history, used across HTTP → MQTT → LoRa → CAP.
- **Epistemic route classes** where a link cannot be advertised above the evidence that supports it,
  integrated with a runtime that only executes PROBED/CONNECTED links.
- **Capability-first routing** over participants that do not run SENDA, combined with a runtime and
  durable queue.
- **Federated capability advertisements** that expire and reconcile, feeding a local plan rather
  than a central registry.
- **Durable local propagation queue** whose operations are hash-chained and whose snapshots state
  explicitly that distributed replication is absent.

## 3. Novel hypotheses (not yet validated)

- **H1 — Cross-protocol semantic continuity:** a bounded loss budget per transformation could make
  end-to-end semantic guarantees auditable across heterogeneous gateways. Needs a formal equivalence
  model and adversarial tests.
- **H2 — Evidence-weighted federation:** combining independently observed link evidence with
  advertisements could yield calibrated reachability without a global authority. Requires a threat
  model against Sybil and replay attacks.
- **H3 — Temporal opportunity routing:** satellite passes, vehicle schedules and daily infrastructure
  availability could be treated as a temporal graph with declared uncertainty. Needs real schedules
  and field observations.
- **H4 — Distributed receipts without consensus:** hash-chained receipts plus optional signatures
  could support dispute resolution across domains without a blockchain. Requires PKI and legal
  acceptance.
- **H5 — Gateway federation:** gateways could exchange only capability digests and route summaries,
  minimizing metadata leakage. Requires privacy analysis.

## 4. Competing approaches and gaps

| Approach | Strength | Gap for SENDA's problem |
|---|---|---|
| Bundle Protocol / DTN | mature store-and-forward | assumes a bundle layer on every node; not every gateway runs it |
| MQTT bridges / brokers | simple fan-out | broker-centric, not multi-protocol semantic continuity |
| CAP aggregators | standard public alerting | alert-only, no general propagation or receipts |
| Information-Centric Networking | name-based retrieval | requires a different network stack |
| Gossip/CRDT replication | eventual consistency | no reachability evidence or delivery policy |
| SD-WAN / BGP | policy routing at infrastructure level | not citizen-facing emergency interoperability |

## 5. Scientific and engineering gaps

- No validated model of semantic loss across protocol families.
- No calibration data for domain availability in real disasters.
- No adversarial evaluation of federated discovery (Sybil, eclipse, replay).
- No formal proof that multi-objective ranking improves field delivery.
- No PKI/authorisation model for signed capability advertisements and receipts.
- No privacy analysis of metadata exposed by capability digests.

## 6. Next experiments (ordered)

1. SQLite WAL recovery benchmark on Node ≥ 22.5 with a real process kill.
2. Mosquitto/EMQX with TLS/auth; measure publish latency and reconnection.
3. CAP alert accepted by an authorised aggregator (requires a human decision and credentials).
4. Physical BLE/LoRa probe with `MEASURED` evidence (requires hardware).
5. Adversarial discovery lab: Sybil advertisements, expired replay, eclipse attempts.
6. Formalise transformation loss and test semantic continuity invariants.

## 7. Honesty statement

Nothing in this document is a measured field result. The implemented code measures loopback and
software execution only. Any claim about radio, operators, external brokers, authorities or physical
devices requires a new evidence file and, where applicable, a `BLOCKED:` note.
