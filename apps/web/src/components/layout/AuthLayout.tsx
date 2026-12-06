import React from 'react';
import { Link } from 'react-router-dom';
import { Gift, Lock, MessageSquare, ShieldCheck } from 'lucide-react';

export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 grid grid-cols-1 lg:grid-cols-2">
      {/* Left Brand Showcase (Desktop) */}
      <div className="hidden lg:flex flex-col justify-between border-r border-[#222227] bg-[#0c0c0f] p-10 xl:p-14">
        <Link to="/" className="flex items-center gap-2.5 w-fit">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-rose-600 text-white">
            <Gift className="h-4 w-4" />
          </div>
          <span className="text-base font-semibold tracking-tight text-zinc-100">MySanta</span>
        </Link>

        <div className="space-y-8 max-w-md">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-widest text-rose-400">
              Private Secret Santa Platform
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-50 leading-tight">
              Zero leaks. Encrypted chats. Effortless exchanges.
            </h2>
            <p className="mt-3 text-sm text-zinc-400 leading-relaxed">
              Run your workplace, team, or group Secret Santa without paper slips or accidental
              spoilers.
            </p>
          </div>

          {/* Preview Card */}
          <div className="rounded-xl border border-[#222227] bg-[#111114] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#222227] pb-3">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                <MessageSquare className="h-3.5 w-3.5 text-rose-400" />
                Anonymous Thread
              </div>
              <span className="inline-flex items-center gap-1 rounded border border-emerald-800/50 bg-emerald-950/50 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                <Lock className="h-2.5 w-2.5" />
                AES-256-GCM
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="rounded-lg border border-[#27272a] bg-[#18181b] p-3 max-w-[85%]">
                <p className="text-[10px] text-zinc-400 mb-1">Anonymous Santa</p>
                <p className="text-zinc-200">Check the break room at 3pm for your first clue.</p>
              </div>
              <div className="rounded-lg border border-rose-800/40 bg-rose-950/30 p-3 max-w-[85%] ml-auto">
                <p className="text-[10px] text-rose-300/80 mb-1">You</p>
                <p className="text-zinc-100">Found it! Thanks for the coffee.</p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-zinc-500">
          <ShieldCheck className="h-4 w-4 text-zinc-400" />
          <span>Row Level Security & server-enforced anonymity on every request.</span>
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex flex-col justify-center px-4 py-10 sm:px-8">
        <div className="mx-auto w-full max-w-md">
          <Link to="/" className="mb-7 flex items-center gap-2.5 justify-center lg:hidden">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-rose-600 text-white">
              <Gift className="h-4 w-4" />
            </div>
            <span className="text-base font-semibold tracking-tight text-zinc-100">MySanta</span>
          </Link>
          {children}
        </div>
      </div>
    </div>
  );
}
