import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Gift } from 'lucide-react';
import { apiRequest, ApiClientError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../components/ui/Toast';
import { Button } from '../components/ui/Button';

export function InviteAcceptPage() {
  const { token } = useParams<{ token: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [joining, setJoining] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ['invite', token],
    queryFn: () =>
      apiRequest<{
        invitation: {
          id: string;
          event_id: string;
          status: string;
          events: { id: string; name: string; description: string | null };
        };
      }>(`/api/events/invite/${token}`),
    enabled: Boolean(token),
  });

  const handleAccept = async () => {
    setJoining(true);
    try {
      const res = await apiRequest<{ eventId: string }>('/api/events/join', {
        method: 'POST',
        body: JSON.stringify({ inviteToken: token }),
      });
      toast('Successfully joined event!', 'success');
      navigate(`/events/${res.eventId}`);
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Could not accept invitation', 'error');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090b] flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md rounded-lg border border-[#222227] bg-[#111114] p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Gift className="h-4 w-4 text-rose-500" />
          <span className="text-sm font-semibold">Event Invitation</span>
        </div>

        {isLoading ? (
          <p className="text-xs text-zinc-400">Loading invitation...</p>
        ) : error || !data?.invitation ? (
          <p className="text-xs text-red-400">This invitation link is invalid or expired.</p>
        ) : (
          <>
            <div>
              <h1 className="text-lg font-semibold text-zinc-100">
                {data.invitation.events?.name}
              </h1>
              {data.invitation.events?.description && (
                <p className="mt-1 text-xs text-zinc-400">
                  {data.invitation.events.description}
                </p>
              )}
            </div>

            {user ? (
              <Button className="w-full" onClick={handleAccept} loading={joining}>
                Accept & Join Event
              </Button>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-zinc-400">
                  Sign in with your invited email address to accept.
                </p>
                <Link to="/login" className="block">
                  <Button className="w-full">Sign in to accept</Button>
                </Link>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
