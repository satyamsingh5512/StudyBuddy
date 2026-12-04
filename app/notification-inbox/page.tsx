'use client';

import AuthGuard from '@/components/AuthGuard';
import Layout from '@/components/Layout';
import NotificationInbox from '@/views/NotificationInbox';

export default function NotificationInboxPage() {
  return (
    <AuthGuard>
      <Layout>
        <NotificationInbox />
      </Layout>
    </AuthGuard>
  );
}
