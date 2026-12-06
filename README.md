# StudyBuddy

A study planner for students preparing for JEE, NEET, UPSC and other entrance exams. It builds each day's plan inside the hours you are free, times your study, and on Android it closes the Shorts feed while you work.

Live at [sbd.satym.in](https://sbd.satym.in). Free to use: StudyBuddy does not sell subscriptions or in-app purchases.

<p align="center">
  <img src="docs/readme/planner.svg" width="720" alt="An example day: college and coaching are struck out as busy, and Physics, Chemistry and Maths blocks drop into the free hours.">
</p>

## What it does

### Plans that fit your day

Mark when you are free and when you are busy (college, coaching, travel). Then describe what you want to study, in plain words. StudyBuddy turns that into timed blocks for the day and places them only inside your free hours, cutting around anything you marked busy.

The Schedule page shows the day as an agenda: what is happening now and how long is left, what comes next, and the free time between blocks. You can change any block's time, tick blocks off, or replan the day and keep the earlier version.

<p align="center">
  <img src="docs/readme/focus.svg" width="720" alt="A focus timer ring empties over a 25-minute session, then today's bar in the weekly study log grows.">
</p>

### Focus sessions that count

The focus timer logs every session. The dashboard, reports and the 90-day "Days studied" grid are all built from those logs, so they show the hours you actually studied. Points come from finished tasks and focus sessions, and your streak counts real days.

<p align="center">
  <img src="docs/readme/shorts-guard.svg" width="720" alt="A phone scrolling a short-video feed; a StudyBuddy screen slides up saying the feed was closed, with a Back to study button.">
</p>

### A phone that stops pulling you away (Android)

The Android app adds what a browser cannot do:

- **Shorts and Reels blocking.** Closes YouTube Shorts and Instagram Reels, all day or only during focus. Ordinary videos and chats keep working. Optional limits: a daily allowance, or a cap on how many videos you swipe through.
- **Scroll Guard.** A short pause before you keep scrolling a feed, with four strictness levels.
- **Per-app limits and schedules.** Daily minutes per app, or hours when an app is blocked.
- **Strict mode.** Turning protection off takes a cool-off period you choose (up to 2 hours), so an impulse has time to pass.
- **Notification inbox.** Holds alerts from apps you pick until your session ends. Calls, alarms and reminders always come through.
- **Home-screen widgets, alarms with snooze, focus sounds, quiet-hours windows and a distraction-free launcher.**

All of it is opt-in. Blocking uses Android's Accessibility service, and what it reads never leaves the phone. See [docs/android-apk.md](docs/android-apk.md).

### Everything else

| | |
| --- | --- |
| **Tasks** | A daily list with difficulty levels. Unfinished tasks stay as overdue until you move or finish them. |
| **Study rooms** | One shared timer for you and your friends, with a room leaderboard. |
| **Goals** | A daily show-up check for each goal, with a streak. |
| **Journal** | A dated log for mistakes and things to redo. Saves as you type, takes images and dictation. |
| **Mentor** | Ask questions about your preparation. Answers come from an AI model, so check them against your books. Your journal is included only if you switch that on. |
| **Exam news** | Dates, notices and preparation articles for your target exam. |
| **Friends and messages** | Friend requests, direct messages and a points leaderboard. |
| **Reports** | Study hours, tasks completed and subject coverage, day by day. |

## How it is built

- **Web app:** Next.js 16 (App Router), React 18, TypeScript, Tailwind CSS, TanStack Query and Jotai. Deployed on Vercel.
- **API:** Go 1.24 with Fiber, MongoDB Atlas, optional Redis. Deployed on Render (see `render.yaml`).
- **Android:** a Capacitor shell around the web app, plus native Kotlin packages in `resources/android/` for blocking, widgets, alarms and the rest.
- **AI:** OpenRouter or Groq for plans, Mentor and news.
- **Email:** Resend for sign-up and password codes.

## Running it locally

Use Node.js 24 and Go 1.24.

```bash
npm ci
npm run dev                       # web app on http://localhost:3000
cd backend && go run .            # API, reads ../.env outside production
```

Checks:

```bash
npm run lint
npx tsc --noEmit
npm run test:frontend
cd backend && go test ./...
```

## Configuration

Required for the API:

- `MONGODB_URI`: MongoDB connection string.
- `SESSION_SECRET`: a random secret of at least 32 bytes. The API will not start without it.
- `NODE_ENV=production`: turns on `Secure`, `SameSite=None` session cookies for HTTPS.
- The app origin in `CLIENT_URL`, `NEXT_PUBLIC_APP_URL` or the comma-separated `ALLOWED_ORIGINS`. Requests from any other browser origin are refused.

Required for the web app:

- `BACKEND_API_URL`: the API base URL including `/api`, for example `https://studybuddy-go-backend.onrender.com/api`. Next.js proxies the browser's same-origin `/api` path to it.
- `NEXT_PUBLIC_APP_URL`: the app's public origin.

Google sign-in, the AI providers and email each need their own keys. Set them in the hosting dashboards, never in the repository.

### Sessions

Sign-in uses one HttpOnly cookie, `connect.sid`. Tokens never reach JavaScript, local storage or URLs. Browsers always call the app's own `/api` path, so the cookie stays first-party. Logging out or resetting a password ends every session on the account.

If Google sign-in is on, authorise `https://<app-origin>/api/auth/google/callback` in Google Cloud and use it as `GOOGLE_CALLBACK_URL`.

### Health checks

- `/api/health/live`: the process is up.
- `/api/health/ready`: the database answers.
- `/api/health`: kept for older monitors.

### Offline and notifications

The service worker caches public static files only, never API responses or account pages. While you are signed in, the app keeps the last data it loaded and queues supported changes until the connection returns. Web reminders work only while StudyBuddy is open; the Android app's alarms work with the app closed.

More detail: [Production readiness](docs/production-readiness.md).

## License

Proprietary. All rights reserved.

## Contact

studybuddy5512@gmail.com, or the support page at [sbd.satym.in/support](https://sbd.satym.in/support).
