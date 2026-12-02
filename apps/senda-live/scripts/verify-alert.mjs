#!/usr/bin/env node
// Verifica una alerta oficial de SENDA LIVE SIN RED, con un JWKS que el receptor ya tenía.
//
//   node apps/senda-live/scripts/verify-alert.mjs alerta.json jwks-fijado.json
//
// Salida: JSON con status VERIFIED | INVALID | UNKNOWN_KEY | NO_SIGNATURE.
// Código de salida: 0 solo si VERIFIED; 1 en cualquier otro caso (fail-closed); 2 si faltan argumentos.
// El JWKS debe obtenerse por un canal distinto del servidor que emite la alerta (o guardarse
// la primera vez); si se descarga del mismo servidor en cada consulta no es un ancla de confianza.

import { readFileSync } from 'node:fs';
import { verifyAlert } from '../shared/alert-verify.mjs';

const [alertPath, jwksPath] = process.argv.slice(2);
if (!alertPath || !jwksPath) {
  process.stderr.write('uso: verify-alert.mjs <alerta.json> <jwks.json>\n');
  process.exit(2);
}
let result;
try {
  const parsed = JSON.parse(readFileSync(alertPath, 'utf8'));
  const alert = parsed?.alert ?? parsed;
  const jwks = JSON.parse(readFileSync(jwksPath, 'utf8'));
  result = await verifyAlert(alert, { jwks });
} catch (e) {
  result = { status: 'INVALID', reasons: [`READ_ERROR:${e.message}`] };
}
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
process.exit(result.status === 'VERIFIED' ? 0 : 1);
