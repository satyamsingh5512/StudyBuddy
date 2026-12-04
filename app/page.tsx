import type { Metadata } from 'next';
import { Anton } from 'next/font/google';
import Landing from '@/views/Landing';
import GuestGuard from '@/components/GuestGuard';

export const metadata: Metadata = {
  title: 'StudyBuddy: a study planner for JEE, NEET and UPSC',
  description:
    'Set your exam date and plan every day inside the hours you are free. Focus timer, study rooms with friends, and Shorts blocking in the Android app. Free for NEET, JEE, UPSC and other entrance exams.',
  keywords: [
    'study planner',
    'AI study assistant',
    'NEET preparation',
    'JEE preparation',
    'UPSC preparation',
    'study schedule app',
    'exam preparation app',
    'pomodoro study timer',
    'study tracker',
  ],
  alternates: {
    canonical: 'https://sbd.satym.in',
  },
  openGraph: {
    title: 'StudyBuddy: a study planner for JEE, NEET and UPSC',
    description:
      'Count down to your exam and plan each day inside the hours you are free. Free for JEE, NEET, UPSC and other entrance exams.',
    url: 'https://sbd.satym.in',
    siteName: 'StudyBuddy',
    images: [
      {
        url: '/assets/3d/hero-portal.png',
        width: 1200,
        height: 630,
        alt: 'StudyBuddy study planning dashboard preview',
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'StudyBuddy: a study planner for JEE, NEET and UPSC',
    description:
      'Count down to your exam and plan each day inside the hours you are free. Free for JEE, NEET, UPSC and other entrance exams.',
    images: ['/assets/3d/hero-portal.png'],
  },
};

// Condensed poster face for the landing page only: it lets a three-digit day
// count fill a phone screen. Loaded here so the rest of the app never pays for it.
const anton = Anton({ weight: '400', subsets: ['latin'], variable: '--font-display', display: 'swap' });

export default function Page() {
  return (
    <GuestGuard>
      <div className={anton.variable}>
        <Landing />
      </div>
    </GuestGuard>
  );
}
