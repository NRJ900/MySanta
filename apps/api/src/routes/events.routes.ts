import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  createEventSchema,
  eventAnnouncementSchema,
  inviteParticipantSchema,
  joinEventSchema,
  updateEventSchema,
} from '@mysanta/validation';
import type { AppContext } from '../app.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../lib/errors.js';
import { requireVerifiedEmail } from '../middleware/auth.js';

function generateRegistrationCode(): string {
  return `SL-${randomBytes(3).toString('hex').toUpperCase()}`;
}

export async function registerEventRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  const { admin, env, requireAuth, notificationService, auditService } = ctx;

  // List events the authenticated user organizes or participates in
  app.get('/api/events', { preHandler: [requireAuth] }, async (request) => {
    const userId = request.authUser!.id;

    const { data: memberships } = await admin
      .from('event_participants')
      .select('event_id, registration_status')
      .eq('user_id', userId)
      .eq('registration_status', 'confirmed');

    const memberEventIds = (memberships ?? []).map((m) => m.event_id as string);

    let query = admin
      .from('events')
      .select('*')
      .order('created_at', { ascending: false });

    if (memberEventIds.length > 0) {
      query = query.or(`organizer_id.eq.${userId},id.in.(${memberEventIds.join(',')})`);
    } else {
      query = query.eq('organizer_id', userId);
    }

    const { data: events, error } = await query;
    if (error) {
      throw new ValidationError('Failed to fetch events');
    }

    const eventIds = (events ?? []).map((e) => e.id as string);
    const countMap = new Map<string, number>();

    if (eventIds.length > 0) {
      const { data: participantRows } = await admin
        .from('event_participants')
        .select('event_id')
        .in('event_id', eventIds)
        .eq('registration_status', 'confirmed');

      for (const row of participantRows ?? []) {
        const eid = row.event_id as string;
        countMap.set(eid, (countMap.get(eid) ?? 0) + 1);
      }
    }

    const memberSet = new Set(memberEventIds);

    return {
      events: (events ?? []).map((e) => ({
        id: e.id,
        name: e.name,
        description: e.description,
        organizerId: e.organizer_id,
        isOrganizer: e.organizer_id === userId,
        isParticipant: memberSet.has(e.id),
        status: e.status,
        assignmentMode: e.assignment_mode,
        startDate: e.start_date,
        endDate: e.end_date,
        registrationDeadline: e.registration_deadline,
        taskDeadline: e.task_deadline,
        revealDate: e.reveal_date,
        isRevealed: e.is_revealed,
        participantCount: countMap.get(e.id) ?? 0,
        maxParticipants: e.max_participants,
        registrationCode: e.organizer_id === userId ? e.registration_code : null,
        createdAt: e.created_at,
      })),
    };
  });

  // Create a new Secret Santa event (organizer accounts only)
  app.post('/api/events', { preHandler: [requireAuth, requireVerifiedEmail] }, async (request, reply) => {
    if (request.authUser!.profile.role !== 'organizer') {
      throw new ForbiddenError('Only organizer accounts can create events.');
    }
    const input = createEventSchema.parse(request.body);
    const userId = request.authUser!.id;
    const registrationCode = generateRegistrationCode();

    const { data: created, error } = await admin
      .from('events')
      .insert({
        name: input.name,
        description: input.description ?? null,
        organizer_id: userId,
        start_date: input.startDate ?? null,
        end_date: input.endDate ?? null,
        registration_deadline: input.registrationDeadline ?? null,
        task_deadline: input.taskDeadline ?? null,
        reveal_date: input.revealDate ?? null,
        assignment_mode: input.assignmentMode,
        status: 'registration_open',
        max_participants: input.maxParticipants ?? null,
        allowed_email_domains: input.allowedEmailDomains,
        invite_only: input.inviteOnly,
        show_full_reveal: input.showFullReveal,
        registration_code: registrationCode,
      })
      .select('*')
      .single();

    if (error || !created) {
      throw new ValidationError('Could not create event.');
    }

    await auditService.log(created.id, userId, 'event.created', {
      name: created.name,
      assignmentMode: created.assignment_mode,
    });

    return reply.status(201).send({
      event: {
        id: created.id,
        name: created.name,
        description: created.description,
        organizerId: created.organizer_id,
        isOrganizer: true,
        isParticipant: false,
        status: created.status,
        assignmentMode: created.assignment_mode,
        startDate: created.start_date,
        endDate: created.end_date,
        registrationDeadline: created.registration_deadline,
        taskDeadline: created.task_deadline,
        revealDate: created.reveal_date,
        isRevealed: created.is_revealed,
        participantCount: 0,
        maxParticipants: created.max_participants,
        registrationCode: created.registration_code,
        createdAt: created.created_at,
      },
    });
  });

  // Get single event detail
  app.get('/api/events/:eventId', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;

    const { data: event } = await admin
      .from('events')
      .select('*')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) {
      throw new NotFoundError('Event not found.');
    }

    const { data: membership } = await admin
      .from('event_participants')
      .select('registration_status')
      .eq('event_id', eventId)
      .eq('user_id', userId)
      .maybeSingle();

    const isOrganizer = event.organizer_id === userId;
    const isParticipant = membership?.registration_status === 'confirmed';

    if (!isOrganizer && !isParticipant) {
      throw new ForbiddenError('You do not have access to this event.');
    }

    const { count } = await admin
      .from('event_participants')
      .select('id', { count: 'exact', head: true })
      .eq('event_id', eventId)
      .eq('registration_status', 'confirmed');

    return {
      event: {
        id: event.id,
        name: event.name,
        description: event.description,
        organizerId: event.organizer_id,
        isOrganizer,
        isParticipant,
        status: event.status,
        assignmentMode: event.assignment_mode,
        startDate: event.start_date,
        endDate: event.end_date,
        registrationDeadline: event.registration_deadline,
        taskDeadline: event.task_deadline,
        revealDate: event.reveal_date,
        isRevealed: event.is_revealed,
        showFullReveal: event.show_full_reveal,
        participantCount: count ?? 0,
        maxParticipants: event.max_participants,
        allowedEmailDomains: event.allowed_email_domains ?? [],
        inviteOnly: event.invite_only,
        registrationCode: isOrganizer ? event.registration_code : null,
        myRegistrationStatus: membership?.registration_status ?? null,
        mappingsPublishedAt: event.mappings_published_at,
        createdAt: event.created_at,
      },
    };
  });

  // Update event settings (organizer only)
  app.patch('/api/events/:eventId', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;
    const input = updateEventSchema.parse(request.body);

    const { data: event } = await admin
      .from('events')
      .select('*')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) throw new NotFoundError('Event not found.');
    if (event.organizer_id !== userId) {
      throw new ForbiddenError('Only the event organizer can update event settings.');
    }

    const updates: Record<string, unknown> = {};
    if (input.name !== undefined) updates['name'] = input.name;
    if (input.description !== undefined) updates['description'] = input.description;
    if (input.startDate !== undefined) updates['start_date'] = input.startDate;
    if (input.endDate !== undefined) updates['end_date'] = input.endDate;
    if (input.registrationDeadline !== undefined) updates['registration_deadline'] = input.registrationDeadline;
    if (input.taskDeadline !== undefined) updates['task_deadline'] = input.taskDeadline;
    if (input.revealDate !== undefined) updates['reveal_date'] = input.revealDate;
    if (input.assignmentMode !== undefined) {
      if (event.mappings_published_at) {
        throw new ConflictError('Cannot change assignment mode after mappings have been published.');
      }
      updates['assignment_mode'] = input.assignmentMode;
    }
    if (input.status !== undefined) updates['status'] = input.status;
    if (input.maxParticipants !== undefined) updates['max_participants'] = input.maxParticipants;
    if (input.allowedEmailDomains !== undefined) updates['allowed_email_domains'] = input.allowedEmailDomains;
    if (input.inviteOnly !== undefined) updates['invite_only'] = input.inviteOnly;
    if (input.showFullReveal !== undefined) updates['show_full_reveal'] = input.showFullReveal;

    const { data: updated, error } = await admin
      .from('events')
      .update(updates)
      .eq('id', eventId)
      .select('*')
      .single();

    if (error || !updated) {
      throw new ValidationError('Failed to update event.');
    }

    await auditService.log(eventId, userId, 'event.updated', { fields: Object.keys(updates) });
    return { event: updated };
  });

  // Join an event via registration code or invitation token
  app.post('/api/events/join', { preHandler: [requireAuth, requireVerifiedEmail] }, async (request) => {
    const input = joinEventSchema.parse(request.body);
    const user = request.authUser!;

    if (!input.registrationCode && !input.inviteToken) {
      throw new ValidationError('Provide either a registration code or an invitation token.');
    }

    let event: Record<string, unknown> | null = null;
    let invitationId: string | null = null;

    if (input.inviteToken) {
      const { data: invite } = await admin
        .from('event_invitations')
        .select('id, event_id, email, status')
        .eq('token', input.inviteToken)
        .maybeSingle();

      if (!invite || invite.status !== 'pending') {
        throw new NotFoundError('Invalid or already used invitation link.');
      }
      if (invite.email.toLowerCase() !== user.email.toLowerCase()) {
        throw new ForbiddenError('This invitation was issued for a different email address.');
      }

      invitationId = invite.id;
      const { data: ev } = await admin.from('events').select('*').eq('id', invite.event_id).single();
      event = ev;
    } else if (input.registrationCode) {
      const { data: ev } = await admin
        .from('events')
        .select('*')
        .eq('registration_code', input.registrationCode.toUpperCase())
        .maybeSingle();
      event = ev;
    }

    if (!event) {
      throw new NotFoundError('Event not found or registration code is invalid.');
    }

    const eventId = event['id'] as string;
    const status = event['status'] as string;
    const inviteOnly = Boolean(event['invite_only']);
    const allowedDomains = (event['allowed_email_domains'] as string[] | null) ?? [];
    const maxParticipants = event['max_participants'] as number | null;
    const registrationDeadline = event['registration_deadline'] as string | null;

    if (status !== 'registration_open' && status !== 'draft') {
      throw new ConflictError('Registration for this event is closed.');
    }

    if (inviteOnly && !invitationId) {
      throw new ForbiddenError('This event is invitation-only.');
    }

    if (registrationDeadline && new Date(registrationDeadline) < new Date()) {
      throw new ConflictError('The registration deadline for this event has passed.');
    }

    if (allowedDomains.length > 0) {
      const userDomain = user.email.split('@')[1]?.toLowerCase() ?? '';
      if (!allowedDomains.some((d) => d.toLowerCase() === userDomain)) {
        throw new ForbiddenError(
          `Your email domain (@${userDomain}) is not permitted for this event.`
        );
      }
    }

    const { data: existingMember } = await admin
      .from('event_participants')
      .select('id, registration_status')
      .eq('event_id', eventId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (existingMember?.registration_status === 'confirmed') {
      throw new ConflictError('You are already registered for this event.');
    }

    if (maxParticipants !== null) {
      const { count } = await admin
        .from('event_participants')
        .select('id', { count: 'exact', head: true })
        .eq('event_id', eventId)
        .eq('registration_status', 'confirmed');

      if ((count ?? 0) >= maxParticipants) {
        throw new ConflictError('This event has reached its maximum participant limit.');
      }
    }

    await admin.from('event_participants').upsert(
      {
        event_id: eventId,
        user_id: user.id,
        registration_status: 'confirmed',
      },
      { onConflict: 'event_id,user_id' }
    );

    if (invitationId) {
      await admin
        .from('event_invitations')
        .update({ status: 'accepted', accepted_at: new Date().toISOString() })
        .eq('id', invitationId);
    }

    await auditService.log(eventId, user.id, 'participant.joined', {
      via: invitationId ? 'invitation' : 'registration_code',
    });

    await notificationService.notify({
      userId: user.id,
      eventId,
      type: 'registration_confirmed',
      title: `Joined ${event['name'] as string}`,
      body: `Your registration for "${event['name'] as string}" is confirmed.`,
      dedupKey: `reg-confirmed:${eventId}:${user.id}`,
      ctaPath: `/events/${eventId}`,
    });

    return {
      joined: true,
      eventId,
      eventName: event['name'],
    };
  });

  // Preview an invitation link
  app.get('/api/events/invite/:token', async (request) => {
    const { token } = request.params as { token: string };
    const { data: invite } = await admin
      .from('event_invitations')
      .select('id, event_id, status, events(id, name, description, status, registration_deadline)')
      .eq('token', token)
      .maybeSingle();

    if (!invite) {
      throw new NotFoundError('Invitation not found.');
    }

    return { invitation: invite };
  });

  // Organizer invites participant by email
  app.post('/api/events/:eventId/invitations', { preHandler: [requireAuth] }, async (request, reply) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;
    const input = inviteParticipantSchema.parse(request.body);

    const { data: event } = await admin
      .from('events')
      .select('id, name, organizer_id, allowed_email_domains')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) throw new NotFoundError('Event not found.');
    if (event.organizer_id !== userId) {
      throw new ForbiddenError('Only the event organizer can send invitations.');
    }

    const allowedDomains = (event.allowed_email_domains as string[] | null) ?? [];
    if (allowedDomains.length > 0) {
      const domain = input.email.split('@')[1]?.toLowerCase() ?? '';
      if (!allowedDomains.some((d) => d.toLowerCase() === domain)) {
        throw new ValidationError(`Email domain @${domain} is not in the event's allowed domains.`);
      }
    }

    const token = randomBytes(24).toString('hex');
    const { data: invite, error } = await admin
      .from('event_invitations')
      .upsert(
        {
          event_id: eventId,
          email: input.email,
          token,
          invited_by: userId,
          status: 'pending',
        },
        { onConflict: 'event_id,email' }
      )
      .select('*')
      .single();

    if (error || !invite) {
      throw new ValidationError('Failed to create invitation.');
    }

    // Send invitation email via EmailService
    const inviteUrl = `${env.APP_URL}/invite/${token}`;
    const html = ctx.emailService.renderTemplate(
      `You're invited to ${event.name}`,
      [
        `You have been invited to join the Secret Santa event "${event.name}" on MySanta.`,
        'Click the button below to accept your invitation and join the exchange.',
      ],
      'Accept Invitation',
      inviteUrl
    );
    void ctx.emailService.sendWithRetry({
      userId,
      to: input.email,
      subject: `Invitation to ${event.name} on MySanta`,
      text: `You have been invited to join "${event.name}" on MySanta.\n\nAccept here: ${inviteUrl}`,
      html,
    });

    await auditService.log(eventId, userId, 'invitation.sent', { invitedEmail: input.email });

    return reply.status(201).send({ invitation: invite });
  });

  app.get('/api/events/:eventId/invitations', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;

    const { data: event } = await admin.from('events').select('organizer_id').eq('id', eventId).maybeSingle();
    if (!event) throw new NotFoundError('Event not found.');
    if (event.organizer_id !== userId) throw new ForbiddenError('Organizer access required.');

    const { data: invitations } = await admin
      .from('event_invitations')
      .select('id, email, token, status, created_at, accepted_at')
      .eq('event_id', eventId)
      .order('created_at', { ascending: false });

    return { invitations: invitations ?? [] };
  });

  // Participant list & autocomplete search (NEVER exposes email addresses!)
  app.get('/api/events/:eventId/participants', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const { q } = request.query as { q?: string };
    const userId = request.authUser!.id;

    const { data: event } = await admin.from('events').select('organizer_id').eq('id', eventId).maybeSingle();
    if (!event) throw new NotFoundError('Event not found.');

    const isOrganizer = event.organizer_id === userId;
    if (!isOrganizer) {
      const { data: membership } = await admin
        .from('event_participants')
        .select('registration_status')
        .eq('event_id', eventId)
        .eq('user_id', userId)
        .maybeSingle();

      if (membership?.registration_status !== 'confirmed') {
        throw new ForbiddenError('You must be a confirmed participant or organizer.');
      }
    }

    const { data: rows } = await admin
      .from('event_participants')
      .select('id, user_id, registration_status, joined_at, profiles(id, username, display_name, avatar_url)')
      .eq('event_id', eventId)
      .eq('registration_status', 'confirmed')
      .order('joined_at', { ascending: true });

    let participants = (rows ?? [])
      .map((r) => {
        const p = r.profiles as unknown as {
          id: string;
          username: string;
          display_name: string;
          avatar_url: string | null;
        } | null;
        if (!p) return null;
        return {
          id: r.id as string,
          userId: p.id,
          username: p.username,
          displayName: p.display_name,
          avatarUrl: p.avatar_url,
          registrationStatus: r.registration_status as string,
          joinedAt: r.joined_at as string,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (q && q.trim().length > 0) {
      const term = q.trim().toLowerCase();
      participants = participants.filter(
        (p) =>
          p.username.toLowerCase().includes(term) ||
          p.displayName.toLowerCase().includes(term)
      );
    }

    return { participants };
  });

  // Remove a participant before assignment publication (organizer only)
  app.delete(
    '/api/events/:eventId/participants/:participantUserId',
    { preHandler: [requireAuth] },
    async (request) => {
      const { eventId, participantUserId } = request.params as {
        eventId: string;
        participantUserId: string;
      };
      const userId = request.authUser!.id;

      const { data: event } = await admin
        .from('events')
        .select('organizer_id, mappings_published_at')
        .eq('id', eventId)
        .maybeSingle();

      if (!event) throw new NotFoundError('Event not found.');
      if (event.organizer_id !== userId) throw new ForbiddenError('Organizer access required.');
      if (event.mappings_published_at) {
        throw new ConflictError('Cannot remove participants after assignments have been published.');
      }

      await admin
        .from('assignments')
        .delete()
        .eq('event_id', eventId)
        .or(`santa_user_id.eq.${participantUserId},child_user_id.eq.${participantUserId}`);

      await admin
        .from('event_participants')
        .delete()
        .eq('event_id', eventId)
        .eq('user_id', participantUserId);

      await auditService.log(eventId, userId, 'participant.removed', {
        removedUserId: participantUserId,
      });

      return { removed: true };
    }
  );

  // Participant leaves an event before mappings are published or locked
  app.post('/api/events/:eventId/leave', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;

    const { data: event } = await admin
      .from('events')
      .select('id, mappings_published_at')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) throw new NotFoundError('Event not found.');
    if (event.mappings_published_at) {
      throw new ConflictError('Cannot leave an event after assignments have been published.');
    }

    const { data: membership } = await admin
      .from('event_participants')
      .select('id, registration_status')
      .eq('event_id', eventId)
      .eq('user_id', userId)
      .maybeSingle();

    if (!membership || membership.registration_status !== 'confirmed') {
      throw new NotFoundError('You are not a confirmed participant in this event.');
    }

    const { data: lockedAssignment } = await admin
      .from('assignments')
      .select('id')
      .eq('event_id', eventId)
      .or(`santa_user_id.eq.${userId},child_user_id.eq.${userId}`)
      .not('published_at', 'is', null)
      .maybeSingle();

    if (lockedAssignment) {
      throw new ConflictError('Cannot leave after your assignment has been locked.');
    }

    await admin
      .from('assignments')
      .delete()
      .eq('event_id', eventId)
      .or(`santa_user_id.eq.${userId},child_user_id.eq.${userId}`);

    await admin
      .from('event_exclusions')
      .delete()
      .eq('event_id', eventId)
      .or(`santa_user_id.eq.${userId},excluded_child_user_id.eq.${userId}`);

    await admin
      .from('event_participants')
      .delete()
      .eq('event_id', eventId)
      .eq('user_id', userId);

    await auditService.log(eventId, userId, 'participant.left', {});
    return { left: true };
  });

  // Organizer sends an event-wide announcement
  app.post('/api/events/:eventId/announcements', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;
    const input = eventAnnouncementSchema.parse(request.body);

    const { data: event } = await admin
      .from('events')
      .select('id, name, organizer_id')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) throw new NotFoundError('Event not found.');
    if (event.organizer_id !== userId) throw new ForbiddenError('Organizer access required.');

    const { data: participants } = await admin
      .from('event_participants')
      .select('user_id')
      .eq('event_id', eventId)
      .eq('registration_status', 'confirmed');

    for (const p of participants ?? []) {
      await notificationService.notify({
        userId: p.user_id as string,
        eventId,
        type: 'event_announcement',
        title: `[${event.name}] ${input.title}`,
        body: input.body,
        ctaPath: `/events/${eventId}`,
      });
    }

    await auditService.log(eventId, userId, 'event.announcement', { title: input.title });
    return { sentCount: participants?.length ?? 0 };
  });

  // Organizer analytics (aggregate counts only — never exposes assignments)
  app.get('/api/events/:eventId/analytics', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;

    const { data: event } = await admin
      .from('events')
      .select('id, organizer_id, mappings_published_at')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) throw new NotFoundError('Event not found.');
    if (event.organizer_id !== userId) throw new ForbiddenError('Organizer access required.');

    const [participantsRes, invitesRes, assignmentsRes, tasksRes] = await Promise.all([
      admin
        .from('event_participants')
        .select('id', { count: 'exact', head: true })
        .eq('event_id', eventId)
        .eq('registration_status', 'confirmed'),
      admin
        .from('event_invitations')
        .select('id', { count: 'exact', head: true })
        .eq('event_id', eventId)
        .eq('status', 'pending'),
      admin
        .from('assignments')
        .select('id', { count: 'exact', head: true })
        .eq('event_id', eventId),
      admin.from('tasks').select('status').eq('event_id', eventId),
    ]);

    const taskRows = tasksRes.data ?? [];
    const totalTasks = taskRows.length;
    const completedTasks = taskRows.filter((t) => t.status === 'completed').length;
    const inProgressTasks = taskRows.filter((t) => t.status === 'in_progress').length;
    const pendingTasks = taskRows.filter((t) =>
      ['sent', 'received'].includes(t.status as string)
    ).length;

    return {
      analytics: {
        eventId,
        totalParticipants: participantsRes.count ?? 0,
        pendingInvitations: invitesRes.count ?? 0,
        assignmentMappedCount: assignmentsRes.count ?? 0,
        mappingsPublished: Boolean(event.mappings_published_at),
        totalTasks,
        completedTasks,
        pendingTasks,
        inProgressTasks,
      },
    };
  });

  // Organizer audit logs (paginated)
  app.get('/api/events/:eventId/audit-logs', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;
    const query = request.query as { limit?: string; offset?: string };
    const limit = Math.min(Math.max(Number(query.limit) || 30, 1), 100);
    const offset = Math.max(Number(query.offset) || 0, 0);

    const { data: event } = await admin.from('events').select('organizer_id').eq('id', eventId).maybeSingle();
    if (!event) throw new NotFoundError('Event not found.');
    if (event.organizer_id !== userId) throw new ForbiddenError('Organizer access required.');

    const { data: logs } = await admin
      .from('audit_logs')
      .select('id, event_id, actor_user_id, action, metadata, created_at, profiles(username)')
      .eq('event_id', eventId)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit);

    const rows = logs ?? [];
    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;

    return {
      logs: sliced.map((l) => ({
        id: l.id,
        eventId: l.event_id,
        actorUserId: l.actor_user_id,
        actorUsername: (l.profiles as unknown as { username?: string } | null)?.username ?? 'unknown',
        action: l.action,
        metadata: l.metadata ?? {},
        createdAt: l.created_at,
      })),
      hasMore,
    };
  });

  // Trigger final identity reveal (organizer only)
  app.post('/api/events/:eventId/reveal', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;

    const { data: event } = await admin
      .from('events')
      .select('id, name, organizer_id, mappings_published_at, is_revealed')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) throw new NotFoundError('Event not found.');
    if (event.organizer_id !== userId) throw new ForbiddenError('Organizer access required.');
    if (!event.mappings_published_at) {
      throw new ConflictError('Cannot reveal identities before assignments are published.');
    }
    if (event.is_revealed) {
      return { revealed: true, alreadyRevealed: true };
    }

    await admin
      .from('events')
      .update({ is_revealed: true, status: 'completed' })
      .eq('id', eventId);

    const { data: participants } = await admin
      .from('event_participants')
      .select('user_id')
      .eq('event_id', eventId)
      .eq('registration_status', 'confirmed');

    for (const p of participants ?? []) {
      await notificationService.notify({
        userId: p.user_id as string,
        eventId,
        type: 'identity_reveal',
        title: `${event.name}: Secret Santas Revealed!`,
        body: `The final reveal for "${event.name}" is now live. Log in to see who your Secret Santa was!`,
        dedupKey: `reveal:${eventId}:${p.user_id}`,
        ctaPath: `/events/${eventId}`,
      });
    }

    await auditService.log(eventId, userId, 'event.revealed', {});
    return { revealed: true };
  });

  // Organizer: Anonymized event-level task progress overview (never exposes Santa or Child)
  app.get('/api/events/:eventId/tasks-overview', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;

    const { data: event } = await admin.from('events').select('organizer_id').eq('id', eventId).maybeSingle();
    if (!event) throw new NotFoundError('Event not found.');
    if (event.organizer_id !== userId) throw new ForbiddenError('Organizer access required.');

    const { data: tasks } = await admin
      .from('tasks')
      .select('id, title, category, status, deadline, created_at, completed_at')
      .eq('event_id', eventId)
      .neq('status', 'draft')
      .order('created_at', { ascending: false });

    const items = (tasks ?? []).map((t) => ({
      id: t.id,
      title: t.title,
      category: t.category,
      status: t.status,
      deadline: t.deadline,
      createdAt: t.created_at,
      completedAt: t.completed_at,
    }));

    return { tasks: items };
  });
}
