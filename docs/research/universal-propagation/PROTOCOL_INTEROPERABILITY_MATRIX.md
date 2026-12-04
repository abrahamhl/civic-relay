# Protocol Interoperability Matrix

**Status:** PARTIAL. **Basis:** design + declared adapters; **no external interop certification**.
**Code:** `capability-model.mjs` (protocol families), `interop.mjs` (CAP), `bearers.mjs` (frame adapters).

## 1. Purpose

Decide which protocols can carry structured SENDA information, which can only carry a notification or a
reference, and which require an adapter. A protocol does not need to understand SENDA internally to be a
transport opportunity.

## 2. Transport character

| Protocol / family | Character | Structured object | Notes |
|---|---|---|---|
| HTTP/HTTPS | request/response, stream | Yes, as a body | Subject to intermediaries, auth, size limits. |
| WebSocket | bidirectional stream | Yes | Connection lifetime and proxy limits. |
| SSE | server→client stream | Yes, one direction | Not a bidirectional channel. |
| QUIC | datagram/stream, multiplexed | Yes | Migration and 0-RTT need care. |
| UDP | datagram | Yes, with fragmentation | Loss/reordering; no built-in reliability. |
| TCP | stream | Yes | Head-of-line blocking; framing needed. |
| MQTT | publish/subscribe | Yes, as payload | Broker retention/QoS vary. |
| AMQP | message broker | Yes | Broker semantics and routing keys. |
| XMPP | message/presence | Yes | Federation and encryption vary. |
| Matrix | room event DAG | Yes | Homeserver federation and retention. |
| SMTP | store-and-forward | Limited; attachments/reference | Delays, filtering, no delivery proof. |
| SMS | store-and-forward, text | Limited; reference or short payload | 160-char GSM-7; no reliable ack. |
| SIP/WebRTC | real-time media/data | Yes, data channels | Signalling/NAT dependencies. |
| BLE | short frames, broadcast possible | Limited; fragmentation | MTU small; background restrictions. |
| Wi-Fi / Wi-Fi Direct / Aware | IP or direct link | Yes | Discovery and permission limits. |
| LoRa / Meshtastic | long-range, low rate | Limited; fragmentation | Duty cycle; payload limits. |
| APRS | amateur radio text | Limited; public only | Encryption prohibited in amateur bands. |
| Iridium SBD | short satellite messages | Limited | Cost, latency, sky view. |
| Satellite D2C | SMS-like | Limited | Coverage and operator dependent. |
| DNS | query/response | Tunnelling only, not recommended | Abuse/policy risk; not a general transport. |
| Push notifications | server→device | Notification/reference only | No guaranteed payload delivery. |
| Nostr | relay-based events | Yes, signed events | Relay availability and retention vary. |
| Vehicle bus / CAN / MAVLink | local control/telemetry | Yes, with safety constraints | Safety-critical; never misuse. |

## 3. Adapter classes

- **Opaque carrier:** forward bytes without interpretation (encrypted bundles).
- **Envelope adapter:** map identifiers/timestamps/expiry and a payload reference.
- **Semantic adapter:** rewrite content (requires plaintext and a trust boundary).
- **Notification adapter:** deliver only a reference; the receiver fetches the object later.

## 4. Transformation caveats

- A one-way push is not a bidirectional link.
- An SMS acknowledgement is not end-to-end delivery proof.
- A broker `PUBACK` is not recipient delivery.
- A DNS query is not a general-purpose tunnel.
- Amateur radio bans encryption; private payloads must not be planned over it.

These caveats are enforced partially by `bearers.mjs` and `capability-model.mjs` (encryption/plaintext flags).

## 5. Not claimed

- No tested adapter for MQTT, AMQP, XMPP, Matrix, SMTP, SMS, SIP, WebRTC, Nostr or CAP ingestion in this cycle.
- No interoperability certification with any external system.
- No claim that all protocols can carry all classifications.

## 6. Next steps

1. Implement and test one opaque adapter (MQTT) and one semantic adapter (CAP).
2. Add adapter fixtures and conformance tests.
3. Record per-adapter overhead (bytes/latency) with `basis` labels.
4. Publish an interoperability matrix with evidence per cell, not assumptions.
