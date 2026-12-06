import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { registerSchema, type RegisterInput } from '@mysanta/validation';
import { Check, CheckCircle2, Eye, EyeOff, Shield, User } from 'lucide-react';
import { apiRequest, ApiClientError } from '../lib/api';
import { AuthLayout } from '../components/layout/AuthLayout';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { cn } from '../lib/utils';

export function RegisterPage() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { role: 'participant' },
  });

  const selectedRole = watch('role');
  const usernameValue = watch('username');
  const passwordValue = watch('password') ?? '';

  const pwChecks = [
    { label: '8+ chars', ok: passwordValue.length >= 8 },
    { label: 'Uppercase', ok: /[A-Z]/.test(passwordValue) },
    { label: 'Lowercase', ok: /[a-z]/.test(passwordValue) },
    { label: 'Number', ok: /[0-9]/.test(passwordValue) },
  ];

  useEffect(() => {
    const trimmed = (usernameValue ?? '').trim();
    if (trimmed.length < 3 || !/^[a-zA-Z0-9_]+$/.test(trimmed)) {
      setUsernameStatus('idle');
      return;
    }

    setUsernameStatus('checking');
    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest<{ available: boolean }>(
          `/api/auth/check-username?username=${encodeURIComponent(trimmed)}`
        );
        setUsernameStatus(res.available ? 'available' : 'taken');
      } catch {
        setUsernameStatus('idle');
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [usernameValue]);

  const onSubmit = async (values: RegisterInput) => {
    setServerError(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      setSuccessMsg(res.message);
    } catch (err) {
      setServerError(
        err instanceof ApiClientError ? err.message : 'Registration failed. Please try again.'
      );
    }
  };

  return (
    <AuthLayout>
      <div className="rounded-xl border border-[#222227] bg-[#111114] p-6 sm:p-7">
        {successMsg ? (
          <div className="text-center py-4 space-y-3">
            <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto" />
            <h1 className="text-base font-semibold text-zinc-100">Check your inbox</h1>
            <p className="text-xs text-zinc-400 leading-relaxed">{successMsg}</p>
            <Link to="/login" className="block pt-2">
              <Button className="w-full">Back to sign in</Button>
            </Link>
          </div>
        ) : (
          <>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-100">Create account</h1>
            <p className="mt-1 text-xs text-zinc-400">
              Choose whether you are joining as a participant or hosting events as an organizer.
            </p>

            {/* Role Split Selector */}
            <div className="mt-4 grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Account type">
              <button
                type="button"
                role="radio"
                aria-checked={selectedRole === 'participant'}
                onClick={() => setValue('role', 'participant')}
                className={cn(
                  'flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors cursor-pointer',
                  selectedRole === 'participant'
                    ? 'border-rose-500/70 bg-rose-950/20 text-zinc-100'
                    : 'border-[#27272a] bg-[#0c0c0f] text-zinc-400 hover:border-zinc-700'
                )}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <User className="h-3.5 w-3.5 text-rose-400" />
                  Participant
                </div>
                <span className="text-[11px] leading-snug text-zinc-400">
                  Join events & exchange anonymous tasks
                </span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={selectedRole === 'organizer'}
                onClick={() => setValue('role', 'organizer')}
                className={cn(
                  'flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors cursor-pointer',
                  selectedRole === 'organizer'
                    ? 'border-rose-500/70 bg-rose-950/20 text-zinc-100'
                    : 'border-[#27272a] bg-[#0c0c0f] text-zinc-400 hover:border-zinc-700'
                )}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <Shield className="h-3.5 w-3.5 text-rose-400" />
                  Organizer
                </div>
                <span className="text-[11px] leading-snug text-zinc-400">
                  Create events, invite & manage pairings
                </span>
              </button>
            </div>

            {serverError && (
              <div className="mt-4 rounded-md border border-red-800/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
                {serverError}
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-4 space-y-3.5">
              <Input
                label="Full name"
                placeholder="Alex Rivera"
                error={errors.fullName?.message}
                {...register('fullName')}
              />
              <div className="space-y-1">
                <Input
                  label="Username"
                  placeholder="alex_rivera"
                  hint="3–24 chars: letters, numbers, underscores"
                  error={
                    errors.username?.message ||
                    (usernameStatus === 'taken' ? 'That username is already taken' : undefined)
                  }
                  {...register('username')}
                />
                {usernameStatus === 'available' && !errors.username && (
                  <p className="text-[11px] text-emerald-400">Username is available</p>
                )}
              </div>
              <Input
                label="Email"
                type="email"
                autoComplete="email"
                placeholder="alex@company.com"
                error={errors.email?.message}
                {...register('email')}
              />
              <div className="space-y-2">
                <div className="relative">
                  <Input
                    label="Password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Create a strong password"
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
                {passwordValue.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {pwChecks.map((c) => (
                      <span
                        key={c.label}
                        className={cn(
                          'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] border',
                          c.ok
                            ? 'border-emerald-800/50 bg-emerald-950/40 text-emerald-300'
                            : 'border-[#27272a] bg-[#0c0c0f] text-zinc-500'
                        )}
                      >
                        <Check className="h-2.5 w-2.5" />
                        {c.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <Input
                label="Confirm password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Repeat password"
                error={errors.confirmPassword?.message}
                {...register('confirmPassword')}
              />

              <Button
                type="submit"
                className="w-full mt-2"
                loading={isSubmitting}
                disabled={usernameStatus === 'taken'}
              >
                Create {selectedRole === 'organizer' ? 'Organizer' : 'Participant'} Account
              </Button>
            </form>
          </>
        )}
      </div>

      <p className="mt-5 text-center text-xs text-zinc-500">
        Already have an account?{' '}
        <Link to="/login" className="text-zinc-200 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
