import test from 'node:test';
import assert from 'node:assert/strict';

import { runTransportDtnE2E } from '../../../scripts/e2e/senda-transport-dtn-e2e.mjs';

test('E2E sobre sockets loopback: alerta A -> relé 1 -> relé 2 -> B, interrupción, SQLite WAL y recibo firmado', async () => {
  const report = await runTransportDtnE2E({ writeEvidence: false });
  assert.equal(report.schema, 'senda-e2e-transport-dtn/v1');
  assert.equal(report.basis, 'SOFTWARE_E2E_LOOPBACK_HTTP_AND_SQLITE_WAL');
  assert.equal(report.notFieldTest, true);
  assert.equal(report.summary.allPassed, true);
  assert.ok(report.stages.length >= 18, `el arnés debe ejecutar todas las etapas (hay ${report.stages.length})`);
  assert.ok(report.stages.every((stage) => stage.ok), 'ninguna etapa debe fallar');

  const names = report.stages.map((stage) => stage.name).join('\n');
  for (const required of [
    'origen: paquetes k-de-n',
    'bundle en custodia',
    'duplicado: idempotente',
    'fragmento corrupto',
    'TTL inflado',
    'relé no autorizado',
    'SQLite WAL recupera fragmentos tras reinicio',
    'reconstrucción y recibo firmado',
    'anti-auto-ACK',
    'DELIVERED',
    'replay/equivocación',
    'caducidad durante desconexión',
    'proceso hijo terminado de forma abrupta',
  ]) {
    assert.ok(names.includes(required), `falta la etapa: ${required}`);
  }
  assert.ok(report.stages.some((stage) => stage.expectedFailure), 'debe haber inyecciones de fallo esperadas');
});
