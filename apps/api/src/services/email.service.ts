import { Resend } from 'resend';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { EnvConfig } from '../config/env.js';

export interface EmailSendPayload {
  userId: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  notificationId?: string;
  category?: string;
}

function parseFromHeader(fromValue: string): { email: string; name: string } {
  const match = /^(.*?)\s*<([^>]+)>$/.exec(fromValue.trim());
  if (match && match[2]) {
    return {
      name: match[1]?.trim() || 'MySanta',
      email: match[2].trim(),
    };
  }
  return {
    name: 'MySanta',
    email: fromValue.trim(),
  };
}

export class EmailService {
  private readonly resend: Resend | null;
  private readonly mailtrapToken: string;
  private readonly from: string;
  private readonly fromParts: { email: string; name: string };

  constructor(
    private readonly env: EnvConfig,
    private readonly admin: SupabaseClient
  ) {
    this.mailtrapToken = env.MAILTRAP_API_TOKEN?.trim() || '';
    this.resend =
      !this.mailtrapToken && env.RESEND_API_KEY && env.RESEND_API_KEY.startsWith('re_')
        ? new Resend(env.RESEND_API_KEY)
        : null;
    this.from = env.EMAIL_FROM;
    this.fromParts = parseFromHeader(env.EMAIL_FROM);
  }

  private async sendViaMailtrap(payload: EmailSendPayload): Promise<string | null> {
    const res = await fetch('https://send.api.mailtrap.io/api/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.mailtrapToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.fromParts,
        to: [{ email: payload.to }],
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
        category: payload.category ?? 'MySanta',
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Mailtrap API error (${res.status}): ${errText}`);
    }

    const body = (await res.json().catch(() => ({}))) as { message_ids?: string[] };
    return body.message_ids?.[0] ?? null;
  }

  /**
   * Sends a transactional email with retry handling and delivery status logging.
   * Uses Mailtrap Sending API when MAILTRAP_API_TOKEN is configured, otherwise Resend.
   * Never throws to callers so primary workflows (e.g., task creation) are never blocked.
   */
  async sendWithRetry(payload: EmailSendPayload, maxRetries = 3): Promise<boolean> {
    const { data: logRow } = await this.admin
      .from('email_delivery_logs')
      .insert({
        user_id: payload.userId,
        notification_id: payload.notificationId ?? null,
        status: 'pending',
        retry_count: 0,
      })
      .select('id')
      .single();

    const logId = logRow?.id as string | undefined;

    if (!this.mailtrapToken && !this.resend) {
      if (logId) {
        await this.admin
          .from('email_delivery_logs')
          .update({
            status: 'failed',
            last_error: 'Neither MAILTRAP_API_TOKEN nor RESEND_API_KEY is configured',
          })
          .eq('id', logId);
      }
      return false;
    }

    let lastErrorMessage = 'Unknown email error';

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        let messageId: string | null = null;

        if (this.mailtrapToken) {
          messageId = await this.sendViaMailtrap(payload);
        } else if (this.resend) {
          const result = await this.resend.emails.send({
            from: this.from,
            to: payload.to,
            subject: payload.subject,
            text: payload.text,
            html: payload.html,
          });

          if (result.error) {
            throw new Error(result.error.message);
          }
          messageId = result.data?.id ?? null;
        }

        if (logId) {
          await this.admin
            .from('email_delivery_logs')
            .update({
              status: 'sent',
              provider_message_id: messageId,
              retry_count: attempt - 1,
              last_error: null,
            })
            .eq('id', logId);
        }

        return true;
      } catch (err) {
        lastErrorMessage = err instanceof Error ? err.message : String(err);

        if (logId) {
          await this.admin
            .from('email_delivery_logs')
            .update({
              status: attempt < maxRetries ? 'retrying' : 'failed',
              retry_count: attempt,
              last_error: lastErrorMessage,
            })
            .eq('id', logId);
        }

        if (attempt < maxRetries) {
          const delayMs = 250 * Math.pow(2, attempt - 1);
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
      }
    }

    return false;
  }

  renderTemplate(title: string, bodyParagraphs: string[], ctaLabel?: string, ctaUrl?: string): string {
    const paragraphsHtml = bodyParagraphs
      .map((p) => `<p style="margin:0 0 14px;color:#d4d4d8;font-size:15px;line-height:1.65;">${escapeHtml(p)}</p>`)
      .join('');

    const ctaHtml =
      ctaLabel && ctaUrl
        ? `<div style="margin:26px 0 8px;">
             <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background:#e11d48;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:8px;letter-spacing:-0.01em;">
               ${escapeHtml(ctaLabel)} &rarr;
             </a>
           </div>`
        : '';

    return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  </head>
  <body style="margin:0;padding:40px 16px;background:#09090b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f4f4f5;">
    <div style="max-width:560px;margin:0 auto;background:#111114;border:1px solid #27272a;border-radius:12px;overflow:hidden;">
      <div style="height:3px;background:#e11d48;"></div>
      <div style="padding:28px 32px 20px;border-bottom:1px solid #222227;display:flex;align-items:center;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
          <tr>
            <td style="vertical-align:middle;">
              <span style="display:inline-block;width:28px;height:28px;line-height:28px;text-align:center;background:#e11d48;border-radius:6px;color:#ffffff;font-weight:700;font-size:14px;vertical-align:middle;">M</span>
              <span style="margin-left:10px;font-size:15px;font-weight:600;letter-spacing:-0.02em;color:#fafafa;vertical-align:middle;">MySanta</span>
            </td>
            <td align="right" style="vertical-align:middle;">
              <span style="font-size:11px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#71717a;border:1px solid #27272a;background:#18181b;padding:3px 8px;border-radius:999px;">CONFIDENTIAL</span>
            </td>
          </tr>
        </table>
      </div>
      <div style="padding:28px 32px;">
        <h1 style="margin:0 0 16px;font-size:21px;font-weight:600;letter-spacing:-0.02em;color:#fafafa;line-height:1.3;">
          ${escapeHtml(title)}
        </h1>
        ${paragraphsHtml}
        ${ctaHtml}
      </div>
      <div style="padding:18px 32px;background:#0c0c0f;border-top:1px solid #222227;">
        <p style="margin:0;color:#71717a;font-size:12px;line-height:1.5;">
          Automated notification from MySanta. Identities remain strictly confidential until the event reveal.
        </p>
      </div>
    </div>
  </body>
</html>`;
  }
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
