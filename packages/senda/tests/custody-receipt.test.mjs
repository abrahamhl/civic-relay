import test from 'node:test';
import assert from 'node:assert/strict';
import { generateIdentity } from '../src/envelope.mjs';
import { issueCustodyReceipt, verifyCustodyReceipt, verifyCustodyChain, canonicalCustody } from '../src/custody-receipt.mjs';

const T = 1_700_000_000_000;
const DAY = 86_400_000;

async function actors() {
  const [sender, recipient, neighbor, mule, relay] = await Promise.all([
    generateIdentity(), generateIdentity(), generateIdentity(), generateIdentity(), generateIdentity(),
  ]);
  return { sender, recipient, neighbor, mule, relay };
}

async function receipt(carrier, parties, overrides = {}) {
  return issueCustodyReceipt({
    carrier,
    messageId: 'msg-001',
    senderFingerprint: parties.sender.publicIdentity.fingerprint,
    recipientFingerprint: parties.recipient.publicIdentity.fingerprint,
    acceptedAt: T,
    expiresAt: T + DAY,
    hop: 1,
    planId: 'PLAN-SE-NL-01',
    ...overrides,
  });
}

test('un recibo válido con tarjeta esperada se verifica como PINNED', async () => {
  const a = await actors();
  const r = await receipt(a.neighbor, a);
  const v = await verifyCustodyReceipt({ receipt: r, now: T + 1000, expectedCarrier: a.neighbor.publicIdentity, expectedMessageId: 'msg-001' });
  assert.equal(v.ok, true, v.reason);
  assert.equal(v.binding, 'PINNED');
  assert.equal(v.payload.carrierFingerprint, a.neighbor.publicIdentity.fingerprint);
});

test('sin tarjeta esperada no se presenta como identidad verificada', async () => {
  const a = await actors();
  const r = await receipt(a.neighbor, a);
  const no = await verifyCustodyReceipt({ receipt: r, now: T + 1000, requirePinned: true });
  assert.equal(no.ok, false);
  assert.equal(no.reason, 'UNPINNED_CARRIER');
  const yes = await verifyCustodyReceipt({ receipt: r, now: T + 1000, requirePinned: false });
  assert.equal(yes.ok, true, yes.reason);
  assert.equal(yes.binding, 'UNPINNED');
});

test('portador equivocado, firma manipulada, caducidad, futuro y mensaje distinto fallan', async () => {
  const a = await actors();
  const r = await receipt(a.neighbor, a);
  const wrong = await verifyCustodyReceipt({ receipt: r, now: T + 1000, expectedCarrier: a.mule.publicIdentity });
  assert.equal(wrong.reason, 'CARRIER_NOT_PINNED');
  const tampered = structuredClone(r); tampered.payload.hop = 2;
  const badSig = await verifyCustodyReceipt({ receipt: tampered, now: T + 1000, expectedCarrier: a.neighbor.publicIdentity });
  assert.equal(badSig.reason, 'BAD_SIGNATURE');
  const expired = await verifyCustodyReceipt({ receipt: r, now: T + DAY + 1, expectedCarrier: a.neighbor.publicIdentity });
  assert.equal(expired.reason, 'EXPIRED');
  const future = await verifyCustodyReceipt({ receipt: r, now: T - 10 * 60_000, expectedCarrier: a.neighbor.publicIdentity });
  assert.equal(future.reason, 'ACCEPTED_IN_FUTURE');
  const wrongMsg = await verifyCustodyReceipt({ receipt: r, now: T + 1000, expectedCarrier: a.neighbor.publicIdentity, expectedMessageId: 'otro' });
  assert.equal(wrongMsg.reason, 'MESSAGE_MISMATCH');
});

test('límite de saltos y cambio de portador en el objeto se rechazan', async () => {
  const a = await actors();
  const r = await receipt(a.neighbor, a, { hop: 3 });
  const hop = await verifyCustodyReceipt({ receipt: r, now: T + 1000, expectedCarrier: a.neighbor.publicIdentity, maxHop: 2 });
  assert.equal(hop.reason, 'HOP_LIMIT');
  const swapped = structuredClone(r); swapped.carrier = a.mule.publicIdentity;
  const s = await verifyCustodyReceipt({ receipt: swapped, now: T + 1000, expectedCarrier: a.neighbor.publicIdentity });
  assert.equal(s.reason, 'CARRIER_FINGERPRINT_MISMATCH');
});

test('la cadena de custodia une mensaje, partes y saltos; un hueco la rompe', async () => {
  const a = await actors();
  const contacts = new Map([
    [a.neighbor.publicIdentity.fingerprint, a.neighbor.publicIdentity],
    [a.mule.publicIdentity.fingerprint, a.mule.publicIdentity],
    [a.relay.publicIdentity.fingerprint, a.relay.publicIdentity],
  ]);
  const r1 = await receipt(a.neighbor, a, { hop: 1, acceptedAt: T });
  const r2 = await receipt(a.mule, a, { hop: 2, acceptedAt: T + 1000 });
  const r3 = await receipt(a.relay, a, { hop: 3, acceptedAt: T + 2000 });
  const ok = await verifyCustodyChain({
    receipts: [r1, r2, r3], contactsById: contacts,
    senderFingerprint: a.sender.publicIdentity.fingerprint,
    recipientFingerprint: a.recipient.publicIdentity.fingerprint,
    now: T + 3000,
  });
  assert.equal(ok.ok, true, ok.reason);
  assert.equal(ok.hops, 3);
  assert.equal(ok.messageId, 'msg-001');
  const gap = await verifyCustodyChain({
    receipts: [r1, r3], contactsById: contacts,
    senderFingerprint: a.sender.publicIdentity.fingerprint,
    recipientFingerprint: a.recipient.publicIdentity.fingerprint,
    now: T + 3000,
  });
  assert.equal(gap.ok, false);
  assert.match(gap.reason, /HOP_GAP/);
});

test('un portador sin tarjeta en la cadena no se da por verificado', async () => {
  const a = await actors();
  const r1 = await receipt(a.neighbor, a, { hop: 1 });
  const contacts = new Map();
  const v = await verifyCustodyChain({
    receipts: [r1], contactsById: contacts,
    senderFingerprint: a.sender.publicIdentity.fingerprint,
    recipientFingerprint: a.recipient.publicIdentity.fingerprint,
    now: T + 1000,
  });
  assert.equal(v.ok, false);
  assert.match(v.reason, /UNPINNED_CARRIER/);
});

test('la serialización canónica es estable y no depende del orden de propiedades', async () => {
  const a = await actors();
  const r = await receipt(a.neighbor, a);
  const p1 = { ...r.payload };
  const p2 = Object.fromEntries(Object.entries(r.payload).reverse());
  assert.equal(canonicalCustody(p1), canonicalCustody(p2));
});
