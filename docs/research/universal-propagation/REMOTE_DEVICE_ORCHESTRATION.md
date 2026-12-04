# Remote Device Orchestration

**Status:** PARTIAL / EXTERNAL (platform-dependent). **Basis:** existing guards + design; no live remote fleet.
**Code:** `device-assist-guard.mjs`, `remote-command.mjs`, `roles.mjs`, `stranger-gateway.mjs`.

## 1. Scope

Remote reachability and capability invocation are related but not identical:

- **Reachability:** can the device exchange bytes with an authorised peer, without requiring inbound
  connections?
- **Capability access:** can an authorised operator discover and invoke a device capability (sensor, camera,
  network interface, storage, relay)?
- **Orchestration:** can the system negotiate, monitor, revoke and recover those capabilities?

This document separates them because claiming "remote control" without a permission model is misleading.

## 2. Reachability without inbound connections

The architecture should prefer outbound connections and authorised intermediaries:

- persistent outbound WebSocket/QUIC/SSE connection;
- reverse-tunnel to an authorised relay;
- rotating mailbox rendezvous (`stranger-gateway.mjs` model);
- store-and-forward DTN for disconnected endpoints;
- QUIC connection migration for changing addresses.

The capability descriptor can declare `connectivity.inbound`, `connectivity.outbound`, `connectivity.relayed`
and `addressing.inboundReachable`. These are declarations; the planner does not infer reachability from them.

## 3. Platform capability reality

| Platform | Strongest supported path | Hard limits |
|---|---|---|
| Web app | Browser APIs with user permission; background limits | No arbitrary background radio emission; tab may be suspended. |
| Android | Foreground services, BLE/Wi-Fi APIs, device-owner/MDM in managed deployments | Background BLE/Wi-Fi restrictions vary; OEM battery killers. |
| iOS | Supported APIs + enterprise/MDM profiles | Strong background/location/BLE restrictions; no general system access. |
| Linux | systemd services, raw sockets, radio hardware | Requires root/hardware; not a consumer phone. |
| Embedded (ESP32/RTOS) | Direct radio control | Resource constraints; no rich app model. |
| Vehicle/enterprise | Manufacturer or fleet API | Contractual/legal access; safety boundaries. |

`platforms.mjs` already declares access modes (`PASIVO`, `CONVENIO`, `NUNCA`) and is the authoritative
map for external integrations. This document does not override it.

## 4. Security gates

Existing project rules:

- `REMOTE_COMMANDS_PUBLIC_ENABLED` stays `false` until an institutional PKI exists.
- `device-assist-guard.mjs` enforces consent, four locks and fail-closed states.
- Capability access must be authorised per action, not per device.
- A signed command proves origin/integrity, not that the action is safe.

The new capability model adds:

- `services[]` with a capability name and classification;
- `trustTier` as a coarse gate;
- `authorization.requiredRole` in Event Fabric for event-driven actions;
- `requiresPlaintext` for transformations that cross a trusted processing boundary.

## 5. Orchestration lifecycle (proposed)

1. **Discover** capability descriptors (registry).
2. **Negotiate** constraints: classification, trust, payload, deadline, cost, energy.
3. **Authorise** the action against the institutional credential system.
4. **Invoke** through an adapter (API, broker, OS service).
5. **Monitor** result and evidence; never convert "accepted" into "delivered".
6. **Revoke** on expiry, anomaly or operator action.
7. **Recover** after failure with an explicit degraded state.

Only steps 1–3 have software support in this cycle; invocation adapters are platform-specific and not claimed.

## 6. Not claimed

- No remote camera/microphone/sensor access on unmodified consumer devices.
- No bypass of Android/iOS restrictions.
- No privilege escalation, device-owner takeover or root access.
- No live fleet orchestration or remote command channel.
- No claim that a management platform grants capabilities it does not expose.

## 7. Next steps

1. Write an adapter specification for one open platform (e.g., Linux/Android managed) before code.
2. Build a loopback capability-invocation test with a mock adapter and explicit denial paths.
3. Define revocation and audit events in the Event Fabric.
4. Only then consider a supervised pilot with consent and a named operator.
