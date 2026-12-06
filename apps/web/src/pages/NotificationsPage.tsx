import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff, BellRing, CheckCheck, ChevronRight } from 'lucide-react';
import type { NotificationDTO } from '@mysanta/shared';
import { apiRequest } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Card, EmptyState } from '../components/ui/Primitives';
import { Button } from '../components/ui/Button';
import { cn, formatDateTime } from '../lib/utils';

function resolveNotificationPath(n: NotificationDTO): string | null {
  if (n.actionUrl) {
    if (n.actionUrl.endsWith('/child')) return '/my-child';
    return n.actionUrl;
  }

  switch (n.type) {
    case 'new_task':
    case 'new_reply':
    case 'task_reminder':
    case 'task_completed':
      return '/tasks';
    case 'assignment_published':
    case 'identity_reveal':
      return '/my-child';
    case 'registration_confirmed':
    case 'event_announcement':
    case 'event_invitation':
      return n.eventId ? `/events/${n.eventId}` : '/events';
    default:
      return n.eventId ? `/events/${n.eventId}` : '/dashboard';
  }
}

export function NotificationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [extraItems, setExtraItems] = useState<NotificationDTO[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMoreExtra, setHasMoreExtra] = useState<boolean | null>(null);
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const [osAlertsDisabled, setOsAlertsDisabled] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? localStorage.getItem('mysanta_os_alerts_disabled') === 'true'
      : false
  );

  const { data, isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => {
      setExtraItems([]);
      setHasMoreExtra(null);
      return apiRequest<{ notifications: NotificationDTO[]; hasMore?: boolean }>(
        '/api/notifications?limit=20&offset=0'
      );
    },
  });

  const notifications = [...(data?.notifications ?? []), ...extraItems];
  const hasMore = hasMoreExtra ?? Boolean(data?.hasMore);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const res = await apiRequest<{ notifications: NotificationDTO[]; hasMore?: boolean }>(
        `/api/notifications?limit=20&offset=${notifications.length}`
      );
      setExtraItems((prev) => [...prev, ...res.notifications]);
      setHasMoreExtra(Boolean(res.hasMore));
    } finally {
      setLoadingMore(false);
    }
  };

  const markAllRead = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
  };

  const handleNotificationClick = async (n: NotificationDTO) => {
    if (!n.readAt) {
      await apiRequest(`/api/notifications/${n.id}/read`, { method: 'PATCH' });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    }
    const target = resolveNotificationPath(n);
    if (target) {
      navigate(target);
    }
  };

  const requestOsNotifications = async () => {
    if (!('Notification' in window)) return;
    const result = await Notification.requestPermission();
    setPerm(result);
    if (result === 'granted') {
      localStorage.removeItem('mysanta_os_alerts_disabled');
      setOsAlertsDisabled(false);
      toast('OS-level alerts enabled for new tasks and replies!', 'success');
    } else if (result === 'denied') {
      toast('Notifications blocked by browser settings.', 'error');
    }
  };

  const toggleOsAlerts = () => {
    if (osAlertsDisabled) {
      localStorage.removeItem('mysanta_os_alerts_disabled');
      setOsAlertsDisabled(false);
      toast('OS-level alerts turned on', 'success');
    } else {
      localStorage.setItem('mysanta_os_alerts_disabled', 'true');
      setOsAlertsDisabled(true);
      toast('OS-level alerts paused on this device', 'info');
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Notifications</h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Click any alert to jump directly to the relevant task or event.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {perm === 'granted' ? (
            <Button size="sm" variant="outline" onClick={toggleOsAlerts}>
              {osAlertsDisabled ? (
                <>
                  <BellOff className="h-3.5 w-3.5 text-zinc-400" />
                  OS Alerts Off
                </>
              ) : (
                <>
                  <BellRing className="h-3.5 w-3.5 text-emerald-400" />
                  OS Alerts On
                </>
              )}
            </Button>
          ) : (
            perm !== 'unsupported' &&
            perm !== 'denied' && (
              <Button size="sm" variant="outline" onClick={requestOsNotifications}>
                <BellRing className="h-3.5 w-3.5" />
                Enable OS Alerts
              </Button>
            )
          )}

          {notifications.some((n) => !n.readAt) && (
            <Button size="sm" variant="secondary" onClick={markAllRead}>
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </Button>
          )}
        </div>
      </div>

      {isLoading ? (
        <p className="text-xs text-zinc-500 py-8">Loading notifications...</p>
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-4 w-4" />}
          title="All caught up"
          description="You have no notifications right now."
        />
      ) : (
        <div className="space-y-3">
          <Card className="divide-y divide-[#222227]">
            {notifications.map((n) => {
              const target = resolveNotificationPath(n);
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => void handleNotificationClick(n)}
                  className={cn(
                    'w-full text-left p-4 transition-colors cursor-pointer flex items-start justify-between gap-3',
                    !n.readAt ? 'bg-rose-950/10 hover:bg-rose-950/20' : 'hover:bg-[#141418]'
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {!n.readAt && <span className="h-2 w-2 rounded-full bg-rose-500 shrink-0" />}
                      <p className="text-sm font-medium text-zinc-100">{n.title}</p>
                    </div>
                    <p className="mt-1 text-xs text-zinc-400 leading-relaxed">{n.body}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 text-[11px] text-zinc-500">
                    <span>{formatDateTime(n.createdAt)}</span>
                    {target && <ChevronRight className="h-3.5 w-3.5" />}
                  </div>
                </button>
              );
            })}
          </Card>

          {hasMore && (
            <div className="flex justify-center">
              <Button size="sm" variant="secondary" loading={loadingMore} onClick={loadMore}>
                Load more
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
