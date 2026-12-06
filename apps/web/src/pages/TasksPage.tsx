import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Inbox, Send } from 'lucide-react';
import type { RecipientTaskDTO, SentTaskDTO } from '@mysanta/shared';
import { apiRequest } from '../lib/api';
import { Badge, Card, EmptyState } from '../components/ui/Primitives';
import { cn, formatDate } from '../lib/utils';

export function TasksPage() {
  const [tab, setTab] = useState<'received' | 'sent'>('received');

  const { data: receivedData, isLoading: recLoading } = useQuery({
    queryKey: ['tasks', 'received'],
    queryFn: () => apiRequest<{ tasks: RecipientTaskDTO[] }>('/api/tasks/received'),
  });

  const { data: sentData, isLoading: sentLoading } = useQuery({
    queryKey: ['tasks', 'sent'],
    queryFn: () => apiRequest<{ tasks: SentTaskDTO[] }>('/api/tasks/sent'),
  });

  const received = receivedData?.tasks ?? [];
  const sent = sentData?.tasks ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Tasks</h1>
        <p className="mt-0.5 text-xs text-zinc-400">
          Manage challenges received from your Anonymous Santa and tasks sent to your assigned child.
        </p>
      </div>

      {/* Tabs */}
      <div className="inline-flex rounded-lg border border-[#222227] bg-[#111114] p-1">
        <button
          type="button"
          onClick={() => setTab('received')}
          className={cn(
            'flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
            tab === 'received' ? 'bg-[#1e1e24] text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
          )}
        >
          <Inbox className="h-3.5 w-3.5" />
          Received ({received.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('sent')}
          className={cn(
            'flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
            tab === 'sent' ? 'bg-[#1e1e24] text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
          )}
        >
          <Send className="h-3.5 w-3.5" />
          Sent ({sent.length})
        </button>
      </div>

      {tab === 'received' ? (
        recLoading ? (
          <p className="text-xs text-zinc-500 py-8">Loading received tasks...</p>
        ) : received.length === 0 ? (
          <EmptyState
            icon={<Inbox className="h-4 w-4" />}
            title="No received tasks"
            description="Tasks sent by your Anonymous Santa will appear here once assignments are published."
          />
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {received.map((task) => (
              <Link key={task.id} to={`/tasks/${task.id}`}>
                <Card className="p-4 hover:border-zinc-700 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-medium text-zinc-100">{task.title}</h3>
                        <Badge variant="neutral">{task.category.replace('_', ' ')}</Badge>
                        {task.unreadCount > 0 && (
                          <Badge variant="accent">{task.unreadCount} unread</Badge>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-zinc-400 line-clamp-2">{task.description}</p>
                      <p className="mt-2 text-[11px] text-zinc-500">
                        From: <span className="text-zinc-300 font-medium">{task.senderLabel}</span> ·{' '}
                        {task.eventName} · Due {formatDate(task.deadline)}
                      </p>
                    </div>
                    <Badge
                      variant={
                        task.status === 'completed'
                          ? 'success'
                          : task.status === 'in_progress'
                            ? 'info'
                            : 'warning'
                      }
                      className="self-start sm:self-center shrink-0"
                    >
                      {task.status.replace('_', ' ')}
                    </Badge>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )
      ) : sentLoading ? (
        <p className="text-xs text-zinc-500 py-8">Loading sent tasks...</p>
      ) : sent.length === 0 ? (
        <EmptyState
          icon={<Send className="h-4 w-4" />}
          title="No sent tasks"
          description="Visit My Child to send your first anonymous Secret Santa challenge."
          action={
            <Link to="/my-child">
              <span className="text-xs text-rose-400 hover:underline">Go to My Child →</span>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {sent.map((task) => (
            <Link key={task.id} to={`/tasks/${task.id}`}>
              <Card className="p-4 hover:border-zinc-700 transition-colors">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-medium text-zinc-100">{task.title}</h3>
                      <Badge variant="neutral">{task.category.replace('_', ' ')}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-zinc-400 line-clamp-2">{task.description}</p>
                    <p className="mt-2 text-[11px] text-zinc-500">
                      To: <span className="font-mono text-zinc-300">@{task.recipient.username}</span>{' '}
                      ({task.recipient.displayName}) · {task.eventName}
                    </p>
                  </div>
                  <Badge
                    variant={task.status === 'completed' ? 'success' : 'neutral'}
                    className="self-start sm:self-center shrink-0"
                  >
                    {task.status.replace('_', ' ')}
                  </Badge>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
