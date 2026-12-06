import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordSchema, resetPasswordSchema } from '@mysanta/validation';
import { Gift, CheckCircle2 } from 'lucide-react';
import { z } from 'zod';
import { apiRequest, ApiClientError } from '../lib/api';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof forgotPasswordSchema>>({
    resolver: zodResolver(forgotPasswordSchema),
  });

  const onSubmit = async (values: z.infer<typeof forgotPasswordSchema>) => {
    await apiRequest('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify(values),
    });
    setSent(true);
  };

  return (
    <div className="min-h-screen bg-[#09090b] flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-sm rounded-lg border border-[#222227] bg-[#111114] p-6">
        <div className="flex items-center gap-2 mb-5">
          <Gift className="h-4 w-4 text-rose-500" />
          <span className="text-sm font-semibold">MySanta</span>
        </div>

        {sent ? (
          <div className="space-y-3">
            <CheckCircle2 className="h-7 w-7 text-emerald-400" />
            <h1 className="text-base font-semibold">Reset link sent</h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              If an account exists for that email, a password reset link has been sent.
            </p>
            <Link to="/login" className="block pt-2">
              <Button variant="secondary" className="w-full">
                Return to sign in
              </Button>
            </Link>
          </div>
        ) : (
          <>
            <h1 className="text-lg font-semibold">Forgot password</h1>
            <p className="mt-1 text-xs text-zinc-400">
              Enter your email to receive a password reset link.
            </p>
            <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4">
              <Input
                label="Email"
                type="email"
                error={errors.email?.message}
                {...register('email')}
              />
              <Button type="submit" className="w-full" loading={isSubmitting}>
                Send reset link
              </Button>
            </form>
            <Link to="/login" className="mt-4 block text-center text-xs text-zinc-400 hover:text-zinc-200">
              Back to sign in
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

export function ResetPasswordPage() {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const queryParams = new URLSearchParams(window.location.search);
  const token = hashParams.get('access_token') || queryParams.get('token') || '';

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof resetPasswordSchema>>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { token },
  });

  const onSubmit = async (values: z.infer<typeof resetPasswordSchema>) => {
    setError(null);
    try {
      await apiRequest('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to reset password.');
    }
  };

  return (
    <div className="min-h-screen bg-[#09090b] flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-sm rounded-lg border border-[#222227] bg-[#111114] p-6">
        <h1 className="text-lg font-semibold">Set new password</h1>
        {done ? (
          <div className="mt-4 space-y-3">
            <p className="text-xs text-emerald-300">Password updated successfully.</p>
            <Link to="/login">
              <Button className="w-full">Sign in</Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="mt-4 space-y-4">
            {error && (
              <div className="rounded border border-red-800/60 bg-red-950/40 p-2.5 text-xs text-red-300">
                {error}
              </div>
            )}
            <input type="hidden" {...register('token')} />
            <Input
              label="New password"
              type="password"
              error={errors.password?.message}
              {...register('password')}
            />
            <Input
              label="Confirm password"
              type="password"
              error={errors.confirmPassword?.message}
              {...register('confirmPassword')}
            />
            <Button type="submit" className="w-full" loading={isSubmitting}>
              Update password
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

export function VerifyEmailPage() {
  return (
    <div className="min-h-screen bg-[#09090b] flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-sm rounded-lg border border-[#222227] bg-[#111114] p-6 text-center space-y-4">
        <CheckCircle2 className="h-9 w-9 text-emerald-400 mx-auto" />
        <h1 className="text-lg font-semibold">Email verified</h1>
        <p className="text-xs text-zinc-400 leading-relaxed">
          Your email address has been confirmed. You can now sign in and join Secret Santa events.
        </p>
        <Link to="/login" className="block">
          <Button className="w-full">Continue to Sign in</Button>
        </Link>
      </div>
    </div>
  );
}
