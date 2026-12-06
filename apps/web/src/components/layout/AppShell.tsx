import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CalendarDays,
  CheckSquare,
  Gift,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { NotificationDTO } from '@mysanta/shared';
import { apiRequest, ApiClientError, getAccessToken } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../ui/Toast';
import { cn } from '../../lib/utils';

const PARTICIPANT_NAV = [
  { to: '/dashboard', label: 'Overview', mobileLabel: 'Home', icon: LayoutDashboard },
  { to: '/tasks', label: 'Tasks', mobileLabel: 'Tasks', icon: CheckSquare },
  { to: '/my-child', label: 'My Child', mobileLabel: 'Child', icon: Gift },
  { to: '/events', label: 'Events', mobileLabel: 'Events', icon: CalendarDays },
  { to: '/notifications', label: 'Notifications', mobileLabel: 'Alerts', icon: Bell },
];

const ORGANIZER_NAV = [
  { to: '/dashboard', label: 'Overview', mobileLabel: 'Home', icon: LayoutDashboard },
  { to: '/events', label: 'Events', mobileLabel: 'Events', icon: CalendarDays },
  { to: '/notifications', label: 'Notifications', mobileLabel: 'Alerts', icon: Bell },
];

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);

  const handleResendVerification = async () => {
    setResendingVerification(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/resend-verification', {
        method: 'POST',
      });
      toast(res.message, 'success');
    } catch (err) {
      toast(
        err instanceof ApiClientError ? err.message : 'Unable to resend verification email',
        'error'
      );
    } finally {
      setResendingVerification(false);
    }
  };

  const isOrganizer = user?.role === 'organizer';
  const navItems = isOrganizer ? ORGANIZER_NAV : PARTICIPANT_NAV;

  useEffect(() => {
    if (!user) return;
    const token = getAccessToken();
    const apiBase = import.meta.env.VITE_API_URL || '';
    const url = token
      ? `${apiBase}/api/stream?token=${encodeURIComponent(token)}`
      : `${apiBase}/api/stream`;

    const es = new EventSource(url, { withCredentials: true });
    es.addEventListener('notification', (ev) => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted' &&
        localStorage.getItem('mysanta_os_alerts_disabled') !== 'true'
      ) {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as {
            title?: string;
            body?: string;
            actionUrl?: string | null;
          };
          if (data.title) {
            const osNotif = new Notification(data.title, {
              body: data.body ?? '',
              icon: '/icon.svg',
            });
            osNotif.onclick = () => {
              window.focus();
              if (data.actionUrl) {
                const target = data.actionUrl.endsWith('/child') ? '/my-child' : data.actionUrl;
                navigate(target);
              }
              osNotif.close();
            };
          }
        } catch {
          // ignore malformed event data
        }
      }
    });
    es.addEventListener('task_message', () => {
      void queryClient.invalidateQueries({ queryKey: ['task-messages'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    });

    return () => es.close();
  }, [user, queryClient]);

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiRequest<{ notifications: NotificationDTO[] }>('/api/notifications'),
    refetchInterval: 30000,
    enabled: Boolean(user),
  });

  const unreadCount = (notifData?.notifications ?? []).filter((n) => !n.readAt).length;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-dvh bg-[#09090b] text-zinc-100 flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 border-r border-[#222227] bg-[#0c0c0f]">
        <div className="flex h-14 items-center gap-2.5 px-5 border-b border-[#222227]">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-rose-600 text-white">
            <Gift className="h-4 w-4" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-zinc-100">MySanta</span>
          <span className="ml-auto rounded border border-[#27272a] bg-[#141418] px-1.5 py-0.5 font-mono text-[10px] uppercase text-zinc-400">
            {isOrganizer ? 'Host' : 'Member'}
          </span>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'flex items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-[#18181b] text-zinc-100 border border-[#27272a]'
                      : 'text-zinc-400 hover:bg-[#141418] hover:text-zinc-200 border border-transparent'
                  )
                }
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.to === '/notifications' && unreadCount > 0 && (
                  <span className="rounded-full bg-rose-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                    {unreadCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-[#222227] p-3 space-y-1">
          <NavLink
            to="/settings"
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-[#18181b] text-zinc-100'
                  : 'text-zinc-400 hover:bg-[#141418] hover:text-zinc-200'
              )
            }
          >
            <Settings className="h-4 w-4" />
            Account Settings
          </NavLink>

          <div className="flex items-center justify-between rounded-md px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-zinc-200">{user?.displayName}</p>
              <p className="truncate font-mono text-[11px] text-zinc-500">@{user?.username}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="rounded-md p-1.5 text-zinc-400 hover:bg-[#18181b] hover:text-zinc-200 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#222227] bg-[#0c0c0f]/95 backdrop-blur px-4 md:hidden">
        <Link to="/dashboard" className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-rose-600 text-white">
            <Gift className="h-4 w-4" />
          </div>
          <span className="text-sm font-semibold tracking-tight">MySanta</span>
        </Link>

        <div className="flex items-center gap-2">
          <Link
            to="/notifications"
            aria-label="Notifications"
            className="relative flex h-10 w-10 items-center justify-center rounded-md text-zinc-400 hover:bg-[#18181b]"
          >
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-rose-500" />
            )}
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-md text-zinc-300 hover:bg-[#18181b]"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            className="fixed inset-y-0 right-0 w-72 bg-[#111114] border-l border-[#222227] p-4 flex flex-col"
          >
            <div className="flex items-center justify-between pb-4 border-b border-[#222227]">
              <div>
                <p className="text-sm font-medium text-zinc-100">{user?.displayName}</p>
                <p className="font-mono text-xs text-zinc-500">@{user?.username}</p>
              </div>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileMenuOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-md text-zinc-400 hover:bg-[#18181b]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-1 flex-1">
              <Link
                to="/settings"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 rounded-md px-3 py-3 text-sm text-zinc-200 hover:bg-[#18181b]"
              >
                <Settings className="h-4 w-4 text-zinc-400" />
                Account Settings
              </Link>
              {isOrganizer && (
                <Link
                  to="/events/new"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 rounded-md px-3 py-3 text-sm text-zinc-200 hover:bg-[#18181b]"
                >
                  <CalendarDays className="h-4 w-4 text-zinc-400" />
                  Create Event
                </Link>
              )}
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-3 rounded-md px-3 py-3 text-sm text-red-300 hover:bg-red-950/40"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 md:pl-60 pb-24 md:pb-8">
        {user && !user.emailVerified && (
          <div className="border-b border-amber-800/50 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                Your email address is not verified yet. Please verify your email before joining or creating events.
              </span>
            </div>
            <button
              type="button"
              disabled={resendingVerification}
              onClick={handleResendVerification}
              className="font-medium text-amber-100 underline hover:text-white disabled:opacity-50 cursor-pointer shrink-0"
            >
              {resendingVerification ? 'Sending...' : 'Resend verification email'}
            </button>
          </div>
        )}
        <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 md:py-8">
          <Outlet />
        </div>
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-[#222227] bg-[#09090b]/95 backdrop-blur pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className={cn('grid h-16', isOrganizer ? 'grid-cols-3' : 'grid-cols-5')}>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
                    isActive ? 'text-rose-400' : 'text-zinc-500 hover:text-zinc-300'
                  )
                }
              >
                <div className="relative">
                  <Icon className="h-5 w-5" />
                  {item.to === '/notifications' && unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1.5 h-2 w-2 rounded-full bg-rose-500" />
                  )}
                </div>
                <span>{item.mobileLabel}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
