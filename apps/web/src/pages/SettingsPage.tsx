import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { updateProfileSchema } from '@mysanta/validation';
import { z } from 'zod';
import { apiRequest, ApiClientError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../components/ui/Toast';
import { Badge, Card } from '../components/ui/Primitives';
import { Button } from '../components/ui/Button';
import { Input, Textarea } from '../components/ui/Input';

export function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const { toast } = useToast();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof updateProfileSchema>>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: {
      displayName: user?.displayName ?? '',
      username: user?.username ?? '',
      giftPreferences: user?.giftPreferences ?? '',
    },
  });

  const onSubmit = async (values: z.infer<typeof updateProfileSchema>) => {
    try {
      await apiRequest('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify(values),
      });
      await refreshUser();
      toast('Profile updated', 'success');
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : 'Failed to update profile', 'error');
    }
  };

  return (
    <div className="space-y-5 max-w-xl">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Account Settings</h1>
        <p className="mt-0.5 text-xs text-zinc-400">
          Update your display name and unique username.
        </p>
      </div>

      <Card className="p-5 space-y-5">
        <div className="flex items-center justify-between pb-4 border-b border-[#222227]">
          <div>
            <p className="text-xs text-zinc-400">Email address</p>
            <p className="text-sm font-medium text-zinc-100 mt-0.5">{user?.email}</p>
          </div>
          <Badge variant={user?.emailVerified ? 'success' : 'warning'}>
            {user?.emailVerified ? 'Verified' : 'Unverified'}
          </Badge>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Input
            label="Display name"
            error={errors.displayName?.message}
            {...register('displayName')}
          />
          <Input
            label="Username"
            hint="Changing your username validates uniqueness server-side."
            error={errors.username?.message}
            {...register('username')}
          />
          <Textarea
            label="Gift Preferences & Wishlist (optional)"
            rows={3}
            placeholder="Likes, hobbies, favorite snacks, shirt size, allergies, or things to avoid..."
            error={errors.giftPreferences?.message}
            {...register('giftPreferences')}
          />
          <Button type="submit" loading={isSubmitting}>
            Save Changes
          </Button>
        </form>
      </Card>
    </div>
  );
}
