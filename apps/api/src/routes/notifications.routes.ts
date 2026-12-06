import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../app.js';

export async function registerNotificationRoutes(
  app: FastifyInstance,
  ctx: AppContext
): Promise<void> {
  const { admin, requireAuth } = ctx;

  app.get('/api/notifications', { preHandler: [requireAuth] }, async (request) => {
    const userId = request.authUser!.id;
    const query = request.query as { limit?: string; offset?: string };
    const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 50);
    const offset = Math.max(Number(query.offset) || 0, 0);

    const { data: notifications } = await admin
      .from('notifications')
      .select('id, event_id, type, title, body, action_url, read_at, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit);

    const rows = notifications ?? [];
    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;

    return {
      notifications: sliced.map((n) => ({
        id: n.id,
        eventId: n.event_id,
        type: n.type,
        title: n.title,
        body: n.body,
        actionUrl: n.action_url ?? null,
        readAt: n.read_at,
        createdAt: n.created_at,
      })),
      hasMore,
    };
  });

  app.patch('/api/notifications/:id/read', { preHandler: [requireAuth] }, async (request) => {
    const { id } = request.params as { id: string };
    const userId = request.authUser!.id;

    await admin
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', userId);

    return { read: true };
  });

  app.post('/api/notifications/read-all', { preHandler: [requireAuth] }, async (request) => {
    const userId = request.authUser!.id;

    await admin
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('read_at', null);

    return { readAll: true };
  });
}
