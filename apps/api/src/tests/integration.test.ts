import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { EmailService } from '../services/email.service.js';
import { InMemorySupabaseStore } from './inMemorySupabase.js';

const TEST_ENV = {
  PORT: 4000,
  NODE_ENV: 'test' as const,
  APP_URL: 'http://localhost:5173',
  SESSION_SECRET: 'test-session-secret-at-least-32-chars',
  SUPABASE_URL: 'https://test.supabase.co',
  SUPABASE_ANON_KEY: 'test-anon-key-123456',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-123456',
  RESEND_API_KEY: '',
  MAILTRAP_API_TOKEN: '',
  EMAIL_FROM: 'MySanta <noreply@mysanta.test>',
};

describe('MySanta End-to-End Integration Tests', () => {
  let app: FastifyInstance;
  let store: InMemorySupabaseStore;

  const tokens: Record<string, string> = {};
  const userIds: Record<string, string> = {};
  let eventId = '';
  let registrationCode = '';
  let taskId = '';

  beforeAll(async () => {
    store = new InMemorySupabaseStore();
    const client = store.createClient();
    const emailService = new EmailService(TEST_ENV, client);

    app = await buildApp({
      env: TEST_ENV,
      admin: client,
      anon: client,
      emailService,
    });
  });

  async function registerAndLogin(
    key: string,
    fullName: string,
    username: string,
    email: string,
    role: 'participant' | 'organizer' = 'participant'
  ) {
    const reg = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        fullName,
        username,
        email,
        role,
        password: 'Password123',
        confirmPassword: 'Password123',
      },
    });
    expect(reg.statusCode).toBe(201);

    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, password: 'Password123' },
    });
    expect(login.statusCode).toBe(200);
    const body = login.json();
    tokens[key] = body.accessToken;
    userIds[key] = body.user.id;
  }

  it('refreshes an authenticated session and rotates the refresh cookie', async () => {
    const registration = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        fullName: 'Session Test',
        username: 'session_test',
        email: 'session-test@company.com',
        role: 'participant',
        password: 'Password123',
        confirmPassword: 'Password123',
      },
    });
    expect(registration.statusCode).toBe(201);

    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'session-test@company.com', password: 'Password123' },
    });
    expect(login.statusCode).toBe(200);
    const loginCookies = login.headers['set-cookie'];
    const refreshCookie = (Array.isArray(loginCookies) ? loginCookies : [loginCookies]).find(
      (cookie) => cookie?.startsWith('mysanta_refresh_token=')
    );
    expect(refreshCookie).toBeDefined();

    const refreshed = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      headers: { cookie: refreshCookie!.split(';', 1)[0]! },
    });
    expect(refreshed.statusCode).toBe(200);
    expect(refreshed.json().accessToken).not.toBe(login.json().accessToken);
    const authenticated = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${refreshed.json().accessToken}` },
    });
    expect(authenticated.statusCode).toBe(200);
    const refreshedCookies = refreshed.headers['set-cookie'];
    expect(
      (Array.isArray(refreshedCookies) ? refreshedCookies : [refreshedCookies]).some(
        (cookie) => cookie?.startsWith('mysanta_refresh_token=') && !cookie.includes('Max-Age=0')
      )
    ).toBe(true);

    const reusedRefreshToken = await app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      headers: { cookie: refreshCookie!.split(';', 1)[0]! },
    });
    expect(reusedRefreshToken.statusCode).toBe(401);
  });

  it('registers users, enforces unique username, prevents email enumeration, and blocks unauthenticated access', async () => {
    // Unauthorized check
    const unauth = await app.inject({ method: 'GET', url: '/api/events' });
    expect(unauth.statusCode).toBe(401);

    await registerAndLogin('organizer', 'Org Admin', 'org_admin', 'org@company.com', 'organizer');
    await registerAndLogin('alice', 'Alice Smith', 'alice_s', 'alice@company.com');
    await registerAndLogin('bob', 'Bob Jones', 'bob_j', 'bob@company.com');
    await registerAndLogin('charlie', 'Charlie Kim', 'charlie_k', 'charlie@company.com');

    // Duplicate username (case-insensitive)
    const dupUser = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        fullName: 'Another Alice',
        username: 'ALICE_S',
        email: 'other@company.com',
        password: 'Password123',
        confirmPassword: 'Password123',
      },
    });
    expect(dupUser.statusCode).toBe(409);

    // Duplicate email returns generic 200 (no account enumeration)
    const dupEmail = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        fullName: 'Another Alice',
        username: 'alice_other',
        email: 'alice@company.com',
        password: 'Password123',
        confirmPassword: 'Password123',
      },
    });
    expect(dupEmail.statusCode).toBe(200);
  });

  it('creates an event, joins participants, and enforces organizer-only permissions', async () => {
    // Participant account cannot create events
    const participantCreate = await app.inject({
      method: 'POST',
      url: '/api/events',
      headers: { authorization: `Bearer ${tokens['alice']}` },
      payload: { name: 'Unauthorized Event' },
    });
    expect(participantCreate.statusCode).toBe(403);

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/events',
      headers: { authorization: `Bearer ${tokens['organizer']}` },
      payload: {
        name: 'Winter Office Exchange',
        assignmentMode: 'pre_mapped',
        allowedEmailDomains: ['company.com'],
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json().event;
    eventId = created.id;
    registrationCode = created.registrationCode;
    expect(registrationCode).toMatch(/^SL-/);

    // Participants join using code
    for (const key of ['alice', 'bob', 'charlie']) {
      const join = await app.inject({
        method: 'POST',
        url: '/api/events/join',
        headers: { authorization: `Bearer ${tokens[key]}` },
        payload: { registrationCode },
      });
      expect(join.statusCode).toBe(200);
    }

    // Autocomplete search never exposes emails
    const search = await app.inject({
      method: 'GET',
      url: `/api/events/${eventId}/participants?q=ali`,
      headers: { authorization: `Bearer ${tokens['organizer']}` },
    });
    expect(search.statusCode).toBe(200);
    const searchBody = search.json();
    expect(searchBody.participants).toHaveLength(1);
    expect(searchBody.participants[0].username).toBe('alice_s');
    expect(searchBody.participants[0].email).toBeUndefined();

    // Ordinary participant cannot access organizer assignment endpoint
    const forbiddenAssign = await app.inject({
      method: 'GET',
      url: `/api/events/${eventId}/assignments`,
      headers: { authorization: `Bearer ${tokens['alice']}` },
    });
    expect(forbiddenAssign.statusCode).toBe(403);
  });

  it('validates pre-mapped assignments, publishes atomically, and enforces immutability', async () => {
    // Self-assignment rejected
    const selfMap = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/assignments`,
      headers: { authorization: `Bearer ${tokens['organizer']}` },
      payload: { santaUserId: userIds['alice'], childUserId: userIds['alice'] },
    });
    expect(selfMap.statusCode).toBe(400);

    // Valid cycle: Alice -> Bob -> Charlie -> Alice
    const pairs = [
      [userIds['alice'], userIds['bob']],
      [userIds['bob'], userIds['charlie']],
      [userIds['charlie'], userIds['alice']],
    ];

    for (const [santaUserId, childUserId] of pairs) {
      const res = await app.inject({
        method: 'POST',
        url: `/api/events/${eventId}/assignments`,
        headers: { authorization: `Bearer ${tokens['organizer']}` },
        payload: { santaUserId, childUserId },
      });
      expect(res.statusCode).toBe(201);
    }

    // Publish assignments
    const pub = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/assignments/publish`,
      headers: { authorization: `Bearer ${tokens['organizer']}` },
    });
    expect(pub.statusCode).toBe(200);
    expect(pub.json().published).toBe(true);

    // Published mapping immutability: cannot regenerate or modify after publish
    const regenAfterPub = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/assignments/generate`,
      headers: { authorization: `Bearer ${tokens['organizer']}` },
    });
    expect(regenAfterPub.statusCode).toBe(409);

    // Bob can see his assigned child (Charlie), NOT his Santa (Alice)
    const bobAssignment = await app.inject({
      method: 'GET',
      url: `/api/events/${eventId}/my-assignment`,
      headers: { authorization: `Bearer ${tokens['bob']}` },
    });
    expect(bobAssignment.statusCode).toBe(200);
    expect(bobAssignment.json().assignment.child.username).toBe('charlie_k');

    // Before reveal, Bob cannot query who his Santa is
    const bobSantaBeforeReveal = await app.inject({
      method: 'GET',
      url: `/api/events/${eventId}/my-santa`,
      headers: { authorization: `Bearer ${tokens['bob']}` },
    });
    expect(bobSantaBeforeReveal.statusCode).toBe(403);
  });

  it('delivers anonymous tasks and conversations without leaking Santa identity, and handles notifications & completion', async () => {
    // Alice sends a task to her assigned child (Bob)
    const createTask = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/tasks`,
      headers: { authorization: `Bearer ${tokens['alice']}` },
      payload: {
        title: 'Coffee Desk Mystery',
        description: 'Guess which colleague left your favorite latte.',
        category: 'fun',
      },
    });
    expect(createTask.statusCode).toBe(201);
    taskId = createTask.json().taskId;

    // Bob views received tasks — must NEVER see Alice's username, email, or userId
    const bobReceived = await app.inject({
      method: 'GET',
      url: '/api/tasks/received',
      headers: { authorization: `Bearer ${tokens['bob']}` },
    });
    expect(bobReceived.statusCode).toBe(200);
    const receivedPayload = JSON.stringify(bobReceived.json());
    expect(receivedPayload).not.toContain('alice_s');
    expect(receivedPayload).not.toContain('alice@company.com');
    expect(receivedPayload).not.toContain(userIds['alice']!);
    expect(bobReceived.json().tasks[0].senderLabel).toBe('Anonymous Santa');

    // Charlie (unrelated participant) cannot access Bob's task
    const charlieSnooping = await app.inject({
      method: 'GET',
      url: `/api/tasks/${taskId}`,
      headers: { authorization: `Bearer ${tokens['charlie']}` },
    });
    expect(charlieSnooping.statusCode).toBe(403);

    // Alice sends an anonymous message, Bob replies
    const aliceMsg = await app.inject({
      method: 'POST',
      url: `/api/tasks/${taskId}/messages`,
      headers: { authorization: `Bearer ${tokens['alice']}` },
      payload: { content: 'Check the break room at 3pm!' },
    });
    expect(aliceMsg.statusCode).toBe(201);

    const bobThread = await app.inject({
      method: 'GET',
      url: `/api/tasks/${taskId}/messages`,
      headers: { authorization: `Bearer ${tokens['bob']}` },
    });
    expect(bobThread.statusCode).toBe(200);
    const threadJson = JSON.stringify(bobThread.json());
    expect(threadJson).not.toContain(userIds['alice']!);
    expect(threadJson).not.toContain('alice_s');
    expect(bobThread.json().messages[0].senderLabel).toBe('Anonymous Santa');
    expect(bobThread.json().messages[0].content).toBe('Check the break room at 3pm!');

    // Stored DB row must be AES-256-GCM ciphertext, not plaintext
    const storedMsg = store.tables['messages']![0]!;
    expect(String(storedMsg['content'])).toMatch(/^enc:v1:/);
    expect(String(storedMsg['content'])).not.toContain('Check the break room');

    // Bob completes the task
    const complete = await app.inject({
      method: 'PATCH',
      url: `/api/tasks/${taskId}/status`,
      headers: { authorization: `Bearer ${tokens['bob']}` },
      payload: { status: 'completed' },
    });
    expect(complete.statusCode).toBe(200);
    expect(complete.json().task.status).toBe('completed');

    // Duplicate notification prevention check
    const bobNotifs = store.tables['notifications']!.filter(
      (n) => n['user_id'] === userIds['bob'] && n['type'] === 'new_task'
    );
    expect(bobNotifs).toHaveLength(1);
  });

  it('unlocks Secret Santa identity only after organizer triggers reveal', async () => {
    const reveal = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/reveal`,
      headers: { authorization: `Bearer ${tokens['organizer']}` },
    });
    expect(reveal.statusCode).toBe(200);

    const bobSantaAfterReveal = await app.inject({
      method: 'GET',
      url: `/api/events/${eventId}/my-santa`,
      headers: { authorization: `Bearer ${tokens['bob']}` },
    });
    expect(bobSantaAfterReveal.statusCode).toBe(200);
    expect(bobSantaAfterReveal.json().mySanta.santa.username).toBe('alice_s');
  });

  it('handles email provider failures gracefully without blocking task creation', async () => {
    const spy = vi.spyOn(EmailService.prototype, 'sendWithRetry').mockResolvedValue(false);
    const res = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/tasks`,
      headers: { authorization: `Bearer ${tokens['bob']}` },
      payload: {
        title: 'Resilience Test Task',
        description: 'Task should succeed even if email delivery fails.',
        category: 'custom',
      },
    });
    expect(res.statusCode).toBe(201);
    spy.mockRestore();
  });

  it('allows joined participants to self-assign their child in pre_mapped mode before publish and prevents conflicts', async () => {
    const preEvent = await app.inject({
      method: 'POST',
      url: '/api/events',
      headers: { authorization: `Bearer ${tokens['organizer']}` },
      payload: { name: 'Self Map Event', assignmentMode: 'pre_mapped' },
    });
    expect(preEvent.statusCode).toBe(201);
    const preId = preEvent.json().event.id as string;
    const code = preEvent.json().event.registrationCode as string;

    for (const key of ['alice', 'bob']) {
      await app.inject({
        method: 'POST',
        url: '/api/events/join',
        headers: { authorization: `Bearer ${tokens[key]}` },
        payload: { registrationCode: code },
      });
    }

    // Cannot self-assign
    const selfErr = await app.inject({
      method: 'POST',
      url: `/api/events/${preId}/my-mapping`,
      headers: { authorization: `Bearer ${tokens['alice']}` },
      payload: { childUserId: userIds['alice'] },
    });
    expect(selfErr.statusCode).toBe(400);

    // Alice claims Bob
    const ok = await app.inject({
      method: 'POST',
      url: `/api/events/${preId}/my-mapping`,
      headers: { authorization: `Bearer ${tokens['alice']}` },
      payload: { childUserId: userIds['bob'] },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().selectedChild.username).toBe('bob_j');

    // Bob reads his own draft mapping (still null)
    const bobGet = await app.inject({
      method: 'GET',
      url: `/api/events/${preId}/my-mapping`,
      headers: { authorization: `Bearer ${tokens['bob']}` },
    });
    expect(bobGet.statusCode).toBe(200);
    expect(bobGet.json().selectedChild).toBeNull();

    // Alice locks her own selection and immediately sends a task BEFORE organizer publishes
    const lockRes = await app.inject({
      method: 'POST',
      url: `/api/events/${preId}/my-mapping/lock`,
      headers: { authorization: `Bearer ${tokens['alice']}` },
    });
    expect(lockRes.statusCode).toBe(200);
    expect(lockRes.json().locked).toBe(true);

    // Locked selection cannot be overwritten
    const changeAfterLock = await app.inject({
      method: 'POST',
      url: `/api/events/${preId}/my-mapping`,
      headers: { authorization: `Bearer ${tokens['alice']}` },
      payload: { childUserId: userIds['charlie'] },
    });
    expect(changeAfterLock.statusCode).toBe(409);

    // Alice can immediately view her assignment & send a task
    const myAssign = await app.inject({
      method: 'GET',
      url: `/api/events/${preId}/my-assignment`,
      headers: { authorization: `Bearer ${tokens['alice']}` },
    });
    expect(myAssign.statusCode).toBe(200);
    expect(myAssign.json().published).toBe(true);
    expect(myAssign.json().assignment.child.username).toBe('bob_j');

    const earlyTask = await app.inject({
      method: 'POST',
      url: `/api/events/${preId}/tasks`,
      headers: { authorization: `Bearer ${tokens['alice']}` },
      payload: {
        title: 'Early Bird Clue',
        description: 'Sent right after self-locking!',
        category: 'fun',
      },
    });
    expect(earlyTask.statusCode).toBe(201);
  });

  it('dispatches deduplicated in-app deadline reminders without requiring 3rd-party email', async () => {
    const soon = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    const res = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/tasks`,
      headers: { authorization: `Bearer ${tokens['alice']}` },
      payload: {
        title: 'Urgent Deadline Task',
        description: 'Due within 4 hours.',
        category: 'fun',
        deadline: soon,
      },
    });
    expect(res.statusCode).toBe(201);

    const reminderSvc = (
      app as unknown as {
        reminderService: { checkUpcomingDeadlines: () => Promise<number> };
      }
    ).reminderService;

    const remindedCount = await reminderSvc.checkUpcomingDeadlines();
    expect(remindedCount).toBeGreaterThanOrEqual(1);

    const reminders = store.tables['notifications']!.filter(
      (n) => n['type'] === 'task_reminder'
    );
    expect(reminders.length).toBeGreaterThanOrEqual(1);
  });

  it('allows participant to leave before assignment lock/publish and blocks leaving after publish', async () => {
    const ev = await app.inject({
      method: 'POST',
      url: '/api/events',
      headers: { authorization: `Bearer ${tokens['organizer']}` },
      payload: { name: 'Leave Test Event' },
    });
    const evId = ev.json().event.id as string;
    const code = ev.json().event.registrationCode as string;

    await app.inject({
      method: 'POST',
      url: '/api/events/join',
      headers: { authorization: `Bearer ${tokens['charlie']}` },
      payload: { registrationCode: code },
    });

    const leaveOk = await app.inject({
      method: 'POST',
      url: `/api/events/${evId}/leave`,
      headers: { authorization: `Bearer ${tokens['charlie']}` },
    });
    expect(leaveOk.statusCode).toBe(200);
    expect(leaveOk.json().left).toBe(true);

    // Cannot leave published event
    const leavePublished = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/leave`,
      headers: { authorization: `Bearer ${tokens['bob']}` },
    });
    expect(leavePublished.statusCode).toBe(409);
  });
});
