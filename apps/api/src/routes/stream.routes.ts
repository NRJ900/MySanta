import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../app.js';

export async function registerStreamRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  const { requireAuth, realtimeService } = ctx;

  app.get('/api/stream', { preHandler: [requireAuth] }, async (request, reply) => {
    const userId = request.authUser!.id;

    const reqOrigin = request.headers.origin;
    const allowOrigin =
      reqOrigin &&
      (reqOrigin === ctx.env.APP_URL ||
        reqOrigin === ctx.env.APP_URL.replace(/^https:\/\//, 'http://') ||
        /^https:\/\/mysanta[a-z0-9-]*\.vercel\.app$/.test(reqOrigin))
        ? reqOrigin
        : ctx.env.APP_URL;

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': allowOrigin,
      'Access-Control-Allow-Credentials': 'true',
    });

    reply.raw.write(`event: connected\ndata: ${JSON.stringify({ userId })}\n\n`);

    const unsubscribe = realtimeService.subscribe(userId, reply.raw);

    request.raw.on('close', () => {
      unsubscribe();
    });

    return reply.hijack();
  });
}
