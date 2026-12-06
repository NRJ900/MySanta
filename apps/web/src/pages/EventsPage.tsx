import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronRight, Plus, Users } from 'lucide-react';
import type { EventSummary } from '@mysanta/shared';
import { apiRequest, ApiClientError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../components/ui/Toast';
import { Badge, Card, EmptyState } from '../components/ui/Primitives';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { formatDate } from '../lib/utils';

export function EventsPage() {
  const { user } = useAuth();
  const isOrganizer = user?.role === 'organizer';
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [joinCode, setJoinCode] = useState(() => (searchParams.get('code') ?? '').toUpperCase());
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    const codeParam = searchParams.get('code');
    if (codeParam) {
      setJoinCode(codeParam.toUpperCase());
    }
  }, [searchParams]);

  const { data, isLoading } = useQuery({
    queryKey: ['events'],
    queryFn: () => apiRequest<{ events: EventSummary[] }>('/api/events'),
  });

  const events = data?.events ?? [];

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
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Events</h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            {isOrganizer
              ? 'Secret Santa events you host and manage.'
              : 'Secret Santa events you have joined.'}
          </p>
        </div>
        {isOrganizer && (
          <Link to="/events/new">
            <Button size="sm" className="w-full sm:w-auto">
              <Plus className="h-3.5 w-3.5" />
              Create Event
            </Button>
          </Link>
        )}
      </div>

      {!isOrganizer && (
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
      )}

      {isLoading ? (
        <p className="text-xs text-zinc-500 py-8">Loading events...</p>
      ) : events.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="h-4 w-4" />}
          title="No Secret Santa events"
          description={
            isOrganizer
              ? 'Create a new event to get a registration code and invite participants.'
              : 'Enter a registration code from your event organizer above to join.'
          }
          action={
            isOrganizer ? (
              <Link to="/events/new">
                <Button size="sm">Create your first event</Button>
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {events.map((ev) => (
            <Link key={ev.id} to={`/events/${ev.id}`}>
              <Card className="p-5 hover:border-zinc-700 transition-colors h-full flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-sm font-semibold text-zinc-100">{ev.name}</h2>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {ev.isOrganizer && <Badge variant="accent">Organizer</Badge>}
                      <Badge variant="neutral">{ev.status.replace('_', ' ')}</Badge>
                    </div>
                  </div>
                  {ev.description && (
                    <p className="mt-1.5 text-xs text-zinc-400 line-clamp-2">{ev.description}</p>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-[#222227] flex items-center justify-between text-xs text-zinc-500">
                  <span className="flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5" />
                    {ev.participantCount} participants
                  </span>
                  <span className="flex items-center gap-1">
                    {ev.taskDeadline ? `Due ${formatDate(ev.taskDeadline)}` : 'Open'}
                    <ChevronRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
