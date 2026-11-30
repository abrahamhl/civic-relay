import test from 'node:test';
import assert from 'node:assert/strict';
import { run112Case } from '../../../scripts/demo-112-case.mjs';

const T = 1_700_000_000_000;

test('el caso 112 es un ejercicio CAP Exercise/Restricted con auditoría verificada', async () => {
  const r = await run112Case({ now: T, writeEvidence: false });
  assert.equal(r.schema, 'senda-112-case/1');
  assert.equal(r.status, 'EXERCISE_SIMULATED_NOT_AN_OFFICIAL_ALERT');
  assert.equal(r.cap.status, 'Exercise');
  assert.equal(r.cap.scope, 'Restricted');
  assert.equal(r.cap.actualBlocked, true);
  assert.match(r.cap.xml, /<status>Exercise<\/status>/);
  assert.match(r.cap.xml, /<scope>Restricted<\/scope>/);
  assert.match(r.cap.xml, /<restriction>/);
  assert.match(r.cap.xml, /<certainty>Unknown<\/certainty>/);
  assert.doesNotMatch(r.cap.xml, /<status>Actual<\/status>/);
  assert.equal(r.cap.sha256.length, 64);
  assert.equal(r.assessment.canPublicWarn, false);
  assert.equal(r.assessment.state, 'RECON');
  assert.equal(r.assessment.reports, 3);
  assert.equal(r.audit.ok, true);
  assert.equal(r.audit.entries.length, 7);
  assert.equal(r.audit.tamperedRejected, true);
  assert.equal(typeof r.audit.tamperedBrokenAt, 'number');
  assert.ok(r.limitations.some((l) => /Exercise/.test(l)));
});

test('el caso no declara autoridad oficial ni aviso público', async () => {
  const r = await run112Case({ now: T, writeEvidence: false });
  assert.equal(r.assessment.publicAlertAuthorityVerified, false);
  assert.equal(r.cap.actualBlocked, true);
  assert.ok(r.audit.entries.some((e) => e.action === 'PUBLIC_WARNING_BLOCKED'));
  assert.ok(r.limitations.some((l) => /convenio/.test(l)));
});
