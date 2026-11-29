#!/usr/bin/env node
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const e = JSON.parse(readFileSync(resolve(ROOT, 'evidence/research/latest.json'), 'utf8'));
const x = e.experiments ?? {};
const out = {
  schema: 'senda-research-summary/1',
  generatedAt: e.generatedAt,
  status: e.status,
  physicalValidation: e.physicalValidation,
  source: e.source,
  theorem: { name: e.theorem?.name, statement: e.theorem?.statement, assumptions: e.theorem?.assumptions, notClaimed: e.theorem?.notClaimed },
  counterexampleSubmodularity: e.counterexampleSubmodularity,
  results: {
    deadlineIndependent: x.deadlineIndependent,
    deadlineCorrelated: x.deadlineCorrelated,
    exactVsBrute: x.exactVsBrute,
    greedyGap: x.greedyGap ? { total: x.greedyGap.total, gaps: x.greedyGap.gaps, fractionWithGap: x.greedyGap.fractionWithGap, maxGap: x.greedyGap.maxGap } : null,
    monteCarloIndependent: x.monteCarloIndependent,
    monteCarloCorrelated: x.monteCarloCorrelated,
    minBudget: x.minBudget,
  },
  limitations: e.limitations,
  code: e.code,
};
const dst = resolve(ROOT, 'investor-next/public/senda/data/research/deadline-redundancy.json');
mkdirSync(dirname(dst), { recursive: true });
writeFileSync(dst, `${JSON.stringify(out, null, 2)}\n`);
console.log(`resumen exportado: ${dst}`);
