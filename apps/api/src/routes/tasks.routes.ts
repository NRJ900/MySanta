import type { FastifyInstance } from 'fastify';
import { createTaskSchema, updateTaskStatusSchema } from '@mysanta/validation';
import type { RecipientTaskDTO, SentTaskDTO, TaskCategory, TaskStatus } from '@mysanta/shared';
import type { AppContext } from '../app.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../lib/errors.js';

export async function registerTaskRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  const { admin, requireAuth, notificationService, auditService } = ctx;

  async function getUnreadCounts(taskIds: string[], viewerUserId: string): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (taskIds.length === 0) return counts;

    const { data: convs } = await admin
      .from('conversations')
      .select('id, task_id')
      .in('task_id', taskIds);

    if (!convs || convs.length === 0) return counts;

    const convToTask = new Map(convs.map((c) => [c.id as string, c.task_id as string]));
    const convIds = convs.map((c) => c.id as string);

    const { data: unreadMsgs } = await admin
      .from('messages')
      .select('conversation_id')
      .in('conversation_id', convIds)
      .neq('author_user_id', viewerUserId)
      .is('read_at', null);

    for (const m of unreadMsgs ?? []) {
      const tid = convToTask.get(m.conversation_id as string);
      if (tid) counts.set(tid, (counts.get(tid) ?? 0) + 1);
    }
    return counts;
  }

  // Create a task for my assigned child (sender derived strictly from authenticated session)
  app.post('/api/events/:eventId/tasks', { preHandler: [requireAuth] }, async (request, reply) => {
    const { eventId } = request.params as { eventId: string };
    const santaUserId = request.authUser!.id;
    const input = createTaskSchema.parse(request.body);

    const { data: assignment } = await admin
      .from('assignments')
      .select('id, child_user_id, published_at, events(id, name)')
      .eq('event_id', eventId)
      .eq('santa_user_id', santaUserId)
      .not('published_at', 'is', null)
      .maybeSingle();

    if (!assignment) {
      throw new ForbiddenError(
        'You do not have a published Secret Santa assignment in this event.'
      );
    }

    const initialStatus: TaskStatus = input.sendImmediately ? 'sent' : 'draft';

    const { data: task, error: taskError } = await admin
      .from('tasks')
      .insert({
        event_id: eventId,
        assignment_id: assignment.id,
        title: input.title,
        description: input.description,
        category: input.category,
        status: initialStatus,
        deadline: input.deadline ?? null,
        attachment_url: input.attachmentUrl ?? null,
      })
      .select('*')
      .single();

    if (taskError || !task) {
      throw new ValidationError('Failed to create task.');
    }

    // Create associated conversation
    await admin.from('conversations').insert({
      task_id: task.id,
      event_id: eventId,
    });

    if (initialStatus === 'sent') {
      await notificationService.notify({
        userId: assignment.child_user_id as string,
        eventId,
        type: 'new_task',
        title: 'You have received a new Secret Santa task!',
        body: 'Your Secret Santa has sent you a challenge. Log in to view your task.',
        dedupKey: `new-task:${task.id}`,
        emailSubject: 'You have received a new Secret Santa task!',
        emailBodyParagraphs: [
          'You have a new task waiting for you in MySanta.',
          'Your Secret Santa has sent you a challenge.',
          'Log in to view your task.',
        ],
        ctaLabel: 'View Your Task',
        ctaPath: `/tasks/${task.id}`,
      });
    }

    await auditService.log(eventId, santaUserId, 'task.created', {
      taskId: task.id,
      status: initialStatus,
    });

    return reply.status(201).send({ taskId: task.id, status: task.status });
  });

  // List tasks I sent as Secret Santa
  app.get('/api/tasks/sent', { preHandler: [requireAuth] }, async (request) => {
    const userId = request.authUser!.id;
    const { eventId } = request.query as { eventId?: string };

    let assignmentQuery = admin
      .from('assignments')
      .select(
        'id, event_id, child:profiles!assignments_child_user_id_fkey(id, username, display_name, avatar_url), events(name)'
      )
      .eq('santa_user_id', userId)
      .not('published_at', 'is', null);

    if (eventId) {
      assignmentQuery = assignmentQuery.eq('event_id', eventId);
    }

    const { data: assignments } = await assignmentQuery;
    if (!assignments || assignments.length === 0) {
      return { tasks: [] };
    }

    const assignmentIds = assignments.map((a) => a.id as string);
    const assignmentMap = new Map(assignments.map((a) => [a.id as string, a]));

    const { data: taskRows } = await admin
      .from('tasks')
      .select('*')
      .in('assignment_id', assignmentIds)
      .order('created_at', { ascending: false });

    const unreadMap = await getUnreadCounts(
      (taskRows ?? []).map((t) => t.id as string),
      userId
    );

    const tasks: SentTaskDTO[] = (taskRows ?? []).map((t) => {
      const a = assignmentMap.get(t.assignment_id as string)!;
      const child = a.child as unknown as {
        id: string;
        username: string;
        display_name: string;
        avatar_url: string | null;
      };
      const ev = a.events as unknown as { name: string };
      return {
        id: t.id,
        eventId: t.event_id,
        eventName: ev?.name ?? 'Event',
        title: t.title,
        description: t.description,
        category: t.category as TaskCategory,
        status: t.status as TaskStatus,
        deadline: t.deadline,
        attachmentUrl: t.attachment_url,
        recipient: {
          id: child.id,
          username: child.username,
          displayName: child.display_name,
          avatarUrl: child.avatar_url,
        },
        unreadCount: unreadMap.get(t.id as string) ?? 0,
        createdAt: t.created_at,
        completedAt: t.completed_at,
      };
    });

    return { tasks };
  });

  // List tasks I received from my Anonymous Santa (STRICTLY SANITIZED)
  app.get('/api/tasks/received', { preHandler: [requireAuth] }, async (request) => {
    const userId = request.authUser!.id;
    const { eventId } = request.query as { eventId?: string };

    let assignmentQuery = admin
      .from('assignments')
      .select('id, event_id, events(name)')
      .eq('child_user_id', userId)
      .not('published_at', 'is', null);

    if (eventId) {
      assignmentQuery = assignmentQuery.eq('event_id', eventId);
    }

    const { data: assignments } = await assignmentQuery;
    if (!assignments || assignments.length === 0) {
      return { tasks: [] };
    }

    const assignmentIds = assignments.map((a) => a.id as string);
    const assignmentMap = new Map(assignments.map((a) => [a.id as string, a]));

    const { data: taskRows } = await admin
      .from('tasks')
      .select('id, event_id, assignment_id, title, description, category, status, deadline, attachment_url, created_at, completed_at')
      .in('assignment_id', assignmentIds)
      .neq('status', 'draft')
      .order('created_at', { ascending: false });

    const unreadMap = await getUnreadCounts(
      (taskRows ?? []).map((t) => t.id as string),
      userId
    );

    const tasks: RecipientTaskDTO[] = (taskRows ?? []).map((t) => {
      const a = assignmentMap.get(t.assignment_id as string)!;
      const ev = a.events as unknown as { name: string };
      return {
        id: t.id,
        eventId: t.event_id,
        eventName: ev?.name ?? 'Event',
        title: t.title,
        description: t.description,
        category: t.category as TaskCategory,
        status: t.status as TaskStatus,
        deadline: t.deadline,
        attachmentUrl: t.attachment_url,
        senderLabel: 'Anonymous Santa',
        unreadCount: unreadMap.get(t.id as string) ?? 0,
        createdAt: t.created_at,
        completedAt: t.completed_at,
      };
    });

    return { tasks };
  });

  // Get single task details (sanitized based on role)
  app.get('/api/tasks/:taskId', { preHandler: [requireAuth] }, async (request) => {
    const { taskId } = request.params as { taskId: string };
    const userId = request.authUser!.id;

    const { data: task } = await admin
      .from('tasks')
      .select(
        '*, assignments!inner(id, santa_user_id, child_user_id, published_at, child:profiles!assignments_child_user_id_fkey(id, username, display_name, avatar_url)), events(name)'
      )
      .eq('id', taskId)
      .maybeSingle();

    if (!task) throw new NotFoundError('Task not found.');

    const assignment = task.assignments as unknown as {
      id: string;
      santa_user_id: string;
      child_user_id: string;
      published_at: string | null;
      child: { id: string; username: string; display_name: string; avatar_url: string | null };
    };
    const ev = task.events as unknown as { name: string };

    const isSanta = assignment.santa_user_id === userId;
    const isChild = assignment.child_user_id === userId;

    if (!isSanta && !isChild) {
      throw new ForbiddenError('You do not have permission to view this task.');
    }

    if (isChild && task.status === 'draft') {
      throw new NotFoundError('Task not found.');
    }

    const unreadMap = await getUnreadCounts([task.id as string], userId);
    const unreadCount = unreadMap.get(task.id as string) ?? 0;

    if (isSanta) {
      const dto: SentTaskDTO = {
        id: task.id,
        eventId: task.event_id,
        eventName: ev?.name ?? 'Event',
        title: task.title,
        description: task.description,
        category: task.category as TaskCategory,
        status: task.status as TaskStatus,
        deadline: task.deadline,
        attachmentUrl: task.attachment_url,
        recipient: {
          id: assignment.child.id,
          username: assignment.child.username,
          displayName: assignment.child.display_name,
          avatarUrl: assignment.child.avatar_url,
        },
        unreadCount,
        createdAt: task.created_at,
        completedAt: task.completed_at,
      };
      return { role: 'santa' as const, task: dto };
    }

    // Recipient view: strictly sanitized!
    const dto: RecipientTaskDTO = {
      id: task.id,
      eventId: task.event_id,
      eventName: ev?.name ?? 'Event',
      title: task.title,
      description: task.description,
      category: task.category as TaskCategory,
      status: task.status as TaskStatus,
      deadline: task.deadline,
      attachmentUrl: task.attachment_url,
      senderLabel: 'Anonymous Santa',
      unreadCount,
      createdAt: task.created_at,
      completedAt: task.completed_at,
    };

    return { role: 'child' as const, task: dto };
  });

  // Update task status
  app.patch('/api/tasks/:taskId/status', { preHandler: [requireAuth] }, async (request) => {
    const { taskId } = request.params as { taskId: string };
    const userId = request.authUser!.id;
    const input = updateTaskStatusSchema.parse(request.body);

    const { data: task } = await admin
      .from('tasks')
      .select('id, event_id, title, status, assignments!inner(santa_user_id, child_user_id)')
      .eq('id', taskId)
      .maybeSingle();

    if (!task) throw new NotFoundError('Task not found.');

    const assignment = task.assignments as unknown as {
      santa_user_id: string;
      child_user_id: string;
    };

    const isSanta = assignment.santa_user_id === userId;
    const isChild = assignment.child_user_id === userId;

    if (!isSanta && !isChild) {
      throw new ForbiddenError('You do not have permission to update this task.');
    }

    if (isChild && !['in_progress', 'completed'].includes(input.status)) {
      throw new ForbiddenError('Recipients can only mark tasks as in progress or completed.');
    }

    if (isSanta && !['sent', 'cancelled'].includes(input.status)) {
      throw new ForbiddenError('Santas can only send draft tasks or cancel tasks.');
    }

    if (task.status === 'cancelled' || task.status === 'completed') {
      throw new ConflictError(`Task is already ${task.status}.`);
    }

    const updates: Record<string, unknown> = { status: input.status };
    if (input.status === 'completed') {
      updates['completed_at'] = new Date().toISOString();
    }

    const { data: updated, error } = await admin
      .from('tasks')
      .update(updates)
      .eq('id', taskId)
      .select('id, status, completed_at')
      .single();

    if (error || !updated) {
      throw new ValidationError('Failed to update task status.');
    }

    if (input.status === 'completed') {
      await notificationService.notify({
        userId: assignment.santa_user_id,
        eventId: task.event_id,
        type: 'task_completed',
        title: `Task completed: ${task.title}`,
        body: `Your assigned child has completed the task "${task.title}".`,
        dedupKey: `task-completed:${task.id}`,
        ctaPath: `/tasks/${task.id}`,
      });
    } else if (input.status === 'sent' && task.status === 'draft') {
      await notificationService.notify({
        userId: assignment.child_user_id,
        eventId: task.event_id,
        type: 'new_task',
        title: 'You have received a new Secret Santa task!',
        body: 'Your Secret Santa has sent you a challenge. Log in to view your task.',
        dedupKey: `new-task:${task.id}`,
        emailSubject: 'You have received a new Secret Santa task!',
        emailBodyParagraphs: [
          'You have a new task waiting for you in MySanta.',
          'Your Secret Santa has sent you a challenge.',
          'Log in to view your task.',
        ],
        ctaLabel: 'View Your Task',
        ctaPath: `/tasks/${task.id}`,
      });
    }

    return { task: updated };
  });
}
