import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginInput } from '@mysanta/validation';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { ApiClientError } from '../lib/api';
import { AuthLayout } from '../components/layout/AuthLayout';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const fromLoc = (location.state as { from?: { pathname: string; search?: string } } | null)?.from;
  const from = fromLoc ? `${fromLoc.pathname}${fromLoc.search ?? ''}` : '/dashboard';

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginInput) => {
    setServerError(null);
    try {
      await login(values.email, values.password);
      const pendingCode = localStorage.getItem('mysanta_pending_code');
      if (pendingCode) {
        localStorage.removeItem('mysanta_pending_code');
        navigate(`/events?code=${encodeURIComponent(pendingCode)}`, { replace: true });
        return;
      }
      navigate(from, { replace: true });
    } catch (err) {
      setServerError(
        err instanceof ApiClientError ? err.message : 'Unable to sign in. Please try again.'
      );
    }
  };

  return (
    <AuthLayout>
      <div className="rounded-xl border border-[#222227] bg-[#111114] p-6 sm:p-7">
        <h1 className="text-xl font-semibold tracking-tight text-zinc-100">Sign in</h1>
        <p className="mt-1 text-xs text-zinc-400">
          Access your Secret Santa events and anonymous tasks.
        </p>

        {serverError && (
          <div className="mt-4 rounded-md border border-red-800/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4">
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            error={errors.email?.message}
            {...register('email')}
          />

          <div className="space-y-1.5">
            <div className="relative">
              <Input
                label="Password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="••••••••"
                className="pr-10"
                error={errors.password?.message}
                {...register('password')}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-[30px] md:top-[27px] text-zinc-500 hover:text-zinc-300 p-1 cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <div className="flex justify-end">
              <Link to="/forgot-password" className="text-xs text-zinc-400 hover:text-zinc-200">
                Forgot password?
              </Link>
            </div>
          </div>

          <Button type="submit" className="w-full" loading={isSubmitting}>
            Sign in
          </Button>
        </form>
      </div>

      <p className="mt-5 text-center text-xs text-zinc-500">
        Don&apos;t have an account?{' '}
        <Link to="/register" className="text-zinc-200 hover:underline">
          Create one
        </Link>
      </p>
    </AuthLayout>
  );
}
