# Technical limitations

**Status:** explicit gaps after UF-03.1. Do not present them as solved.

## 1. Physical and external validation

- No radio, satellite, cellular, NAT, firewall or WAN measurement.
- No physical phone-to-phone, vehicle, LoRa, BLE or satellite test.
- MQTT is executed against a **local minimal broker** over TCP loopback. That broker implements
  CONNECT/SUBSCRIBE/PUBLISH/PUBACK, not production MQTT semantics (retained messages, sessions,
  TLS, clustering, auth).
- CAP is built and parsed, and sent over HTTP loopback in tests; no external CAP aggregator or
  authority was contacted.
- HTTP/webhook adapters are tested only against loopback servers.
- No interoperability certification with AMQP, XMPP, Matrix, SMS, SMTP, COAP or DTN peers.

## 2. Runtime and durability

- Persistence is **local**. The journal (fsync) or SQLite WAL survives process restart on one
  machine. There is **no distributed replication**; `distributedReplication: false` is explicit in
  snapshots.
- `node:sqlite` requires Node ≥ 22.5. On Node 20 the durable queue uses the file journal backend and
  reports `FILE_JOURNAL_DURABLE`; it does not pretend to be SQLite.
- Executions persist checkpoints and receipts, but an interrupted HTTP/MQTT request can still be
  re-executed after restart. Idempotency depends on the remote endpoint deduplicating by object id.
- Journal recovery now truncates a torn tail with fsync and refuses middle corruption. This protects
  the local log, not the remote endpoint's state.
- Receipts use a canonical contract (`senda.delivery-receipt/v2`) and require a valid receipt for
  DELIVERED. They are still not cryptographic signatures or institutional attestations.
- `IDENTITY_VERIFIED` requires an injected trust verifier; no PKI ships with the repo.
- No cross-process or cross-region receipt exchange, consensus or CRDT reconciliation.
- Adapter `delivered` is only trusted when it comes with a canonical receipt for the right object,
  `status:DELIVERED` and `transfer.verified:true`. A malicious endpoint can still fabricate a
  well-formed receipt; cryptographic receipts remain future work.
- DTN owns payload/fragments and the final cryptographic receipt; the propagation queue owns
  scheduling/checkpoints/transport receipts. See ADR-0007.

## 3. Discovery

- Federated discovery is announcement-based and must be fed by a real endpoint
  (`/.well-known/senda-capabilities.json`) or gossip envelopes. There is no global crawler.
- No active network scanner, BLE/Wi-Fi/LoRa discovery daemon or mDNS implementation.
- Advertisements are declarations (`DISCOVERED_CAPABILITY`), not connectivity probes.
- No Byzantine consensus, reputation score or spam resistance beyond expiry and deduplication.
- No temporal contact graph, satellite pass schedule or availability prediction.

## 4. Information object and protocols

- Semantic identity is modelled; no schema registry or cross-version negotiation yet.
- Transform loss is declared, but there is no automated semantic equivalence proof.
- CAP integration requires an explicit compressor to build the CBOR SendaBundle CAP payload. We do
  **not** ship a zstd codec; without one, `toSendaBundlePayload` fails closed.
- Event Fabric and SendaBundle adapters are now executable in one direction each (event→object,
  object→CAP/bundle descriptor); signed bundle creation still requires caller-supplied keys and
  compressor.
- Attachments are metadata; no blob storage or content-addressed chunking.

## 5. Security

- No encryption is added by the runtime; private payloads are rejected by HTTP/webhook/MQTT
  adapters unless the representation is marked encrypted.
- Webhook HMAC is optional and shared-secret based; it proves possession of the secret, not
  institutional identity.
- No key management, credential verification or capability delegation in the runtime.
- No traffic-analysis resistance.
- Trust tier is a coarse gate; the authoritative credential system remains `roles.mjs`.

## 6. Performance and intelligence

- The planner is exact only within `maxHops`, `maxTransformsPerNode` and `maxStates`.
- No congestion model, queueing delay or bandwidth contention.
- Multi-objective ranking is deterministic and lexicographic under a declared policy; it is not a
  proven optimal solution and introduces no ML.
- Adaptive Router integration uses declared reliability/domain availability; probabilities are
  `SIMULATION` unless telemetry marks them measured.
- Benchmarks are loopback/software measurements; see
  `evidence/universal-runtime/propagation-ecosystem-benchmark-2026-12-05.json`.

## 7. Device and infrastructure access

- No Android/iOS device-owner deployment, background service or native bridge.
- `PUBLIC_DEVICE_ASSIST_ENABLED` remains `false`: public builds expose only a local status queue,
  never remote actuation.
- No CMSA, MAVLink, CAN, OBD-II, V2X or industrial gateway adapter in this phase.

## 8. What would change the status

- A two-process E2E with SQLite WAL on Node ≥ 22.5 and measured recovery.
- A real MQTT broker (Mosquitto/EMQX) with TLS and auth, measured bytes/latency.
- A CAP alert accepted by an authorised external aggregator.
- A physical BLE/LoRa probe with `MEASURED` evidence.
- Signed capability descriptors, signed receipts and a PKI decision by the owner.
- A temporal contact graph validated against observations.
