'use client';

import { useState, useMemo, useCallback } from 'react';
import { CalendarPlus, ChevronLeft, ChevronRight, Clock, History, Trash2 } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { SkeletonList } from '@/components/Skeleton';
import {
  useAvailability,
  useSchedules,
  useDeleteSchedule,
  useUpdateScheduleItem,
  type Schedule,
  type ScheduleItem,
} from '@/lib/queries';
import { useQueryClient } from '@tanstack/react-query';
import AvailabilitySetup from '@/components/AvailabilitySetup';
import AIScheduleGenerator from '@/components/AIScheduleGenerator';
import ScheduleTimeline, {
  formatDuration,
  formatTime,
  timeToMinutes,
  useNowMinutes,
} from '@/components/ScheduleTimeline';
import ScheduleAlarmManager from '@/components/ScheduleAlarmManager';
import { QueryErrorState } from '@/components/QueryErrorState';
import { cn } from '@/lib/utils';

/*
 * Design read: daily planning view for exam students, in the app's flat
 * ink + electric-blue language (studybuddy-theme.css). Dial ENERGY 1 /
 * RHYTHM 2 / MOTION 1.
 *
 * Order follows the questions a student opens this page with:
 *   1. which day am I looking at (date strip),
 *   2. how is the day going, and what is next (summary),
 *   3. the plan itself (agenda),
 *   4. make or remake a plan (generator, on demand).
 * When a day has no plan, the generator *is* the empty state, so there is
 * never an empty card that only points at another card.
 */

// Local calendar date key. toISOString() would roll the date back a day in
// timezones ahead of UTC during the early morning.
function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

function dayDiff(d: Date): number {
  const a = new Date();
  a.setHours(0, 0, 0, 0);
  const b = new Date(d);
  b.setHours(0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

function relativeDay(d: Date): string {
  const diff = dayDiff(d);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long' });
}

export default function Schedule() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const nowMins = useNowMinutes();

  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());
  const [availabilityOpen, setAvailabilityOpen] = useState(false);
  const [showGenerator, setShowGenerator] = useState(false);
  const [reschedulingId, setReschedulingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const dateStr = toDateStr(selectedDate);
  const isToday = dayDiff(selectedDate) === 0;

  const {
    data: availability,
    isLoading: availLoading,
    isError: availError,
    refetch: refetchAvailability,
  } = useAvailability();
  const {
    data: schedules = [],
    isLoading: schedulesLoading,
    isError: schedulesError,
    refetch: refetchSchedules,
  } = useSchedules(dateStr);
  const deleteSchedule = useDeleteSchedule();
  const updateItem = useUpdateScheduleItem();

  // Newest first: the latest generated version is the one in use.
  const daySchedules = useMemo(
    () => [...schedules].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [schedules]
  );
  const activeSchedule = daySchedules[0] ?? null;

  const summary = useMemo(() => {
    if (!activeSchedule) return null;
    const items = [...activeSchedule.items].sort(
      (a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
    );
    const done = items.filter((i) => i.completed).length;
    const minutes = items.reduce(
      (acc, i) => acc + Math.max(0, timeToMinutes(i.endTime) - timeToMinutes(i.startTime)),
      0
    );
    const points = items.reduce((acc, i) => acc + (i.pointsAwarded ?? 0), 0);
    const current = isToday
      ? items.find(
          (i) => !i.completed && timeToMinutes(i.startTime) <= nowMins && timeToMinutes(i.endTime) > nowMins
        )
      : undefined;
    const next = isToday
      ? items.find((i) => !i.completed && timeToMinutes(i.startTime) > nowMins)
      : undefined;
    return {
      total: items.length,
      done,
      minutes,
      points,
      pct: items.length ? Math.round((done / items.length) * 100) : 0,
      current,
      next,
    };
  }, [activeSchedule, isToday, nowMins]);

  const handleToggleItem = useCallback(
    async (itemId: string, completed: boolean) => {
      if (!activeSchedule) return;
      try {
        const result = await updateItem.mutateAsync({
          scheduleId: activeSchedule.id,
          itemId,
          date: dateStr,
          completed,
        });
        if (completed && result.pointsAwarded > 0) {
          toast({ title: `Done. +${result.pointsAwarded} points` });
        }
      } catch {
        toast({ title: 'Could not update the block', description: 'Check your connection and try again.', variant: 'destructive' });
      }
    },
    [activeSchedule, dateStr, updateItem, toast]
  );

  const handleRescheduleItem = useCallback(
    async (itemId: string, newStart: string, newEnd: string) => {
      if (!activeSchedule) return;
      const key = ['schedules', dateStr];
      const prev = queryClient.getQueryData<Schedule[]>(key);
      // Optimistic move so the block lands instantly while the server saves.
      queryClient.setQueryData<Schedule[]>(key, (old = []) =>
        old.map((s) =>
          s.id !== activeSchedule.id
            ? s
            : {
                ...s,
                items: s.items.map((i: ScheduleItem) =>
                  i.id === itemId ? { ...i, startTime: newStart, endTime: newEnd } : i
                ),
              }
        )
      );
      setReschedulingId(itemId);
      try {
        await updateItem.mutateAsync({
          scheduleId: activeSchedule.id,
          itemId,
          date: dateStr,
          startTime: newStart,
          endTime: newEnd,
        });
        const s = timeToMinutes(newStart);
        const e = timeToMinutes(newEnd);
        const overlaps = activeSchedule.items.some(
          (i) => i.id !== itemId && timeToMinutes(i.startTime) < e && timeToMinutes(i.endTime) > s
        );
        toast({
          title: `Moved to ${formatTime(newStart)}`,
          description: overlaps ? 'It now overlaps another block.' : undefined,
        });
      } catch {
        if (prev) queryClient.setQueryData(key, prev);
        queryClient.invalidateQueries({ queryKey: ['schedules'] });
        toast({ title: 'Could not move the block', description: 'Nothing changed. Try again.', variant: 'destructive' });
      } finally {
        setReschedulingId(null);
      }
    },
    [activeSchedule, dateStr, queryClient, updateItem, toast]
  );

  const handleDeleteSchedule = useCallback(
    async (id: string) => {
      try {
        await deleteSchedule.mutateAsync(id);
        setConfirmDeleteId(null);
        toast({ title: 'Plan deleted' });
      } catch {
        toast({ title: 'Could not delete the plan', variant: 'destructive' });
      }
    },
    [deleteSchedule, toast]
  );

  const selectDate = (d: Date) => {
    setSelectedDate(d);
    setConfirmDeleteId(null);
    setShowGenerator(false);
  };

  const hasAvailability =
    (availability?.freeBlocks?.length ?? 0) > 0 ||
    (availability?.blockedSlots?.length ?? 0) > 0 ||
    !!availability?.wakeTime;

  const generatorVisible = showGenerator || (!activeSchedule && !schedulesLoading && !schedulesError);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 py-2">
      <ScheduleAlarmManager schedules={schedules} />
      <AvailabilitySetup
        open={availabilityOpen}
        onOpenChange={setAvailabilityOpen}
        initialData={availability}
        onSaved={() => setAvailabilityOpen(false)}
      />

      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">Schedule</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {selectedDate.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
        </div>
        <div className="flex gap-2">
          {!isToday && (
            <button
              type="button"
              onClick={() => selectDate(new Date())}
              className="inline-flex h-11 items-center rounded-lg px-3 text-sm font-medium text-primary transition-colors hover:bg-primary/10 sm:hidden"
            >
              Today
            </button>
          )}
          <button
            type="button"
            onClick={() => setAvailabilityOpen(true)}
            className="inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Clock className="h-4 w-4" aria-hidden="true" />
            Availability
          </button>
        </div>
      </header>

      <DateStrip selected={selectedDate} onSelect={selectDate} />

      {/* Nudge: plans are only as good as the free hours they are fitted into. */}
      {!availLoading && !availError && !hasAvailability && (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold">Tell StudyBuddy when you are free</p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Without it, plans can land on college or coaching hours.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAvailabilityOpen(true)}
            className="h-11 shrink-0 rounded-lg bg-foreground px-4 text-sm font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            Set availability
          </button>
        </div>
      )}

      {schedulesLoading || availLoading ? (
        <SkeletonList count={4} />
      ) : schedulesError || availError ? (
        <QueryErrorState
          title="Could not load this day"
          description="Nothing was changed. Try again when the connection is back."
          onRetry={() => Promise.all([refetchAvailability(), refetchSchedules()])}
        />
      ) : (
        <>
          {activeSchedule && summary && (
            <section aria-labelledby="plan-title" className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 id="plan-title" className="text-base font-semibold">
                    {relativeDay(selectedDate)}&rsquo;s plan
                  </h2>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {summary.done} of {summary.total} done · {formatDuration(summary.minutes)} planned
                    {summary.points > 0 && ` · +${summary.points} points`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!showGenerator && (
                    <button
                      type="button"
                      onClick={() => setShowGenerator(true)}
                      className="inline-flex h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm font-medium transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                      Replan
                    </button>
                  )}
                  {confirmDeleteId === activeSchedule.id ? (
                    <span className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleDeleteSchedule(activeSchedule.id)}
                        disabled={deleteSchedule.isPending}
                        className="h-10 rounded-lg bg-destructive px-3 text-sm font-semibold text-destructive-foreground transition-colors hover:bg-destructive/90 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {deleteSchedule.isPending ? 'Deleting…' : 'Delete plan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="h-10 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                      >
                        Keep
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(activeSchedule.id)}
                      aria-label="Delete this plan"
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              <div
                className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary"
                role="progressbar"
                aria-label="Blocks done"
                aria-valuenow={summary.pct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${summary.pct}%` }} />
              </div>

              {isToday && (summary.current || summary.next) && (
                <p className="mt-3 text-sm">
                  {summary.current ? (
                    <>
                      <span className="font-semibold text-primary">Now:</span> {summary.current.taskTitle}, until{' '}
                      {formatTime(summary.current.endTime)}
                    </>
                  ) : summary.next ? (
                    <>
                      <span className="font-semibold">Next:</span> {summary.next.taskTitle} at{' '}
                      {formatTime(summary.next.startTime)}
                    </>
                  ) : null}
                </p>
              )}
              {isToday && summary.total > 0 && !summary.current && !summary.next && summary.done < summary.total && (
                <p className="mt-3 text-sm text-muted-foreground">
                  Every block&rsquo;s time has passed. Tick off what you finished, or move the rest.
                </p>
              )}
            </section>
          )}

          {generatorVisible && (
            <section aria-label={activeSchedule ? 'Make a new version of this plan' : 'Plan this day'} className="space-y-3">
              {!activeSchedule && (
                <div>
                  <h2 className="text-base font-semibold">No plan for {relativeDay(selectedDate).toLowerCase()} yet</h2>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    Say what you want to study. StudyBuddy fits it into your free hours as timed blocks.
                  </p>
                </div>
              )}
              <AIScheduleGenerator
                selectedDate={dateStr}
                onGenerated={() => setShowGenerator(false)}
                onCancel={activeSchedule ? () => setShowGenerator(false) : undefined}
              />
            </section>
          )}

          {activeSchedule && (
            <ScheduleTimeline
              items={activeSchedule.items}
              onToggleItem={handleToggleItem}
              onRescheduleItem={handleRescheduleItem}
              reschedulingId={reschedulingId}
              isToday={isToday}
            />
          )}

          {daySchedules.length > 1 && (
            <details className="rounded-xl border border-border bg-card">
              <summary className="flex min-h-11 cursor-pointer select-none items-center gap-2 px-4 text-sm font-medium text-muted-foreground hover:text-foreground">
                <History className="h-4 w-4" aria-hidden="true" />
                {daySchedules.length - 1} earlier {daySchedules.length - 1 === 1 ? 'version' : 'versions'} of this day
              </summary>
              <ul className="divide-y divide-border border-t border-border">
                {daySchedules.slice(1).map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{s.items.length} blocks</p>
                      <p className="text-xs text-muted-foreground">
                        Made {new Date(s.generatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSchedule(s.id)}
                      aria-label="Delete this earlier version"
                      className="flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}

/** Seven days around the selected one; five on narrow phones. */
function DateStrip({ selected, onSelect }: { selected: Date; onSelect: (d: Date) => void }) {
  const selectedKey = toDateStr(selected);
  const offsets = [-3, -2, -1, 0, 1, 2, 3];
  const isTodaySelected = dayDiff(selected) === 0;

  return (
    <nav aria-label="Choose a day" className="flex items-center gap-1 rounded-xl border border-border bg-card p-1.5">
      <button
        type="button"
        onClick={() => onSelect(addDays(selected, -1))}
        aria-label="Previous day"
        className="flex h-11 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground sm:w-11"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      </button>

      <ol className="grid min-w-0 flex-1 grid-cols-5 gap-1 sm:grid-cols-7">
        {offsets.map((offset) => {
          const d = addDays(selected, offset);
          const key = toDateStr(d);
          const isSelected = key === selectedKey;
          const isToday = dayDiff(d) === 0;
          return (
            <li key={key} className={Math.abs(offset) === 3 ? 'hidden sm:block' : undefined}>
              <button
                type="button"
                onClick={() => onSelect(d)}
                aria-current={isSelected ? 'date' : undefined}
                aria-label={d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
                className={cn(
                  'flex min-h-14 w-full flex-col items-center justify-center rounded-lg transition-colors',
                  isSelected ? 'bg-primary text-primary-foreground' : 'hover:bg-secondary'
                )}
              >
                <span className={cn('text-[11px] font-medium', isSelected ? 'text-primary-foreground' : 'text-muted-foreground')}>
                  {d.toLocaleDateString(undefined, { weekday: 'short' })}
                </span>
                <span className="text-base font-semibold tabular-nums leading-tight">{d.getDate()}</span>
                <span
                  className={cn(
                    'mt-0.5 h-1 w-1 rounded-full',
                    isToday ? (isSelected ? 'bg-primary-foreground' : 'bg-primary') : 'bg-transparent'
                  )}
                  aria-hidden="true"
                />
              </button>
            </li>
          );
        })}
      </ol>

      <button
        type="button"
        onClick={() => onSelect(addDays(selected, 1))}
        aria-label="Next day"
        className="flex h-11 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground sm:w-11"
      >
        <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </button>

      {!isTodaySelected && (
        <button
          type="button"
          onClick={() => onSelect(new Date())}
          className="hidden h-11 shrink-0 rounded-lg px-3 text-sm font-medium text-primary transition-colors hover:bg-primary/10 sm:block"
        >
          Today
        </button>
      )}
    </nav>
  );
}
