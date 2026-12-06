import type { FastifyInstance } from 'fastify';
import {
  addAssignmentMappingSchema,
  addExclusionSchema,
  csvImportSchema,
  selfAssignChildSchema,
} from '@mysanta/validation';
import type { PublicProfile } from '@mysanta/shared';
import type { AppContext } from '../app.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../lib/errors.js';
import {
  generateSecureDerangement,
  parseCsvMappings,
  validateAssignments,
} from '../lib/derangement.js';

export async function registerAssignmentRoutes(
  app: FastifyInstance,
  ctx: AppContext
): Promise<void> {
  const { admin, requireAuth, notificationService, auditService } = ctx;

  async function getConfirmedParticipants(eventId: string): Promise<PublicProfile[]> {
    const { data: rows } = await admin
      .from('event_participants')
      .select('profiles(id, username, display_name, avatar_url)')
      .eq('event_id', eventId)
      .eq('registration_status', 'confirmed');

    return (rows ?? [])
      .map((r) => {
        const p = r.profiles as unknown as {
          id: string;
          username: string;
          display_name: string;
          avatar_url: string | null;
        } | null;
        if (!p) return null;
        return {
          id: p.id,
          username: p.username,
          displayName: p.display_name,
          avatarUrl: p.avatar_url,
        };
      })
      .filter((x): x is PublicProfile => x !== null);
  }

  // Participant: Get MY assigned child ONLY
  app.get('/api/events/:eventId/my-assignment', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;

    const { data: event } = await admin
      .from('events')
      .select('id, name, mappings_published_at')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) throw new NotFoundError('Event not found.');

    const { data: assignment } = await admin
      .from('assignments')
      .select('child_user_id, published_at, child:profiles!assignments_child_user_id_fkey(id, username, display_name, avatar_url, gift_preferences)')
      .eq('event_id', eventId)
      .eq('santa_user_id', userId)
      .not('published_at', 'is', null)
      .maybeSingle();

    if (!assignment) {
      return { published: false, assignment: null };
    }

    const child = assignment.child as unknown as {
      id: string;
      username: string;
      display_name: string;
      avatar_url: string | null;
      gift_preferences: string | null;
    };

    return {
      published: true,
      assignment: {
        eventId: event.id,
        eventName: event.name,
        publishedAt: assignment.published_at,
        child: {
          id: child.id,
          username: child.username,
          displayName: child.display_name,
          avatarUrl: child.avatar_url,
          giftPreferences: child.gift_preferences ?? null,
        },
      },
    };
  });

  // Participant: Get MY Secret Santa (ONLY after organizer triggers reveal)
  app.get('/api/events/:eventId/my-santa', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;

    const { data: event } = await admin
      .from('events')
      .select('id, name, is_revealed, show_full_reveal, updated_at')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) throw new NotFoundError('Event not found.');

    if (!event.is_revealed) {
      throw new ForbiddenError('Secret Santa identities have not been revealed yet.');
    }

    const { data: membership } = await admin
      .from('event_participants')
      .select('registration_status')
      .eq('event_id', eventId)
      .eq('user_id', userId)
      .maybeSingle();

    if (membership?.registration_status !== 'confirmed' && event.is_revealed) {
      throw new ForbiddenError('You are not a confirmed participant in this event.');
    }

    const { data: myAssignment } = await admin
      .from('assignments')
      .select('santa:profiles!assignments_santa_user_id_fkey(id, username, display_name, avatar_url)')
      .eq('event_id', eventId)
      .eq('child_user_id', userId)
      .maybeSingle();

    const santa = myAssignment?.santa as unknown as {
      id: string;
      username: string;
      display_name: string;
      avatar_url: string | null;
    } | null;

    let fullReveal: Array<{ santa: PublicProfile; child: PublicProfile }> | undefined;
    if (event.show_full_reveal) {
      const { data: allRows } = await admin
        .from('assignments')
        .select(
          'santa:profiles!assignments_santa_user_id_fkey(id, username, display_name, avatar_url), child:profiles!assignments_child_user_id_fkey(id, username, display_name, avatar_url)'
        )
        .eq('event_id', eventId);

      fullReveal = (allRows ?? []).map((row) => {
        const s = row.santa as unknown as { id: string; username: string; display_name: string; avatar_url: string | null };
        const c = row.child as unknown as { id: string; username: string; display_name: string; avatar_url: string | null };
        return {
          santa: { id: s.id, username: s.username, displayName: s.display_name, avatarUrl: s.avatar_url },
          child: { id: c.id, username: c.username, displayName: c.display_name, avatarUrl: c.avatar_url },
        };
      });
    }

    return {
      revealed: true,
      mySanta: santa
        ? {
            eventId: event.id,
            eventName: event.name,
            revealedAt: event.updated_at,
            santa: {
              id: santa.id,
              username: santa.username,
              displayName: santa.display_name,
              avatarUrl: santa.avatar_url,
            },
          }
        : null,
      fullReveal,
    };
  });

  // Organizer: View all mappings & validation status
  app.get('/api/events/:eventId/assignments', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;

    const { data: event } = await admin
      .from('events')
      .select('id, organizer_id, mappings_published_at, assignment_mode')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) throw new NotFoundError('Event not found.');
    if (event.organizer_id !== userId) {
      throw new ForbiddenError('Only the event organizer can view assignment mappings.');
    }

    const participants = await getConfirmedParticipants(eventId);
    const { data: rows } = await admin
      .from('assignments')
      .select(
        'id, santa_user_id, child_user_id, published_at, santa:profiles!assignments_santa_user_id_fkey(id, username, display_name, avatar_url), child:profiles!assignments_child_user_id_fkey(id, username, display_name, avatar_url)'
      )
      .eq('event_id', eventId);

    const pairs = (rows ?? []).map((r) => {
      const s = r.santa as unknown as { id: string; username: string; display_name: string; avatar_url: string | null };
      const c = r.child as unknown as { id: string; username: string; display_name: string; avatar_url: string | null };
      return {
        id: r.id as string,
        santa: { id: s.id, username: s.username, displayName: s.display_name, avatarUrl: s.avatar_url },
        child: { id: c.id, username: c.username, displayName: c.display_name, avatarUrl: c.avatar_url },
        locked: Boolean(r.published_at),
      };
    });

    const validation = validateAssignments(
      participants,
      (rows ?? []).map((r) => ({
        santaUserId: r.santa_user_id as string,
        childUserId: r.child_user_id as string,
      }))
    );

    return {
      published: Boolean(event.mappings_published_at),
      publishedAt: event.mappings_published_at,
      assignmentMode: event.assignment_mode,
      pairs,
      validation,
    };
  });

  // Organizer: Add or update a pre-mapped assignment pair
  app.post('/api/events/:eventId/assignments', { preHandler: [requireAuth] }, async (request, reply) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;
    const input = addAssignmentMappingSchema.parse(request.body);

    const { data: event } = await admin
      .from('events')
      .select('id, organizer_id, mappings_published_at')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) throw new NotFoundError('Event not found.');
    if (event.organizer_id !== userId) throw new ForbiddenError('Organizer access required.');
    if (event.mappings_published_at) {
      throw new ConflictError('Assignments are locked after publication.');
    }
    const { data: myExisting } = await admin
      .from('assignments')
      .select('id, published_at')
      .eq('event_id', eventId)
      .eq('santa_user_id', userId)
      .maybeSingle();

    if (myExisting?.published_at) {
      throw new ConflictError('Your assignment is already locked.');
    }

    const participants = await getConfirmedParticipants(eventId);
    const participantIds = new Set(participants.map((p) => p.id));

    if (!participantIds.has(input.santaUserId) || !participantIds.has(input.childUserId)) {
      throw new ValidationError('Both Santa and child must be confirmed participants in this event.');
    }

    // Check if child is already assigned to a different Santa
    const { data: existingChild } = await admin
      .from('assignments')
      .select('id, santa_user_id')
      .eq('event_id', eventId)
      .eq('child_user_id', input.childUserId)
      .maybeSingle();

    if (existingChild && existingChild.santa_user_id !== input.santaUserId) {
      throw new ConflictError('That child is already assigned to another Secret Santa.');
    }

    // Upsert by (event_id, santa_user_id)
    const { data: saved, error } = await admin
      .from('assignments')
      .upsert(
        {
          event_id: eventId,
          santa_user_id: input.santaUserId,
          child_user_id: input.childUserId,
        },
        { onConflict: 'event_id,santa_user_id' }
      )
      .select('id')
      .single();

    if (error || !saved) {
      throw new ValidationError('Could not save assignment mapping.');
    }

    await auditService.log(eventId, userId, 'assignment.mapped', {
      santaUserId: input.santaUserId,
      childUserId: input.childUserId,
    });

    return reply.status(201).send({ id: saved.id });
  });

  // Organizer: Remove a single unpublished assignment
  app.delete(
    '/api/events/:eventId/assignments/:assignmentId',
    { preHandler: [requireAuth] },
    async (request) => {
      const { eventId, assignmentId } = request.params as {
        eventId: string;
        assignmentId: string;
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
        throw new ConflictError('Published assignments cannot be deleted.');
      }

      await admin
        .from('assignments')
        .delete()
        .eq('id', assignmentId)
        .eq('event_id', eventId);

      return { deleted: true };
    }
  );

  // Participant: View own pre-mapped draft selection (before publish)
  app.get('/api/events/:eventId/my-mapping', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;

    const { data: event } = await admin
      .from('events')
      .select('id, assignment_mode, mappings_published_at')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) throw new NotFoundError('Event not found.');

    const { data: membership } = await admin
      .from('event_participants')
      .select('registration_status')
      .eq('event_id', eventId)
      .eq('user_id', userId)
      .maybeSingle();

    if (membership?.registration_status !== 'confirmed') {
      throw new ForbiddenError('You must be a confirmed participant in this event.');
    }

    const { data: assignment } = await admin
      .from('assignments')
      .select(
        'published_at, child:profiles!assignments_child_user_id_fkey(id, username, display_name, avatar_url)'
      )
      .eq('event_id', eventId)
      .eq('santa_user_id', userId)
      .maybeSingle();

    const child = assignment?.child as unknown as {
      id: string;
      username: string;
      display_name: string;
      avatar_url: string | null;
    } | null;

    return {
      assignmentMode: event.assignment_mode,
      published: Boolean(event.mappings_published_at),
      locked: Boolean(assignment?.published_at),
      selectedChild: child
        ? {
            id: child.id,
            username: child.username,
            displayName: child.display_name,
            avatarUrl: child.avatar_url,
          }
        : null,
    };
  });

  // Participant: Self-assign their own child in pre_mapped mode (before publish)
  app.post('/api/events/:eventId/my-mapping', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;
    const input = selfAssignChildSchema.parse(request.body);

    const { data: event } = await admin
      .from('events')
      .select('id, assignment_mode, mappings_published_at')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) throw new NotFoundError('Event not found.');
    if (event.assignment_mode !== 'pre_mapped') {
      throw new ForbiddenError('Self-assignment is only enabled for pre-mapped events.');
    }
    if (event.mappings_published_at) {
      throw new ConflictError('Assignments are locked after publication.');
    }
    const { data: myExisting } = await admin
      .from('assignments')
      .select('id, published_at')
      .eq('event_id', eventId)
      .eq('santa_user_id', userId)
      .maybeSingle();

    if (myExisting?.published_at) {
      throw new ConflictError('Your assignment is already locked.');
    }
    if (input.childUserId === userId) {
      throw new ValidationError('You cannot assign yourself as your own child.');
    }

    const participants = await getConfirmedParticipants(eventId);
    const participantIds = new Set(participants.map((p) => p.id));

    if (!participantIds.has(userId)) {
      throw new ForbiddenError('You must be a confirmed participant in this event.');
    }
    if (!participantIds.has(input.childUserId)) {
      throw new ValidationError('Selected child is not a confirmed participant in this event.');
    }

    const { data: existingChild } = await admin
      .from('assignments')
      .select('id, santa_user_id')
      .eq('event_id', eventId)
      .eq('child_user_id', input.childUserId)
      .maybeSingle();

    if (existingChild && existingChild.santa_user_id !== userId) {
      throw new ConflictError('That participant has already been claimed by another Secret Santa.');
    }

    const { error } = await admin.from('assignments').upsert(
      {
        event_id: eventId,
        santa_user_id: userId,
        child_user_id: input.childUserId,
      },
      { onConflict: 'event_id,santa_user_id' }
    );

    if (error) {
      throw new ValidationError('Could not save your assigned child.');
    }

    await auditService.log(eventId, userId, 'assignment.self_mapped', {
      childUserId: input.childUserId,
    });

    const childProfile = participants.find((p) => p.id === input.childUserId)!;
    return { saved: true, selectedChild: childProfile };
  });

  // Participant: Lock own pre-mapped assignment & start sending tasks immediately
  app.post('/api/events/:eventId/my-mapping/lock', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;

    const { data: event } = await admin
      .from('events')
      .select('id, assignment_mode')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) throw new NotFoundError('Event not found.');
    if (event.assignment_mode !== 'pre_mapped') {
      throw new ForbiddenError('Self-locking is only available for pre-mapped events.');
    }

    const { data: assignment } = await admin
      .from('assignments')
      .select('id, published_at')
      .eq('event_id', eventId)
      .eq('santa_user_id', userId)
      .maybeSingle();

    if (!assignment) {
      throw new ValidationError('Please select your assigned child before locking.');
    }

    if (assignment.published_at) {
      return { locked: true, publishedAt: assignment.published_at };
    }

    const now = new Date().toISOString();
    const { error } = await admin
      .from('assignments')
      .update({ published_at: now })
      .eq('id', assignment.id);

    if (error) {
      throw new ValidationError('Could not lock your assignment.');
    }

    await auditService.log(eventId, userId, 'assignment.self_locked', { publishedAt: now });
    return { locked: true, publishedAt: now };
  });

  // Organizer: Automatic derangement generation (before publish)
  app.post(
    '/api/events/:eventId/assignments/generate',
    { preHandler: [requireAuth] },
    async (request) => {
      const { eventId } = request.params as { eventId: string };
      const userId = request.authUser!.id;

      const { data: event } = await admin
        .from('events')
        .select('id, organizer_id, mappings_published_at')
        .eq('id', eventId)
        .maybeSingle();

      if (!event) throw new NotFoundError('Event not found.');
      if (event.organizer_id !== userId) throw new ForbiddenError('Organizer access required.');
      if (event.mappings_published_at) {
        throw new ConflictError('Cannot regenerate assignments after publication.');
      }

      const participants = await getConfirmedParticipants(eventId);
      if (participants.length < 2) {
        throw new ValidationError(
          'At least 2 confirmed participants are required to generate Secret Santa assignments.'
        );
      }

      const { data: exclusionRows } = await admin
        .from('event_exclusions')
        .select('santa_user_id, excluded_child_user_id')
        .eq('event_id', eventId);

      const exclusions = (exclusionRows ?? []).map((ex) => ({
        santaUserId: ex.santa_user_id as string,
        excludedChildUserId: ex.excluded_child_user_id as string,
      }));

      let pairs;
      try {
        pairs = generateSecureDerangement(
          participants.map((p) => p.id),
          exclusions
        );
      } catch (err) {
        throw new ValidationError(
          err instanceof Error ? err.message : 'Unable to generate assignments with exclusions.'
        );
      }

      // Replace existing unpublished assignments
      await admin.from('assignments').delete().eq('event_id', eventId);

      const { error } = await admin.from('assignments').insert(
        pairs.map((p) => ({
          event_id: eventId,
          santa_user_id: p.santaUserId,
          child_user_id: p.childUserId,
        }))
      );

      if (error) {
        throw new ValidationError('Failed to store generated assignments.');
      }

      await admin
        .from('events')
        .update({ status: 'mapping_pending' })
        .eq('id', eventId);

      await auditService.log(eventId, userId, 'assignments.generated', {
        participantCount: participants.length,
      });

      return {
        generated: true,
        count: pairs.length,
      };
    }
  );

  // Organizer: CSV Import preview & commit
  app.post('/api/events/:eventId/assignments/csv', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;
    const input = csvImportSchema.parse(request.body);

    const { data: event } = await admin
      .from('events')
      .select('id, organizer_id, mappings_published_at')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) throw new NotFoundError('Event not found.');
    if (event.organizer_id !== userId) throw new ForbiddenError('Organizer access required.');
    if (event.mappings_published_at) {
      throw new ConflictError('Cannot import assignments after publication.');
    }

    const participants = await getConfirmedParticipants(eventId);
    const preview = parseCsvMappings(input.csvContent, participants);

    if (!input.commit) {
      return { committed: false, ...preview };
    }

    if (!preview.allValid) {
      throw new ValidationError('CSV contains validation errors and cannot be committed.', {
        summaryErrors: preview.summaryErrors,
        rows: preview.rows,
      });
    }

    await admin.from('assignments').delete().eq('event_id', eventId);
    const { error } = await admin.from('assignments').insert(
      preview.rows.map((r) => ({
        event_id: eventId,
        santa_user_id: r.santa!.id,
        child_user_id: r.child!.id,
      }))
    );

    if (error) {
      throw new ValidationError('Failed to commit CSV assignments.');
    }

    await auditService.log(eventId, userId, 'assignments.csv_imported', {
      rowCount: preview.rows.length,
    });

    return { committed: true, ...preview };
  });

  // Organizer: Publish final assignments atomically
  app.post(
    '/api/events/:eventId/assignments/publish',
    { preHandler: [requireAuth] },
    async (request) => {
      const { eventId } = request.params as { eventId: string };
      const userId = request.authUser!.id;

      const { data: event } = await admin
        .from('events')
        .select('id, name, organizer_id, mappings_published_at')
        .eq('id', eventId)
        .maybeSingle();

      if (!event) throw new NotFoundError('Event not found.');
      if (event.organizer_id !== userId) throw new ForbiddenError('Organizer access required.');
      if (event.mappings_published_at) {
        throw new ConflictError('Assignments have already been published.');
      }

      const participants = await getConfirmedParticipants(eventId);
      const { data: existingRows } = await admin
        .from('assignments')
        .select('santa_user_id, child_user_id')
        .eq('event_id', eventId);

      const validation = validateAssignments(
        participants,
        (existingRows ?? []).map((r) => ({
          santaUserId: r.santa_user_id as string,
          childUserId: r.child_user_id as string,
        }))
      );

      if (!validation.valid) {
        throw new ValidationError('Cannot publish incomplete or invalid assignments.', validation);
      }

      const { data: publishedAt, error: rpcError } = await admin.rpc(
        'publish_event_assignments',
        {
          p_event_id: eventId,
          p_actor_user_id: userId,
        }
      );

      if (rpcError) {
        throw new ValidationError(rpcError.message);
      }

      // Notify every participant that assignments are live (without revealing any mapping!)
      for (const p of participants) {
        await notificationService.notify({
          userId: p.id,
          eventId,
          type: 'assignment_published',
          title: `${event.name}: Assignments Published`,
          body: `Secret Santa assignments for "${event.name}" are now live! Log in to view your assigned child and send your first anonymous task.`,
          dedupKey: `assignment-published:${eventId}:${p.id}`,
          ctaPath: '/my-child',
        });
      }

      return { published: true, publishedAt };
    }
  );

  // Organizer: List exclusion rules
  app.get('/api/events/:eventId/exclusions', { preHandler: [requireAuth] }, async (request) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;

    const { data: event } = await admin.from('events').select('organizer_id').eq('id', eventId).maybeSingle();
    if (!event) throw new NotFoundError('Event not found.');
    if (event.organizer_id !== userId) throw new ForbiddenError('Organizer access required.');

    const { data: rows } = await admin
      .from('event_exclusions')
      .select('id, santa_user_id, excluded_child_user_id')
      .eq('event_id', eventId);

    const participants = await getConfirmedParticipants(eventId);
    const byId = new Map(participants.map((p) => [p.id, p]));

    const exclusions = (rows ?? [])
      .map((r) => {
        const santa = byId.get(r.santa_user_id as string);
        const excludedChild = byId.get(r.excluded_child_user_id as string);
        if (!santa || !excludedChild) return null;
        return { id: r.id as string, santa, excludedChild };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return { exclusions };
  });

  // Organizer: Add exclusion rule
  app.post('/api/events/:eventId/exclusions', { preHandler: [requireAuth] }, async (request, reply) => {
    const { eventId } = request.params as { eventId: string };
    const userId = request.authUser!.id;
    const input = addExclusionSchema.parse(request.body);

    const { data: event } = await admin
      .from('events')
      .select('organizer_id, mappings_published_at')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) throw new NotFoundError('Event not found.');
    if (event.organizer_id !== userId) throw new ForbiddenError('Organizer access required.');
    if (event.mappings_published_at) {
      throw new ConflictError('Cannot modify exclusion rules after publication.');
    }

    const { data: created, error } = await admin
      .from('event_exclusions')
      .upsert(
        {
          event_id: eventId,
          santa_user_id: input.santaUserId,
          excluded_child_user_id: input.excludedChildUserId,
        },
        { onConflict: 'event_id,santa_user_id,excluded_child_user_id' }
      )
      .select('id')
      .single();

    if (error || !created) {
      throw new ValidationError('Could not save exclusion rule.');
    }

    return reply.status(201).send({ id: created.id });
  });

  // Organizer: Delete exclusion rule
  app.delete('/api/events/:eventId/exclusions/:exclusionId', { preHandler: [requireAuth] }, async (request) => {
    const { eventId, exclusionId } = request.params as { eventId: string; exclusionId: string };
    const userId = request.authUser!.id;

    const { data: event } = await admin
      .from('events')
      .select('organizer_id, mappings_published_at')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) throw new NotFoundError('Event not found.');
    if (event.organizer_id !== userId) throw new ForbiddenError('Organizer access required.');
    if (event.mappings_published_at) {
      throw new ConflictError('Cannot modify exclusion rules after publication.');
    }

    await admin.from('event_exclusions').delete().eq('id', exclusionId).eq('event_id', eventId);
    return { deleted: true };
  });
}
