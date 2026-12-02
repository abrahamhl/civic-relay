/**
 * CAD Integration API — fábrica de la app (sin efectos secundarios: no escucha puertos).
 *
 * Auditoría independiente 7c7f8a9:
 *  - P1-1: OpenAPI declara `ApiKeyAuth` global; ahora el servidor la APLICA en /api/*. Fail-closed:
 *    sin claves configuradas, /api/* responde 503 en lugar de quedar abierto.
 *  - P2-1: el cuerpo se valida con `MessageEnvelopeSchema` (el mismo contrato que OpenAPI), no solo `payload`.
 *  - P1-2: el CAD es `MockCADSystem`; toda respuesta lleva `basis: 'SIMULATION'` para que un ticket
 *    simulado no se confunda con un despacho real.
 *  - Veracidad: se elimina `avgResponseTime: '4.2 min'` (dato inventado); queda `null` / «no medido».
 */
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { timingSafeEqual, createHash } from 'node:crypto';
import { MessageEnvelopeSchema } from '@civic-relay/schemas';
import { MockCADSystem, type CADTicket } from './cad-integration.js';

export const VALID_STATUSES: readonly CADTicket['status'][] = ['PENDING', 'DISPATCHED', 'EN_ROUTE', 'ON_SCENE', 'RESOLVED'];

export interface CreateAppOptions {
  /** Claves válidas para la cabecera X-API-Key. Vacío → /api/* responde 503 (fail-closed). */
  apiKeys?: string[];
  cad?: MockCADSystem;
  corsOrigins?: string[];
  rateLimitMax?: number;
}

const digest = (v: string) => createHash('sha256').update(v).digest();

export function parseApiKeys(raw: string | undefined): string[] {
  return (raw ?? '').split(',').map((k) => k.trim()).filter((k) => k.length >= 16);
}

export function createApp({ apiKeys = [], cad = new MockCADSystem(), corsOrigins = [], rateLimitMax = 100 }: CreateAppOptions = {}): Express {
  const app = express();
  const keyDigests = apiKeys.map(digest);
  const SIM = { basis: 'SIMULATION' as const, notice: 'CAD simulado (MockCADSystem): ningún ticket llega a un centro 112 real.' };

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: corsOrigins.length ? corsOrigins : false }));
  app.use(express.json({ limit: '64kb' }));
  app.use('/api/', rateLimit({ windowMs: 15 * 60 * 1000, max: rateLimitMax, message: { error: 'Too many requests, please try again later.' } }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString(), service: 'civic-relay-cad-api', version: '0.1.0', authConfigured: keyDigests.length > 0, ...SIM });
  });

  // Autenticación X-API-Key (comparación en tiempo constante sobre resúmenes de igual longitud).
  app.use('/api/', (req: Request, res: Response, next: NextFunction) => {
    if (keyDigests.length === 0) { res.status(503).json({ error: 'AUTH_NOT_CONFIGURED', details: 'Defina CAD_API_KEYS (claves de ≥16 caracteres)' }); return; }
    const given = req.header('x-api-key');
    if (!given) { res.status(401).json({ error: 'UNAUTHENTICATED' }); return; }
    const g = digest(given);
    if (!keyDigests.some((k) => timingSafeEqual(k, g))) { res.status(401).json({ error: 'UNAUTHENTICATED' }); return; }
    next();
  });

  app.post('/api/cad/dispatch', (req, res) => {
    const parsed = MessageEnvelopeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid message format', issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
      return;
    }
    const ticket = cad.createTicket(parsed.data);
    res.status(201).json({ success: true, ticket, message: 'Ticket created in SIMULATED CAD', ...SIM });
  });

  app.get('/api/cad/tickets', (_req, res) => {
    const tickets = cad.getAllTickets();
    res.json({ success: true, count: tickets.length, tickets, ...SIM });
  });

  app.get('/api/cad/ticket/:id', (req, res) => {
    const ticket = cad.getTicket(req.params.id);
    if (!ticket) { res.status(404).json({ error: 'Ticket not found' }); return; }
    res.json({ success: true, ticket, ...SIM });
  });

  app.patch('/api/cad/ticket/:id/status', (req, res) => {
    const ticket = cad.getTicket(req.params.id);
    if (!ticket) { res.status(404).json({ error: 'Ticket not found' }); return; }
    const { status, notes } = (req.body ?? {}) as { status?: unknown; notes?: unknown };
    if (status !== undefined && !VALID_STATUSES.includes(status as CADTicket['status'])) {
      res.status(400).json({ error: 'Invalid status', validStatuses: VALID_STATUSES }); return;
    }
    if (notes !== undefined && (typeof notes !== 'string' || notes.length > 2000)) {
      res.status(400).json({ error: 'Invalid notes' }); return;
    }
    if (status) cad.updateStatus(ticket.ticketId, status as CADTicket['status']);
    if (notes) ticket.dispatchNotes = `${ticket.dispatchNotes || ''}\n${new Date().toISOString()}: ${notes}`;
    ticket.updatedAt = new Date().toISOString();
    res.json({ success: true, ticket, message: 'Ticket updated (simulation)', ...SIM });
  });

  app.get('/api/cad/stats', (_req, res) => {
    const tickets = cad.getAllTickets();
    const count = <K extends keyof CADTicket>(k: K) => tickets.reduce((acc, t) => { const v = String(t[k]); acc[v] = (acc[v] || 0) + 1; return acc; }, {} as Record<string, number>);
    res.json({
      success: true,
      stats: {
        total: tickets.length, byStatus: count('status'), byPriority: count('priority'),
        avgResponseTime: null, avgResponseTimeNote: 'no medido: el CAD es simulado y no registra tiempos reales',
        unitsDispatched: tickets.filter((t) => t.assignedUnits.length > 0).length,
      },
      ...SIM,
    });
  });

  app.use((req, res) => { res.status(404).json({ error: 'Not Found', path: req.path, method: req.method }); });
  // Sin filtrar mensajes internos al cliente.
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err.type === 'entity.too.large') { res.status(413).json({ error: 'PAYLOAD_TOO_LARGE' }); return; }
    if (err.type === 'entity.parse.failed') { res.status(400).json({ error: 'INVALID_JSON' }); return; }
    console.error('Unhandled error:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  });
  return app;
}
