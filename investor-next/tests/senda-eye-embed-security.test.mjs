import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

test('SENDA Eye is allowed to render inside the investor site without allowing cross-origin framing', () => {
  const config = JSON.parse(readFileSync(resolve(root, 'investor-next/vercel.json'), 'utf8'));
  const globalHeaders = config.headers.find(rule => rule.source === '/(.*)')?.headers ?? [];
  const xFrame = globalHeaders.find(header => header.key === 'X-Frame-Options')?.value;
  const csp = globalHeaders.find(header => header.key === 'Content-Security-Policy')?.value ?? '';
  assert.equal(xFrame, 'SAMEORIGIN', 'same-origin iframe must not be blocked by X-Frame-Options');
  assert.match(csp, /(?:^|;\s*)frame-ancestors 'self'(?:;|$)/, 'CSP must allow only same-origin framing');
  const eyeRewrite = config.rewrites.find(rule => rule.source.includes('ojo'));
  assert.ok(eyeRewrite, 'the /senda/ojo route must resolve to its static page');
  assert.equal(eyeRewrite.destination, '/senda/:page.html');
  const home = readFileSync(resolve(root, 'investor-next/app/senda-home.tsx'), 'utf8');
  assert.ok(home.includes('/senda/ojo?embed=1'), 'investor page must embed the SENDA Eye route');
  const eye = readFileSync(resolve(root, 'investor-next/public/senda/ojo.html'), 'utf8');
  assert.match(eye, /body\.embed/);
  assert.match(eye, /<canvas id="g"/);
});

test('same-origin framing policy remains restrictive against external websites', () => {
  const config = JSON.parse(readFileSync(resolve(root, 'investor-next/vercel.json'), 'utf8'));
  const csp = config.headers.find(rule => rule.source === '/(.*)').headers
    .find(header => header.key === 'Content-Security-Policy').value;
  assert.match(csp, /frame-ancestors 'self'/);
  assert.doesNotMatch(csp, /frame-ancestors \*/);
  assert.doesNotMatch(csp, /frame-ancestors https?:/);
});
