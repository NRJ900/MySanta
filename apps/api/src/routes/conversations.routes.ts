import type { FastifyInstance } from 'fastify';
import { sendMessageSchema } from '@mysanta/validation';
import type { AnonymousMessageDTO } from '@mysanta/shared';
import type { AppContext } from '../app.js';
import { decryptMessage, encryptMessage } from '../lib/crypto.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../lib/errors.js';

export async function registerConversationRoutes(
  app: FastifyInstance,
  ctx: AppContext
): Promise<void> {
  const { admin, env, requireAuth, notificationService } = ctx;
  const encryptionSecret = env.MESSAGE_ENCRYPTION_KEY || env.SESSION_SECRET;

  // Get anonymous conversation messages for a task
  app.get('/api/tasks/:taskId/messages', { preHandler: [requireAuth] }, async (request) => {
    const { taskId } = request.params as { taskId: string };
    const userId = request.authUser!.id;

    const { data: task } = await admin
      .from('tasks')
      .select(
        'id, event_id, status, assignments!inner(santa_user_id, child_user_id, child:profiles!assignments_child_user_id_fkey(display_name)), conversations(id)'
      )
      .eq('id', taskId)
      .maybeSingle();

    if (!task) throw new NotFoundError('Task not found.');

    const assignment = task.assignments as unknown as {
      santa_user_id: string;
      child_user_id: string;
      child: { display_name: string };
    };

    const isSanta = assignment.santa_user_id === userId;
    const isChild = assignment.child_user_id === userId;

    if (!isSanta && !isChild) {
      throw new ForbiddenError('You are not authorized to view this conversation.');
    }

    if (isChild && task.status === 'draft') {
      throw new NotFoundError('Task not found.');
    }

    const conv = task.conversations as unknown as { id: string } | Array<{ id: string }> | null;
    const conversationId = Array.isArray(conv) ? conv[0]?.id : conv?.id;

    if (!conversationId) {
      return { messages: [] };
    }

    const { data: rows } = await admin
      .from('messages')
      .select('id, conversation_id, author_user_id, content, created_at, read_at')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });

    // Mark unread messages from the opposite party as read
    await admin
      .from('messages')
      .update({ read_at: new Date().toISOString() })
      .eq('conversation_id', conversationId)
      .neq('author_user_id', userId)
      .is('read_at', null);

    // Map to strictly anonymized DTOs — NEVER expose author_user_id!
    const messages: AnonymousMessageDTO[] = (rows ?? []).map((m) => {
      const isMine = m.author_user_id === userId;
      let senderLabel: string;
      if (isChild) {
        senderLabel = isMine ? 'You' : 'Anonymous Santa';
      } else {
        senderLabel = isMine ? 'You (Anonymous Santa)' : assignment.child.display_name;
      }

      return {
        id: m.id,
        conversationId: m.conversation_id,
        taskId,
        senderLabel,
        isMine,
        content: decryptMessage(m.content as string, encryptionSecret),
        createdAt: m.created_at,
        readAt: m.read_at,
      };
    });

    return { messages };
  });

  // Post an anonymous reply
  app.post('/api/tasks/:taskId/messages', { preHandler: [requireAuth] }, async (request, reply) => {
    const { taskId } = request.params as { taskId: string };
    const userId = request.authUser!.id;
    const input = sendMessageSchema.parse(request.body);

    const { data: task } = await admin
      .from('tasks')
      .select(
        'id, event_id, title, status, assignments!inner(santa_user_id, child_user_id, child:profiles!assignments_child_user_id_fkey(display_name)), conversations(id)'
      )
      .eq('id', taskId)
      .maybeSingle();

    if (!task) throw new NotFoundError('Task not found.');

    const assignment = task.assignments as unknown as {
      santa_user_id: string;
      child_user_id: string;
      child: { display_name: string };
    };

    const isSanta = assignment.santa_user_id === userId;
    const isChild = assignment.child_user_id === userId;

    if (!isSanta && !isChild) {
      throw new ForbiddenError('You are not authorized to reply in this conversation.');
    }

    if (isChild && task.status === 'draft') {
      throw new NotFoundError('Task not found.');
    }

    const conv = task.conversations as unknown as { id: string } | Array<{ id: string }> | null;
    let conversationId = Array.isArray(conv) ? conv[0]?.id : conv?.id;

    if (!conversationId) {
      const { data: createdConv } = await admin
        .from('conversations')
        .insert({ task_id: taskId, event_id: task.event_id })
        .select('id')
        .single();
      conversationId = createdConv?.id;
    }

    if (!conversationId) {
      throw new ValidationError('Could not initialize conversation.');
    }

    const encryptedContent = encryptMessage(input.content, encryptionSecret);

    const { data: msg, error } = await admin
      .from('messages')
      .insert({
        conversation_id: conversationId,
        author_user_id: userId,
        content: encryptedContent,
      })
      .select('id, conversation_id, content, created_at, read_at')
      .single();

    if (error || !msg) {
      throw new ValidationError('Failed to send message.');
    }

    // Notify the opposite party without leaking Santa's identity
    const recipientUserId = isSanta ? assignment.child_user_id : assignment.santa_user_id;
    ctx.realtimeService.emit(recipientUserId, 'task_message', { taskId });

    await notificationService.notify({
      userId: recipientUserId,
      eventId: task.event_id,
      type: 'new_reply',
      title: isSanta
        ? 'New reply from Anonymous Santa'
        : `New reply on "${task.title}"`,
      body: isSanta
        ? 'Your Secret Santa sent a new message on your task. Log in to read and reply.'
        : `${assignment.child.display_name} replied to your Secret Santa task "${task.title}".`,
      emailSubject: 'New anonymous message in MySanta',
      emailBodyParagraphs: [
        'You have a new message waiting in your MySanta task conversation.',
        'Log in to view and reply.',
      ],
      ctaPath: `/tasks/${taskId}`,
    });

    const dto: AnonymousMessageDTO = {
      id: msg.id,
      conversationId: msg.conversation_id,
      taskId,
      senderLabel: isChild ? 'You' : 'You (Anonymous Santa)',
      isMine: true,
      content: input.content,
      createdAt: msg.created_at,
      readAt: msg.read_at,
    };

    return reply.status(201).send({ message: dto });
  });
}
