import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmailService } from './email.service.js';
import { InMemorySupabaseStore } from '../tests/inMemorySupabase.js';

const BASE_ENV = {
  PORT: 4000,
  NODE_ENV: 'test' as const,
  APP_URL: 'http://localhost:5173',
  SESSION_SECRET: 'test-session-secret-at-least-32-chars',
  SUPABASE_URL: 'https://test.supabase.co',
  SUPABASE_ANON_KEY: 'test-anon-key-123456',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-123456',
  RESEND_API_KEY: '',
  MAILTRAP_API_TOKEN: 'mt-test-token-123',
  EMAIL_FROM: 'MySanta <noreply@nrj900.me>',
};

describe('EmailService (Mailtrap)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends transactional email via Mailtrap API and logs delivery status', async () => {
    const store = new InMemorySupabaseStore();
    const client = store.createClient();
    const svc = new EmailService(BASE_ENV, client);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, message_ids: ['mt-msg-001'] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const ok = await svc.sendWithRetry({
      userId: '11111111-1111-4111-8111-111111111111',
      to: 'recipient@example.com',
      subject: 'You have received a new Secret Santa task!',
      text: 'Log in to view your task.',
      html: '<p>Log in to view your task.</p>',
      category: 'New Task',
    });

    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://send.api.mailtrap.io/api/send');
    expect((init?.headers as Record<string, string>)['Authorization']).toBe(
      'Bearer mt-test-token-123'
    );

    const body = JSON.parse(String(init?.body));
    expect(body.from).toEqual({ email: 'noreply@nrj900.me', name: 'MySanta' });
    expect(body.to).toEqual([{ email: 'recipient@example.com' }]);
    expect(body.category).toBe('New Task');

    const log = store.tables['email_delivery_logs']![0]!;
    expect(log['status']).toBe('sent');
    expect(log['provider_message_id']).toBe('mt-msg-001');
  });

  it('retries on transient Mailtrap failure and succeeds on retry', async () => {
    const store = new InMemorySupabaseStore();
    const client = store.createClient();
    const svc = new EmailService(BASE_ENV, client);

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('Temporary error', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, message_ids: ['mt-msg-002'] }), {
          status: 200,
        })
      );

    const ok = await svc.sendWithRetry({
      userId: '11111111-1111-4111-8111-111111111111',
      to: 'recipient@example.com',
      subject: 'Retry test',
      text: 'Hello',
      html: '<p>Hello</p>',
    });

    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const log = store.tables['email_delivery_logs']![0]!;
    expect(log['status']).toBe('sent');
    expect(log['retry_count']).toBe(1);
  });
});
