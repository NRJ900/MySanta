import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  Inbox,
  Plus,
  Send,
  Users,
} from 'lucide-react';
import type {
  EventSummary,
  NotificationDTO,
  RecipientTaskDTO,
  SentTaskDTO,
} from '@mysanta/shared';
import { apiRequest, ApiClientError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../components/ui/Toast';
import { Badge, Card, EmptyState } from '../components/ui/Primitives';
import { CountdownBadge } from '../components/ui/Countdown';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { formatDate } from '../lib/utils';

export function DashboardPage() {
  const { user } = useAuth();
  const isOrganizer = user?.role === 'organizer';

  if (isOrganizer) {
    return <OrganizerDashboard />;
  }
  return <ParticipantDashboard />;
}

function OrganizerDashboard() {
  const { user } = useAuth();

  const { data: eventsData, isLoading } = useQuery({
    queryKey: ['events'],
    queryFn: () => apiRequest<{ events: EventSummary[] }>('/api/events'),
  });

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiRequest<{ notifications: NotificationDTO[] }>('/api/notifications'),
  });

  const managedEvents = (eventsData?.events ?? []).filter((e) => e.isOrganizer);
  const totalParticipants = managedEvents.reduce((acc, e) => acc + e.participantCount, 0);
  const publishedEvents = managedEvents.filter((e) =>
    ['mapping_published', 'active', 'completed'].includes(e.status)
  ).length;
  const unreadNotifs = (notifData?.notifications ?? []).filter((n) => !n.readAt).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100">
            Organizer Console
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Welcome back, {user?.displayName.split(' ')[0]}. Create events, manage participants, and publish pairings.
          </p>
        </div>

        <Link to="/events/new" className="w-full sm:w-auto">
          <Button size="sm" className="w-full sm:w-auto">
            <Plus className="h-3.5 w-3.5" />
            New Event
          </Button>
        </Link>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricCard
          label="Managed Events"
          value={managedEvents.length}
          icon={<CalendarDays className="h-4 w-4 text-zinc-400" />}
        />
        <MetricCard
          label="Total Participants"
          value={totalParticipants}
          icon={<Users className="h-4 w-4 text-sky-400" />}
        />
        <MetricCard
          label="Published Events"
          value={publishedEvents}
          icon={<CheckCircle2 className="h-4 w-4 text-emerald-400" />}
        />
        <MetricCard
          label="Unread Alerts"
          value={unreadNotifs}
          icon={<Inbox className="h-4 w-4 text-rose-400" />}
        />
      </div>

      <Card className="p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-zinc-100">Your Hosted Events</h2>
          <Link to="/events" className="text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1">
            View all <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {isLoading ? (
          <p className="text-xs text-zinc-500 py-6 text-center">Loading events...</p>
        ) : managedEvents.length === 0 ? (
          <EmptyState
            icon={<CalendarDays className="h-4 w-4" />}
            title="No events created yet"
            description="Create your first Secret Santa event to get a registration code and invite participants."
            action={
              <Link to="/events/new">
                <Button size="sm">Create Event</Button>
              </Link>
            }
          />
        ) : (
          <div className="divide-y divide-[#222227]">
            {managedEvents.map((ev) => (
              <Link
                key={ev.id}
                to={`/events/${ev.id}`}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-3.5 hover:bg-[#16161a] -mx-2 px-2 rounded-md transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-medium text-zinc-200">{ev.name}</p>
                    <Badge variant="neutral">{ev.status.replace('_', ' ')}</Badge>
                    {ev.registrationCode && (
                      <span className="font-mono text-[11px] text-zinc-400">
                        {ev.registrationCode}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    {ev.participantCount} participants · Mode: {ev.assignmentMode.replace('_', ' ')}
                  </p>
                </div>
                <span className="text-xs text-rose-400 shrink-0 flex items-center gap-1">
                  Manage <ArrowUpRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function ParticipantDashboard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);

  const { data: eventsData, isLoading: eventsLoading } = useQuery({
    queryKey: ['events'],
    queryFn: () => apiRequest<{ events: EventSummary[] }>('/api/events'),
  });

  const { data: receivedData } = useQuery({
    queryKey: ['tasks', 'received'],
    queryFn: () => apiRequest<{ tasks: RecipientTaskDTO[] }>('/api/tasks/received'),
  });

  const { data: sentData } = useQuery({
    queryKey: ['tasks', 'sent'],
    queryFn: () => apiRequest<{ tasks: SentTaskDTO[] }>('/api/tasks/sent'),
  });

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiRequest<{ notifications: NotificationDTO[] }>('/api/notifications'),
  });

  const events = eventsData?.events ?? [];
  const received = receivedData?.tasks ?? [];
  const sent = sentData?.tasks ?? [];
  const unreadNotifs = (notifData?.notifications ?? []).filter((n) => !n.readAt).length;

  const pendingReceived = received.filter((t) => !['completed', 'cancelled'].includes(t.status));
  const completedCount = received.filter((t) => t.status === 'completed').length;

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setJoining(true);
    try {
      const res = await apiRequest<{ eventName: string }>('/api/events/join', {
        method: 'POST',
        body: JSON.stringify({ registrationCode: joinCode.trim() }),
      });
      toast(`Joined "${res.eventName}"`, 'success');
      setJoinCode('');
      void queryClient.invalidateQueries({ queryKey: ['events'] });
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Unable to join event', 'error');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-zinc-100">
          Welcome back, {user?.displayName.split(' ')[0]}
        </h1>
        <p className="mt-0.5 text-xs text-zinc-400">
          View your Secret Santa events, assigned child, and anonymous challenges.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricCard
          label="Joined Events"
          value={events.length}
          icon={<CalendarDays className="h-4 w-4 text-zinc-400" />}
        />
        <MetricCard
          label="Pending Tasks"
          value={pendingReceived.length}
          icon={<Clock className="h-4 w-4 text-amber-400" />}
        />
        <MetricCard
          label="Completed"
          value={completedCount}
          icon={<CheckCircle2 className="h-4 w-4 text-emerald-400" />}
        />
        <MetricCard
          label="Unread Alerts"
          value={unreadNotifs}
          icon={<Inbox className="h-4 w-4 text-rose-400" />}
        />
      </div>

      <Card className="p-4">
        <form onSubmit={handleJoin} className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1">
            <Input
              label="Join an event with a registration code"
              placeholder="e.g. SL-4A9F12"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              className="font-mono uppercase"
            />
          </div>
          <Button type="submit" variant="secondary" loading={joining} className="w-full sm:w-auto">
            Join Event
          </Button>
        </form>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-zinc-100">Tasks from Anonymous Santa</h2>
            <Link to="/tasks" className="text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1">
              View all <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {received.length === 0 ? (
            <EmptyState
              icon={<Inbox className="h-4 w-4" />}
              title="No tasks received yet"
              description="Tasks sent by your Anonymous Santa will appear here once your event is active."
            />
          ) : (
            <div className="divide-y divide-[#222227]">
              {received.slice(0, 4).map((task) => (
                <Link
                  key={task.id}
                  to={`/tasks/${task.id}`}
                  className="flex items-center justify-between py-3 hover:bg-[#16161a] -mx-2 px-2 rounded-md transition-colors"
                >
                  <div className="min-w-0 pr-3">
                    <p className="truncate text-sm font-medium text-zinc-200">{task.title}</p>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {task.eventName} · Due {formatDate(task.deadline)}
                    </p>
                  </div>
                  <Badge variant={task.status === 'completed' ? 'success' : 'warning'}>
                    {task.status.replace('_', ' ')}
                  </Badge>
                </Link>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-zinc-100">Your Events</h2>
            <Link to="/events" className="text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1">
              All events <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {eventsLoading ? (
            <p className="text-xs text-zinc-500 py-6 text-center">Loading events...</p>
          ) : events.length === 0 ? (
            <EmptyState
              icon={<CalendarDays className="h-4 w-4" />}
              title="No events joined yet"
              description="Enter a registration code from your event organizer above to join."
            />
          ) : (
            <div className="divide-y divide-[#222227]">
              {events.slice(0, 4).map((ev) => (
                <Link
                  key={ev.id}
                  to={`/events/${ev.id}`}
                  className="flex items-center justify-between py-3 hover:bg-[#16161a] -mx-2 px-2 rounded-md transition-colors"
                >
                  <div className="min-w-0 pr-3">
                    <p className="truncate text-sm font-medium text-zinc-200">{ev.name}</p>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {ev.participantCount} participants · {ev.status.replace('_', ' ')}
                    </p>
                    {(ev.taskDeadline || ev.revealDate) && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <CountdownBadge label="Tasks" targetIso={ev.taskDeadline} />
                        <CountdownBadge label="Reveal" targetIso={ev.revealDate} />
                      </div>
                    )}
                  </div>
                  <Send className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>

      {sent.length > 0 && (
        <Card className="p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-medium text-zinc-100">
              Recent Tasks Sent to Your Assigned Child
            </h2>
            <Link to="/my-child" className="text-xs text-rose-400 hover:text-rose-300">
              Send another
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {sent.slice(0, 3).map((t) => (
              <Link
                key={t.id}
                to={`/tasks/${t.id}`}
                className="rounded-md border border-[#222227] bg-[#0c0c0f] p-3 hover:border-zinc-700 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-zinc-400">@{t.recipient.username}</span>
                  <Badge variant={t.status === 'completed' ? 'success' : 'neutral'}>
                    {t.status.replace('_', ' ')}
                  </Badge>
                </div>
                <p className="mt-1.5 truncate text-sm font-medium text-zinc-200">{t.title}</p>
              </Link>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs text-zinc-400">{label}</span>
        {icon}
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-zinc-100">
        {value}
      </p>
    </Card>
  );
}
