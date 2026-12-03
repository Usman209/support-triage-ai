// Builds the Hono app: middleware + routes.
// Task 8.4: login (OIDC token) on every route except / and /health, roles per route.
// Task 8.3: per-client rate limit after login, keyed by the user id.
import { Hono } from 'hono';
import { logger } from 'hono/logger';
import { config } from '@sta/shared';
import { authenticate } from './middleware/auth';
import { errorHandler } from './middleware/error-handler';
import { rateLimit } from './middleware/rate-limit';
import { approvalRoutes } from './routes/approvals';
import { chatRoutes } from './routes/chat';
import { healthRoutes } from './routes/health';
import { ticketRoutes } from './routes/tickets';

export const app = new Hono();

app.use('*', logger());
app.onError(errorHandler);

// Public: the service info (/) and health checks (load balancers, Kubernetes probes).
const isPublic = (path: string) => path === '/' || path.startsWith('/health');
const signedIn = authenticate();
const limited = rateLimit();
app.use('*', async (c, next) => (isPublic(c.req.path) ? next() : signedIn(c, next)));
app.use('*', async (c, next) => (isPublic(c.req.path) ? next() : limited(c, next)));

app.get('/', (c) =>
  c.json({
    service: config.app.name,
    endpoints: [
      'GET /health',
      'POST /chat',
      'GET /tickets/:ref',
      'POST /tickets/:ref/triage',
      'GET /approvals',
      'POST /approvals/:id/approve',
      'POST /approvals/:id/reject',
    ],
  }),
);

app.route('/health', healthRoutes);
app.route('/chat', chatRoutes);
app.route('/tickets', ticketRoutes);
app.route('/approvals', approvalRoutes);
