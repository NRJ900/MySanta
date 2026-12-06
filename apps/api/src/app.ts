import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { EnvConfig } from './config/env.js';
import { errorHandler } from './lib/errors.js';
import { createSupabaseClients } from './lib/supabase.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { AuditService } from './services/audit.service.js';
import { EmailService } from './services/email.service.js';
import { NotificationService } from './services/notification.service.js';
import { RealtimeService } from './services/realtime.service.js';
import { ReminderService } from './services/reminder.service.js';
import { registerAuthRoutes } from './routes/auth.routes.js';
import { registerEventRoutes } from './routes/events.routes.js';
import { registerAssignmentRoutes } from './routes/assignments.routes.js';
import { registerTaskRoutes } from './routes/tasks.routes.js';
import { registerConversationRoutes } from './routes/conversations.routes.js';
import { registerNotificationRoutes } from './routes/notifications.routes.js';
import { registerStreamRoutes } from './routes/stream.routes.js';

export interface AppContext {
  env: EnvConfig;
  admin: SupabaseClient;
  anon: SupabaseClient;
  requireAuth: (request: FastifyRequest) => Promise<void>;
  emailService: EmailService;
  notificationService: NotificationService;
  auditService: AuditService;
  realtimeService: RealtimeService;
  reminderService: ReminderService;
}

export interface BuildAppDeps {
  env: EnvConfig;
  admin?: SupabaseClient;
  anon?: SupabaseClient;
  emailService?: EmailService;
}

export async function buildApp(deps: BuildAppDeps): Promise<FastifyInstance> {
  const { env } = deps;
  const app = Fastify({
    logger: env.NODE_ENV === 'test'
      ? false
      : {
          level: env.NODE_ENV === 'production' ? 'info' : 'debug',
        },
  });

  const allowedOrigins = new Set<string>([
    env.APP_URL,
    env.APP_URL.replace(/^https:\/\//, 'http://'),
  ]);

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.has(origin) || /^https:\/\/mysanta[a-z0-9-]*\.vercel\.app$/.test(origin)) {
        cb(null, true);
        return;
      }
      cb(new Error('Not allowed by CORS'), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  await app.register(cookie, {
    secret: env.SESSION_SECRET,
  });

  await app.register(rateLimit, {
    max: 120,
    timeWindow: '1 minute',
  });

  app.setErrorHandler(errorHandler);

  const clients =
    deps.admin && deps.anon
      ? { admin: deps.admin, anon: deps.anon }
      : createSupabaseClients(env);

  const emailService = deps.emailService ?? new EmailService(env, clients.admin);
  const realtimeService = new RealtimeService();
  const notificationService = new NotificationService(
    clients.admin,
    emailService,
    env,
    realtimeService
  );
  const auditService = new AuditService(clients.admin);
  const reminderService = new ReminderService(clients.admin, notificationService);
  const requireAuth = createAuthMiddleware(clients.admin);

  const ctx: AppContext = {
    env,
    admin: clients.admin,
    anon: clients.anon,
    requireAuth,
    emailService,
    notificationService,
    auditService,
    realtimeService,
    reminderService,
  };

  app.decorate('reminderService', reminderService);

  app.get('/health', async () => ({
    status: 'ok',
    service: 'mysanta-api',
    timestamp: new Date().toISOString(),
  }));

  await registerAuthRoutes(app, ctx);
  await registerEventRoutes(app, ctx);
  await registerAssignmentRoutes(app, ctx);
  await registerTaskRoutes(app, ctx);
  await registerConversationRoutes(app, ctx);
  await registerNotificationRoutes(app, ctx);
  await registerStreamRoutes(app, ctx);

  return app;
}
