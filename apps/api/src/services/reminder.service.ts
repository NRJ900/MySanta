import type { SupabaseClient } from '@supabase/supabase-js';
import type { NotificationService } from './notification.service.js';

export class ReminderService {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly admin: SupabaseClient,
    private readonly notificationService: NotificationService
  ) {}

  /**
   * Scans for open tasks whose deadline is within the next 24 hours
   * and creates deduplicated in-app task_reminder notifications.
   */
  async checkUpcomingDeadlines(): Promise<number> {
    const now = new Date();
    const in24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    const { data: tasks, error } = await this.admin
      .from('tasks')
      .select('id, event_id, title, deadline, status, assignments!inner(child_user_id)')
      .in('status', ['sent', 'received', 'in_progress'])
      .not('deadline', 'is', null)
      .gte('deadline', now.toISOString())
      .lte('deadline', in24Hours.toISOString());

    if (error || !tasks || tasks.length === 0) {
      return 0;
    }

    let sent = 0;
    for (const t of tasks) {
      const assignment = t.assignments as unknown as { child_user_id: string };
      if (!assignment?.child_user_id) continue;

      await this.notificationService.notify({
        userId: assignment.child_user_id,
        eventId: t.event_id as string,
        type: 'task_reminder',
        title: `Reminder: "${t.title as string}" is due soon`,
        body: `Your Secret Santa task "${t.title as string}" is due within 24 hours.`,
        dedupKey: `task-reminder:${t.id as string}`,
        ctaPath: `/tasks/${t.id as string}`,
      });
      sent++;
    }

    return sent;
  }

  start(intervalMs = 15 * 60 * 1000): void {
    if (this.timer) return;
    // Run shortly after startup, then periodically
    void this.checkUpcomingDeadlines().catch((err) => {
      console.error('[ReminderService] Initial check failed:', err);
    });
    this.timer = setInterval(() => {
      void this.checkUpcomingDeadlines().catch((err) => {
        console.error('[ReminderService] Periodic check failed:', err);
      });
    }, intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
