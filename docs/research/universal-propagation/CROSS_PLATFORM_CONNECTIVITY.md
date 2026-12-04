# Cross-Platform Connectivity

**Status:** PARTIAL / EXTERNAL. **Basis:** existing platform declarations; no device validation in this cycle.
**Code:** `platforms.mjs`, `app-roles.mjs`, `bearers.mjs`, `cla.mjs`; apps in `apps/`.

## 1. Principle

The same core (standard JavaScript, no dependencies) runs in the browser, on a coordination computer,
on a relay server, on a drone/vehicle computer and, through replicated frame formats, on Android and
embedded devices. External integrations declare their access mode (`PASIVO`, `CONVENIO`, `NUNCA`) in
`platforms.mjs`.

## 2. Platform reality

| Platform | Honest current state |
|---|---|
| Mobile web | Runs the core after first visit; offline cache; browser background restrictions. |
| Android | Partial native work; BLE/Wi-Fi Direct not fully validated in the field. |
| iOS | Web app only; native app pending; background BLE/location restricted. |
| Linux/relay | Server/Docker relay exists; content-blind by design. |
| Drone/vehicle | Simulation and planning; MAVLink integration pending. |
| ESP32 | Partial scan; CSI/LoRa not mounted. |
| SDR | Roadmap; receive-only. |

This is consistent with the repository's public status and must not be upgraded without evidence.

## 3. Capability mapping

The capability descriptor maps platform reality into a uniform language:

- `platform.os`, `platform.runtime`, `platform.hardware`;
- interfaces with protocol, direction, payload, latency, energy, cost, encryption and evidence;
- `connectivity.inbound/outbound/relayed`;
- `addressing.schemes`.

A browser tab and a LoRa node can therefore appear in the same graph, with their real limits exposed.

## 4. Frame and protocol portability

Existing project work replicates frame formats across JavaScript, Java and C++ with common test vectors.
Any new format (capability descriptor, plan record) should follow the same rule: canonical encoding,
shared fixtures, cross-language tests.

This cycle does not add a new wire format; the descriptor is a JavaScript object with a deterministic
fingerprint. A binary encoding is a future step.

## 5. Not claimed

- No physical Android↔Android test in this cycle.
- No iOS native parity.
- No background radio emission from a web page.
- No hardware validation of BLE/Wi-Fi Direct/LoRa.
- No claim that a platform grants capabilities it restricts.

## 6. Next steps

1. Add cross-language fixtures for the capability descriptor and plan record.
2. Run a two-device loopback/field test and label results `MEASURED`.
3. Add a platform capability probe that produces real evidence.
4. Keep `platforms.mjs` as the authoritative access map; update it with evidence, not optimism.
