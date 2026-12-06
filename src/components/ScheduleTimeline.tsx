'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Clock, Pencil } from 'lucide-react';
import { GlassModal } from '@/components/dashboard/glass';
import { cn } from '@/lib/utils';
import type { ScheduleItem } from '@/lib/queries';

/**
 * The day as an agenda: blocks in time order, the free time between them
 * written out, and the current block called out while it runs.
 *
 * Design notes (antislop, MOTION 1):
 * - One list. The old view showed every task twice (a tile palette and a
 *   24-hour grid that was 1,600px tall even for a four-task day).
 * - Neutral cards. Subjects are text, not a ten-colour rainbow; the accent
 *   blue is reserved for the block that is happening now.
 * - Card height grows with duration (clamped), so a 2-hour block reads as
 *   longer than a 20-minute one without needing an hour grid.
 * - Times change through a small editor with 15-minute nudges, which works
 *   the same with a mouse, a thumb or a keyboard.
 */

const DAY_END_MIN = 24 * 60;
const NUDGE_MIN = 15;
const GAP_MIN_SHOWN = 10;

export function timeToMinutes(t: string): number {
  const [h, m] = (t ?? '').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function minutesToTime(mins: number): string {
  const clamped = Math.max(0, Math.min(DAY_END_MIN - 1, Math.round(mins)));
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
}

export function formatTime(t: string): string {
  const [h, m] = (t ?? '').split(':').map(Number);
  const hh = h || 0;
  return `${hh % 12 || 12}:${String(m || 0).padStart(2, '0')} ${hh >= 12 ? 'PM' : 'AM'}`;
}

export function formatDuration(mins: number): string {
  const m = Math.max(0, Math.round(mins));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} min`;
  return r === 0 ? `${h} h` : `${h} h ${r} min`;
}

/** Minutes since local midnight, refreshed every 30 s. */
export function useNowMinutes(): number {
  const read = () => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  };
  const [now, setNow] = useState(read);
  useEffect(() => {
    const id = window.setInterval(() => setNow(read()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

type Row =
  | { kind: 'item'; item: ScheduleItem; start: number; end: number; overlaps: boolean }
  | { kind: 'gap'; start: number; end: number; hasNow: boolean }
  | { kind: 'now' };

function buildRows(items: ScheduleItem[], nowMins: number | null): Row[] {
  const sorted = [...items].sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
  const rows: Row[] = [];
  let prevEnd: number | null = null;
  let nowPlaced = nowMins === null;

  for (const item of sorted) {
    const start = timeToMinutes(item.startTime);
    const end = Math.max(timeToMinutes(item.endTime), start);

    if (prevEnd !== null && start - prevEnd >= GAP_MIN_SHOWN) {
      const hasNow = !nowPlaced && nowMins! >= prevEnd && nowMins! < start;
      if (hasNow) nowPlaced = true;
      rows.push({ kind: 'gap', start: prevEnd, end: start, hasNow });
    }
    if (!nowPlaced && nowMins! < start) {
      rows.push({ kind: 'now' });
      nowPlaced = true;
    }
    if (!nowPlaced && nowMins! >= start && nowMins! < end) nowPlaced = true; // the card shows it

    rows.push({ kind: 'item', item, start, end, overlaps: prevEnd !== null && start < prevEnd });
    prevEnd = prevEnd === null ? end : Math.max(prevEnd, end);
  }
  if (!nowPlaced) rows.push({ kind: 'now' });
  return rows;
}

interface ScheduleTimelineProps {
  items: ScheduleItem[];
  onToggleItem: (itemId: string, completed: boolean) => void;
  onRescheduleItem: (itemId: string, newStart: string, newEnd: string) => void;
  reschedulingId?: string | null;
  /** Only today gets the "now" marker and the live block. */
  isToday: boolean;
}

export default function ScheduleTimeline({
  items,
  onToggleItem,
  onRescheduleItem,
  reschedulingId,
  isToday,
}: ScheduleTimelineProps) {
  const nowMins = useNowMinutes();
  const [editing, setEditing] = useState<ScheduleItem | null>(null);
  const rows = useMemo(() => buildRows(items, isToday ? nowMins : null), [items, isToday, nowMins]);

  if (items.length === 0) return null;

  return (
    <>
      <ol className="space-y-2" aria-label="Plan for the day, in time order">
        {rows.map((row, i) => {
          if (row.kind === 'now') return <NowMarker key={`now-${i}`} nowMins={nowMins} />;
          if (row.kind === 'gap') {
            return (
              <li key={`gap-${row.start}`} className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-3">
                <span aria-hidden="true" />
                <div
                  className={cn(
                    'flex items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-xs',
                    row.hasNow ? 'border-primary/50 text-primary' : 'border-border text-muted-foreground'
                  )}
                >
                  {row.hasNow ? (
                    <>
                      <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                      <span className="font-semibold">Free now</span>
                      <span>· next block in {formatDuration(row.end - nowMins)}</span>
                    </>
                  ) : (
                    <span>Free · {formatDuration(row.end - row.start)}</span>
                  )}
                </div>
              </li>
            );
          }

          const { item, start, end, overlaps } = row;
          const duration = end - start;
          const isNow = isToday && !item.completed && nowMins >= start && nowMins < end;
          const isPast = isToday && !item.completed && nowMins >= end;
          const leftPct = isNow ? Math.round(((nowMins - start) / Math.max(duration, 1)) * 100) : 0;

          return (
            <li key={item.id} className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-3">
              <div className="pt-3 text-right font-mono text-xs tabular-nums leading-5">
                <p className={cn('font-semibold', isNow ? 'text-primary' : 'text-foreground')}>
                  {formatTime(item.startTime)}
                </p>
                <p className="text-muted-foreground">{formatTime(item.endTime)}</p>
              </div>

              <div
                className={cn(
                  'flex items-start gap-3 rounded-xl border p-3 transition-colors',
                  isNow ? 'border-primary bg-primary/[0.06]' : 'border-border bg-card',
                  item.completed && 'bg-muted/40'
                )}
                style={{ minHeight: `${Math.min(220, Math.max(72, duration * 1.1))}px` }}
              >
                <button
                  type="button"
                  onClick={() => onToggleItem(item.id, !item.completed)}
                  aria-pressed={item.completed}
                  aria-label={item.completed ? `Mark “${item.taskTitle}” not done` : `Mark “${item.taskTitle}” done`}
                  className={cn(
                    'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                    item.completed
                      ? 'border-success bg-success text-success-foreground hover:bg-success/90'
                      : isNow
                        ? 'border-primary text-primary hover:bg-primary/10'
                        : 'border-border text-transparent hover:border-foreground/40 hover:text-muted-foreground'
                  )}
                >
                  <Check className="h-5 w-5" aria-hidden="true" />
                </button>

                <div className="min-w-0 flex-1 pt-0.5">
                  {isNow && (
                    <p className="text-xs font-semibold text-primary">
                      Now · {formatDuration(end - nowMins)} left
                    </p>
                  )}
                  <p
                    className={cn(
                      'break-words text-[15px] font-semibold leading-snug',
                      item.completed && 'text-muted-foreground line-through decoration-1'
                    )}
                  >
                    {item.taskTitle}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <span>{formatDuration(duration)}</span>
                    {item.subject && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-foreground/80">{item.subject}</span>
                      </>
                    )}
                    {item.priority === 'high' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-destructive">High priority</span>
                      </>
                    )}
                    {isPast && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Time passed</span>
                      </>
                    )}
                    {overlaps && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-destructive">Overlaps the block above</span>
                      </>
                    )}
                    {reschedulingId === item.id && (
                      <span className="font-medium text-primary" role="status">Saving…</span>
                    )}
                  </p>
                  {item.description && (
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                      {item.description}
                    </p>
                  )}
                  {isNow && (
                    <div
                      className="mt-3 h-1 overflow-hidden rounded-full bg-primary/15"
                      role="progressbar"
                      aria-label="Time through this block"
                      aria-valuenow={leftPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div className="h-full rounded-full bg-primary" style={{ width: `${leftPct}%` }} />
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setEditing(item)}
                  aria-label={`Change time for “${item.taskTitle}”`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </li>
          );
        })}
      </ol>

      <TimeEditor
        item={editing}
        onClose={() => setEditing(null)}
        onSave={(id, s, e) => {
          onRescheduleItem(id, s, e);
          setEditing(null);
        }}
      />
    </>
  );
}

function NowMarker({ nowMins }: { nowMins: number }) {
  return (
    <li className="grid grid-cols-[4.75rem_minmax(0,1fr)] items-center gap-3" aria-label={`Now, ${formatTime(minutesToTime(nowMins))}`}>
      <span className="text-right font-mono text-xs font-semibold tabular-nums text-primary">
        {formatTime(minutesToTime(nowMins))}
      </span>
      <span className="flex items-center gap-2" aria-hidden="true">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-primary" />
        <span className="h-0.5 flex-1 rounded-full bg-primary" />
      </span>
    </li>
  );
}

interface TimeEditorProps {
  item: ScheduleItem | null;
  onClose: () => void;
  onSave: (id: string, start: string, end: string) => void;
}

/** Exact start/end, plus 15-minute nudges that keep the block's length. */
function TimeEditor({ item, onClose, onSave }: TimeEditorProps) {
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');

  useEffect(() => {
    if (item) {
      setStart(item.startTime.slice(0, 5));
      setEnd(item.endTime.slice(0, 5));
    }
  }, [item]);

  const s = timeToMinutes(start);
  const e = timeToMinutes(end);
  const valid = start !== '' && end !== '' && e > s;

  const shift = (delta: number) => {
    const length = Math.max(e - s, NUDGE_MIN);
    const nextStart = Math.max(0, Math.min(DAY_END_MIN - length, s + delta));
    setStart(minutesToTime(nextStart));
    setEnd(minutesToTime(nextStart + length));
  };

  return (
    <GlassModal open={item !== null} onOpenChange={(open) => !open && onClose()} ariaLabel="Change block time">
      {item && (
        <form
          className="p-5"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (valid) onSave(item.id, minutesToTime(s), minutesToTime(e));
          }}
        >
          <h2 className="text-base font-semibold leading-snug">{item.taskTitle}</h2>
          <p className="mt-1 text-sm text-muted-foreground">Change when this block runs.</p>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium">
              Start
              <input
                type="time"
                value={start}
                onChange={(ev) => setStart(ev.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-border bg-background px-3 text-base tabular-nums focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30"
              />
            </label>
            <label className="block text-sm font-medium">
              End
              <input
                type="time"
                value={end}
                onChange={(ev) => setEnd(ev.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-border bg-background px-3 text-base tabular-nums focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30"
              />
            </label>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => shift(-NUDGE_MIN)}
              disabled={!valid}
              className="h-10 flex-1 rounded-lg border border-border text-sm font-medium transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-50"
            >
              15 min earlier
            </button>
            <button
              type="button"
              onClick={() => shift(NUDGE_MIN)}
              disabled={!valid}
              className="h-10 flex-1 rounded-lg border border-border text-sm font-medium transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-50"
            >
              15 min later
            </button>
          </div>

          <p className={cn('mt-3 flex items-center gap-1.5 text-sm', valid ? 'text-muted-foreground' : 'text-destructive')} role="status">
            <Clock className="h-4 w-4" aria-hidden="true" />
            {valid ? formatDuration(e - s) : 'The end time has to be after the start time.'}
          </p>

          <div className="mt-5 flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-11 flex-1 rounded-lg border border-border text-sm font-medium transition-colors hover:bg-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!valid}
              className="h-11 flex-1 rounded-lg bg-primary text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Save time
            </button>
          </div>
        </form>
      )}
    </GlassModal>
  );
}
