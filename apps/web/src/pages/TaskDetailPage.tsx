import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Lock, Send } from 'lucide-react';
import type { AnonymousMessageDTO, RecipientTaskDTO, SentTaskDTO } from '@mysanta/shared';
import { apiRequest, ApiClientError } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Badge, Card } from '../components/ui/Primitives';
import { Button } from '../components/ui/Button';
import { cn, formatDate, formatDateTime } from '../lib/utils';

export function TaskDetailPage() {
  const { taskId } = useParams<{ taskId: string }>();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const { data: taskData, isLoading } = useQuery({
    queryKey: ['task', taskId],
    queryFn: () =>
      apiRequest<{ role: 'santa' | 'child'; task: SentTaskDTO | RecipientTaskDTO }>(
        `/api/tasks/${taskId}`
      ),
    enabled: Boolean(taskId),
  });

  const { data: messagesData } = useQuery({
    queryKey: ['task-messages', taskId],
    queryFn: () =>
      apiRequest<{ messages: AnonymousMessageDTO[] }>(`/api/tasks/${taskId}/messages`),
    enabled: Boolean(taskId),
    refetchInterval: 8000,
  });

  const handleStatusChange = async (status: 'in_progress' | 'completed' | 'cancelled' | 'sent') => {
    setUpdatingStatus(true);
    try {
      await apiRequest(`/api/tasks/${taskId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast(`Task marked as ${status.replace('_', ' ')}`, 'success');
      void queryClient.invalidateQueries({ queryKey: ['task', taskId] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Failed to update status', 'error');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim()) return;
    setSending(true);
    try {
      await apiRequest(`/api/tasks/${taskId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ content: replyText.trim() }),
      });
      setReplyText('');
      void queryClient.invalidateQueries({ queryKey: ['task-messages', taskId] });
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Failed to send reply', 'error');
    } finally {
      setSending(false);
    }
  };

  if (isLoading) {
    return <p className="text-xs text-zinc-500 py-8">Loading task...</p>;
  }

  if (!taskData) {
    return <p className="text-xs text-red-400 py-8">Task not found.</p>;
  }

  const { role, task } = taskData;
  const messages = messagesData?.messages ?? [];

  return (
    <div className="space-y-5 max-w-3xl">
      <Link
        to="/tasks"
        className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Tasks
      </Link>

      {/* Task Details Card */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant="neutral">{task.category.replace('_', ' ')}</Badge>
              <Badge
                variant={
                  task.status === 'completed'
                    ? 'success'
                    : task.status === 'in_progress'
                      ? 'info'
                      : 'warning'
                }
              >
                {task.status.replace('_', ' ')}
              </Badge>
            </div>
            <h1 className="mt-2 text-lg font-semibold text-zinc-100">{task.title}</h1>
            <p className="mt-1 text-xs text-zinc-500">
              {task.eventName} ·{' '}
              {role === 'child'
                ? 'From: Anonymous Santa'
                : `To: ${(task as SentTaskDTO).recipient.displayName} (@${(task as SentTaskDTO).recipient.username})`}
              {task.deadline ? ` · Due ${formatDate(task.deadline)}` : ''}
            </p>
          </div>

          {role === 'child' && task.status !== 'completed' && task.status !== 'cancelled' && (
            <div className="flex items-center gap-2 shrink-0">
              {task.status !== 'in_progress' && (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={updatingStatus}
                  onClick={() => handleStatusChange('in_progress')}
                >
                  Start Task
                </Button>
              )}
              <Button
                size="sm"
                loading={updatingStatus}
                onClick={() => handleStatusChange('completed')}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Mark Completed
              </Button>
            </div>
          )}

          {role === 'santa' && task.status !== 'completed' && task.status !== 'cancelled' && (
            <div className="flex items-center gap-2 shrink-0">
              {task.status === 'draft' && (
                <Button
                  size="sm"
                  loading={updatingStatus}
                  onClick={() => handleStatusChange('sent')}
                >
                  <Send className="h-3.5 w-3.5" />
                  Send Task
                </Button>
              )}
              <Button
                size="sm"
                variant="danger"
                loading={updatingStatus}
                onClick={() => {
                  if (window.confirm('Cancel this task?')) {
                    void handleStatusChange('cancelled');
                  }
                }}
              >
                Cancel Task
              </Button>
            </div>
          )}
        </div>

        <div className="rounded-md border border-[#222227] bg-[#0c0c0f] p-4 text-sm text-zinc-200 whitespace-pre-wrap leading-relaxed">
          {task.description}
        </div>
      </Card>

      {/* Anonymous Conversation */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[#222227] pb-3">
          <div>
            <h2 className="text-sm font-medium text-zinc-100">Anonymous Conversation</h2>
            <p className="text-[11px] text-zinc-500 flex items-center gap-1 mt-0.5">
              <Lock className="h-3 w-3 text-rose-400" />
              Messages are encrypted and Santa&apos;s identity stays completely private.
            </p>
          </div>
        </div>

        <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
          {messages.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-6">
              No messages yet. Start an anonymous conversation below.
            </p>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={cn(
                  'flex flex-col max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm',
                  m.isMine
                    ? 'ml-auto bg-rose-950/40 border border-rose-800/40 text-zinc-100'
                    : 'mr-auto bg-[#18181b] border border-[#27272a] text-zinc-200'
                )}
              >
                <div className="flex items-center justify-between gap-3 mb-1">
                  <span className="text-[11px] font-medium text-zinc-400">{m.senderLabel}</span>
                  <span className="text-[10px] text-zinc-500">{formatDateTime(m.createdAt)}</span>
                </div>
                <p className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed">{m.content}</p>
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleSendReply} className="flex gap-2 pt-2 border-t border-[#222227]">
          <input
            type="text"
            aria-label="Anonymous message"
            disabled={task.status === 'cancelled'}
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder={
              task.status === 'cancelled'
                ? 'This task has been cancelled'
                : 'Write an anonymous message...'
            }
            className="flex-1 h-11 md:h-9 rounded-md bg-[#09090b] border border-[#27272a] px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-rose-500/40 disabled:opacity-50"
          />
          <Button
            type="submit"
            loading={sending}
            disabled={!replyText.trim() || task.status === 'cancelled'}
          >
            <Send className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Send</span>
          </Button>
        </form>
      </Card>
    </div>
  );
}
