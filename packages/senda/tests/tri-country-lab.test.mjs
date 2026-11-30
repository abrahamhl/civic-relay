import test from 'node:test';
import assert from 'node:assert/strict';
import { runTriCountryLab } from '../scripts/tri-country-lab.mjs';

test('laboratorio tri-país: pasarela, recogida tardía, acuse perdido, failover, push-on-ingest, mula y sin camino', async () => {
  const e = await runTriCountryLab({ writeEvidence: false });

  assert.equal(e.schema, 'senda-tri-country-lab/1');
  assert.equal(e.status, 'SIMULATED_VALIDATED');
  assert.equal(e.geographyBasis, 'SIMULATED_GEOGRAPHY_ON_LOCALHOST');
  assert.equal(e.physicalValidation, 'PENDING_REAL_DEVICES');
  assert.deepEqual(e.topology.endpoints, { jorge: 'SE', abraham: 'NL' });
  assert.deepEqual(e.topology.relays, ['SE', 'NL', 'ES']);

  const g = e.results.gatewayEcho;
  assert.equal(g.delivered, true);
  assert.equal(g.receiptVerified, true);
  assert.equal(g.callSignalingVerified, true);
  assert.equal(g.liveCall, 'NOT_VALIDATED_STORE_AND_FORWARD');
  assert.equal(g.relaysSawPlaintext, false);
  assert.equal(g.endpointNetwork, 'NONE');
  assert.equal(g.gateways, 2);
  assert.equal(g.relays, 3);
  assert.equal(g.waitAtRelay, false);
  assert.equal(g.imageBytes, 8 * 1024);
  assert.match(g.openedText, /Jorge \(SE\)/);

  const d = e.results.delayedPickup;
  assert.equal(d.delivered, true);
  assert.equal(d.waitAtRelay, true);
  assert.equal(d.receiptVerified, true);
  assert.equal(d.relaysSawPlaintext, false);
  assert.match(d.openedText, /espera cifrado/);

  const rl = e.results.receiptLost;
  assert.equal(rl.deliveredToRecipient, true);
  assert.equal(rl.receiptVerified, false);
  assert.equal(rl.senderStillCarrying, true);
  assert.equal(rl.recipientPendingReceipt, true);
  assert.equal(rl.claim, 'DELIVERED_UNCONFIRMED');
  assert.equal(rl.relaysSawPlaintext, false);
  assert.match(rl.openedText, /acuse se pierde/);

  const f = e.results.relayFailover;
  assert.equal(f.delivered, true);
  assert.equal(f.receiptVerified, true);
  assert.equal(f.deadRelayBypassed, true);
  assert.equal(f.okCount, 1);
  assert.equal(f.relaysReachable, 1);
  assert.equal(f.endpointNetwork, 'NONE');

  const pl = e.results.pushLatency;
  assert.equal(pl.delivered, true);
  assert.equal(pl.receiptVerified, true);
  assert.equal(pl.manualFederate, false);
  assert.equal(pl.pushOnIngest, true);
  assert.equal(pl.latencyBasis, 'LOCALHOST_MEASURED');
  assert.equal(pl.relaysSawPlaintext, false);
  assert.ok(pl.federationLatencyMs >= 0 && pl.federationLatencyMs < 1000, `federación lenta: ${pl.federationLatencyMs} ms`);
  assert.ok(pl.deliveryLatencyMs >= pl.federationLatencyMs && pl.deliveryLatencyMs < 2000, `entrega lenta: ${pl.deliveryLatencyMs} ms`);
  assert.ok(pl.receiptLatencyMs >= 0 && pl.receiptLatencyMs < 1000, `acuse lento: ${pl.receiptLatencyMs} ms`);

  const m = e.results.mule;
  assert.equal(m.delivered, true);
  assert.equal(m.receiptVerified, true);
  assert.equal(m.endpointNetwork, 'NONE');
  assert.equal(m.gateways, 0);
  assert.equal(m.relays, 0);
  assert.equal(m.bearer, 'HUMAN_MULE');

  const n = e.results.noPath;
  assert.equal(n.delivered, false);
  assert.equal(n.queuedBeforeExpiry, true);
  assert.equal(n.expired, true);
  assert.equal(n.reason, 'NO_GATEWAY_NO_MULE');

  assert.ok(e.hops.length >= 15, `se esperaban saltos, hay ${e.hops.length}`);
  for (const h of e.hops) {
    assert.ok(Number.isSafeInteger(h.seq) && h.seq > 0);
    assert.equal(typeof h.at, 'string');
    assert.equal(typeof h.phase, 'string');
    assert.equal(typeof h.from, 'string');
    assert.equal(typeof h.to, 'string');
    assert.equal(typeof h.bearer, 'string');
    assert.equal(typeof h.ring, 'string');
  }
  assert.ok(e.hops.some((h) => h.phase === 'RECEIPT_LOST'), 'debe registrar que el acuse no volvió');
  assert.ok(e.hops.some((h) => h.phase === 'GATEWAY_FAILOVER'), 'debe registrar el fallo del relé y el desvío');
  assert.ok(e.hops.some((h) => h.phase === 'PUSH_FEDERATION'), 'debe medir el push sin federateOnce');
  assert.ok(e.hops.some((h) => h.phase === 'PUSH_RECEIPT'), 'debe medir el acuse por push');
  assert.ok(e.limitations.some((l) => /pasarela|mula/i.test(l)), 'debe declarar el límite físico sin pasarela/mula');
  assert.ok(e.limitations.some((l) => /localhost/i.test(l)), 'debe declarar que la geografía es simulada');
});
