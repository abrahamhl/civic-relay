/** Flujo completo de app con EFS entre dos móviles SIMULADOS en memoria (criptografía real). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateIdentity } from '../src/envelope.mjs';
import { createEfsSession, acceptBundleMessage, sealToContact, BUNDLE_PREFIX } from '../src/efs-session.mjs';

const D = 86_400_000, T0 = Date.UTC(2026, 11, 2, 9);

test('primer contacto sin lote → v2 declarado NONE; tras recibir el lote → EFS; persistencia y purga', async () => {
  const [alice, bob] = await Promise.all([generateIdentity(), generateIdentity()]);
  const bobS = await createEfsSession({ identity: bob, now: T0 });
  const aliceS = await createEfsSession({ identity: alice, now: T0 });
  const bobCard = { ...bob.publicIdentity }; // emparejados por QR: identidad fijada
  const aliceCard = { ...alice.publicIdentity };

  // 1) Sin lote todavía: v2, y se DICE.
  const first = await sealToContact({ sender: alice, contact: bobCard, body: 'hola', priority: 3, ttlS: 3600, now: T0 });
  assert.equal(first.forwardSecrecy, 'NONE'); assert.equal(first.reason, 'NO_BUNDLE_YET');
  assert.equal((await bobS.open(first.envelope, { now: T0 })).forwardSecrecy, 'NONE');

  // 2) Bob reparte su lote cifrado a Alice (viaja como cualquier mensaje); Alice lo verifica y lo guarda.
  const bundleMsg = await sealToContact({ sender: bob, contact: aliceCard, body: await bobS.bundleMessage(), priority: 5, ttlS: 3600, now: T0, kind: 'COORDINATION' });
  const opened = await aliceS.open(bundleMsg.envelope, { now: T0, expectedSender: bobCard });
  assert.ok(opened.body.startsWith(BUNDLE_PREFIX));
  const v = await acceptBundleMessage(opened.body, bobCard);
  assert.equal(v.ok, true, v.reason);
  bobCard.epochBundle = v.bundle;
  assert.equal((await acceptBundleMessage(opened.body, aliceCard)).ok, false, 'un lote no se atribuye a otro contacto');

  // 3) A partir de aquí, EFS por defecto; el relé ve una etiqueta rotatoria, no la huella de Bob.
  const m = await sealToContact({ sender: alice, contact: bobCard, body: 'con secreto hacia delante', priority: 3, ttlS: 3600, now: T0 + 1000 });
  assert.equal(m.forwardSecrecy, 'EPOCH');
  assert.notEqual(m.envelope.header.to, bob.publicIdentity.fingerprint);
  assert.equal(bobS.isForMe(m.envelope), true);
  assert.equal(aliceS.isForMe(m.envelope), false);
  const got = await bobS.open(m.envelope, { now: T0 + 2000, expectedSender: aliceCard });
  assert.equal(got.body, 'con secreto hacia delante'); assert.equal(got.forwardSecrecy, 'EPOCH');

  // 4) Reinicio de la app de Bob: restaura del almacenamiento y sigue abriendo.
  const saved = JSON.parse(JSON.stringify(await bobS.serialize(T0 + 3000)));
  const bobS2 = await createEfsSession({ identity: bob, now: T0 + 4000, saved });
  assert.equal((await bobS2.open(m.envelope, { now: T0 + 5000 })).body, 'con secreto hacia delante');

  // 5) Semanas después: la clave se purgó y NO se guardó; el sobre capturado ya no se abre (ni restaurando).
  const later = T0 + 30 * D;
  const savedLater = await bobS2.serialize(later);
  assert.ok(savedLater.keys.every((k) => k.e > Math.floor((T0 + 1000) / D)), 'ninguna clave caducada se persiste');
  const bobS3 = await createEfsSession({ identity: bob, now: later, saved: JSON.parse(JSON.stringify(savedLater)) });
  await assert.rejects(() => bobS3.open(m.envelope, { now: T0 + 5000 }), /EPOCH_KEY_UNAVAILABLE/);
  assert.equal(await bobS3.tick(later + D), true, 'al cambiar de día hay épocas nuevas que repartir');

  // 6) Lote caducado en el emisor → vuelve a v2 y lo DECLARA (nunca finge EFS).
  const stale = await sealToContact({ sender: alice, contact: bobCard, body: 'x', priority: 3, ttlS: 3600, now: later });
  assert.equal(stale.forwardSecrecy, 'NONE'); assert.equal(stale.reason, 'BUNDLE_EXPIRED_OR_TTL');
});

test('DTN: el almacén reconoce como propio un sobre EFS (etiqueta de época) al importar un archivo .senda; una mula no', async () => {
  const { createBundleStore, exportBundleFile, importBundleFile } = await import('../src/bundle.mjs');
  const [alice, bob] = await Promise.all([generateIdentity(), generateIdentity()]);
  const bobS = await createEfsSession({ identity: bob, now: T0 });
  const v = await acceptBundleMessage(await bobS.bundleMessage(), bob.publicIdentity);
  const card = { ...bob.publicIdentity, epochBundle: v.bundle };
  const { envelope } = await sealToContact({ sender: alice, contact: card, body: 'por archivo', priority: 2, ttlS: 3600, now: T0 });
  const sa = createBundleStore({ owner: alice.publicIdentity.fingerprint });
  sa.put(envelope, { now: T0, copies: 2 });
  const mule = createBundleStore({ owner: 'mula' });
  const rMule = await importBundleFile(mule, exportBundleFile(sa, { now: T0 }), { now: T0 });
  assert.equal(rMule.forMe.length, 0, 'la mula solo transporta');
  const sb = createBundleStore({ owner: bob.publicIdentity.fingerprint, ownAliases: () => bobS.ring.tags() });
  // Encuentro directo mula↔Bob: el resumen de Bob anuncia sus alias y la mula entrega aunque le quede 1 copia.
  const r = await importBundleFile(sb, exportBundleFile(mule, { now: T0, peerSummary: sb.summary() }), { now: T0 });
  assert.equal(r.forMe.length, 1);
  assert.equal((await bobS.open(r.forMe[0], { now: T0 })).body, 'por archivo');
  assert.deepEqual(sb.summary().aliases, bobS.ring.tags());
});
