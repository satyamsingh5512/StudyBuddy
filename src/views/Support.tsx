import { useNavigate, Link } from '@/lib/router';
import { ArrowLeft, HelpCircle, Mail, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import UnifiedPageWrapper from '@/components/UnifiedPageWrapper';
import Logo from '@/components/Logo';

export default function Support() {
    const navigate = useNavigate();

    return (
        <UnifiedPageWrapper>
            <div className="min-h-screen flex flex-col">
                {/* Header */}
                <header className="glass-panel border-x-0 border-t-0 sticky top-0 z-10">
                    <div className="container mx-auto px-6 h-16 flex items-center justify-between max-w-4xl">
                        <div className="flex items-center gap-2">
                            <Logo className="w-5 h-5" />
                            <span className="font-medium">StudyBuddy support</span>
                        </div>
                        <Button onClick={() => navigate('/')} size="sm" variant="ghost">
                            <ArrowLeft className="mr-2 h-4 w-4" />
                            Back to Home
                        </Button>
                    </div>
                </header>

                {/* Hero */}
                <div className="glass-panel border-x-0 py-12">
                    <div className="container mx-auto px-6 max-w-2xl text-center">
                        <h1 className="text-3xl font-bold mb-3">Support</h1>
                        <p className="text-muted-foreground">
                            Answers to the questions people email about most, and how to reach us.
                        </p>
                    </div>
                </div>

                {/* Content */}
                <main className="flex-1 container mx-auto px-6 py-12 max-w-3xl">
                    <div className="grid gap-10">
                        {/* FAQs */}
                        <section>
                            <h2 className="text-2xl font-bold mb-6 flex items-center gap-2">
                                <HelpCircle className="h-6 w-6 text-primary" aria-hidden="true" />
                                Common questions
                            </h2>
                            <div className="w-full space-y-4">
                                <details className="glass-card group rounded-lg px-4 py-2 [&_summary::-webkit-details-marker]:hidden">
                                    <summary className="flex cursor-pointer items-center justify-between gap-1.5 py-2 font-medium text-foreground outline-none transition-colors hover:text-primary">
                                        How does the study planner work?
                                        <ChevronDown className="h-4 w-4 transition-transform group-open:-rotate-180" />
                                    </summary>
                                    <p className="mt-2 text-sm text-muted-foreground border-t pt-3 leading-relaxed">
                                        The schedule generator uses your exam date, syllabus, and availability to propose study blocks. Review generated items before relying on them; schedules do not automatically adapt to practice-test performance.
                                    </p>
                                </details>

                                <details className="glass-card group rounded-lg px-4 py-2 [&_summary::-webkit-details-marker]:hidden">
                                    <summary className="flex cursor-pointer items-center justify-between gap-1.5 py-2 font-medium text-foreground outline-none transition-colors hover:text-primary">
                                        Is StudyBuddy free to use?
                                        <ChevronDown className="h-4 w-4 transition-transform group-open:-rotate-180" />
                                    </summary>
                                    <p className="mt-2 text-sm text-muted-foreground border-t pt-3 leading-relaxed">
                                        Yes. StudyBuddy does not sell subscriptions or in-app purchases, and every feature is available to every account.
                                    </p>
                                </details>

                                <details className="glass-card group rounded-lg px-4 py-2 [&_summary::-webkit-details-marker]:hidden">
                                    <summary className="flex cursor-pointer items-center justify-between gap-1.5 py-2 font-medium text-foreground outline-none transition-colors hover:text-primary">
                                        How do I delete my account?
                                        <ChevronDown className="h-4 w-4 transition-transform group-open:-rotate-180" />
                                    </summary>
                                    <p className="mt-2 text-sm text-muted-foreground border-t pt-3 leading-relaxed">
                                        Go to Settings, then Delete account. StudyBuddy emails you a code to confirm, then removes your profile and every task, goal, journal entry, note, schedule, message and study record. It cannot be undone.
                                    </p>
                                </details>

                                <details className="glass-card group rounded-lg px-4 py-2 [&_summary::-webkit-details-marker]:hidden">
                                    <summary className="flex cursor-pointer items-center justify-between gap-1.5 py-2 font-medium text-foreground outline-none transition-colors hover:text-primary">
                                        Can I study offline?
                                        <ChevronDown className="h-4 w-4 transition-transform group-open:-rotate-180" />
                                    </summary>
                                    <p className="mt-2 text-sm text-muted-foreground border-t pt-3 leading-relaxed">
                                        Partly. While you are signed in, StudyBuddy keeps the last data it loaded and queues supported changes on the device, then sends them when the connection returns. AI features (plans, Mentor, news) need a connection, and pages you have not opened yet will not load offline.
                                    </p>
                                </details>
                            </div>
                        </section>

                        {/* Contact */}
                        <section className="glass-card rounded-xl p-8 text-center">
                            <div className="w-12 h-12 bg-primary/10 text-primary rounded-full flex items-center justify-center mx-auto mb-4">
                                <Mail className="h-6 w-6" aria-hidden="true" />
                            </div>
                            <h2 className="text-xl font-bold mb-2">Email us</h2>
                            <p className="text-muted-foreground mb-6">
                                Write about a bug, a sign-in problem or anything the answers above do not cover. Signed-in users can also read the <Link to="/help" className="text-primary underline underline-offset-4">feature and installation guide</Link>.
                            </p>
                            <a
                                href="mailto:studybuddy5512@gmail.com"
                                className="inline-flex items-center justify-center rounded-full text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground shadow hover:bg-primary/90 h-10 px-8 py-2"
                            >
                                Email Support
                            </a>
                            <p className="mt-4 text-sm text-muted-foreground">
                                or write to us at <strong className="text-foreground">studybuddy5512@gmail.com</strong>
                            </p>
                        </section>
                    </div>
                </main>
            </div>
        </UnifiedPageWrapper>
    );
}
