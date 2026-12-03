import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { generateIdentity } from '../src/envelope.mjs';
import { encodeShards } from '../src/erasure.mjs';
import { commitShards, createCommittedReassembler, keyIdOf, MANIFEST_BYTES, NODE_BYTES, leafHash, merkleLevels, merkleProof, verifyMerkle } from '../src/shard-commit.mjs';

const msg = new TextEncoder().encode('ALERTA OFICIAL: evacuar el barrio bajo por la calle Mayor hacia el polideportivo.');
const hx = (b) => Buffer.from(b).toString('hex');
async function signer() {
  const id = await generateIdentity();
  return { privateKey: id.sign.privateKey, publicJwk: id.publicIdentity.signPub };
}
async function ring(...signers) { const m = new Map(); for (const s of signers) m.set(hx(await keyIdOf(s.publicJwk)), s.publicJwk); return m; }

// Oráculo independiente: raíz de Merkle definida recursivamente con node:crypto (no usa el módulo).
const h16 = (...parts) => createHash('sha256').update(Buffer.concat(parts.map((p) => Buffer.from(p)))).digest().subarray(0, 16);
function oracleRoot(nodes) { if (nodes.length === 1) return nodes[0]; const next = []; for (let i = 0; i < nodes.length; i += 2) next.push(i + 1 < nodes.length ? h16([1], nodes[i], nodes[i + 1]) : nodes[i]); return oracleRoot(next); }

test('raíz de Merkle = oráculo recursivo con node:crypto, para n = 1..40', async () => {
  const id = Uint8Array.from([9, 8, 7, 6, 5, 4, 3, 2]);
  for (let n = 1; n <= 40; n++) {
    const datas = Array.from({ length: n }, (_, i) => Uint8Array.from([i, i * 3, 255 - i]));
    const leaves = []; for (let i = 0; i < n; i++) leaves.push(await leafHash(id, i, datas[i]));
    const levels = await merkleLevels(leaves);
    const oracle = oracleRoot(datas.map((d, i) => h16([0], id, [i], d)));
    assert.equal(hx(levels.at(-1)[0]), hx(oracle), `n=${n}`);
    for (let i = 0; i < n; i++) {
      const proof = merkleProof(levels, i);
      assert.ok(proof.length <= Math.ceil(Math.log2(n)));
      assert.ok(await verifyMerkle(leaves[i], i, n, proof, levels.at(-1)[0]));
      if (n > 1) assert.equal(await verifyMerkle(leaves[i], (i + 1) % n, n, proof, levels.at(-1)[0]), false, 'índice cambiado');
    }
  }
});

test('ida y vuelta: cualquier k de n fragmentos con su ruta reconstruyen; manifiesto de 102 B', async () => {
  const s = await signer();
  const c = await commitShards({ bytes: msg, k: 4, n: 9, signer: s });
  assert.equal(c.manifest.length, MANIFEST_BYTES);
  assert.equal(MANIFEST_BYTES, 102);
  for (let trial = 0; trial < 15; trial++) {
    const order = [...Array(9).keys()].sort(() => Math.random() - 0.5).slice(0, 4);
    const r = createCommittedReassembler({ keyring: await ring(s), maxCandidatesPerIndex: 2 });
    await r.addManifest(c.manifest);
    let out; for (const i of order) out = await r.addShard(c.frames[i], `canal${i}`);
    assert.deepEqual(out.data, msg);
  }
});

test('el ataque que rompía bearers no entra: fragmento falso con forma válida no cierra ni bloquea', async () => {
  const s = await signer();
  const c = await commitShards({ bytes: msg, k: 3, n: 5, signer: s });
  const r = createCommittedReassembler({ keyring: await ring(s), maxCandidatesPerIndex: 2 });
  await r.addManifest(c.manifest);
  const forged = Uint8Array.from(c.frames[4]); forged[forged.length - 1] ^= 0xff; // mismo índice y ruta, otros datos
  assert.equal((await r.addShard(forged, 'atacante')).complete, undefined);
  await r.addShard(c.frames[0]); await r.addShard(c.frames[1]);
  const out = await r.addShard(c.frames[4], 'bueno');
  assert.equal(out.complete, true);
  assert.deepEqual(out.data, msg);
  assert.equal(r.counters().badProof, 1);
});

test('fragmentos antes que el manifiesto: se guardan como candidatos y solo cuentan los que verifican', async () => {
  const s = await signer();
  const c = await commitShards({ bytes: msg, k: 3, n: 5, signer: s });
  const r = createCommittedReassembler({ keyring: await ring(s), maxCandidatesPerIndex: 2 });
  const forged = Uint8Array.from(c.frames[2]); forged[forged.length - 3] ^= 1;
  await r.addShard(forged); await r.addShard(c.frames[2]); await r.addShard(c.frames[0]); await r.addShard(c.frames[3]);
  const out = await r.addManifest(c.manifest);
  assert.equal(out.complete, true);
  assert.deepEqual(out.data, msg);
  assert.equal(r.counters().badProof, 1);
});

test('manifiesto de firmante ajeno, firma alterada o malformado: rechazado; sin manifiesto válido nunca se entrega', async () => {
  const s = await signer(), mallory = await signer();
  const c = await commitShards({ bytes: msg, k: 2, n: 3, signer: s });
  const fake = await commitShards({ bytes: new Uint8Array(msg.length).fill(65), k: 2, n: 3, signer: mallory, id: c.id });
  const r = createCommittedReassembler({ keyring: await ring(s), maxCandidatesPerIndex: 4 });
  assert.equal((await r.addManifest(fake.manifest)).reason, 'UNKNOWN_SIGNER');
  const tampered = Uint8Array.from(c.manifest); tampered[25] ^= 1;
  assert.equal((await r.addManifest(tampered)).reason, 'BAD_SIGNATURE');
  assert.equal((await r.addManifest(c.manifest.slice(0, 50))).reason, 'MALFORMED');
  // Mallory firma con su clave pero declara el kid del firmante legítimo: la firma no verifica.
  const spoof = Uint8Array.from(fake.manifest); spoof.set(await keyIdOf(s.publicJwk), 2);
  assert.equal((await r.addManifest(spoof)).reason, 'BAD_SIGNATURE');
  for (const f of fake.frames) assert.equal((await r.addShard(f)).complete, undefined);
  const out = await r.addManifest(c.manifest);
  assert.equal(out.complete, undefined, 'los fragmentos de Mallory no verifican contra la raíz buena');
  await r.addShard(c.frames[0]);
  assert.deepEqual((await r.addShard(c.frames[2])).data, msg);
});

test('memoria acotada antes del manifiesto: un inundador no crece sin límite (lo descartado se cuenta)', async () => {
  const s = await signer();
  const c = await commitShards({ bytes: msg, k: 2, n: 3, signer: s });
  const r = createCommittedReassembler({ keyring: await ring(s), maxCandidatesPerIndex: 3 });
  for (let i = 0; i < 50; i++) { const f = Uint8Array.from(c.frames[0]); f[f.length - 1] = i; await r.addShard(f); }
  assert.equal(r.counters().dropped, 47);
  assert.throws(() => createCommittedReassembler({ keyring: new Map() }), /obligatorio/);
});

test('coste en bytes: ruta de ⌈log2 n⌉·16 B; con n=255 son 8 nodos (128 B)', async () => {
  const s = await signer();
  const big = new Uint8Array(2000).map((_, i) => i * 7);
  const c = await commitShards({ bytes: big, k: 100, n: 255, signer: s });
  const { shardSize } = encodeShards(big, 100, 255);
  for (const f of c.frames) assert.ok(f.length <= 16 + 8 * NODE_BYTES + shardSize);
  const r = createCommittedReassembler({ keyring: await ring(s), maxCandidatesPerIndex: 1 });
  await r.addManifest(c.manifest);
  let out; for (let i = 155; i < 255; i++) out = await r.addShard(c.frames[i]);
  assert.deepEqual(out.data, big);
});
