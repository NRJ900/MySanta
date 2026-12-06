import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createTaskSchema, type CreateTaskInput } from '@mysanta/validation';
import { Gift, Send, Sparkles } from 'lucide-react';
import type {
  AssignedChildDTO,
  EventSummary,
  FullRevealEntryDTO,
  RevealedSantaDTO,
} from '@mysanta/shared';
import { apiRequest, ApiClientError } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Badge, Card, EmptyState } from '../components/ui/Primitives';
import { CountdownBadge } from '../components/ui/Countdown';
import { Button } from '../components/ui/Button';
import { Input, Textarea } from '../components/ui/Input';
import { SelfAssignChildCard } from '../components/events/SelfAssignChildCard';

export function MyChildPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [selectedEventId, setSelectedEventId] = useState<string>('');

  const { data: eventsData } = useQuery({
    queryKey: ['events'],
    queryFn: () => apiRequest<{ events: EventSummary[] }>('/api/events'),
  });

  const participantEvents = (eventsData?.events ?? []).filter((e) => e.isParticipant);

  useEffect(() => {
    if (!selectedEventId && participantEvents.length > 0) {
      setSelectedEventId(participantEvents[0]!.id);
    }
  }, [participantEvents, selectedEventId]);

  const selectedEvent = participantEvents.find((e) => e.id === selectedEventId);

  const { data: assignmentData, isLoading: assignLoading } = useQuery({
    queryKey: ['my-assignment', selectedEventId],
    queryFn: () =>
      apiRequest<{ published: boolean; assignment: AssignedChildDTO | null }>(
        `/api/events/${selectedEventId}/my-assignment`
      ),
    enabled: Boolean(selectedEventId),
  });

  const { data: santaData } = useQuery({
    queryKey: ['my-santa', selectedEventId],
    queryFn: () =>
      apiRequest<{
        revealed: boolean;
        mySanta: RevealedSantaDTO | null;
        fullReveal?: FullRevealEntryDTO[];
      }>(`/api/events/${selectedEventId}/my-santa`),
    enabled: Boolean(selectedEventId && selectedEvent?.isRevealed),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateTaskInput>({
    resolver: zodResolver(createTaskSchema),
    defaultValues: { category: 'fun', sendImmediately: true },
  });

  const onSubmitTask = async (values: CreateTaskInput) => {
    if (!selectedEventId) return;
    try {
      await apiRequest(`/api/events/${selectedEventId}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          ...values,
          deadline: values.deadline
            ? /^\d{4}-\d{2}-\d{2}$/.test(values.deadline)
              ? new Date(`${values.deadline}T23:59:59`).toISOString()
              : new Date(values.deadline).toISOString()
            : null,
        }),
      });
      toast('Anonymous task delivered to your assigned child!', 'success');
      reset({ category: 'fun', sendImmediately: true, title: '', description: '' });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Failed to send task', 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">My Assignment</h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            View your assigned child and send anonymous Secret Santa challenges.
          </p>
        </div>

        {participantEvents.length > 0 && (
          <select
            aria-label="Select event"
            value={selectedEventId}
            onChange={(e) => setSelectedEventId(e.target.value)}
            className="h-10 md:h-9 rounded-md bg-[#111114] border border-[#27272a] px-3 text-xs text-zinc-100 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
          >
            {participantEvents.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {selectedEvent && (selectedEvent.taskDeadline || selectedEvent.revealDate) && (
        <div className="flex flex-wrap gap-2">
          <CountdownBadge label="Task deadline" targetIso={selectedEvent.taskDeadline} />
          <CountdownBadge label="Reveal" targetIso={selectedEvent.revealDate} />
        </div>
      )}

      {participantEvents.length === 0 ? (
        <EmptyState
          icon={<Gift className="h-4 w-4" />}
          title="No joined events"
          description="Join a Secret Santa event with a registration code to receive or select your assigned child."
          action={
            <Link to="/events">
              <Button size="sm">Go to Events</Button>
            </Link>
          }
        />
      ) : assignLoading ? (
        <p className="text-xs text-zinc-500">Loading assignment...</p>
      ) : !assignmentData?.published || !assignmentData.assignment ? (
        <div className="space-y-4">
          {selectedEvent?.assignmentMode === 'pre_mapped' && (
            <SelfAssignChildCard eventId={selectedEventId} />
          )}
          <EmptyState
            icon={<Gift className="h-4 w-4" />}
            title="Assignments not published yet"
            description={
              selectedEvent?.assignmentMode === 'pre_mapped'
                ? 'Select your assigned child above. Once all participants are mapped, your organizer will publish assignments.'
                : "Your event organizer has not published the Secret Santa mappings yet. You'll receive an email as soon as they're live."
            }
          />
        </div>
      ) : (
        <div className="space-y-5">
          {/* Assigned Child Card */}
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-rose-600/20 border border-rose-500/30 text-sm font-semibold text-rose-300">
                  {assignmentData.assignment.child.displayName.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">
                    Your Assigned Child
                  </p>
                  <h2 className="text-base font-semibold text-zinc-100">
                    {assignmentData.assignment.child.displayName}
                  </h2>
                  <p className="font-mono text-xs text-zinc-400">
                    @{assignmentData.assignment.child.username}
                  </p>
                </div>
              </div>
              <Badge variant="success">Active</Badge>
            </div>

            {assignmentData.assignment.child.giftPreferences && (
              <div className="rounded-md border border-[#222227] bg-[#0c0c0f] p-3.5">
                <p className="text-[11px] uppercase tracking-wider text-zinc-500 mb-1">
                  Gift Preferences & Wishlist
                </p>
                <p className="text-xs text-zinc-300 whitespace-pre-wrap leading-relaxed">
                  {assignmentData.assignment.child.giftPreferences}
                </p>
              </div>
            )}
          </Card>

          {/* Revealed Santa Card (only after organizer reveal) */}
          {santaData?.revealed && santaData.mySanta && (
            <Card className="p-5 border-emerald-800/50 bg-emerald-950/20 space-y-4">
              <div>
                <div className="flex items-center gap-2 text-emerald-300 text-xs font-medium mb-1.5">
                  <Sparkles className="h-4 w-4" />
                  Final Reveal — Your Secret Santa was:
                </div>
                <p className="text-base font-semibold text-zinc-100">
                  {santaData.mySanta.santa.displayName}{' '}
                  <span className="font-mono text-xs font-normal text-zinc-400">
                    (@{santaData.mySanta.santa.username})
                  </span>
                </p>
              </div>

              {santaData.fullReveal && santaData.fullReveal.length > 0 && (
                <div className="pt-3 border-t border-emerald-800/40 space-y-2">
                  <p className="text-xs font-medium text-emerald-200">Full Event Pairings</p>
                  <div className="divide-y divide-emerald-900/40 rounded-md border border-emerald-900/40 bg-[#0c0c0f]">
                    {santaData.fullReveal.map((entry) => (
                      <div
                        key={`${entry.santa.id}-${entry.child.id}`}
                        className="px-3 py-2 text-xs flex flex-wrap items-center gap-2"
                      >
                        <span className="font-medium text-zinc-200">{entry.santa.displayName}</span>
                        <span className="font-mono text-zinc-500">(@{entry.santa.username})</span>
                        <span className="text-rose-400">→</span>
                        <span className="font-medium text-zinc-200">{entry.child.displayName}</span>
                        <span className="font-mono text-zinc-500">(@{entry.child.username})</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          )}

          {/* Send Anonymous Task Form */}
          <Card className="p-5">
            <h3 className="text-sm font-medium text-zinc-100">Send an Anonymous Task</h3>
            <p className="mt-0.5 text-xs text-zinc-400">
              Your child will see this as coming from &ldquo;Anonymous Santa&rdquo;.
            </p>

            <form onSubmit={handleSubmit(onSubmitTask)} className="mt-4 space-y-4">
              <Input
                label="Task title"
                placeholder="e.g. Coffee desk surprise"
                error={errors.title?.message}
                {...register('title')}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="task-category" className="block text-xs font-medium text-zinc-300">
                    Category
                  </label>
                  <select
                    id="task-category"
                    className="w-full h-11 md:h-9 rounded-md bg-[#09090b] border border-[#27272a] px-3 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                    {...register('category')}
                  >
                    <option value="fun">Fun</option>
                    <option value="creative">Creative</option>
                    <option value="social">Social</option>
                    <option value="food">Food</option>
                    <option value="office_challenge">Office Challenge</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>

                <Input
                  label="Optional deadline"
                  type="date"
                  error={errors.deadline?.message}
                  {...register('deadline')}
                />
              </div>

              <Textarea
                label="Instructions"
                rows={4}
                placeholder="Describe the challenge or clue for your assigned child..."
                error={errors.description?.message}
                {...register('description')}
              />

              <Button type="submit" loading={isSubmitting} className="w-full sm:w-auto">
                <Send className="h-3.5 w-3.5" />
                Send Anonymous Task
              </Button>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
