import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const html = readFileSync(fileURLToPath(new URL('../public/senda/index.html', import.meta.url)), 'utf8');
const app = readFileSync(fileURLToPath(new URL('../public/senda/app.mjs', import.meta.url)), 'utf8');
const coord = readFileSync(fileURLToPath(new URL('../public/senda/coord.mjs', import.meta.url)), 'utf8');

test('la pasarela voluntaria es explícita y se guarda en el dispositivo', () => {
  assert.match(html, /id="gateway-mode"/);
  assert.match(html, /Actúo como pasarela voluntaria/);
  assert.match(html, /id="gateway-state"/);
  assert.match(app, /gatewayMode: false/);
  assert.match(app, /kv\.set\('gatewayMode'/);
  assert.match(app, /kv\.get\('gatewayMode'\)/);
  assert.match(app, /#gateway-mode/);
  assert.match(app, /#gateway-state/);
});

test('el rol gateway solo se usa con consentimiento explícito o zona de relé activa', () => {
  assert.match(coord, /S\.gatewayMode \|\| act\.mode === 'RELAY_ACTIVE' \? 'gateway' : 'phone'/);
  assert.match(coord, /syncAllRelays\(\{ store: S\.store, urls, role, clientId: RELAY_CLIENT_ID \}\)/);
});

test('SSE de actividad despierta la sincronización sin esperar al minuto', () => {
  assert.match(coord, /subscribeRelayEvents/);
  assert.match(coord, /onActivity: wakeRelay/);
  assert.match(coord, /autoRelay\.now\(\)/);
  assert.match(coord, /clientId: RELAY_CLIENT_ID/);
});
