import React, { useEffect, useRef, useState } from 'react';
import type { EventParticipantDTO } from '@mysanta/shared';
import { apiRequest } from '../../lib/api';
import { cn } from '../../lib/utils';

interface ParticipantAutocompleteProps {
  eventId: string;
  label: string;
  placeholder?: string;
  selected: EventParticipantDTO | null;
  onSelect: (participant: EventParticipantDTO | null) => void;
}

export function ParticipantAutocomplete({
  eventId,
  label,
  placeholder = 'Search by name or @username...',
  selected,
  onSelect,
}: ParticipantAutocompleteProps) {
  const [query, setQuery] = useState(
    selected ? `${selected.displayName} (@${selected.username})` : ''
  );
  const [results, setResults] = useState<EventParticipantDTO[]>([]);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (selected) {
      setQuery(`${selected.displayName} (@${selected.username})`);
    } else {
      setQuery('');
    }
  }, [selected]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(async () => {
      try {
        const res = await apiRequest<{ participants: EventParticipantDTO[] }>(
          `/api/events/${eventId}/participants?q=${encodeURIComponent(query)}`
        );
        setResults(res.participants);
      } catch {
        setResults([]);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [eventId, query, open]);

  return (
    <div ref={containerRef} className="relative space-y-1.5">
      <label className="block text-xs font-medium text-zinc-300">{label}</label>
      <input
        type="text"
        value={query}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          if (selected) onSelect(null);
          setOpen(true);
        }}
        className="w-full h-11 md:h-9 rounded-md bg-[#09090b] border border-[#27272a] px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
      />

      {open && (
        <div className="absolute z-30 mt-1 w-full rounded-md border border-[#27272a] bg-[#141418] shadow-xl max-h-52 overflow-y-auto">
          {results.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-zinc-500">No matching participants</div>
          ) : (
            results.map((p) => (
              <button
                key={p.userId}
                type="button"
                onClick={() => {
                  onSelect(p);
                  setOpen(false);
                }}
                className={cn(
                  'w-full flex items-center justify-between px-3 py-2.5 text-left text-xs hover:bg-[#1e1e24] transition-colors cursor-pointer'
                )}
              >
                <span className="font-medium text-zinc-100">{p.displayName}</span>
                <span className="font-mono text-zinc-400">@{p.username}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
