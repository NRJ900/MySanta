import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Lock, UserCheck } from 'lucide-react';
import type { EventParticipantDTO, PublicProfile } from '@mysanta/shared';
import { apiRequest, ApiClientError } from '../../lib/api';
import { useToast } from '../ui/Toast';
import { Badge, Card } from '../ui/Primitives';
import { Button } from '../ui/Button';
import { ParticipantAutocomplete } from './ParticipantAutocomplete';

export function SelfAssignChildCard({ eventId }: { eventId: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<EventParticipantDTO | null>(null);
  const [saving, setSaving] = useState(false);
  const [locking, setLocking] = useState(false);

  const { data } = useQuery({
    queryKey: ['my-mapping', eventId],
    queryFn: () =>
      apiRequest<{
        assignmentMode: string;
        published: boolean;
        locked: boolean;
        selectedChild: PublicProfile | null;
      }>(`/api/events/${eventId}/my-mapping`),
    enabled: Boolean(eventId),
  });

  if (!data || data.assignmentMode !== 'pre_mapped' || data.published || data.locked) {
    return null;
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) {
      toast('Please search and select your assigned child', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiRequest(`/api/events/${eventId}/my-mapping`, {
        method: 'POST',
        body: JSON.stringify({ childUserId: selected.userId }),
      });
      toast(`Saved @${selected.username} as your assigned child`, 'success');
      setSelected(null);
      void queryClient.invalidateQueries({ queryKey: ['my-mapping', eventId] });
      void queryClient.invalidateQueries({ queryKey: ['event-assignments', eventId] });
    } catch (err) {
      toast(
        err instanceof ApiClientError ? err.message : 'Unable to save your assigned child',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleLockAndStart = async () => {
    setLocking(true);
    try {
      await apiRequest(`/api/events/${eventId}/my-mapping/lock`, {
        method: 'POST',
      });
      toast('Assignment locked! You can now send anonymous tasks.', 'success');
      void queryClient.invalidateQueries({ queryKey: ['my-mapping', eventId] });
      void queryClient.invalidateQueries({ queryKey: ['my-assignment', eventId] });
      void queryClient.invalidateQueries({ queryKey: ['event-assignments', eventId] });
    } catch (err) {
      toast(
        err instanceof ApiClientError ? err.message : 'Unable to lock your assignment',
        'error'
      );
    } finally {
      setLocking(false);
    }
  };

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-medium text-zinc-100">
            <UserCheck className="h-4 w-4 text-rose-400" />
            Select Your Assigned Child
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Choose the participant you drew, then lock your selection to start sending anonymous
            tasks right away without waiting for the organizer.
          </p>
        </div>
        {data.selectedChild && <Badge variant="warning">Draft</Badge>}
      </div>

      {data.selectedChild && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-md border border-emerald-800/40 bg-emerald-950/20 px-3.5 py-3 text-xs text-emerald-200">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>
              Current selection: <strong>{data.selectedChild.displayName}</strong>{' '}
              <span className="font-mono text-emerald-300/80">
                (@{data.selectedChild.username})
              </span>
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            loading={locking}
            onClick={handleLockAndStart}
            className="w-full sm:w-auto shrink-0"
          >
            <Lock className="h-3.5 w-3.5" />
            Lock & Start
          </Button>
        </div>
      )}

      <form onSubmit={handleSave} className="flex flex-col sm:flex-row sm:items-end gap-3">
        <div className="flex-1">
          <ParticipantAutocomplete
            eventId={eventId}
            label={data.selectedChild ? 'Change assigned child' : 'Search participant'}
            selected={selected}
            onSelect={setSelected}
          />
        </div>
        <Button type="submit" variant="secondary" loading={saving} className="w-full sm:w-auto">
          Save Selection
        </Button>
      </form>
    </Card>
  );
}
