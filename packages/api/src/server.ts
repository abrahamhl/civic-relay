/**
 * CAD Integration API Server (punto de entrada). Ver `app.ts` para la lógica y los controles.
 * Configuración: CAD_API_KEYS="clave1,clave2" (≥16 caracteres cada una), CORS_ORIGINS, PORT.
 */
import { createApp, parseApiKeys } from './app.js';

const app = createApp({
  apiKeys: parseApiKeys(process.env.CAD_API_KEYS),
  corsOrigins: (process.env.CORS_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean),
});

const PORT = Number(process.env.PORT || 3001);
app.listen(PORT, () => {
  console.log(`CAD Integration API (SIMULACIÓN) en :${PORT}`);
  if (!process.env.CAD_API_KEYS) console.warn('CAD_API_KEYS no definido: /api/* responderá 503 (fail-closed).');
});

export default app;
