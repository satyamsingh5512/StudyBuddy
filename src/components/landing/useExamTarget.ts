'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * The visitor's own exam and date, kept in this browser only.
 *
 * The landing page shows no exam dates of its own: official dates change and
 * a wrong one would be worse than none. The countdown is always computed from
 * a date the visitor typed in.
 */

export const EXAMS = [
  'JEE Main',
  'JEE Advanced',
  'NEET UG',
  'UPSC CSE',
  'GATE',
  'CAT',
  'CUET UG',
  'Board exams',
  'My exam',
] as const;

export type ExamName = (typeof EXAMS)[number];

const STORAGE_KEY = 'sb_landing_exam_v1';
const DAY_MS = 86_400_000;
const MAX_DAYS_AHEAD = 365 * 5;

export type ExamStatus = 'loading' | 'empty' | 'invalid' | 'past' | 'far' | 'today' | 'ok';

export interface ExamTarget {
  exam: ExamName;
  /** `YYYY-MM-DD`, or empty when not chosen yet. */
  date: string;
  status: ExamStatus;
  /** Whole days left before the exam day starts. Only meaningful for `ok`. */
  days: number;
  /** Sundays strictly between today and the exam day. */
  sundays: number;
  setExam: (exam: ExamName) => void;
  setDate: (date: string) => void;
  /** Today's date as `YYYY-MM-DD`, for the input's `min`. */
  today: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

export const toIsoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Local midnight for a `YYYY-MM-DD` string, or null when it is not a real date. */
export function parseLocalDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(y, m - 1, d);
  // Rejects 2027-02-31 and similar, which Date silently rolls over.
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return date;
}

function startOfToday(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/** Calendar days between two local midnights, safe across DST changes. */
function dayDiff(from: Date, to: Date) {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / DAY_MS);
}

function countSundaysBetween(from: Date, to: Date) {
  const gap = dayDiff(from, to) - 1; // days strictly between
  if (gap <= 0) return 0;
  const firstWeekday = (from.getDay() + 1) % 7; // weekday of the day after `from`
  const offsetToSunday = (7 - firstWeekday) % 7;
  if (offsetToSunday >= gap) return 0;
  return Math.floor((gap - 1 - offsetToSunday) / 7) + 1;
}

function readStored(): { exam: ExamName; date: string } | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { exam?: unknown; date?: unknown };
    const exam = EXAMS.includes(parsed.exam as ExamName) ? (parsed.exam as ExamName) : EXAMS[0];
    const date = typeof parsed.date === 'string' ? parsed.date.slice(0, 10) : '';
    return { exam, date };
  } catch {
    return null;
  }
}

export function useExamTarget(): ExamTarget {
  const [loaded, setLoaded] = useState(false);
  const [exam, setExamState] = useState<ExamName>(EXAMS[0]);
  const [date, setDateState] = useState('');
  const [today, setToday] = useState(() => toIsoDate(new Date()));

  useEffect(() => {
    const stored = readStored();
    if (stored) {
      setExamState(stored.exam);
      setDateState(stored.date);
    }
    setToday(toIsoDate(new Date()));
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ exam, date }));
    } catch {
      // Private mode or full storage: the countdown still works for this visit.
    }
  }, [loaded, exam, date]);

  const setExam = useCallback((value: ExamName) => setExamState(value), []);
  const setDate = useCallback((value: string) => setDateState(value), []);

  let status: ExamStatus = 'loading';
  let days = 0;
  let sundays = 0;

  if (loaded) {
    if (!date) {
      status = 'empty';
    } else {
      const target = parseLocalDate(date);
      const todayStart = startOfToday();
      if (!target) {
        status = 'invalid';
      } else {
        days = dayDiff(todayStart, target);
        if (days < 0) status = 'past';
        else if (days === 0) status = 'today';
        else if (days > MAX_DAYS_AHEAD) status = 'far';
        else {
          status = 'ok';
          sundays = countSundaysBetween(todayStart, target);
        }
      }
    }
  }

  return { exam, date, status, days, sundays, setExam, setDate, today };
}

/** Hours, minutes and seconds left in today, i.e. the part after the whole days. */
export function timeLeftToday(now: Date) {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const total = Math.max(0, Math.floor((midnight.getTime() - now.getTime()) / 1000));
  return {
    h: Math.floor(total / 3600),
    m: Math.floor((total % 3600) / 60),
    s: total % 60,
  };
}
