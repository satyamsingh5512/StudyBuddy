'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'framer-motion';
import styles from '@/views/Landing.module.css';

/**
 * The Android blocking features, with a short replay of the swipe limit.
 *
 * The replay runs once when the phone scrolls into view and lasts about four
 * seconds, so it needs no pause control; "Replay" runs it again. Its purpose
 * is to show that the limit counts videos, not minutes.
 */

const LIMIT = 5;
const STEP_MS = 720;

const CONTROLS = [
  {
    title: 'Shorts and Reels close.',
    body: 'YouTube Shorts and Instagram Reels are on by default. Facebook and Snapchat are one switch away. The rest of each app keeps working.',
  },
  {
    title: 'A daily swipe limit.',
    body: 'Choose how many short videos you get in a day, up to 200. Twenty minutes can be two videos or fifty. The count is what the feed is built to run up.',
  },
  {
    title: 'Browsers too.',
    body: 'Short-form sites are closed in Chrome, Samsung Internet, Firefox, Edge, Brave and Opera.',
  },
  {
    title: 'Limits per app.',
    body: 'Give any app a daily allowance, or block it during the hours you study.',
  },
  {
    title: 'Strict mode.',
    body: 'Switching it off takes a cool-off you choose, up to two hours. Long enough for the urge to pass.',
  },
  {
    title: 'Notifications wait.',
    body: 'Alerts from the apps you pick go to an inbox on your phone during focus. Calls, alarms and navigation always come through.',
  },
];

function PhoneReplay() {
  const reduce = Boolean(useReducedMotion());
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const [count, setCount] = useState(reduce ? LIMIT : 0);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (reduce) {
      setCount(LIMIT);
      return;
    }
    if (!inView) return;
    setCount(0);
    let current = 0;
    const id = window.setInterval(() => {
      current += 1;
      setCount(current);
      if (current >= LIMIT) window.clearInterval(id);
    }, STEP_MS);
    return () => window.clearInterval(id);
  }, [inView, run, reduce]);

  const replay = useCallback(() => setRun((r) => r + 1), []);
  const closed = count >= LIMIT;

  return (
    <div ref={ref} className="flex flex-col items-center gap-4">
      <div
        className="relative aspect-[9/18] w-[min(15.5rem,70vw)] overflow-hidden rounded-[2.2rem] border-[6px] border-white bg-[#111111]"
        role="img"
        aria-label={`Example: swipe limit set to ${LIMIT}. After the fifth short video the feed closes for the day.`}
      >
        <div className={`${styles.mono} absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4 pt-4 text-xs text-white`}>
          <span>Shorts</span>
          <span className="flex items-center gap-1" aria-hidden="true">
            {Array.from({ length: LIMIT }, (_, i) => (
              <span key={i} className={`${styles.bubble} ${i < count ? styles.bubbleFilled : ''} text-[0.7rem]`} />
            ))}
          </span>
        </div>

        <AnimatePresence initial={false} mode="popLayout">
          {!closed && (
            <motion.div
              key={`${run}-${count}`}
              initial={reduce ? false : { y: '100%' }}
              animate={{ y: 0 }}
              exit={reduce ? undefined : { y: '-100%' }}
              transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-0 flex flex-col justify-end p-4 text-white"
            >
              <span className={`${styles.display} text-[5.5rem] text-white/15`}>{count + 1}</span>
              <span className={`${styles.mono} text-xs text-white`}>Short video {count + 1} of {LIMIT}</span>
              <span className="mt-2 h-1 w-full bg-white/25">
                <span className="block h-full w-2/3 bg-white" />
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {closed && (
            <motion.div
              key={`closed-${run}`}
              initial={reduce ? false : { scale: 1.25, opacity: 0, rotate: -4 }}
              animate={{ scale: 1, opacity: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 380, damping: 22 }}
              className="absolute inset-0 z-10 flex flex-col justify-center gap-3 bg-white p-5 text-[#111111]"
            >
              <span className={`${styles.display} text-[3.6rem]`}>Feed closed.</span>
              <span className="text-sm font-semibold leading-snug">
                That was your {LIMIT} for today. The count starts again at midnight.
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {!reduce && (
        <button
          type="button"
          onClick={replay}
          disabled={!closed}
          className={`${styles.mono} min-h-11 rounded-md border-2 border-white px-4 text-sm font-bold text-white transition-colors hover:bg-white hover:text-[#1d4dff] active:translate-y-px disabled:border-white/50 disabled:text-white/70 disabled:hover:bg-transparent disabled:hover:text-white/70`}
        >
          {closed ? 'Replay the limit' : 'Playing…'}
        </button>
      )}
      <p className={`${styles.mono} text-xs text-[var(--on-band-soft)]`}>Example with the limit set to {LIMIT}.</p>
    </div>
  );
}

export default function PhoneSection() {
  return (
    <section
      id="phone"
      aria-labelledby="phone-title"
      className={`${styles.band} scroll-mt-4 bg-[var(--band)] text-[var(--on-band)]`}
    >
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1.25fr_0.75fr] lg:grid-rows-[auto_1fr] lg:gap-x-16">
        {/* DOM order puts the replay right after the headline on phones; on
            desktop it moves to its own sticky column beside the list. */}
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <p className={`${styles.mono} text-sm`}>In the StudyBuddy Android app</p>
          <h2 id="phone-title" className={`${styles.display} mt-3 text-[clamp(3.2rem,12vw,8rem)]`}>
            Your phone is the other exam.
          </h2>
        </div>

        <div className="flex items-start justify-center lg:sticky lg:top-12 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
          <PhoneReplay />
        </div>

        <div className="min-w-0 lg:col-start-1 lg:row-start-2">
          <dl className="grid gap-x-10 gap-y-7 sm:grid-cols-2">
            {CONTROLS.map((item) => (
              <div key={item.title} className="min-w-0 border-t-2 border-white/70 pt-3">
                <dt className="text-xl font-bold leading-tight">{item.title}</dt>
                <dd className="mt-2 text-sm leading-relaxed text-[var(--on-band-soft)] sm:text-base">{item.body}</dd>
              </div>
            ))}
          </dl>

          <p className="mt-10 max-w-[60ch] text-sm leading-relaxed text-[var(--on-band-soft)]">
            Blocking uses Android&apos;s Accessibility service. You switch it on yourself and can turn it off in
            system settings at any time. What it reads stays on your phone.
          </p>
        </div>
      </div>
    </section>
  );
}
