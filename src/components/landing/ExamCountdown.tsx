'use client';

import { useEffect, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'framer-motion';
import styles from '@/views/Landing.module.css';
import { EXAMS, timeLeftToday, type ExamName, type ExamTarget } from './useExamTarget';

/**
 * Counts the number up from its previous value. The roll exists to pull the
 * eye to the deadline the moment it is set; it is skipped under reduced motion.
 */
function useRolledNumber(value: number) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const previous = useRef(value);

  useEffect(() => {
    if (reduce) {
      setShown(value);
      previous.current = value;
      return;
    }
    const controls = animate(previous.current, value, {
      duration: 0.9,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => setShown(Math.round(latest)),
    });
    previous.current = value;
    return () => controls.stop();
  }, [value, reduce]);

  return shown;
}

const DATE_FORMAT = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

function formatDate(value: string) {
  const [y, m, d] = value.split('-').map(Number);
  return DATE_FORMAT.format(new Date(y, m - 1, d));
}

/** The giant number. `size` lets the closing section reuse it smaller. */
export function DaysLeft({ target, size = 'hero' }: { target: ExamTarget; size?: 'hero' | 'closing' }) {
  const rolled = useRolledNumber(target.status === 'ok' ? target.days : 0);
  const sizeClass =
    size === 'hero'
      ? 'text-[clamp(9rem,42vw,15rem)] lg:text-[clamp(13rem,22vw,21rem)]'
      : 'text-[clamp(7rem,30vw,16rem)]';

  if (target.status === 'loading') {
    // Same box as the real number, so nothing jumps when storage is read.
    return (
      <p className={`${styles.display} ${sizeClass} select-none text-[var(--line-strong)]`} aria-hidden="true">
        000
      </p>
    );
  }

  if (target.status === 'ok') {
    return (
      <p className={`${styles.display} ${styles.tabular} ${sizeClass} text-[var(--red)]`}>
        <span aria-hidden="true">{rolled}</span>
        <span className="sr-only">
          {target.days} days left until {target.exam}
        </span>
      </p>
    );
  }

  if (target.status === 'today') {
    return <p className={`${styles.display} ${sizeClass} text-[var(--red)]`}>Today</p>;
  }

  // Empty, past, invalid or too far: a hollow placeholder, never a made-up number.
  return (
    <p
      className={`${styles.display} ${sizeClass} text-transparent [-webkit-text-stroke:3px_var(--red)]`}
      aria-hidden="true"
    >
      ???
    </p>
  );
}

/**
 * A live "today has 13:42:07 left" line. It updates every second, so it has a
 * pause control (WCAG 2.2.2) and starts paused when the visitor prefers
 * reduced motion.
 */
function TodayClock() {
  const reduce = useReducedMotion();
  const [now, setNow] = useState<Date | null>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    setNow(new Date());
    if (reduce) setPaused(true);
  }, [reduce]);

  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [paused]);

  if (!now) return <p className={`${styles.mono} h-11 text-sm`} aria-hidden="true" />;

  const { h, m, s } = timeLeftToday(now);
  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
      <p className={`${styles.mono} text-sm text-[var(--ink)] sm:text-base`}>
        Today has{' '}
        <time className="font-bold">
          {pad(h)}:{pad(m)}
          {paused ? '' : `:${pad(s)}`}
        </time>{' '}
        left.
      </p>
      <button
        type="button"
        onClick={() => {
          setNow(new Date());
          setPaused((p) => !p);
        }}
        aria-pressed={paused}
        className={`${styles.mono} min-h-11 px-2 text-xs text-[var(--ink-soft)] underline underline-offset-4 hover:text-[var(--ink)]`}
      >
        {paused ? 'Run the clock' : 'Pause the clock'}
      </button>
    </div>
  );
}

function statusLine(target: ExamTarget) {
  switch (target.status) {
    case 'loading':
      return { text: 'Reading your saved date…', tone: 'soft' as const };
    case 'empty':
      return { text: 'Pick your exam and its date. The count starts the moment you do.', tone: 'soft' as const };
    case 'invalid':
      return { text: 'That is not a date we can read. Pick it from the calendar.', tone: 'error' as const };
    case 'past':
      return { text: 'That date has already passed. Enter your next attempt.', tone: 'error' as const };
    case 'far':
      return { text: 'That is more than five years away. Check the year.', tone: 'error' as const };
    case 'today':
      return { text: `${target.exam} is today. Eat something, then go.`, tone: 'plain' as const };
    case 'ok':
      return {
        text: `days left until ${target.exam}, on ${formatDate(target.date)}. That is ${target.sundays} ${
          target.sundays === 1 ? 'Sunday' : 'Sundays'
        }.`,
        tone: 'plain' as const,
      };
  }
}

export function ExamCountdown({ target }: { target: ExamTarget }) {
  const line = statusLine(target);
  const isError = line.tone === 'error';

  return (
    <div className="min-w-0">
      <p className={`${styles.mono} mb-2 text-sm text-[var(--ink)]`}>Your countdown</p>
      <DaysLeft target={target} />

      <p
        role={isError ? 'alert' : 'status'}
        className={`mt-3 max-w-[34ch] text-lg font-semibold leading-snug sm:text-xl ${
          isError ? 'text-[var(--red)]' : line.tone === 'soft' ? 'text-[var(--ink-soft)]' : 'text-[var(--ink)]'
        }`}
      >
        {line.text}
      </p>

      <div className="mt-3">
        <TodayClock />
      </div>

      <form
        className="mt-6 grid max-w-[34rem] grid-cols-1 gap-3 sm:grid-cols-2"
        onSubmit={(event) => event.preventDefault()}
        aria-label="Set your exam countdown"
      >
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor="landing-exam" className={`${styles.mono} text-xs text-[var(--ink)]`}>
            Exam
          </label>
          <select
            id="landing-exam"
            value={target.exam}
            onChange={(event) => target.setExam(event.target.value as ExamName)}
            className={`${styles.field} h-12 w-full min-w-0 rounded-md px-3 text-base font-semibold`}
          >
            {EXAMS.map((exam) => (
              <option key={exam} value={exam}>
                {exam}
              </option>
            ))}
          </select>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor="landing-date" className={`${styles.mono} text-xs text-[var(--ink)]`}>
            Exam date
          </label>
          <input
            id="landing-date"
            type="date"
            value={target.date}
            min={target.today}
            onChange={(event) => target.setDate(event.target.value)}
            aria-invalid={isError || undefined}
            className={`${styles.field} h-12 w-full min-w-0 rounded-md px-3 text-base font-semibold`}
          />
        </div>
        <p className="text-xs text-[var(--ink-soft)] sm:col-span-2">
          Saved in this browser only. Nothing is sent to us until you sign up.
        </p>
      </form>
    </div>
  );
}
