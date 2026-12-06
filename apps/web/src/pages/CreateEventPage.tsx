import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createEventSchema, type CreateEventInput } from '@mysanta/validation';
import { ArrowLeft } from 'lucide-react';
import { apiRequest, ApiClientError } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Card } from '../components/ui/Primitives';
import { Button } from '../components/ui/Button';
import { Input, Textarea } from '../components/ui/Input';

export function CreateEventPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [domainsText, setDomainsText] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreateEventInput>({
    resolver: zodResolver(createEventSchema),
    defaultValues: {
      assignmentMode: 'automatic',
      inviteOnly: false,
      showFullReveal: false,
    },
  });

  const onSubmit = async (values: CreateEventInput) => {
    try {
      const allowedEmailDomains = domainsText
        .split(',')
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean);

      const toIsoOrNull = (val?: string | null) => {
        if (!val) return null;
        // If YYYY-MM-DD, store end of that day in UTC/local ISO
        if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
          return new Date(`${val}T23:59:59`).toISOString();
        }
        return new Date(val).toISOString();
      };

      const res = await apiRequest<{ event: { id: string } }>('/api/events', {
        method: 'POST',
        body: JSON.stringify({
          ...values,
          allowedEmailDomains,
          startDate: toIsoOrNull(values.startDate),
          endDate: toIsoOrNull(values.endDate),
          registrationDeadline: toIsoOrNull(values.registrationDeadline),
          taskDeadline: toIsoOrNull(values.taskDeadline),
          revealDate: toIsoOrNull(values.revealDate),
        }),
      });

      toast('Event created!', 'success');
      navigate(`/events/${res.event.id}`);
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Failed to create event', 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <Link
        to="/events"
        className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Events
      </Link>

      <div>
        <h1 className="text-xl font-semibold tracking-tight">Create Secret Santa Event</h1>
        <p className="mt-0.5 text-xs text-zinc-400">
          Configure registration rules, assignment mode, and key dates.
        </p>
      </div>

      <Card className="p-5 sm:p-6">
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <Input
            label="Event name"
            placeholder="e.g. Engineering Holiday Exchange 2026"
            error={errors.name?.message}
            {...register('name')}
          />

          <Textarea
            label="Description"
            rows={3}
            placeholder="Share gift budget, guidelines, or event rules..."
            error={errors.description?.message}
            {...register('description')}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-300">Assignment mode</label>
              <select
                className="w-full h-11 md:h-9 rounded-md bg-[#09090b] border border-[#27272a] px-3 text-sm text-zinc-100"
                {...register('assignmentMode')}
              >
                <option value="automatic">Automatic random draw</option>
                <option value="pre_mapped">Pre-mapped (manual / CSV)</option>
              </select>
            </div>

            <Input
              label="Max participants (optional)"
              type="number"
              min={2}
              placeholder="Unlimited"
              {...register('maxParticipants', {
                setValueAs: (v) => (v === '' || v === null ? null : Number(v)),
              })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Registration deadline (optional)"
              type="date"
              error={errors.registrationDeadline?.message}
              {...register('registrationDeadline')}
            />
            <Input
              label="Task deadline (optional)"
              type="date"
              error={errors.taskDeadline?.message}
              {...register('taskDeadline')}
            />
          </div>

          <Input
            label="Planned reveal date (optional)"
            type="date"
            error={errors.revealDate?.message}
            {...register('revealDate')}
          />

          <Input
            label="Allowed email domains (optional)"
            placeholder="company.com, subsidiary.com"
            hint="Comma-separated. Leave empty to allow any verified email."
            value={domainsText}
            onChange={(e) => setDomainsText(e.target.value)}
          />

          <div className="space-y-2.5 pt-1">
            <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-zinc-700 bg-zinc-900 accent-rose-600"
                {...register('inviteOnly')}
              />
              Invitation-only registration (disable joining via public code)
            </label>

            <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-zinc-700 bg-zinc-900 accent-rose-600"
                {...register('showFullReveal')}
              />
              Show full event pairings to all participants after final reveal
            </label>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <Link to="/events">
              <Button type="button" variant="secondary">
                Cancel
              </Button>
            </Link>
            <Button type="submit" loading={isSubmitting}>
              Create Event
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
