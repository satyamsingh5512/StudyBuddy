import { useState } from 'react';
import { useNavigate } from '@/lib/router';
import { ArrowLeft, Mail, Send, Copy, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import UnifiedPageWrapper from '@/components/UnifiedPageWrapper';
import Logo from '@/components/Logo';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/components/ui/use-toast';

export default function Contact() {
    const navigate = useNavigate();
    const { toast } = useToast();
    const [subject, setSubject] = useState('');
    const [message, setMessage] = useState('');
    const [copied, setCopied] = useState(false);

    const CONTACT_EMAIL = 'studybuddy5512@gmail.com';

    const handleCopyEmail = async () => {
        try {
            await navigator.clipboard.writeText(CONTACT_EMAIL);
            setCopied(true);
            toast({ title: 'Email address copied' });
            setTimeout(() => setCopied(false), 2000);
        } catch {
            toast({ title: 'Could not copy', description: `The address is ${CONTACT_EMAIL}.`, variant: 'destructive' });
        }
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const mailtoLink = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
        window.location.href = mailtoLink;
    };

    return (
        <UnifiedPageWrapper>
            <div className="min-h-screen flex flex-col">
                {/* Header */}
                <header className="glass-panel border-x-0 border-t-0 sticky top-0 z-10">
                    <div className="container mx-auto px-6 h-16 flex items-center justify-between max-w-4xl">
                        <div className="flex items-center gap-2">
                            <Logo className="w-5 h-5" />
                            <span className="font-medium">StudyBuddy</span>
                        </div>
                        <Button onClick={() => navigate('/')} size="sm" variant="ghost">
                            <ArrowLeft className="mr-2 h-4 w-4" />
                            Back to Home
                        </Button>
                    </div>
                </header>

                {/* Content */}
                <main className="flex-1 container mx-auto px-4 py-8 max-w-2xl">
                    <div className="text-center mb-8">
                        <h1 className="text-3xl font-bold mb-2">Contact Us</h1>
                        <p className="text-muted-foreground">
                            Questions, bug reports and feedback all go to one inbox.
                        </p>
                    </div>

                    <div className="grid gap-8">
                        <Card className="border-primary/20 bg-primary/5">
                            <CardContent className="flex flex-col items-center justify-center p-6 text-center gap-4">
                                <div className="w-12 h-12 bg-background rounded-full flex items-center justify-center shadow-sm text-primary">
                                    <Mail className="w-6 h-6" aria-hidden="true" />
                                </div>
                                <div>
                                    <h3 className="font-medium mb-1">Email address</h3>
                                    <p className="text-sm text-muted-foreground mb-3">
                                        Tap the address to copy it.
                                    </p>
                                    <Button
                                        variant="outline"
                                        className="gap-2 font-mono text-sm h-auto py-2"
                                        onClick={() => void handleCopyEmail()}
                                    >
                                        {CONTACT_EMAIL}
                                        {copied ? <Check className="w-4 h-4 text-success" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader>
                                <CardTitle className="text-lg">Write a message</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <form onSubmit={handleSubmit} className="space-y-4">
                                    <div className="space-y-2">
                                        <label htmlFor="contact-subject" className="text-sm font-medium">Subject</label>
                                        <Input
                                            id="contact-subject"
                                            placeholder="For example: timer stops when the screen locks"
                                            value={subject}
                                            onChange={(e) => setSubject(e.target.value)}
                                            required
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label htmlFor="contact-message" className="text-sm font-medium">Message</label>
                                        <textarea
                                            id="contact-message"
                                            className="glass-control w-full min-h-[150px] rounded-xl px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                                            placeholder="What happened, and what you expected instead"
                                            value={message}
                                            onChange={(e) => setMessage(e.target.value)}
                                            required
                                        />
                                    </div>
                                    <Button type="submit" className="w-full gap-2">
                                        <Send className="w-4 h-4" aria-hidden="true" />
                                        Open in your email app
                                    </Button>
                                </form>
                            </CardContent>
                        </Card>
                    </div>
                </main>
            </div>
        </UnifiedPageWrapper>
    );
}
