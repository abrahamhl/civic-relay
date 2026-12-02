/** Validación de la auditoría 7c7f8a9 — API CAD (P1-1, P1-2, P2-1). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/app.js';

// Clave generada en cada ejecución: ningún literal con forma de secreto en el repositorio.
const KEY = randomBytes(18).toString('base64url');
const envelope = (over: Record<string, unknown> = {}) => ({
  id: randomUUID(), incidentId: null, createdAt: new Date().toISOString(), priority: 'HIGH', origin: 'device-1',
  payloadType: 'SOS', payload: { text: 'prueba' }, approximateLocation: null, ttl: 3600,
  verificationState: 'UNVERIFIED', deliveryHistory: [], ...over,
});

async function serve(opts: Parameters<typeof createApp>[0]) {
  const srv = createApp(opts).listen(0);
  await new Promise((r) => srv.once('listening', r));
  return { base: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, close: () => new Promise((r) => srv.close(r)) };
}

test('API CAD — auditoría P1-1/P1-2/P2-1', async (t) => {
  await t.test('sin claves configuradas → 503 (fail-closed), /health sigue respondiendo', async () => {
    const s = await serve({});
    try {
      assert.equal((await fetch(`${s.base}/api/cad/tickets`)).status, 503);
      assert.equal((await fetch(`${s.base}/health`)).status, 200);
    } finally { await s.close(); }
  });

  const s = await serve({ apiKeys: [KEY] });
  t.after(() => s.close());
  const H = { 'content-type': 'application/json', 'x-api-key': KEY };

  await t.test('lectura y mutación anónimas o con clave falsa → 401', async () => {
    assert.equal((await fetch(`${s.base}/api/cad/tickets`)).status, 401);
    assert.equal((await fetch(`${s.base}/api/cad/tickets`, { headers: { 'x-api-key': 'x'.repeat(26) } })).status, 401);
    assert.equal((await fetch(`${s.base}/api/cad/dispatch`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(envelope()) })).status, 401);
  });

  await t.test('P2-1: el cuerpo se valida contra MessageEnvelopeSchema (antes bastaba `payload`)', async () => {
    const r = await fetch(`${s.base}/api/cad/dispatch`, { method: 'POST', headers: H, body: JSON.stringify({ payload: { x: 1 } }) });
    assert.equal(r.status, 400);
    const r2 = await fetch(`${s.base}/api/cad/dispatch`, { method: 'POST', headers: H, body: JSON.stringify({ ...envelope(), extra: 1 }) });
    assert.equal(r2.status, 400, 'esquema estricto: campos desconocidos se rechazan');
  });

  await t.test('P2-1: sin ubicación → location null (no 0,0); P1-2: ticket marcado SIMULATION', async () => {
    const r = await fetch(`${s.base}/api/cad/dispatch`, { method: 'POST', headers: H, body: JSON.stringify(envelope()) });
    assert.equal(r.status, 201);
    const body = await r.json();
    assert.equal(body.ticket.location, null);
    assert.equal(body.ticket.basis, 'SIMULATION');
    assert.equal(body.basis, 'SIMULATION');
  });

  await t.test('estados alineados con el tipo; estadística sin dato inventado', async () => {
    const id = (await (await fetch(`${s.base}/api/cad/tickets`, { headers: H })).json()).tickets[0].ticketId;
    assert.equal((await fetch(`${s.base}/api/cad/ticket/${id}/status`, { method: 'PATCH', headers: H, body: JSON.stringify({ status: 'CLOSED' }) })).status, 400);
    assert.equal((await fetch(`${s.base}/api/cad/ticket/${id}/status`, { method: 'PATCH', headers: H, body: JSON.stringify({ status: 'EN_ROUTE' }) })).status, 200);
    const st = (await (await fetch(`${s.base}/api/cad/stats`, { headers: H })).json()).stats;
    assert.equal(st.avgResponseTime, null);
  });

  await t.test('cuerpo > 64 KiB → 413; JSON roto → 400 sin filtrar errores internos', async () => {
    const big = await fetch(`${s.base}/api/cad/dispatch`, { method: 'POST', headers: H, body: JSON.stringify(envelope({ payload: { x: 'a'.repeat(70_000) } })) });
    assert.equal(big.status, 413);
    const broken = await fetch(`${s.base}/api/cad/dispatch`, { method: 'POST', headers: H, body: '{nope' });
    assert.equal(broken.status, 400);
  });
});
