import type { SupabaseClient } from '@supabase/supabase-js';

export class AuditService {
  constructor(private readonly admin: SupabaseClient) {}

  async log(
    eventId: string | null,
    actorUserId: string,
    action: string,
    metadata: Record<string, unknown> = {}
  ): Promise<void> {
    const { error } = await this.admin.from('audit_logs').insert({
      event_id: eventId,
      actor_user_id: actorUserId,
      action,
      metadata,
    });

    if (error) {
      // Log to stderr but never crash primary workflow if audit insert fails
      console.error('[AuditService] Failed to write audit log:', error.message);
    }
  }
}
