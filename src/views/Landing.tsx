'use client';

import { useAtomValue } from 'jotai';
import DayBuilder from '@/components/landing/DayBuilder';
import PhoneSection from '@/components/landing/PhoneSection';
import { DaysLeft, ExamCountdown } from '@/components/landing/ExamCountdown';
import { useExamTarget } from '@/components/landing/useExamTarget';
import { Link } from '@/lib/router';
import { startNativeGoogleSignIn, supportsNativeGoogleSignIn } from '@/lib/nativeGoogleAuth';
import { userAtom } from '@/store/atoms';
import styles from './Landing.module.css';

/**
 * Landing: loud and urgent, built around the visitor's own deadline.
 *
 * Design read: exam-prep landing for Indian entrance-exam aspirants, in a
 * printed-timetable poster style. Dials ENERGY 3 / RHYTHM 3 / MOTION 3.
 *
 * Section order follows the argument the page makes:
 *   1. the deadline (a countdown from the date the visitor enters),
 *   2. how the planner fits study into the day they actually have (scroll-pinned),
 *   3. the phone, which is what eats the day (blue flood band),
 *   4. the rest of the product, as a plain index,
 *   5. the deadline again, with the sign-in.
 *
 * Nothing on the page is a statistic or a testimonial. Example data is
 * labelled as an example where it appears.
 */

const MORE = [
  {
    name: 'Focus timer',
    body: 'Timed sessions, each one logged, so your week shows what you really did rather than what you meant to do.',
  },
  {
    name: 'Study rooms',
    body: 'Study with friends on one shared timer. Everyone starts together, so nobody is "just checking one thing".',
  },
  {
    name: 'Reports',
    body: 'Study hours, streaks and subject coverage, week by week.',
  },
  {
    name: 'Goals',
    body: 'A daily show-up check for each goal, and a streak that counts real days.',
  },
  {
    name: 'Journal',
    body: 'A dated log for what went wrong and what to redo. It saves as you type and takes images.',
  },
  {
    name: 'Mentor',
    body: 'Ask questions about your prep. Answers come from an AI model, so check them against your books.',
  },
  {
    name: 'Widgets',
    body: 'Today’s focus and your weekly goal on the Android home screen.',
  },
] as const;

function SignIn({ place }: { place: 'hero' | 'closing' }) {
  const user = useAtomValue(userAtom);

  if (user) {
    return (
      <Link
        to="/dashboard"
        className={`${styles.primary} flex min-h-14 w-full items-center justify-center rounded-md px-6 text-lg font-bold`}
      >
        Open my dashboard
      </Link>
    );
  }

  return (
    <div className="flex w-full flex-col gap-3">
      {/* Full-page navigation on the web, because OAuth leaves the SPA.
          In the Android app the click is intercepted so sign-in happens
          in an in-app Custom Tab rather than an external Chrome tab. */}
      <a
        href="/api/auth/google"
        onClick={(event) => {
          if (!supportsNativeGoogleSignIn()) return;
          event.preventDefault();
          void startNativeGoogleSignIn();
        }}
        className={`${styles.primary} flex min-h-14 w-full items-center justify-center gap-3 rounded-md px-6 text-lg font-bold`}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-sm bg-white">
          <GoogleMark />
        </span>
        {place === 'hero' ? 'Start my plan with Google' : 'Start today with Google'}
      </a>
      <Link
        to="/auth"
        className={`${styles.secondary} flex min-h-12 w-full items-center justify-center rounded-md px-6 text-base font-bold`}
      >
        Sign up with email
      </Link>
      <p className="text-sm text-[var(--ink-soft)]">
        Have an account?{' '}
        <Link to="/auth" className="font-semibold text-[var(--ink)] underline underline-offset-4 hover:text-[var(--blue)]">
          Log in
        </Link>
      </p>
    </div>
  );
}

export default function Landing() {
  const target = useExamTarget();

  return (
    <div className={`${styles.root} min-h-dvh`}>
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 pt-5 sm:px-8">
        <Link to="/" className={`${styles.display} flex min-h-11 items-center text-3xl leading-none`} title="StudyBuddy home">
          StudyBuddy
        </Link>
        <nav aria-label="Page" className="flex items-center gap-1 sm:gap-2">
          <a href="#plan" className="hidden min-h-11 items-center px-3 text-sm font-semibold hover:underline sm:flex">
            How it plans
          </a>
          <a href="#phone" className="hidden min-h-11 items-center px-3 text-sm font-semibold hover:underline sm:flex">
            Phone blocking
          </a>
          <Link
            to="/auth"
            className={`${styles.secondary} flex min-h-11 items-center rounded-md px-4 text-sm font-bold`}
          >
            Log in
          </Link>
        </nav>
      </header>

      <main id="top">
        <section
          aria-labelledby="hero-title"
          className="mx-auto grid w-full max-w-6xl gap-10 px-5 pb-16 pt-8 sm:px-8 sm:pt-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-14 lg:pb-24"
        >
          <ExamCountdown target={target} />

          <div className="flex min-w-0 flex-col justify-end gap-6">
            <h1 id="hero-title" className={`${styles.display} text-[clamp(2.8rem,9vw,5rem)]`}>
              The date won&apos;t move. Your plan has to.
            </h1>
            <p className="max-w-[46ch] text-base leading-relaxed text-[var(--ink-soft)] sm:text-lg">
              StudyBuddy is a study planner for JEE, NEET, UPSC and other entrance exams. It builds each day&apos;s
              plan inside the hours you are free, times your focus sessions, and on Android it closes the Shorts
              feed while you study.
            </p>
            <div className="max-w-[26rem]">
              <SignIn place="hero" />
            </div>
          </div>
        </section>

        <DayBuilder />

        <PhoneSection />

        <section aria-labelledby="more-title" className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
          <h2 id="more-title" className={`${styles.display} text-[clamp(2.4rem,7vw,4.5rem)]`}>
            Also in StudyBuddy
          </h2>
          <ul className="mt-8 border-b-2 border-[var(--ink)]">
            {MORE.map((item) => (
              <li
                key={item.name}
                className="grid gap-2 border-t-2 border-[var(--ink)] py-5 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] sm:items-baseline sm:gap-8"
              >
                <span className={`${styles.display} text-[clamp(2rem,5vw,3.25rem)]`}>{item.name}</span>
                <span className="max-w-[52ch] text-base leading-relaxed text-[var(--ink-soft)] sm:text-lg">
                  {item.body}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="closing-title"
          className="border-t-2 border-[var(--ink)] bg-[var(--paper-2)]"
        >
          <div className="mx-auto grid w-full max-w-6xl items-end gap-10 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="min-w-0">
              {target.status === 'ok' ? (
                <>
                  <DaysLeft target={target} size="closing" />
                  <h2 id="closing-title" className={`${styles.display} mt-2 text-[clamp(2.4rem,7vw,4.5rem)]`}>
                    days. Start with today.
                  </h2>
                </>
              ) : (
                <>
                  <h2 id="closing-title" className={`${styles.display} text-[clamp(2.8rem,9vw,6rem)]`}>
                    Every day before the exam is a day you can still use.
                  </h2>
                  <a
                    href="#top"
                    className="mt-5 inline-flex min-h-11 items-center font-bold text-[var(--ink)] underline underline-offset-4 hover:text-[var(--blue)]"
                  >
                    Set your exam date at the top of the page
                  </a>
                </>
              )}
            </div>
            <div className="max-w-[26rem]">
              <SignIn place="closing" />
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-5 py-8 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <p className="text-[var(--ink-soft)]">
          StudyBuddy is free to use. It does not sell subscriptions or in-app purchases.
        </p>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-1">
          {[
            ['/about', 'About'],
            ['/help', 'Help'],
            ['/support', 'Support'],
            ['/privacy', 'Privacy'],
            ['/terms', 'Terms'],
          ].map(([to, label]) => (
            <Link key={to} to={to} className="flex min-h-11 items-center px-2 font-semibold hover:underline">
              {label}
            </Link>
          ))}
        </nav>
      </footer>
    </div>
  );
}

/** Google's four-colour mark. Inline so the button needs no network asset. */
function GoogleMark() {
  return (
    <svg aria-hidden="true" className="h-5 w-5 shrink-0" viewBox="0 0 24 24">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}
