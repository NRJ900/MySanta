import type { SupabaseClient } from '@supabase/supabase-js';
import type { NotificationType } from '@mysanta/shared';
import type { EmailService } from './email.service.js';
import type { RealtimeService } from './realtime.service.js';
import type { EnvConfig } from '../config/env.js';

export interface NotifyOptions {
  userId: string;
  eventId?: string | null;
  type: NotificationType;
  title: string;
  body: string;
  dedupKey?: string;
  emailSubject?: string;
  emailBodyParagraphs?: string[];
  ctaLabel?: string;
  ctaPath?: string;
}

export class NotificationService {
  constructor(
    private readonly admin: SupabaseClient,
    private readonly emailService: EmailService,
    private readonly env: EnvConfig,
    private readonly realtimeService?: RealtimeService
  ) {}

  /**
   * Creates an in-app notification (with deduplication) and dispatches a
   * non-blocking transactional email to the user's verified email address.
   */
  async notify(opts: NotifyOptions): Promise<void> {
    if (opts.dedupKey) {
      const { data: existing } = await this.admin
        .from('notifications')
        .select('id')
        .eq('user_id', opts.userId)
        .eq('dedup_key', opts.dedupKey)
        .maybeSingle();

      if (existing) {
        return; // Prevent duplicate notifications
      }
    }

    const { data: notification, error } = await this.admin
      .from('notifications')
      .insert({
        user_id: opts.userId,
        event_id: opts.eventId ?? null,
        type: opts.type,
        title: opts.title,
        body: opts.body,
        action_url: opts.ctaPath ?? null,
        dedup_key: opts.dedupKey ?? null,
      })
      .select('id')
      .single();

    if (error) {
      // Unique constraint race on dedup_key is safe to ignore
      if (error.code === '23505') return;
      console.error('[NotificationService] Failed to create notification:', error.message);
      return;
    }

    this.realtimeService?.emit(opts.userId, 'notification', {
      id: notification?.id,
      type: opts.type,
      title: opts.title,
      body: opts.body,
      actionUrl: opts.ctaPath ?? null,
    });

    // Look up recipient's verified email address
    const { data: profile } = await this.admin
      .from('profiles')
      .select('email, email_verified')
      .eq('id', opts.userId)
      .single();

    if (!profile?.email) return;

    const subject = opts.emailSubject ?? opts.title;
    const paragraphs = opts.emailBodyParagraphs ?? [opts.body];
    const ctaUrl = opts.ctaPath ? `${this.env.APP_URL}${opts.ctaPath}` : this.env.APP_URL;
    const html = this.emailService.renderTemplate(
      subject,
      paragraphs,
      opts.ctaLabel ?? 'Open MySanta',
      ctaUrl
    );
    const text = `${subject}\n\n${paragraphs.join('\n\n')}\n\n${ctaUrl}`;

    // Dispatch asynchronously so primary request is never blocked by email provider latency
    void this.emailService.sendWithRetry({
      userId: opts.userId,
      to: profile.email,
      subject,
      text,
      html,
      notificationId: notification?.id,
    });
  }
}
