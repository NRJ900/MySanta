import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { Badge } from './Primitives';

function formatRemaining(targetMs: number, nowMs: number): { text: string; urgent: boolean; passed: boolean } {
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return { text: 'Passed', urgent: false, passed: true };
  }

  const totalMinutes = Math.floor(diff / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return { text: `${days}d ${hours}h left`, urgent: days < 1, passed: false };
  }
  if (hours > 0) {
    return { text: `${hours}h ${minutes}m left`, urgent: true, passed: false };
  }
  return { text: `${Math.max(1, minutes)}m left`, urgent: true, passed: false };
}

export function CountdownBadge({
  label,
  targetIso,
}: {
  label: string;
  targetIso: string | null | undefined;
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!targetIso) return;
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [targetIso]);

  if (!targetIso) return null;
  const targetMs = new Date(targetIso).getTime();
  if (Number.isNaN(targetMs)) return null;

  const { text, urgent, passed } = formatRemaining(targetMs, now);

  return (
    <Badge variant={passed ? 'neutral' : urgent ? 'warning' : 'info'}>
      <Clock className="h-3 w-3" />
      <span>
        {label}: {text}
      </span>
    </Badge>
  );
}
