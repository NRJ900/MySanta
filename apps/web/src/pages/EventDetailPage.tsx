import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Lock,
  Mail,
  Megaphone,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AssignmentPairDTO,
  AssignmentValidationResult,
  AuditLogDTO,
  CsvImportPreviewRow,
  EventDetail,
  EventExclusionDTO,
  EventParticipantDTO,
  OrganizerAnalyticsDTO,
  OrganizerTaskItemDTO,
} from '@mysanta/shared';
import { apiRequest, ApiClientError } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Badge, Card } from '../components/ui/Primitives';
import { Button } from '../components/ui/Button';
import { Input, Textarea } from '../components/ui/Input';
import { ParticipantAutocomplete } from '../components/events/ParticipantAutocomplete';
import { SelfAssignChildCard } from '../components/events/SelfAssignChildCard';
import { CountdownBadge } from '../components/ui/Countdown';
import { cn, formatDate, formatDateTime } from '../lib/utils';

type TabKey = 'overview' | 'participants' | 'assignments' | 'tasks' | 'audit';

export function EventDetailPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabKey>('overview');

  // Form states
  const [inviteEmail, setInviteEmail] = useState('');
  const [participantSearch, setParticipantSearch] = useState('');
  const [selectedSanta, setSelectedSanta] = useState<EventParticipantDTO | null>(null);
  const [selectedChild, setSelectedChild] = useState<EventParticipantDTO | null>(null);
  const [exSanta, setExSanta] = useState<EventParticipantDTO | null>(null);
  const [exChild, setExChild] = useState<EventParticipantDTO | null>(null);
  const [csvText, setCsvText] = useState('');
  const [csvPreview, setCsvPreview] = useState<{
    rows: CsvImportPreviewRow[];
    allValid: boolean;
    summaryErrors: string[];
  } | null>(null);
  const [announceTitle, setAnnounceTitle] = useState('');
  const [announceBody, setAnnounceBody] = useState('');
  const [announcing, setAnnouncing] = useState(false);
  const [editingSettings, setEditingSettings] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editTaskDeadline, setEditTaskDeadline] = useState('');
  const [editRevealDate, setEditRevealDate] = useState('');
  const [editShowFullReveal, setEditShowFullReveal] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [extraLogs, setExtraLogs] = useState<AuditLogDTO[]>([]);
  const [hasMoreLogsExtra, setHasMoreLogsExtra] = useState<boolean | null>(null);
  const [loadingMoreLogs, setLoadingMoreLogs] = useState(false);

  const { data: eventData, isLoading } = useQuery({
    queryKey: ['event', eventId],
    queryFn: () => apiRequest<{ event: EventDetail }>(`/api/events/${eventId}`),
    enabled: Boolean(eventId),
  });

  const event = eventData?.event;

  const { data: analyticsData } = useQuery({
    queryKey: ['event-analytics', eventId],
    queryFn: () =>
      apiRequest<{ analytics: OrganizerAnalyticsDTO }>(`/api/events/${eventId}/analytics`),
    enabled: Boolean(eventId && event?.isOrganizer),
  });

  const { data: participantsData } = useQuery({
    queryKey: ['event-participants', eventId, participantSearch],
    queryFn: () =>
      apiRequest<{ participants: EventParticipantDTO[] }>(
        `/api/events/${eventId}/participants?q=${encodeURIComponent(participantSearch)}`
      ),
    enabled: Boolean(eventId && event),
  });

  const { data: invitationsData } = useQuery({
    queryKey: ['event-invitations', eventId],
    queryFn: () =>
      apiRequest<{
        invitations: Array<{
          id: string;
          email: string;
          token: string;
          status: string;
          created_at: string;
        }>;
      }>(`/api/events/${eventId}/invitations`),
    enabled: Boolean(eventId && event?.isOrganizer),
  });

  const { data: assignmentsData } = useQuery({
    queryKey: ['event-assignments', eventId],
    queryFn: () =>
      apiRequest<{
        published: boolean;
        publishedAt: string | null;
        pairs: AssignmentPairDTO[];
        validation: AssignmentValidationResult;
      }>(`/api/events/${eventId}/assignments`),
    enabled: Boolean(eventId && event?.isOrganizer),
  });

  const { data: exclusionsData } = useQuery({
    queryKey: ['event-exclusions', eventId],
    queryFn: () =>
      apiRequest<{ exclusions: EventExclusionDTO[] }>(`/api/events/${eventId}/exclusions`),
    enabled: Boolean(eventId && event?.isOrganizer && tab === 'assignments'),
  });

  const { data: tasksOverviewData } = useQuery({
    queryKey: ['event-tasks-overview', eventId],
    queryFn: () =>
      apiRequest<{ tasks: OrganizerTaskItemDTO[] }>(`/api/events/${eventId}/tasks-overview`),
    enabled: Boolean(eventId && event?.isOrganizer && tab === 'tasks'),
  });

  const { data: auditData } = useQuery({
    queryKey: ['event-audit', eventId],
    queryFn: async () => {
      setExtraLogs([]);
      setHasMoreLogsExtra(null);
      return apiRequest<{ logs: AuditLogDTO[]; hasMore?: boolean }>(
        `/api/events/${eventId}/audit-logs?limit=30&offset=0`
      );
    },
    enabled: Boolean(eventId && event?.isOrganizer && tab === 'audit'),
  });

  const auditLogs = [...(auditData?.logs ?? []), ...extraLogs];
  const hasMoreLogs = hasMoreLogsExtra ?? Boolean(auditData?.hasMore);

  const loadMoreLogs = async () => {
    setLoadingMoreLogs(true);
    try {
      const res = await apiRequest<{ logs: AuditLogDTO[]; hasMore?: boolean }>(
        `/api/events/${eventId}/audit-logs?limit=30&offset=${auditLogs.length}`
      );
      setExtraLogs((prev) => [...prev, ...res.logs]);
      setHasMoreLogsExtra(Boolean(res.hasMore));
    } finally {
      setLoadingMoreLogs(false);
    }
  };

  if (isLoading) return <p className="text-xs text-zinc-500 py-8">Loading event...</p>;
  if (!event) return <p className="text-xs text-red-400 py-8">Event not found.</p>;

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['event', eventId] });
    void queryClient.invalidateQueries({ queryKey: ['event-analytics', eventId] });
    void queryClient.invalidateQueries({ queryKey: ['event-participants', eventId] });
    void queryClient.invalidateQueries({ queryKey: ['event-invitations', eventId] });
    void queryClient.invalidateQueries({ queryKey: ['event-assignments', eventId] });
    void queryClient.invalidateQueries({ queryKey: ['event-exclusions', eventId] });
    void queryClient.invalidateQueries({ queryKey: ['event-tasks-overview', eventId] });
    void queryClient.invalidateQueries({ queryKey: ['event-audit', eventId] });
  };

  const handleCopyCode = () => {
    if (!event.registrationCode) return;
    void navigator.clipboard.writeText(event.registrationCode);
    toast('Registration code copied', 'success');
  };

  const handleCopyInviteLink = () => {
    if (!event.registrationCode) return;
    const url = `${window.location.origin}/events?code=${encodeURIComponent(event.registrationCode)}`;
    void navigator.clipboard.writeText(url);
    toast('Join link copied', 'success');
  };

  const handleCopyShareMessage = () => {
    if (!event.registrationCode) return;
    const url = `${window.location.origin}/events?code=${encodeURIComponent(event.registrationCode)}`;
    const text = [
      `🎁 *You're invited to MySanta: ${event.name}*`,
      `Join our Secret Santa exchange with code: *${event.registrationCode}*`,
      '',
      `👉 Join here: ${url}`,
    ].join('\n');
    void navigator.clipboard.writeText(text);
    toast('WhatsApp / chat invite copied!', 'success');
  };

  const handleJoinAsOrganizer = async () => {
    if (!event.registrationCode) return;
    try {
      await apiRequest('/api/events/join', {
        method: 'POST',
        body: JSON.stringify({ registrationCode: event.registrationCode }),
      });
      toast('You joined this event as a participant', 'success');
      invalidateAll();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Unable to join', 'error');
    }
  };

  const handleLeaveEvent = async () => {
    if (!window.confirm('Are you sure you want to leave this event?')) return;
    try {
      await apiRequest(`/api/events/${event.id}/leave`, { method: 'POST' });
      toast('You left the event', 'success');
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      navigate('/events');
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Unable to leave event', 'error');
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    try {
      await apiRequest(`/api/events/${event.id}/invitations`, {
        method: 'POST',
        body: JSON.stringify({ email: inviteEmail.trim() }),
      });
      toast(`Invitation sent to ${inviteEmail}`, 'success');
      setInviteEmail('');
      invalidateAll();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Failed to send invitation', 'error');
    }
  };

  const handleRemoveParticipant = async (userId: string) => {
    try {
      await apiRequest(`/api/events/${event.id}/participants/${userId}`, { method: 'DELETE' });
      toast('Participant removed', 'success');
      invalidateAll();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Failed to remove participant', 'error');
    }
  };

  const handleAddMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSanta || !selectedChild) {
      toast('Select both a Secret Santa and an assigned child', 'error');
      return;
    }
    try {
      await apiRequest(`/api/events/${event.id}/assignments`, {
        method: 'POST',
        body: JSON.stringify({
          santaUserId: selectedSanta.userId,
          childUserId: selectedChild.userId,
        }),
      });
      toast('Mapping saved', 'success');
      setSelectedSanta(null);
      setSelectedChild(null);
      invalidateAll();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Failed to save mapping', 'error');
    }
  };

  const handleDeleteMapping = async (assignmentId: string) => {
    try {
      await apiRequest(`/api/events/${event.id}/assignments/${assignmentId}`, {
        method: 'DELETE',
      });
      invalidateAll();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Failed to remove mapping', 'error');
    }
  };

  const handleAddExclusion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exSanta || !exChild) {
      toast('Select both participants for the exclusion rule', 'error');
      return;
    }
    try {
      await apiRequest(`/api/events/${event.id}/exclusions`, {
        method: 'POST',
        body: JSON.stringify({
          santaUserId: exSanta.userId,
          excludedChildUserId: exChild.userId,
        }),
      });
      toast('Exclusion rule added', 'success');
      setExSanta(null);
      setExChild(null);
      invalidateAll();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Failed to add exclusion rule', 'error');
    }
  };

  const handleDeleteExclusion = async (exclusionId: string) => {
    try {
      await apiRequest(`/api/events/${event.id}/exclusions/${exclusionId}`, {
        method: 'DELETE',
      });
      invalidateAll();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Failed to remove exclusion', 'error');
    }
  };

  const handleGenerateRandom = async () => {
    try {
      await apiRequest(`/api/events/${event.id}/assignments/generate`, { method: 'POST' });
      toast('Random Secret Santa mappings generated!', 'success');
      invalidateAll();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Failed to generate mappings', 'error');
    }
  };

  const handleCsvPreview = async (commit: boolean) => {
    try {
      const res = await apiRequest<{
        committed: boolean;
        rows: CsvImportPreviewRow[];
        allValid: boolean;
        summaryErrors: string[];
      }>(`/api/events/${event.id}/assignments/csv`, {
        method: 'POST',
        body: JSON.stringify({ csvContent: csvText, commit }),
      });
      setCsvPreview({
        rows: res.rows,
        allValid: res.allValid,
        summaryErrors: res.summaryErrors,
      });
      if (commit && res.committed) {
        toast('CSV mappings imported!', 'success');
        setCsvPreview(null);
        setCsvText('');
        invalidateAll();
      }
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'CSV import error', 'error');
    }
  };

  const handlePublish = async () => {
    try {
      await apiRequest(`/api/events/${event.id}/assignments/publish`, { method: 'POST' });
      toast('Assignments published! Participants have been notified.', 'success');
      invalidateAll();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Cannot publish assignments', 'error');
    }
  };

  const handleCloseRegistration = async () => {
    try {
      await apiRequest(`/api/events/${event.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'registration_closed' }),
      });
      toast('Registration closed', 'success');
      invalidateAll();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Failed to close registration', 'error');
    }
  };

  const handleAnnounce = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!announceTitle.trim() || !announceBody.trim()) {
      toast('Enter both an announcement title and message', 'error');
      return;
    }
    setAnnouncing(true);
    try {
      const res = await apiRequest<{ sentCount: number }>(
        `/api/events/${event.id}/announcements`,
        {
          method: 'POST',
          body: JSON.stringify({ title: announceTitle.trim(), body: announceBody.trim() }),
        }
      );
      toast(`Announcement sent to ${res.sentCount} participants`, 'success');
      setAnnounceTitle('');
      setAnnounceBody('');
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Failed to send announcement', 'error');
    } finally {
      setAnnouncing(false);
    }
  };

  const handleTriggerReveal = async () => {
    if (
      !window.confirm(
        'Are you sure you want to reveal all Secret Santa identities? This action cannot be undone.'
      )
    ) {
      return;
    }
    try {
      await apiRequest(`/api/events/${event.id}/reveal`, { method: 'POST' });
      toast('Secret Santa identities have been revealed!', 'success');
      invalidateAll();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Cannot reveal yet', 'error');
    }
  };

  const startEditingSettings = () => {
    setEditName(event.name);
    setEditDescription(event.description ?? '');
    setEditTaskDeadline(event.taskDeadline ? event.taskDeadline.slice(0, 10) : '');
    setEditRevealDate(event.revealDate ? event.revealDate.slice(0, 10) : '');
    setEditShowFullReveal(event.showFullReveal);
    setEditingSettings(true);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await apiRequest(`/api/events/${event.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          description: editDescription.trim() || null,
          taskDeadline: editTaskDeadline ? new Date(`${editTaskDeadline}T23:59:59`).toISOString() : null,
          revealDate: editRevealDate ? new Date(`${editRevealDate}T23:59:59`).toISOString() : null,
          showFullReveal: editShowFullReveal,
        }),
      });
      toast('Event settings updated', 'success');
      setEditingSettings(false);
      invalidateAll();
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Failed to update settings', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-5">
      <Link
        to="/events"
        className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Events
      </Link>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-semibold tracking-tight text-zinc-100">{event.name}</h1>
            <Badge variant="neutral">{event.status.replace('_', ' ')}</Badge>
            {event.isRevealed && <Badge variant="success">Revealed</Badge>}
          </div>
          {event.description && (
            <p className="mt-1 text-xs text-zinc-400 max-w-2xl">{event.description}</p>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {event.isOrganizer && !event.isParticipant && event.registrationCode && (
            <Button size="sm" variant="secondary" onClick={handleJoinAsOrganizer}>
              Join as Participant
            </Button>
          )}
          {event.isParticipant && event.mappingsPublishedAt && (
            <Link to="/my-child">
              <Button size="sm">View My Child</Button>
            </Link>
          )}
          {event.isParticipant && !event.mappingsPublishedAt && (
            <Button size="sm" variant="outline" onClick={handleLeaveEvent}>
              Leave Event
            </Button>
          )}
        </div>
      </div>

      {(event.taskDeadline || event.revealDate) && (
        <div className="flex flex-wrap gap-2">
          <CountdownBadge label="Task deadline" targetIso={event.taskDeadline} />
          <CountdownBadge label="Reveal" targetIso={event.revealDate} />
        </div>
      )}

      {/* Scrollable Tabs on Mobile */}
      <div className="flex gap-1 overflow-x-auto border-b border-[#222227] pb-px">
        {(
          [
            { key: 'overview', label: 'Overview', show: true },
            { key: 'participants', label: `Participants (${event.participantCount})`, show: true },
            { key: 'assignments', label: 'Assignments', show: event.isOrganizer },
            { key: 'tasks', label: 'Tasks', show: event.isOrganizer },
            { key: 'audit', label: 'Audit Log', show: event.isOrganizer },
          ] as const
        )
          .filter((t) => t.show)
          .map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                'px-3.5 py-2.5 text-xs font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer',
                tab === t.key
                  ? 'border-rose-500 text-zinc-100'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              )}
            >
              {t.label}
            </button>
          ))}
      </div>

      {/* TAB: OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-5">
          {event.isParticipant && <SelfAssignChildCard eventId={event.id} />}
          {event.isOrganizer && event.registrationCode && (
            <Card className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <p className="text-xs text-zinc-400">Event Registration Code</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-zinc-100">
                  {event.registrationCode}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <Button size="sm" variant="secondary" onClick={handleCopyCode}>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Code
                </Button>
                <Button size="sm" variant="secondary" onClick={handleCopyInviteLink}>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Link
                </Button>
                <Button size="sm" onClick={handleCopyShareMessage}>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Invite Message
                </Button>
                {event.status === 'registration_open' && (
                  <Button size="sm" variant="outline" onClick={handleCloseRegistration}>
                    Close Registration
                  </Button>
                )}
              </div>
            </Card>
          )}

          {event.isOrganizer && analyticsData?.analytics && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <StatBox label="Participants" value={analyticsData.analytics.totalParticipants} />
              <StatBox label="Pending Invites" value={analyticsData.analytics.pendingInvitations} />
              <StatBox label="Tasks Sent" value={analyticsData.analytics.totalTasks} />
              <StatBox label="Tasks Completed" value={analyticsData.analytics.completedTasks} />
            </div>
          )}

          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-medium text-zinc-100">Event Configuration</h3>
              {event.isOrganizer && !editingSettings && (
                <Button size="sm" variant="secondary" onClick={startEditingSettings}>
                  Edit Settings
                </Button>
              )}
            </div>

            {editingSettings ? (
              <form onSubmit={handleSaveSettings} className="space-y-4">
                <Input
                  label="Event name"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
                <Textarea
                  label="Description"
                  rows={2}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="Task deadline"
                    type="date"
                    value={editTaskDeadline}
                    onChange={(e) => setEditTaskDeadline(e.target.value)}
                  />
                  <Input
                    label="Planned reveal date"
                    type="date"
                    value={editRevealDate}
                    onChange={(e) => setEditRevealDate(e.target.value)}
                  />
                </div>
                <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editShowFullReveal}
                    onChange={(e) => setEditShowFullReveal(e.target.checked)}
                    className="h-4 w-4 rounded border-zinc-700 bg-zinc-900 accent-rose-600"
                  />
                  Show full event pairings to all participants after final reveal
                </label>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setEditingSettings(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" loading={savingSettings}>
                    Save Settings
                  </Button>
                </div>
              </form>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-zinc-500">Assignment Mode</span>
                  <p className="mt-1 font-medium text-zinc-200 capitalize">
                    {event.assignmentMode.replace('_', ' ')}
                  </p>
                </div>
                <div>
                  <span className="text-zinc-500">Task Deadline</span>
                  <p className="mt-1 font-medium text-zinc-200">{formatDate(event.taskDeadline)}</p>
                </div>
                <div>
                  <span className="text-zinc-500">Reveal Date</span>
                  <p className="mt-1 font-medium text-zinc-200">{formatDate(event.revealDate)}</p>
                </div>
              </div>
            )}
          </Card>

          {event.isOrganizer && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Card className="p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-medium text-zinc-100">
                  <Megaphone className="h-4 w-4 text-rose-400" />
                  Send Event Announcement
                </div>
                <form onSubmit={handleAnnounce} className="space-y-3">
                  <Input
                    placeholder="Announcement title"
                    value={announceTitle}
                    onChange={(e) => setAnnounceTitle(e.target.value)}
                  />
                  <Textarea
                    rows={3}
                    placeholder="Message to all confirmed participants..."
                    value={announceBody}
                    onChange={(e) => setAnnounceBody(e.target.value)}
                  />
                  <Button type="submit" size="sm" variant="secondary" loading={announcing}>
                    Send Announcement
                  </Button>
                </form>
              </Card>

              <Card className="p-5 flex flex-col justify-between space-y-4">
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium text-zinc-100">
                    <Sparkles className="h-4 w-4 text-emerald-400" />
                    Final Identity Reveal
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">
                    Before reveal, Santa identities are strictly hidden across all APIs and emails.
                    Triggering the reveal notifies all participants and unlocks their Secret Santa.
                  </p>
                </div>
                <div>
                  {event.isRevealed ? (
                    <Badge variant="success">Identities Revealed</Badge>
                  ) : (
                    <Button
                      size="sm"
                      disabled={!event.mappingsPublishedAt}
                      onClick={handleTriggerReveal}
                    >
                      Trigger Final Reveal
                    </Button>
                  )}
                </div>
              </Card>
            </div>
          )}
        </div>
      )}

      {/* TAB: PARTICIPANTS */}
      {tab === 'participants' && (
        <div className="space-y-5">
          {event.isOrganizer && (
            <Card className="p-4">
              <form onSubmit={handleInvite} className="flex flex-col sm:flex-row gap-3 sm:items-end">
                <div className="flex-1">
                  <Input
                    label="Invite participant by email"
                    type="email"
                    placeholder="colleague@company.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                  />
                </div>
                <Button type="submit" size="md" className="w-full sm:w-auto">
                  <Mail className="h-3.5 w-3.5" />
                  Send Invite
                </Button>
              </form>
            </Card>
          )}

          <Card className="p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <h2 className="text-sm font-medium text-zinc-100">Confirmed Participants</h2>
              <div className="w-full sm:w-64">
                <Input
                  placeholder="Filter by name or username..."
                  value={participantSearch}
                  onChange={(e) => setParticipantSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="divide-y divide-[#222227]">
              {(participantsData?.participants ?? []).map((p) => (
                <div key={p.userId} className="flex items-center justify-between py-3 gap-3">
                  <div>
                    <p className="text-sm font-medium text-zinc-100">{p.displayName}</p>
                    <p className="font-mono text-xs text-zinc-400">@{p.username}</p>
                  </div>
                  {event.isOrganizer && !event.mappingsPublishedAt && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleRemoveParticipant(p.userId)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-400" />
                    </Button>
                  )}
                </div>
              ))}
              {(participantsData?.participants ?? []).length === 0 && (
                <p className="text-xs text-zinc-500 py-4 text-center">No participants found.</p>
              )}
            </div>
          </Card>

          {event.isOrganizer && (invitationsData?.invitations ?? []).length > 0 && (
            <Card className="p-4 sm:p-5 space-y-3">
              <h3 className="text-sm font-medium text-zinc-100">Invitations</h3>
              <div className="divide-y divide-[#222227]">
                {invitationsData!.invitations.map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between py-2.5 text-xs gap-2">
                    <span className="text-zinc-300 truncate">{inv.email}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      {inv.status === 'pending' && inv.token && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            const url = `${window.location.origin}/invite/${inv.token}`;
                            void navigator.clipboard.writeText(url);
                            toast('Invite link copied', 'success');
                          }}
                        >
                          <Copy className="h-3 w-3" />
                          Copy Link
                        </Button>
                      )}
                      <Badge variant={inv.status === 'accepted' ? 'success' : 'warning'}>
                        {inv.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* TAB: ASSIGNMENTS (ORGANIZER ONLY) */}
      {tab === 'assignments' && event.isOrganizer && (
        <div className="space-y-5">
          {/* Validation & Publish Banner */}
          {assignmentsData?.validation && (
            <Card className="p-4 sm:p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-2">
                  {assignmentsData.published ? (
                    <Lock className="h-4 w-4 text-emerald-400" />
                  ) : assignmentsData.validation.valid ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-amber-400" />
                  )}
                  <span className="text-sm font-medium text-zinc-100">
                    {assignmentsData.published
                      ? 'Assignments Published & Locked'
                      : assignmentsData.validation.valid
                        ? 'All mappings valid and ready to publish'
                        : `Mapping Incomplete (${assignmentsData.validation.mappedCount}/${assignmentsData.validation.totalParticipants})`}
                  </span>
                </div>

                {!assignmentsData.published && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button size="sm" variant="secondary" onClick={handleGenerateRandom}>
                      <Shuffle className="h-3.5 w-3.5" />
                      Auto-Generate
                    </Button>
                    <Button
                      size="sm"
                      disabled={!assignmentsData.validation.valid}
                      onClick={handlePublish}
                    >
                      Publish Assignments
                    </Button>
                  </div>
                )}
              </div>

              {!assignmentsData.validation.valid &&
                assignmentsData.validation.errors.length > 0 && (
                  <ul className="space-y-1 rounded-md border border-amber-800/40 bg-amber-950/20 p-3 text-xs text-amber-200">
                    {assignmentsData.validation.errors.map((err, idx) => (
                      <li key={idx}>• {err}</li>
                    ))}
                  </ul>
                )}
            </Card>
          )}

          {/* Manual Pre-Mapped Builder */}
          {!assignmentsData?.published && (
            <Card className="p-4 sm:p-5 space-y-4">
              <h3 className="text-sm font-medium text-zinc-100">
                Pre-Mapped Assignment Builder
              </h3>
              <form
                onSubmit={handleAddMapping}
                className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end"
              >
                <ParticipantAutocomplete
                  eventId={event.id}
                  label="Secret Santa"
                  selected={selectedSanta}
                  onSelect={setSelectedSanta}
                />
                <ParticipantAutocomplete
                  eventId={event.id}
                  label="Assigned Child"
                  selected={selectedChild}
                  onSelect={setSelectedChild}
                />
                <Button type="submit" className="w-full md:w-auto">
                  Add Mapping
                </Button>
              </form>
            </Card>
          )}

          {/* Current Mappings List */}
          <Card className="p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-medium text-zinc-100">
              Current Pairings ({assignmentsData?.pairs.length ?? 0})
            </h3>
            <div className="divide-y divide-[#222227]">
              {(assignmentsData?.pairs ?? []).map((pair) => (
                <div
                  key={`${pair.santa.id}-${pair.child.id}`}
                  className="flex items-center justify-between py-2.5 text-xs gap-2"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-zinc-200">{pair.santa.displayName}</span>
                    <span className="font-mono text-zinc-500">(@{pair.santa.username})</span>
                    <span className="text-rose-400">→</span>
                    <span className="font-medium text-zinc-200">{pair.child.displayName}</span>
                    <span className="font-mono text-zinc-500">(@{pair.child.username})</span>
                    {pair.locked ? (
                      <Badge variant="success">Locked</Badge>
                    ) : (
                      <Badge variant="neutral">Draft</Badge>
                    )}
                  </div>
                  {!assignmentsData?.published && pair.id && (
                    <button
                      type="button"
                      onClick={() => handleDeleteMapping(pair.id!)}
                      className="text-zinc-500 hover:text-red-400 p-1 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {(assignmentsData?.pairs ?? []).length === 0 && (
                <p className="text-xs text-zinc-500 py-4 text-center">
                  No mappings created yet. Use Auto-Generate, the manual builder, or CSV import.
                </p>
              )}
            </div>
          </Card>

          {/* CSV Import */}
          {!assignmentsData?.published && (
            <Card className="p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Upload className="h-4 w-4 text-zinc-400" />
                <h3 className="text-sm font-medium text-zinc-100">CSV Import</h3>
              </div>
              <Textarea
                rows={4}
                placeholder={'santa_username,child_username\nalice,bob\nbob,charlie'}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="font-mono text-xs"
              />
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!csvText.trim()}
                  onClick={() => handleCsvPreview(false)}
                >
                  Validate & Preview CSV
                </Button>
                {csvPreview?.allValid && (
                  <Button size="sm" onClick={() => handleCsvPreview(true)}>
                    Commit CSV Mappings
                  </Button>
                )}
              </div>

              {csvPreview && (
                <div className="space-y-2 pt-2">
                  {csvPreview.summaryErrors.length > 0 && (
                    <div className="rounded border border-red-800/60 bg-red-950/30 p-3 text-xs text-red-300 space-y-1">
                      {csvPreview.summaryErrors.map((e, i) => (
                        <p key={i}>• {e}</p>
                      ))}
                    </div>
                  )}
                  <div className="divide-y divide-[#222227] rounded border border-[#222227]">
                    {csvPreview.rows.map((r) => (
                      <div key={r.rowNumber} className="px-3 py-2 text-xs flex items-center justify-between gap-2">
                        <span className="font-mono text-zinc-300">
                          #{r.rowNumber}: {r.santaUsername} → {r.childUsername}
                        </span>
                        {r.valid ? (
                          <Badge variant="success">Valid</Badge>
                        ) : (
                          <span className="text-red-400">{r.errors[0]}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          )}

          {/* Exclusion Rules for Auto-Generate */}
          {!assignmentsData?.published && (
            <Card className="p-4 sm:p-5 space-y-4">
              <div>
                <h3 className="text-sm font-medium text-zinc-100">
                  Automatic Draw Exclusion Rules
                </h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Prevent specific pairs (e.g., spouses or direct reports) from being matched when
                  running Auto-Generate.
                </p>
              </div>

              <form
                onSubmit={handleAddExclusion}
                className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end"
              >
                <ParticipantAutocomplete
                  eventId={event.id}
                  label="Secret Santa"
                  selected={exSanta}
                  onSelect={setExSanta}
                />
                <ParticipantAutocomplete
                  eventId={event.id}
                  label="Cannot Draw"
                  selected={exChild}
                  onSelect={setExChild}
                />
                <Button type="submit" variant="secondary" className="w-full md:w-auto">
                  Add Exclusion
                </Button>
              </form>

              {(exclusionsData?.exclusions ?? []).length > 0 && (
                <div className="divide-y divide-[#222227] rounded border border-[#222227]">
                  {exclusionsData!.exclusions.map((ex) => (
                    <div
                      key={ex.id}
                      className="px-3 py-2.5 text-xs flex items-center justify-between gap-2"
                    >
                      <span>
                        <span className="font-medium text-zinc-200">{ex.santa.displayName}</span>{' '}
                        <span className="font-mono text-zinc-500">(@{ex.santa.username})</span>{' '}
                        <span className="text-amber-400">≠</span>{' '}
                        <span className="font-medium text-zinc-200">
                          {ex.excludedChild.displayName}
                        </span>{' '}
                        <span className="font-mono text-zinc-500">
                          (@{ex.excludedChild.username})
                        </span>
                      </span>
                      <button
                        type="button"
                        aria-label="Remove exclusion"
                        onClick={() => handleDeleteExclusion(ex.id)}
                        className="text-zinc-500 hover:text-red-400 p-1 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {/* TAB: TASKS PROGRESS (ORGANIZER ONLY, ANONYMIZED) */}
      {tab === 'tasks' && event.isOrganizer && (
        <div className="space-y-4">
          <div className="rounded-md border border-[#222227] bg-[#111114] px-4 py-3 text-xs text-zinc-400 flex items-center gap-2">
            <Lock className="h-3.5 w-3.5 text-rose-400 shrink-0" />
            <span>
              Task progress is anonymized—Santa and recipient identities remain hidden to preserve
              secrecy.
            </span>
          </div>

          <Card className="divide-y divide-[#222227]">
            {(tasksOverviewData?.tasks ?? []).map((t) => {
              const isOverdue =
                t.deadline &&
                !['completed', 'cancelled'].includes(t.status) &&
                new Date(t.deadline) < new Date();
              return (
                <div
                  key={t.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-zinc-200">{t.title}</span>
                      <Badge variant="neutral">{t.category.replace('_', ' ')}</Badge>
                      {isOverdue && <Badge variant="danger">Overdue</Badge>}
                    </div>
                    <p className="mt-1 text-zinc-500">
                      Created {formatDate(t.createdAt)} · Due {formatDate(t.deadline)}
                    </p>
                  </div>
                  <Badge
                    variant={
                      t.status === 'completed'
                        ? 'success'
                        : t.status === 'in_progress'
                          ? 'info'
                          : 'warning'
                    }
                    className="self-start sm:self-center shrink-0"
                  >
                    {t.status.replace('_', ' ')}
                  </Badge>
                </div>
              );
            })}
            {(tasksOverviewData?.tasks ?? []).length === 0 && (
              <p className="p-6 text-center text-xs text-zinc-500">
                No tasks have been sent in this event yet.
              </p>
            )}
          </Card>
        </div>
      )}

      {/* TAB: AUDIT LOG */}
      {tab === 'audit' && event.isOrganizer && (
        <div className="space-y-3">
          <Card className="divide-y divide-[#222227]">
            {auditLogs.map((log) => (
              <div key={log.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-mono text-rose-300">{log.action}</span>
                  <span className="text-zinc-500 ml-2">by @{log.actorUsername}</span>
                </div>
                <span className="text-zinc-500 shrink-0">{formatDateTime(log.createdAt)}</span>
              </div>
            ))}
            {auditLogs.length === 0 && (
              <p className="p-6 text-center text-xs text-zinc-500">No audit entries yet.</p>
            )}
          </Card>

          {hasMoreLogs && (
            <div className="flex justify-center">
              <Button size="sm" variant="secondary" loading={loadingMoreLogs} onClick={loadMoreLogs}>
                Load more logs
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function StatBox({ label, value }: { label: string; value: number }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-zinc-400">{label}</p>
      <p className="mt-1.5 text-xl font-semibold tabular-nums text-zinc-100">{value}</p>
    </Card>
  );
}
