# Technical limitations

**Status:** explicit gaps for UF-02. Do not present them as solved.

## 1. Physical and external validation

- No radio, satellite, cellular, NAT, firewall or WAN measurement.
- No physical phone-to-phone, vehicle, LoRa, BLE or satellite test in this phase.
- No interoperability certification with MQTT, AMQP, XMPP, Matrix, CAP, SMS, SMTP or DTN peers.
- The HTTP adapter is tested only against a loopback server.

## 2. Runtime

- The queue is in memory; it is not durable across restart.
- `dtn-durable-store.mjs` exists but is not wired behind the runtime queue yet.
- Receipts are hash-integrity records, not signatures or institutional attestations.
- No cross-process or cross-region receipt exchange.
- No distributed registry or consensus.
- Recovery is bounded (`maxRecoveries`) and local.
- Adapter `delivered` is trusted; a buggy/malicious adapter could misreport. Tests are
  security-relevant.

## 3. Discovery

- No active network scanner, BLE/Wi-Fi/LoRa discovery daemon or MQTT broker discovery.
- `probeLink()` uses the adapter's `probe` method; the only implementation is in-process.
- No temporal contact graph, satellite pass schedule or availability prediction.

## 4. Information object

- Semantic identity is modelled; no schema registry or cross-version negotiation yet.
- Transform loss is declared, but there is no automated semantic equivalence proof.
- Event Fabric and SendaBundle integration is conceptual; no adapter is implemented in this phase.
- Attachments are metadata; no blob storage or content-addressed chunking.

## 5. Security

- No encryption is added by the runtime; private payloads are rejected by the HTTP adapter unless
  the representation is marked encrypted.
- No key management, credential verification or capability delegation in the runtime.
- No traffic-analysis resistance.
- Trust tier is a coarse gate; the authoritative credential system remains `roles.mjs`.

## 6. Performance

- The planner is exact only within `maxHops`, `maxTransformsPerNode` and `maxStates`.
- No congestion model, queueing delay, bandwidth contention or energy budget calibration.
- Benchmarks are synthetic and use a deterministic memory adapter for execution.

## 7. Device and infrastructure access

- No Android/iOS/Linux/enterprise capability adapters.
- No remote device management, device-owner deployment or background-service orchestration.
- No CMSA, MAVLink, CAN, OBD-II, V2X or industrial gateway adapter in this phase.

## 8. What would change the status

- A two-process loopback E2E with durable store and restart.
- A real MQTT broker adapter with measured bytes/latency.
- A physical BLE or LoRa probe with `MEASURED` evidence.
- Signed capability descriptors and receipts.
- A temporal contact graph validated against observations.
