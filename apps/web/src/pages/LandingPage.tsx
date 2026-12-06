import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Gift, Lock, Mail, MessageSquare, ShieldCheck, Shuffle } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { useAuth } from '../lib/auth';

export function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col">
      {/* Header */}
      <header className="border-b border-[#222227] bg-[#09090b]/90 backdrop-blur sticky top-0 z-20">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-rose-600 text-white">
              <Gift className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold tracking-tight">MySanta</span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            {user ? (
              <Link to="/dashboard">
                <Button size="sm">
                  Open Dashboard
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="ghost" size="sm">
                    Sign in
                  </Button>
                </Link>
                <Link to="/register">
                  <Button size="sm">Get started</Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 pt-14 pb-16 sm:px-6 md:pt-24 md:pb-24">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#27272a] bg-[#111114] px-3 py-1 text-xs text-zinc-300 mb-6">
              <Lock className="h-3 w-3 text-rose-400" />
              <span>Zero-leak Secret Santa for teams & groups</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-zinc-50 leading-[1.12]">
              Secret Santa without paper slips, middlemen, or accidental leaks.
            </h1>

            <p className="mt-5 text-base sm:text-lg text-zinc-400 leading-relaxed max-w-xl">
              MySanta runs private workplace and group exchanges end-to-end. Assign participants
              automatically or import pre-drawn pairs, deliver anonymous challenges, and chat
              without ever exposing who your Santa is.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <Link to={user ? '/dashboard' : '/register'} className="w-full sm:w-auto">
                <Button size="lg" className="w-full sm:w-auto">
                  {user ? 'Go to Dashboard' : 'Create an account'}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/login" className="w-full sm:w-auto">
                <Button variant="secondary" size="lg" className="w-full sm:w-auto">
                  Sign in to existing account
                </Button>
              </Link>
            </div>
          </div>

          {/* Feature Grid */}
          <div className="mt-16 md:mt-24 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <FeatureCard
              icon={<ShieldCheck className="h-4 w-4 text-rose-400" />}
              title="Server-Enforced Anonymity"
              description="Recipient APIs, notifications, and database policies strictly strip sender metadata. Not even network inspection reveals your Santa."
            />
            <FeatureCard
              icon={<Shuffle className="h-4 w-4 text-rose-400" />}
              title="Pre-Mapped or Auto-Drawn"
              description="Generate a cryptographically random derangement in one click, map pairs manually with username autocomplete, or import via CSV."
            />
            <FeatureCard
              icon={<MessageSquare className="h-4 w-4 text-rose-400" />}
              title="Anonymous Task Threads"
              description="Send fun, creative, or office challenges to your assigned child and exchange anonymous replies in real time."
            />
            <FeatureCard
              icon={<Mail className="h-4 w-4 text-rose-400" />}
              title="Confidential Email Alerts"
              description="Transactional notifications via Resend alert participants of new tasks and replies without leaking sender details."
            />
            <FeatureCard
              icon={<Gift className="h-4 w-4 text-rose-400" />}
              title="Controlled Final Reveal"
              description="Keep identities locked until the organizer triggers the reveal—then unlock who your Secret Santa was."
            />
            <FeatureCard
              icon={<Lock className="h-4 w-4 text-rose-400" />}
              title="Row Level Security"
              description="Built on PostgreSQL RLS and strict role separation so participants only ever access their own assignments and tasks."
            />
          </div>
        </section>
      </main>

      <footer className="border-t border-[#222227] py-6 px-4 sm:px-6 text-xs text-zinc-500">
        <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>MySanta — Private Secret Santa Platform</span>
          <span>Built with strict anonymity & least-privilege access</span>
        </div>
      </footer>
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-lg border border-[#222227] bg-[#111114] p-5">
      <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-md border border-[#27272a] bg-[#18181b]">
        {icon}
      </div>
      <h3 className="text-sm font-medium text-zinc-100">{title}</h3>
      <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">{description}</p>
    </div>
  );
}
