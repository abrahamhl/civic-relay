// Auditoría 2026-11-30: SEC-02 (interruptor público), SEC-03 (rol exacto), SEC-04 (zona declarada).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateIdentity } from '../src/envelope.mjs';
import { createOrganization, issueCredential, isCoordinatorRole, COORDINATOR_ROLES } from '../src/roles.mjs';
import { signCommand, evaluateCommand, keyThumb, remoteCommandsEnabled, REMOTE_COMMANDS_PUBLIC_ENABLED } from '../src/remote-command.mjs';

const now = Date.UTC(2026, 10, 30, 12);

async function commandWithRole(role) {
  const org = await createOrganization({ id: 'bomberos-test', name: 'Bomberos', kind: 'FIRE' });
  const coord = await generateIdentity();
  const cred = await issueCredential(org, { subject: await keyThumb(coord.publicIdentity.signPub), role, unit: 'U1', validFrom: now - 1e6, validUntil: now + 1e8 });
  const cmd = await signCommand({ issuerKeys: coord.sign, credential: cred, kind: 'ALERT', target: { buildingId: 'B14' }, actions: ['SIREN'], message: 'prueba', now });
  return { cmd, anchors: [org.anchor] };
}
const ctx = (anchors, extra = {}) => ({ anchors, consent: { remoteCommands: true }, inDeclaredZone: true, battery: 80, radios: {}, me: { buildingId: 'B14', floor: 1 }, seen: new Set(), now, ...extra });

test('SEC-03: solo los roles de la lista cerrada coordinan; la regex antigua aceptaba falsos', async () => {
  for (const r of ['NO_COORDINATOR', 'coordinador-en-practicas', 'EX_JEFE', 'INCIDENT_OBSERVER', 'COORDINADOR ', '']) {
    assert.equal(isCoordinatorRole(r), false, r);
    const { cmd, anchors } = await commandWithRole(r || 'X');
    assert.equal((await evaluateCommand(cmd, ctx(anchors))).reason, 'NOT_A_COORDINATOR', r);
  }
  for (const r of COORDINATOR_ROLES) assert.equal(isCoordinatorRole(r), true, r);
  const { cmd, anchors } = await commandWithRole('JEFE_INCIDENTE');
  assert.equal((await evaluateCommand(cmd, ctx(anchors))).accepted, true);
});

test('SEC-04: una orden dirigida a mi edificio sin zona declarada se rechaza', async () => {
  const { cmd, anchors } = await commandWithRole('COORDINADOR');
  const ev = await evaluateCommand(cmd, ctx(anchors, { inDeclaredZone: false }));
  assert.deepEqual([ev.accepted, ev.reason], [false, 'NO_DECLARED_ZONE']);
  const web = readFileSync(new URL('../../../investor-next/public/senda/coord.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(web, /inDeclaredZone:\s*[^,]*\|\|/, 'la web no puede sustituir la zona declarada por otra condición');
});

test('SEC-02: las órdenes remotas están apagadas en público y solo se encienden con ?lab=1', () => {
  assert.equal(REMOTE_COMMANDS_PUBLIC_ENABLED, false);
  assert.equal(remoteCommandsEnabled({ search: '' }), false);
  assert.equal(remoteCommandsEnabled({ search: '?lab=0' }), false);
  assert.equal(remoteCommandsEnabled({ search: '?lab=1' }), true);
  const web = readFileSync(new URL('../../../investor-next/public/senda/coord.mjs', import.meta.url), 'utf8');
  for (const fn of ['async function handleBroadcast', 'async function sendAlert', "anchor-add", 'const importAnchorCode']) {
    const i = web.indexOf(fn);
    assert.ok(i >= 0, fn);
    assert.match(web.slice(i, i + 400), /remoteCommandsEnabled\(\)/, `${fn} comprueba el interruptor`);
  }
});
