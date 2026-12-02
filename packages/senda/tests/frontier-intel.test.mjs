// Cinco capacidades de investigación (OSINT · telecom · ciberseguridad · IA · análisis de evidencia).
// Escenarios simulados y declarados; cada garantía contra un oráculo independiente o con contraprueba.
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptySketch, add } from '../src/welfare-census.mjs';
import { chapman, unaccountedFromSketches } from '../src/capture-recapture.mjs';
import { detectRogueCells } from '../src/rogue-cell-detector.mjs';
import { verifyAttribution } from '../src/attribution-gate.mjs';
import { detectCoordination, jaccard } from '../src/coordination-detector.mjs';
import { createEvidenceGraph } from '../src/evidence-graph.mjs';

let s0 = 2026; const rnd = () => ((s0 = (s0 * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const te = new TextEncoder();

/* ── 1 · Captura-recaptura ── */
test('Chapman: fórmula a mano', () => {
  const r = chapman(100, 80, 40);
  assert.ok(Math.abs(r.N - (101 * 81 / 41 - 1)) < 1e-9);
  assert.ok(Math.abs(r.variance - (101 * 81 * 60 * 40) / (41 ** 2 * 42)) < 1e-9);
});

test('captura-recaptura sobre bocetos: estima los que faltan; la cobertura del IC es razonable (120 ensayos)', () => {
  const N = 2000; let covered = 0, signedErr = 0, unionShort = 0;
  for (let t = 0; t < 120; t++) {
    const A = emptySketch(), B = emptySketch(); const seen = new Set();
    for (let i = 0; i < N; i++) {
      const id = te.encode(`t${t}-p${i}`), a = rnd() < 0.45, b = rnd() < 0.5;
      if (a) add(A, id); if (b) add(B, id); if (a || b) seen.add(i);
    }
    const r = unaccountedFromSketches(A, B, { minOverlap: 50 });
    assert.equal(r.status, 'OK');
    if (N >= r.totalCi95[0] && N <= r.totalCi95[1]) covered++;
    signedErr += (r.totalEstimate - N) / N;
    unionShort += (N - r.union) / N;
    assert.ok(r.committeeReview.length >= 3);
  }
  // Calibración: el IC del 95 % cubre la verdad al menos el 90 % de las veces (con bocetos de 256 B el
  // intervalo sale conservador y ancho: medido ±45 % del total; ver docs/research/INVESTIGACION_FRONTERA).
  assert.ok(covered / 120 >= 0.9, `cobertura ${covered}/120`);
  assert.ok(Math.abs(signedErr / 120) < 0.05, `sesgo medio ${(signedErr / 1.2).toFixed(1)} %`);
  assert.ok(unionShort / 120 > 0.2, 'contraprueba: contar solo a quien respondió subestima > 20 %');
});

test('supuesto para el comité: con canales correlacionados el total se subestima (se documenta, no se oculta)', () => {
  const N = 2000, A = emptySketch(), B = emptySketch();
  for (let i = 0; i < N; i++) { const id = te.encode(`c${i}`), connected = rnd() < 0.5; if (rnd() < (connected ? 0.8 : 0.1)) add(A, id); if (rnd() < (connected ? 0.8 : 0.1)) add(B, id); }
  const r = unaccountedFromSketches(A, B, { minOverlap: 50 });
  assert.ok(r.totalEstimate < N * 0.9, `correlacionado: ${r.totalEstimate} frente a ${N}`);
  const lo = unaccountedFromSketches(emptySketch(), emptySketch(), { minOverlap: 5 });
  assert.equal(lo.status, 'LOW_OVERLAP');
});

/* ── 2 · Antenas falsas ── */
function cellMeasurements(tx, cellId, n, { eta = 3, P0 = -40, sigma = 4 } = {}) {
  return Array.from({ length: n }, () => {
    const x = Math.max(0, Math.min(2000, tx.x + (rnd() - 0.5) * 1400)), y = Math.max(0, Math.min(2000, tx.y + (rnd() - 0.5) * 1400));
    const d = Math.max(1, Math.hypot(x - tx.x, y - tx.y));
    return { cellId, x, y, rsrp: P0 - 10 * eta * Math.log10(d) + sigma * gauss() };
  });
}
const RC = { eta: 3, sigma: 4, maxRangeM: 3000, llrThreshold: 25, gridStepM: 100, extentM: 2000 };

test('antenas clonadas: detección y falsas alarmas medidas en 25 + 25 escenarios simulados', () => {
  let det = 0, fa = 0;
  for (let t = 0; t < 25; t++) {
    const honest = cellMeasurements({ x: 300 + rnd() * 400, y: 300 + rnd() * 400 }, 'H', 30);
    const clone = [...cellMeasurements({ x: 400, y: 400 }, 'C', 16), ...cellMeasurements({ x: 1700, y: 1600 }, 'C', 16, { P0: -30 })];
    const r = detectRogueCells([...honest, ...clone], RC);
    if (r.cells.find((c) => c.cellId === 'C').flagged) det++;
    if (r.cells.find((c) => c.cellId === 'H').flagged) fa++;
  }
  assert.ok(det >= 22, `detección ${det}/25`);
  assert.ok(fa <= 2, `falsas alarmas ${fa}/25`);
});

test('antenas: imposibilidad espacial y parámetros obligatorios', () => {
  const r = detectRogueCells([{ cellId: 'Z', x: 0, y: 0, rsrp: -60 }, { cellId: 'Z', x: 7000, y: 0, rsrp: -60 }], { ...RC, maxRangeM: 3000, extentM: 7000, gridStepM: 1000 });
  assert.deepEqual(r.cells[0].reasons, ['SPATIALLY_IMPOSSIBLE']);
  assert.equal(r.cells[0].status, 'REVIEW_REQUIRED');
  assert.throws(() => detectRogueCells([], { ...RC, llrThreshold: undefined }), /comité/);
});

/* ── 3 · Puerta de atribución ── */
const SRC = 'Boletín 14:20. Desbordamiento del río Magro en Carlet. 340 personas evacuadas al polideportivo. Corte de la CV-50 en el km 12.';
test('atribución: lo apoyado pasa; lo inventado o sin tramo no', () => {
  const at = (s) => [SRC.indexOf(s), SRC.indexOf(s) + s.length];
  const good = verifyAttribution(SRC, { lugar: { value: 'Carlet', span: at('Carlet') }, evacuados: { value: 340, span: at('340 personas') }, via: { value: 'CV-50', span: at('CV-50') } });
  assert.equal(good.publishable, true);
  const bad = verifyAttribution(SRC, { evacuados: { value: 430, span: at('340 personas') }, muertos: { value: '2 fallecidos' } });
  assert.equal(bad.fields.evacuados.status, 'SPAN_DOES_NOT_SUPPORT');
  assert.equal(bad.fields.muertos.status, 'NO_SPAN');
  assert.deepEqual(bad.inventedNumbers.sort(), [2, 430]);
  assert.equal(bad.publishable, false);
});

test('atribución: 500 alteraciones aleatorias de una cifra se detectan todas', () => {
  const at = [SRC.indexOf('340 personas'), SRC.indexOf('340 personas') + 12];
  for (let i = 0; i < 500; i++) {
    let v = Math.floor(rnd() * 10000); if (v === 340 || v === 14 || v === 20 || v === 50 || v === 12) v++;
    assert.equal(verifyAttribution(SRC, { evacuados: { value: v, span: at } }).publishable, false, `${v}`);
  }
});

/* ── 4 · Campañas coordinadas ── */
test('coordinación: LSH recupera ≥ 95 % de los pares similares del oráculo exacto; detecta la campaña', () => {
  const base = 'Se ha roto la presa de Forata, evacuad Yátova ya, lo dice Protección Civil';
  const reports = [];
  for (let i = 0; i < 25; i++) reports.push({ id: `c${i}`, key: `k${i}`, text: base + (i % 3 ? '!!' : ' urgente'), tMs: 1000 + i * 20e3 });
  const words = 'agua calle coche luz puente río casa nivel lluvia barro vecinos ayuda'.split(' ');
  for (let i = 0; i < 120; i++) reports.push({ id: `h${i}`, key: `u${i}`, text: Array.from({ length: 9 }, () => words[Math.floor(rnd() * words.length)]).join(' ') + ` ${i}`, tMs: rnd() * 36e5 });
  const r = detectCoordination(reports, { similarity: 0.8, minKeys: 10, windowMs: 15 * 60e3 });
  assert.equal(r.flagged.length, 1);
  assert.ok(r.flagged[0].reportIds.every((id) => id.startsWith('c')) && r.flagged[0].reportIds.length === 25);
  // oráculo: todos los pares exactos ≥ 0,8
  let truePairs = 0;
  for (let i = 0; i < reports.length; i++) for (let j = i + 1; j < reports.length; j++) if (jaccard(reports[i].text, reports[j].text) >= 0.8) truePairs++;
  assert.ok(r.verifiedPairs >= 0.95 * truePairs, `${r.verifiedPairs}/${truePairs}`);
});

test('coordinación: un aviso real reenviado por pocos no se marca; parámetros obligatorios', () => {
  const reports = Array.from({ length: 4 }, (_, i) => ({ id: `r${i}`, key: `k${i}`, text: 'Agua en la calle Mayor, subid a pisos altos', tMs: i * 1000 }));
  assert.equal(detectCoordination(reports, { similarity: 0.8, minKeys: 10, windowMs: 60e3 }).flagged.length, 0);
  assert.throws(() => detectCoordination(reports, { minKeys: 10, windowMs: 1 }), /comité/);
});

/* ── 5 · Grafo de evidencia ── */
test('evidencia: dos medios que copian a la misma agencia cuentan como UNA raíz (oráculo por fuerza bruta)', () => {
  const g = createEvidenceGraph({ functionalPredicates: ['estado'], confirmRoots: 2 });
  g.derives('periodico-a', 'agencia-x'); g.derives('periodico-b', 'agencia-x');
  g.observe({ id: 'o1', source: 'periodico-a', subject: 'puente-CV50', predicate: 'estado', object: 'cortado' });
  g.observe({ id: 'o2', source: 'periodico-b', subject: 'puente-CV50', predicate: 'estado', object: 'cortado' });
  assert.equal(g.assess('puente-CV50', 'estado').status, 'SINGLE_ROOT');
  g.observe({ id: 'o3', source: 'camara-dgt', subject: 'puente-CV50', predicate: 'estado', object: 'cortado' });
  const a = g.assess('puente-CV50', 'estado');
  assert.equal(a.status, 'CONFIRMED_INDEPENDENT');
  assert.equal(a.versions[0].independentRoots, 2);
  assert.equal(a.versions[0].minimalJustification.length, 2);
});

test('evidencia: contradicción visible sin elegir ganador; raíces aleatorias contra oráculo', () => {
  const g = createEvidenceGraph({ functionalPredicates: ['estado'], confirmRoots: 2 });
  g.observe({ id: 'a', source: 's1', subject: 'p', predicate: 'estado', object: 'abierto' });
  g.observe({ id: 'b', source: 's2', subject: 'p', predicate: 'estado', object: 'cortado' });
  const r = g.assess('p', 'estado');
  assert.equal(r.status, 'CONTESTED');
  assert.equal(r.versions.length, 2);
  for (let t = 0; t < 100; t++) {
    const h = createEvidenceGraph({ functionalPredicates: [], confirmRoots: 1 });
    const parent = {};
    for (let i = 1; i < 12; i++) if (rnd() < 0.5) { parent[`s${i}`] = `s${Math.floor(rnd() * i)}`; h.derives(`s${i}`, parent[`s${i}`]); }
    const used = new Set();
    for (let i = 0; i < 12; i++) if (rnd() < 0.6) { h.observe({ id: `o${i}`, source: `s${i}`, subject: 'x', predicate: 'p', object: 'v' }); used.add(`s${i}`); }
    const root = (s) => (parent[s] ? root(parent[s]) : s);
    const expected = new Set([...used].map(root)).size;
    assert.equal(h.support('x', 'p', 'v').independentRoots, expected, `ensayo ${t}`);
  }
});

/* ── Dictamen analítico normalizado (oficio de inteligencia) ── */
import { estimativeTerm, deriveConfidence, makeDictamen, verifyChain, ESTIMATIVE_BANDS } from '../src/analytic-dictamen.mjs';

test('dictamen: bandas ICD 203 exactas en los límites', () => {
  assert.equal(estimativeTerm(0.05).icd203, 'almost no chance');
  assert.equal(estimativeTerm(0.0501).icd203, 'very unlikely');
  assert.equal(estimativeTerm(0.5).icd203, 'roughly even chance');
  assert.equal(estimativeTerm(0.8).icd203, 'likely');
  assert.equal(estimativeTerm(0.96).icd203, 'almost certain');
  assert.equal(ESTIMATIVE_BANDS.length, 7);
  assert.throws(() => estimativeTerm(1.2));
});

test('dictamen: la confianza se deriva de las fuentes; dos copias de una agencia no dan ALTA', () => {
  assert.equal(deriveConfidence([]), 'BAJA');
  assert.equal(deriveConfidence([{ id: 'a', admiralty: 'A1' }, { id: 'b', admiralty: 'B2' }]), 'ALTA');
  assert.equal(deriveConfidence([{ id: 'a', admiralty: 'A1', root: 'x' }, { id: 'b', admiralty: 'A1', root: 'x' }]), 'MODERADA');
  assert.equal(deriveConfidence([{ id: 'a', admiralty: 'F6' }]), 'BAJA');
});

test('dictamen: sin fuentes no hay probabilidad; la cadena de custodia detecta cualquier alteración', async () => {
  const base = { question: '¿Hay antena clonada en la zona 3?', finding: 'Candidata a revisión', basis: 'SIMULATION', module: 'rogue-cell-detector', assumptions: ['η = 3'], committeeReview: ['umbral LLR'], issuedAt: '2026-12-02T23:00:00Z' };
  const d0 = await makeDictamen({ ...base, probability: 0.9, sources: [] });
  assert.equal(d0.estimate.status, 'SIN_BASE');
  const d1 = await makeDictamen({ ...base, probability: 0.85, sources: [{ id: 'medidas-zona3', admiralty: 'C3' }], prevHash: d0.hash });
  const d2 = await makeDictamen({ ...base, finding: 'Sin anomalía', probability: 0.1, sources: [{ id: 'medidas-zona4', admiralty: 'C3' }], prevHash: d1.hash });
  assert.equal(d1.estimate.term, 'Muy probable');
  assert.deepEqual(await verifyChain([d0, d1, d2]), { ok: true, length: 3 });
  const tampered = { ...d1, finding: 'Sin anomalía' };
  assert.equal((await verifyChain([d0, tampered, d2])).reason, 'CONTENT_ALTERED');
  const relinked = { ...d2, prevHash: d0.hash };
  assert.equal((await verifyChain([d0, d1, relinked])).brokenAt, 2);
  await assert.rejects(makeDictamen({ ...base, assumptions: undefined, sources: [] }), /comité/);
});

test('dictamen: una afirmación en disputa no sale con confianza ALTA; tipos intervalo y determinista', async () => {
  const base = { question: 'q', finding: 'f', basis: 'SIMULATION', module: 'm', assumptions: [], committeeReview: [], issuedAt: '2026-12-02T23:00:00Z' };
  const strong = [{ id: 'a', admiralty: 'A1' }, { id: 'b', admiralty: 'B2' }];
  assert.equal((await makeDictamen({ ...base, probability: 0.5, sources: strong })).confidence, 'ALTA');
  assert.equal((await makeDictamen({ ...base, probability: 0.5, sources: strong, contested: true })).confidence, 'MODERADA');
  assert.equal((await makeDictamen({ ...base, kind: 'INTERVAL', sources: strong })).estimate.status, 'INTERVALO');
  assert.equal((await makeDictamen({ ...base, kind: 'DETERMINISTIC', probability: 0.9, sources: strong })).estimate.status, 'DETERMINISTA');
  await assert.rejects(makeDictamen({ ...base, kind: 'OTRO', sources: strong }), /kind/);
});
