'use client';

import { useRef, useState } from 'react';
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import styles from '@/views/Landing.module.css';

/**
 * A pinned, scroll-driven replay of how the planner treats one day.
 *
 * It mirrors the real backend rule in `fitToAvailability`: drafted blocks are
 * clipped to the free windows, cut around busy slots, and anything left under
 * 10 minutes is dropped. Scroll drives it so the visitor controls the pace; it
 * never plays on its own. Under reduced motion the final state is shown flat.
 */

const DAY_START = 6 * 60;
const DAY_END = 23 * 60;
const SPAN = DAY_END - DAY_START;

const t = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
const top = (min: number) => `${((min - DAY_START) / SPAN) * 100}%`;
const height = (from: number, to: number) => `${((to - from) / SPAN) * 100}%`;

const BUSY = [
  { label: 'College', from: '09:00', to: '15:00' },
  { label: 'Travel', from: '15:00', to: '16:00' },
  { label: 'Dinner', from: '20:00', to: '20:40' },
];

type Draft = {
  label: string;
  from: string;
  to: string;
  /** Portion that survives the availability check. Absent = dropped entirely. */
  keep?: { from: string; to: string };
  note?: string;
};

const DRAFTS: Draft[] = [
  { label: 'Physics: Electrostatics', from: '06:30', to: '07:45', keep: { from: '06:30', to: '07:45' } },
  {
    label: 'Chemistry: Equilibrium',
    from: '14:30',
    to: '17:00',
    keep: { from: '16:00', to: '17:00' },
    note: 'Cut at 16:00. You are travelling.',
  },
  { label: 'Maths: PYQ set', from: '17:15', to: '19:15', keep: { from: '17:15', to: '19:15' } },
  {
    label: 'Organic revision',
    from: '19:52',
    to: '20:30',
    note: '8 minutes before dinner. Dropped.',
  },
  { label: 'Formula revision', from: '21:00', to: '22:00', keep: { from: '21:00', to: '22:00' } },
];

const keptMinutes = DRAFTS.reduce((sum, d) => (d.keep ? sum + t(d.keep.to) - t(d.keep.from) : sum), 0);
const keptLabel = `${Math.floor(keptMinutes / 60)} h ${keptMinutes % 60} min`;

const STEPS = [
  {
    title: 'Mark what is taken.',
    body: 'College, travel, dinner. You set it once for each weekday, and the planner reads only that day.',
  },
  {
    title: 'The planner drafts.',
    body: 'It turns what is left of your syllabus into study blocks for that day.',
  },
  {
    title: 'Your hours win.',
    body: 'Every block is checked against your free time. Overlaps are cut. Anything under 10 minutes is dropped.',
  },
];

const HOURS = [6, 8, 10, 12, 14, 16, 18, 20, 22];

function useStage(progress: MotionValue<number>, reduce: boolean) {
  const [stage, setStage] = useState(reduce ? 3 : 0);
  useMotionValueEvent(progress, 'change', (p) => {
    if (reduce) return;
    const next = p < 0.22 ? 0 : p < 0.55 ? 1 : p < 0.8 ? 2 : 3;
    setStage((current) => (current === next ? current : next));
  });
  return reduce ? 3 : stage;
}

function BusyBlock({ item, progress, index, reduce }: { item: (typeof BUSY)[number]; progress: MotionValue<number>; index: number; reduce: boolean }) {
  const start = 0.03 + index * 0.05;
  const opacity = useTransform(progress, [start, start + 0.08], [0, 1]);
  const x = useTransform(progress, [start, start + 0.08], [-24, 0]);
  return (
    <motion.div
      style={reduce ? undefined : { opacity, x }}
      className={`${styles.busy} absolute inset-0 flex items-start justify-between gap-2 overflow-hidden rounded-sm px-2 py-1`}
    >
      <span className="text-xs font-semibold text-[var(--ink)]">{item.label}</span>
      <span className={`${styles.mono} hidden text-xs text-[var(--ink-soft)] sm:inline`}>
        {item.from}–{item.to}
      </span>
    </motion.div>
  );
}

function DraftBlock({ draft, progress, index, reduce }: { draft: Draft; progress: MotionValue<number>; index: number; reduce: boolean }) {
  const enter = 0.26 + index * 0.05;
  const opacity = useTransform(progress, [enter, enter + 0.07], [0, 1]);
  const x = useTransform(progress, [enter, enter + 0.07], [40, 0]);
  // The cut: overlapping minutes collapse between 0.6 and 0.74.
  const cutScale = useTransform(progress, [0.6, 0.74], [1, 0]);
  const cutOpacity = useTransform(progress, [0.6, 0.74], [1, 0]);
  const noteOpacity = useTransform(progress, [0.58, 0.64, 0.95, 1], [0, 1, 1, 1]);

  const from = t(draft.from);
  const to = t(draft.to);
  const keep = draft.keep ? { from: t(draft.keep.from), to: t(draft.keep.to) } : null;
  const cutFrom = from;
  const cutTo = keep ? keep.from : to;
  const hasCut = !keep || keep.from > from;

  return (
    <motion.div style={reduce ? undefined : { opacity, x }} className="absolute inset-0">
      {keep && (
        <div
          className={`absolute left-0 right-0 flex items-center gap-2 overflow-hidden rounded-sm px-2 ${styles.primary}`}
          style={{ top: top(keep.from), height: height(keep.from, keep.to) }}
        >
          <span className="truncate text-xs font-bold sm:text-sm">{draft.label}</span>
          <span className={`${styles.mono} ml-auto hidden text-xs sm:inline`}>
            {draft.keep!.from}–{draft.keep!.to}
          </span>
        </div>
      )}

      {hasCut && !reduce && (
        <motion.div
          aria-hidden="true"
          style={{
            top: top(cutFrom),
            height: height(cutFrom, cutTo),
            scaleY: cutScale,
            opacity: cutOpacity,
            transformOrigin: keep ? 'bottom' : 'center',
          }}
          className="absolute left-0 right-0 flex items-center overflow-hidden rounded-sm border-2 border-dashed border-[var(--red)] bg-[var(--paper)] px-2"
        >
          {!keep && <span className="truncate text-xs font-bold text-[var(--red)]">{draft.label}</span>}
        </motion.div>
      )}

      {draft.note && (
        <motion.p
          style={{ top: top(keep ? keep.from : from), ...(reduce ? {} : { opacity: noteOpacity }) }}
          className="absolute right-0 z-10 -translate-y-full whitespace-nowrap rounded-sm bg-[var(--red)] px-1.5 py-0.5 text-[12px] font-bold text-white"
        >
          {draft.note}
        </motion.p>
      )}
    </motion.div>
  );
}

function DayColumn({ progress, reduce }: { progress: MotionValue<number>; reduce: boolean }) {
  return (
    <figure className="flex h-full min-h-0 flex-col">
      <figcaption className={`${styles.mono} mb-2 flex items-center justify-between text-xs text-[var(--ink)]`}>
        <span>Example day: a JEE aspirant&apos;s Tuesday</span>
        <span className="text-[var(--ink-soft)]">06:00 to 23:00</span>
      </figcaption>
      <div className="relative min-h-0 flex-1 border-y-2 border-[var(--ink)]">
        {HOURS.map((h) => (
          <div
            key={h}
            className="absolute left-0 right-0 border-t border-[var(--line)]"
            style={{ top: top(h * 60) }}
          >
            <span className={`${styles.mono} absolute -top-2 left-0 bg-[var(--paper)] pr-1 text-[11px] leading-none text-[var(--ink-soft)]`}>
              {String(h).padStart(2, '0')}:00
            </span>
          </div>
        ))}
        <div className="absolute bottom-0 left-12 right-0 top-0 sm:left-14">
          {BUSY.map((item, i) => (
            <div key={item.label} className="absolute left-0 right-0" style={{ top: top(t(item.from)), height: height(t(item.from), t(item.to)) }}>
              <BusyBlock item={item} progress={progress} index={i} reduce={reduce} />
            </div>
          ))}
          {DRAFTS.map((draft, i) => (
            <DraftBlock key={draft.label} draft={draft} progress={progress} index={i} reduce={reduce} />
          ))}
        </div>
      </div>
    </figure>
  );
}

export default function DayBuilder() {
  const reduce = Boolean(useReducedMotion());
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const stage = useStage(scrollYProgress, reduce);

  return (
    <section
      id="plan"
      ref={ref}
      aria-labelledby="plan-title"
      className={`relative scroll-mt-4 border-t-2 border-[var(--ink)] ${reduce ? '' : 'h-[300svh]'}`}
    >
      <div
        className={`${reduce ? '' : 'sticky top-0 h-[100svh]'} mx-auto grid w-full max-w-6xl grid-rows-[auto_minmax(0,1fr)] gap-5 px-5 py-6 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:grid-rows-1 lg:gap-12 lg:py-12`}
      >
        <div className="flex min-w-0 flex-col justify-center">
          <h2 id="plan-title" className={`${styles.display} text-[clamp(2.6rem,9vw,5.5rem)]`}>
            A plan that fits the day you actually have.
          </h2>

          <ol className="mt-5 flex flex-col gap-3 lg:mt-8 lg:gap-5">
            {STEPS.map((step, i) => {
              const active = stage === i || (stage === 3 && i === 2);
              const done = stage > i;
              return (
                <li
                  key={step.title}
                  className={`${active || reduce ? 'flex' : 'hidden lg:flex'} gap-3 ${
                    active || reduce ? 'text-[var(--ink)]' : 'text-[var(--ink-soft)]'
                  }`}
                >
                  <span
                    className={`${styles.bubble} ${done || active ? styles.bubbleFilled : ''} mt-1 text-[var(--blue)]`}
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className="block text-lg font-bold leading-tight sm:text-xl">{step.title}</span>
                    <span className="mt-1 block max-w-[42ch] text-sm leading-relaxed text-[var(--ink-soft)] sm:text-base">
                      {step.body}
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>

          <p
            aria-live="polite"
            className={`mt-5 text-lg font-bold transition-opacity duration-300 sm:text-xl lg:mt-8 ${
              stage === 3 ? 'opacity-100' : 'opacity-0'
            }`}
          >
            {keptLabel} of study. All of it in time you actually have.
          </p>
        </div>

        <div className={`min-h-0 ${reduce ? 'h-[70svh] min-h-[420px]' : ''}`}>
          <DayColumn progress={scrollYProgress} reduce={reduce} />
        </div>
      </div>
    </section>
  );
}
