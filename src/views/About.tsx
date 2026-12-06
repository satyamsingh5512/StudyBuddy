import { useNavigate, Link } from '@/lib/router';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import UnifiedPageWrapper from '@/components/UnifiedPageWrapper';
import Logo from '@/components/Logo';

/**
 * About: what StudyBuddy is and what it does, in plain statements that can be
 * checked against the product. No mission statement, no claims about who
 * built it or how many people use it.
 */

const PARTS = [
  {
    name: 'Planner',
    body: 'Builds each day’s plan inside the hours you mark as free. Unfinished tasks stay listed as overdue until you move or finish them.',
  },
  {
    name: 'Focus timer',
    body: 'Times each session and logs it, so reports show the hours you actually studied.',
  },
  {
    name: 'Study rooms',
    body: 'A shared timer for you and your friends, with a room leaderboard.',
  },
  {
    name: 'Goals and journal',
    body: 'A daily show-up check per goal, and a dated log for mistakes and things to redo.',
  },
  {
    name: 'Mentor',
    body: 'Answers questions about your preparation using an AI model. Check its answers against your books.',
  },
  {
    name: 'Android app',
    body: 'Home-screen widgets, alarms, and optional blocking of Shorts and Reels while you study. Phone usage data stays on the phone.',
  },
] as const;

export default function About() {
    const navigate = useNavigate();

    return (
        <UnifiedPageWrapper>
            <div className="min-h-screen flex flex-col">
                <header className="glass-panel border-x-0 border-t-0 sticky top-0 z-10">
                    <div className="container mx-auto px-6 h-16 flex items-center justify-between max-w-4xl">
                        <div className="flex items-center gap-2">
                            <Logo className="w-5 h-5" />
                            <span className="font-medium">StudyBuddy</span>
                        </div>
                        <Button onClick={() => navigate('/')} size="sm" variant="ghost">
                            <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
                            Back to home
                        </Button>
                    </div>
                </header>

                <main className="flex-1 container mx-auto px-4 py-10 max-w-3xl sm:px-6">
                    <h1 className="text-3xl font-bold sm:text-4xl">About StudyBuddy</h1>
                    <p className="mt-4 max-w-[60ch] text-base leading-relaxed text-muted-foreground">
                        StudyBuddy is a study planner for students preparing for JEE, NEET, UPSC and other
                        entrance exams. It plans your days around the time you really have, times your study,
                        and shows you what you did.
                    </p>
                    <p className="mt-3 max-w-[60ch] text-base leading-relaxed text-muted-foreground">
                        It is free to use. StudyBuddy does not sell subscriptions or in-app purchases.
                    </p>

                    <h2 className="mt-12 text-xl font-semibold">What it does</h2>
                    <dl className="mt-4 border-b border-hairline-strong">
                        {PARTS.map((part) => (
                            <div
                                key={part.name}
                                className="grid gap-1 border-t border-hairline-strong py-4 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-6"
                            >
                                <dt className="font-semibold">{part.name}</dt>
                                <dd className="text-sm leading-relaxed text-muted-foreground">{part.body}</dd>
                            </div>
                        ))}
                    </dl>

                    <p className="mt-10 text-sm text-muted-foreground">
                        How your data is handled is in the{' '}
                        <Link to="/privacy" className="text-primary underline underline-offset-4">privacy policy</Link>.
                        Questions go to{' '}
                        <Link to="/support" className="text-primary underline underline-offset-4">support</Link>.
                    </p>
                </main>
            </div>
        </UnifiedPageWrapper>
    );
}
