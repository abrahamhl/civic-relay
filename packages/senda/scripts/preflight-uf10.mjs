#!/usr/bin/env node
/**
 * Preflight UF-10: infraestructura externa real.
 *
 * Este script NO usa la red. Comprueba si el entorno tiene binarios (Mosquitto/EMQX, Nginx,
 * Caddy, Docker) y credenciales declaradas por variables de entorno. Si no las hay, emite
 * `BLOCKED: <motivo>` y no presenta ningún adaptador como funcional.
 *
 * Base: `EXTERNAL_PREFLIGHT_NO_NETWORK`. Escribe
 * evidence/universal-runtime/uf10-external-infra-preflight-2026-12-05.json.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const outDir = join(root, 'evidence/universal-runtime');
mkdirSync(outDir, { recursive: true });

function hasBinary(name) {
  const result = spawnSync('which', [name], { encoding: 'utf8' });
  return result.status === 0 && result.stdout.trim().length > 0 ? result.stdout.trim() : null;
}

const binaries = {
  mosquitto: hasBinary('mosquitto'),
  mosquitto_pub: hasBinary('mosquitto_pub'),
  emqx: hasBinary('emqx'),
  nginx: hasBinary('nginx'),
  caddy: hasBinary('caddy'),
  docker: hasBinary('docker'),
};

const env = process.env;
const credentials = {
  mqttUrl: env.SENDA_MQTT_URL ?? null,
  mqttUsername: env.SENDA_MQTT_USERNAME ?? null,
  mqttToken: env.SENDA_MQTT_TOKEN ? 'PRESENT' : null,
  gatewayUrl: env.SENDA_GATEWAY_URL ?? null,
  gatewayToken: env.SENDA_GATEWAY_TOKEN ? 'PRESENT' : null,
};

const brokerAvailable = Boolean(binaries.mosquitto || binaries.emqx || binaries.docker);
const mqttCredsAvailable = Boolean(credentials.mqttUrl && (credentials.mqttUsername || credentials.mqttToken));
const proxyAvailable = Boolean(binaries.nginx || binaries.caddy);
const gatewayCredsAvailable = Boolean(credentials.gatewayUrl && credentials.gatewayToken);

const items = [
  {
    id: 'MQTT_TLS_AUTH',
    status: brokerAvailable && mqttCredsAvailable ? 'PREFLIGHT_OK_NOT_EXECUTED' : 'BLOCKED',
    reason: brokerAvailable && mqttCredsAvailable
      ? 'Broker y credenciales presentes; ejecución real requiere un paso autorizado posterior.'
      : 'BLOCKED: sin broker Mosquitto/EMQX/Docker y/o sin SENDA_MQTT_URL + credenciales.',
    evidence: { brokerAvailable, mqttCredsAvailable, binaries: { mosquitto: binaries.mosquitto, emqx: binaries.emqx, docker: binaries.docker } },
  },
  {
    id: 'REVERSE_PROXY_IDENTITY',
    status: proxyAvailable ? 'PREFLIGHT_OK_NOT_EXECUTED' : 'BLOCKED',
    reason: proxyAvailable
      ? 'Binario de proxy presente; falta configuración reproducible autorizada para ejecutarlo.'
      : 'BLOCKED: sin binario Nginx/Caddy ni configuración reproducible en el entorno.',
    evidence: { proxyAvailable, binaries: { nginx: binaries.nginx, caddy: binaries.caddy } },
  },
  {
    id: 'HTTP_GATEWAY_AUTH',
    status: gatewayCredsAvailable ? 'PREFLIGHT_OK_NOT_EXECUTED' : 'BLOCKED',
    reason: gatewayCredsAvailable
      ? 'URL y token declarados; no se contacta el gateway en este preflight.'
      : 'BLOCKED: sin SENDA_GATEWAY_URL + SENDA_GATEWAY_TOKEN aportados por el operador.',
    evidence: { gatewayUrlDeclared: Boolean(credentials.gatewayUrl), gatewayToken: credentials.gatewayToken },
  },
  {
    id: 'LORAWAN_BLE_SATELLITE',
    status: 'BLOCKED',
    reason: 'BLOCKED: hardware/credenciales de radio (LoRaWAN/BLE/satélite) no disponibles; no se simula la integración.',
    evidence: { hardwareProbed: false },
  },
];

const blocked = items.filter((i) => i.status === 'BLOCKED');
const evidence = {
  schema: 'senda.uf10-external-infra-preflight/v1',
  generatedAt: new Date().toISOString(),
  basis: 'EXTERNAL_PREFLIGHT_NO_NETWORK',
  networkUsed: false,
  environment: { node: process.version, platform: process.platform },
  binaries,
  credentials: {
    mqttUrlDeclared: Boolean(credentials.mqttUrl),
    mqttUsernameDeclared: Boolean(credentials.mqttUsername),
    mqttToken: credentials.mqttToken,
    gatewayUrlDeclared: Boolean(credentials.gatewayUrl),
    gatewayToken: credentials.gatewayToken,
  },
  items,
  blockedCount: blocked.length,
  status: blocked.length === items.length ? 'BLOCKED' : 'PARTIAL_PREFLIGHT_ONLY',
  note: 'PREFLIGHT_OK_NOT_EXECUTED no significa IMPLEMENTADO ni probado. No se ejecutó red externa.',
};

const outPath = join(outDir, 'uf10-external-infra-preflight-2026-12-05.json');
writeFileSync(outPath, `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify({ outPath, status: evidence.status, blocked: blocked.map((b) => `${b.id}: ${b.reason}`) }, null, 2));
