import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../app.js';

export async function registerStreamRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  const { requireAuth, realtimeService } = ctx;

  app.get('/api/stream', { preHandler: [requireAuth] }, async (request, reply) => {
    const userId = request.authUser!.id;

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': ctx.env.APP_URL,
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
