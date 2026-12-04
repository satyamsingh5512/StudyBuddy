import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useAtom } from 'jotai';
import { userAtom } from '@/store/atoms';
import { useQueryClient } from '@tanstack/react-query';
import { clearOfflineAccountData } from '@/lib/offline/storage';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { useProfile, useUpdateProfile } from '@/lib/queries';
import { Switch } from '@/components/ui/switch';
import { soundManager } from '@/lib/sounds';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { getAvatarUrl } from '@/lib/avatar';
import { Camera, Upload, RefreshCw, X, Info, AlertTriangle, Trash2 } from 'lucide-react';
import { apiFetch } from '@/config/api';
import DashboardWidgetSettings from '@/components/dashboard/DashboardWidgetSettings';
import {
  ACCENT_OPTIONS,
  FONT_OPTIONS,
  applyAppearancePreferences,
  isValidTimeZone,
  normalizePreferences,
  type DashboardWidgetId,
} from '@/lib/preferences';
import { NotificationPermissionAction } from '@/components/NotificationPermissionAction';
import { getNotificationPermission, isDesktopApp } from '@/lib/desktop';
import DesktopSettings from '@/components/DesktopSettings';
import MobileReminderSettings from '@/components/MobileReminderSettings';
import MobileFocusEnforcerSettings from '@/components/MobileFocusEnforcerSettings';

export default function Settings() {
  const [user, setUser] = useAtom(userAtom);
  const queryClient = useQueryClient();
  const { data: profileData } = useProfile();
  const { mutateAsync: updateProfile } = useUpdateProfile();
  const [examGoal, setExamGoal] = useState(user?.examGoal || '');
  const [examDate, setExamDate] = useState(
    user?.examDate ? new Date(user.examDate).toISOString().split('T')[0] : ''
  );
  const [showProfile, setShowProfile] = useState((user as any)?.showProfile !== false);
  const [statsResetAt, setStatsResetAt] = useState(
    (user as any)?.statsResetAt ? new Date((user as any).statsResetAt).toISOString().split('T')[0] : ''
  );
  const [soundsEnabled, setSoundsEnabled] = useState(soundManager.isEnabled());
  const [uiSounds, setUiSounds] = useState(soundManager.isEnabled('ui'));
  const [notificationSounds, setNotificationSounds] = useState(soundManager.isEnabled('notifications'));
  const [timerSounds, setTimerSounds] = useState(soundManager.isEnabled('timer'));
  const [authSounds, setAuthSounds] = useState(soundManager.isEnabled('auth'));
  const [showVerifyDialog, setShowVerifyDialog] = useState(false);
  const defaults = normalizePreferences(user?.preferences);
  const [timezone, setTimezone] = useState(user?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  const [font, setFont] = useState(defaults.font);
  const [accent, setAccent] = useState(defaults.accent);
  const [dashboardOrder, setDashboardOrder] = useState<DashboardWidgetId[]>(defaults.dashboard.order);
  const [dashboardHidden, setDashboardHidden] = useState<DashboardWidgetId[]>(defaults.dashboard.hidden);
  const [reminderEnabled, setReminderEnabled] = useState(defaults.showUpReminder.enabled);
  const [reminderTime, setReminderTime] = useState(defaults.showUpReminder.time);
  const [reminderDays, setReminderDays] = useState<number[]>(defaults.showUpReminder.days);
  const [mentorJournalContext, setMentorJournalContext] = useState(defaults.mentorJournalContext);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(() => getNotificationPermission());
  const [otp, setOtp] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  // ── Permanent account deletion state ───────────────────────────────────────
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleteStep, setDeleteStep] = useState<'confirm' | 'code'>('confirm');
  const [deleteOtp, setDeleteOtp] = useState('');
  const [deleteAck, setDeleteAck] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  // ── Avatar upload state ──────────────────────────────────────────────────
  const [showAvatarDialog, setShowAvatarDialog] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (!profileData) return;
    setUser(profileData);
    const preferences = normalizePreferences(profileData.preferences);
    setTimezone(profileData.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    setFont(preferences.font);
    setAccent(preferences.accent);
    setDashboardOrder(preferences.dashboard.order);
    setDashboardHidden(preferences.dashboard.hidden);
    setReminderEnabled(preferences.showUpReminder.enabled);
    setReminderTime(preferences.showUpReminder.time);
    setReminderDays(preferences.showUpReminder.days);
    setMentorJournalContext(preferences.mentorJournalContext);
  }, [profileData, setUser]);

  useEffect(() => {
    soundManager.setEnabled(soundsEnabled);
  }, [soundsEnabled]);

  useEffect(() => {
    soundManager.setEnabled(uiSounds, 'ui');
  }, [uiSounds]);

  useEffect(() => {
    soundManager.setEnabled(notificationSounds, 'notifications');
  }, [notificationSounds]);

  useEffect(() => {
    soundManager.setEnabled(timerSounds, 'timer');
  }, [timerSounds]);

  useEffect(() => {
    soundManager.setEnabled(authSounds, 'auth');
  }, [authSounds]);

  const saveSettings = async () => {
    if (!isValidTimeZone(timezone)) {
      toast({ title: 'Invalid timezone', description: 'Enter a valid IANA timezone such as Asia/Kolkata.', variant: 'destructive' });
      return;
    }
    try {
      const updated = await updateProfile({
        examGoal,
        ...(examDate ? { examDate: new Date(`${examDate}T00:00:00`) } : {}),
        showProfile,
        ...(statsResetAt ? { statsResetAt: new Date(`${statsResetAt}T00:00:00`) } : {}),
        timezone,
        preferences: {
          font,
          accent,
          dashboard: { order: dashboardOrder, hidden: dashboardHidden },
          showUpReminder: { enabled: reminderEnabled, time: reminderTime, days: reminderDays },
          mentorJournalContext,
        },
      });
      setUser(updated);
      applyAppearancePreferences(updated.preferences);
      toast({ title: 'Settings saved successfully' });
    } catch (error: any) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    }
  };

  const handleNotificationPermission = (permission: NotificationPermission) => {
    setNotificationPermission(permission);
    toast({
      title: permission === 'granted' ? 'Notifications enabled' : 'Notifications not enabled',
      description: permission === 'granted'
        ? 'StudyBuddy may notify you while the app is open.'
        : 'You can keep using in-app reminders without browser notifications.',
    });
  };

  const handleNotificationsUnsupported = () => {
    setNotificationPermission('unsupported');
  };

  const handleStartVerification = async () => {
    setIsVerifying(true);
    try {
      const res = await apiFetch('/auth/resend-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user?.email }),
      });

      if (res.ok) {
        setShowVerifyDialog(true);
        toast({ title: 'Verification Sent', description: 'Check your email for the OTP.' });
      } else {
        const data = await res.json();
        throw new Error(data.error || 'Failed to send OTP');
      }
    } catch (error: any) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    } finally {
      setIsVerifying(false);
    }
  };

  const handleVerifyOtp = async () => {
    setIsVerifying(true);
    try {
      const res = await apiFetch('/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user?.email, otp }),
      });

      if (res.ok) {
        const data = await res.json();
        setUser(data.user); // Update user with verified status
        setShowVerifyDialog(false);
        setOtp('');
        toast({ title: 'Success', description: 'Email verified successfully!' });
      } else {
        const data = await res.json();
        throw new Error(data.error || 'Invalid OTP');
      }
    } catch (error: any) {
      toast({ title: 'Verification Failed', description: error.message, variant: 'destructive' });
    } finally {
      setIsVerifying(false);
    }
  };

  // ── Permanent account deletion handlers ────────────────────────────────────
  const openDeleteDialog = () => {
    setDeleteStep('confirm');
    setDeleteOtp('');
    setDeleteAck(false);
    setShowDeleteDialog(true);
  };

  const handleRequestDeletion = async () => {
    setDeleteBusy(true);
    try {
      const res = await apiFetch('/users/delete/request', { method: 'POST' });
      const data = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
      if (!res.ok) throw new Error(data?.message || data?.error || 'Could not send the verification code');
      setDeleteStep('code');
      toast({ title: 'Code sent', description: data?.message || 'Check your email for the deletion code.' });
    } catch (error: any) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleConfirmDeletion = async () => {
    setDeleteBusy(true);
    try {
      const res = await apiFetch('/users/delete/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otp: deleteOtp }),
      });
      const data = (await res.json().catch(() => null)) as { message?: string; error?: string } | null;
      if (!res.ok) throw new Error(data?.message || data?.error || 'Account deletion failed');
      toast({ title: 'Account deleted', description: data?.message || 'Your account is gone.' });
      setShowDeleteDialog(false);
      // The account no longer exists: drop every local trace like a logout does.
      setUser(null);
      queryClient.clear();
      try {
        await clearOfflineAccountData();
      } catch {
        /* Local cleanup is best-effort; the server data is already gone. */
      }
      window.location.assign('/');
    } catch (error: any) {
      toast({ title: 'Deletion failed', description: error.message, variant: 'destructive' });
    } finally {
      setDeleteBusy(false);
    }
  };

  // ── Avatar upload handlers ───────────────────────────────────────────────
  const handleFileSelect = (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Invalid file', description: 'Please select an image file.', variant: 'destructive' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: 'File too large', description: 'Max 5 MB allowed.', variant: 'destructive' });
      return;
    }
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleUploadAvatar = async () => {
    if (!selectedFile) return;
    setAvatarUploading(true);
    try {
      const formData = new FormData();
      formData.append('avatar', selectedFile);
      const res = await apiFetch('/upload/avatar', {
        method: 'POST',
        body: formData,
      });
      if (!res.ok) throw new Error((await res.json()).error || 'Upload failed');
      const data = await res.json();
      setUser((prev: any) => ({ ...prev, avatar: data.avatar, avatarType: 'upload' }));
      setShowAvatarDialog(false);
      setSelectedFile(null);
      setPreviewUrl(null);
      toast({ title: 'Avatar updated!', description: 'Your profile photo has been saved.' });
    } catch (err: any) {
      toast({ title: 'Upload failed', description: err.message, variant: 'destructive' });
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleResetAvatar = async () => {
    setAvatarUploading(true);
    try {
      const res = await apiFetch('/upload/avatar', { method: 'DELETE' });
      if (!res.ok) throw new Error('Reset failed');
      setUser((prev: any) => ({ ...prev, avatar: null, avatarType: 'generated' }));
      setShowAvatarDialog(false);
      toast({ title: 'Avatar reset to default.' });
    } catch (err: any) {
      toast({ title: 'Failed', description: err.message, variant: 'destructive' });
    } finally {
      setAvatarUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">Settings</h1>

      <Card>
        <CardHeader>
          <CardTitle>Exam Configuration</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label htmlFor="examGoal">Exam Goal</Label>
            <Input
              id="examGoal"
              value={examGoal}
              onChange={(e) => setExamGoal(e.target.value)}
              placeholder="e.g., JEE, NEET, UPSC"
            />
          </div>
          <div>
            <Label htmlFor="examDate">Exam Date</Label>
            <Input
              id="examDate"
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="statsResetAt">Stats Reset Date</Label>
            <Input
              id="statsResetAt"
              type="date"
              value={statsResetAt}
              onChange={(e) => setStatsResetAt(e.target.value)}
            />
            <p className="text-xs text-muted-foreground mt-1">
              From this date, your points, study minutes, efficiency tracking, and streak are reset.
            </p>
          </div>
          <Button onClick={saveSettings}>Save Settings</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Experience preferences</CardTitle></CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div><Label htmlFor="timezone">Timezone</Label><Input id="timezone" list="iana-timezones" value={timezone} onChange={(event) => setTimezone(event.target.value)} placeholder="Asia/Kolkata" /><datalist id="iana-timezones">{['Asia/Kolkata', 'UTC', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'Europe/London', 'Europe/Berlin', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney'].map((zone) => <option key={zone} value={zone} />)}</datalist><p className="mt-1 text-xs text-muted-foreground">Use an IANA name. Goal dates and reminders follow this timezone.</p></div>
            <div><Label htmlFor="font">Font</Label><select id="font" value={font} onChange={(event) => setFont(event.target.value as typeof font)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm">{FONT_OPTIONS.map((option) => <option key={option} value={option}>{option[0].toUpperCase() + option.slice(1)}</option>)}</select></div>
          </div>
          <fieldset><legend className="text-sm font-medium">Accent color</legend><div className="mt-2 flex flex-wrap gap-2">{ACCENT_OPTIONS.map((option) => <button key={option.id} type="button" onClick={() => setAccent(option.id)} aria-pressed={accent === option.id} className={`rounded-full border px-3 py-2 text-xs font-medium ${accent === option.id ? 'border-primary bg-primary text-primary-foreground' : 'border-hairline bg-surface'}`}>{option.label}</button>)}</div></fieldset>
          <div className="border-t border-border pt-5"><h3 className="text-sm font-semibold">Dashboard widgets</h3><p className="mb-3 mt-1 text-xs text-muted-foreground">Drag independent sections with a pointer or keyboard to reorder. The floating timer and combined task/activity workspace stay fixed.</p><DashboardWidgetSettings order={dashboardOrder} hidden={dashboardHidden} onChange={(order, hidden) => { setDashboardOrder(order); setDashboardHidden(hidden); }} /></div>
          <div className="space-y-4 border-t border-border pt-5">
            <div className="flex items-center justify-between gap-4"><div><Label htmlFor="showUpReminder">Show-up reminder</Label><p className="text-xs text-muted-foreground">Show an in-app reminder at the selected local time.</p></div><Switch id="showUpReminder" checked={reminderEnabled} onCheckedChange={setReminderEnabled} /></div>
            <div className="grid gap-4 sm:grid-cols-2"><div><Label htmlFor="reminderTime">Reminder time</Label><Input id="reminderTime" type="time" value={reminderTime} onChange={(event) => setReminderTime(event.target.value)} /></div><fieldset><legend className="text-sm font-medium">Days</legend><div className="mt-2 flex flex-wrap gap-1">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label, day) => <button key={label} type="button" onClick={() => setReminderDays(reminderDays.includes(day) ? reminderDays.filter((value) => value !== day) : [...reminderDays, day])} aria-pressed={reminderDays.includes(day)} className={`rounded-lg border px-2 py-1.5 text-xs ${reminderDays.includes(day) ? 'border-primary bg-primary/10 text-primary' : 'border-hairline'}`}>{label}</button>)}</div><p className="mt-1 text-xs text-muted-foreground">No selected days means every day.</p></fieldset></div>
            <div className="rounded-xl border border-hairline bg-muted/30 p-3 text-xs text-muted-foreground"><Info className="mr-2 inline h-4 w-4" />Web reminders need StudyBuddy open in a tab. In the Ubuntu desktop app and the Android APK, schedule reminders arrive as system notifications; on Android, enable notifications and exact alarms for background delivery.</div>
            <NotificationPermissionAction permission={notificationPermission} onPermission={handleNotificationPermission} onUnsupported={handleNotificationsUnsupported} />
            {typeof window !== 'undefined' && isDesktopApp() ? <DesktopSettings /> : null}
            <MobileReminderSettings />
            <MobileFocusEnforcerSettings />
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-3"><p className="text-sm font-medium">Digital Discipline (Android)</p><p className="mt-1 text-xs text-muted-foreground">Configure local usage analytics, transparent anti-doomscroll rules, permissions, diagnostics, privacy controls, and managed-device status.</p><Button asChild type="button" size="sm" variant="outline" className="mt-3"><Link href="/digital-discipline">Open Digital Discipline</Link></Button></div>
            <div className="mt-3 rounded-xl border border-primary/20 bg-primary/5 p-3"><p className="text-sm font-medium">Focus tools (Android)</p><p className="mt-1 text-xs text-muted-foreground">Ambient focus sounds, scheduled quiet hours, leave-focus nudges and study reminders, Shorts and Reels blocking, a distraction-free home screen, guided permission setup, and your invite link.</p><Button asChild type="button" size="sm" variant="outline" className="mt-3"><Link href="/focus-tools">Open Focus tools</Link></Button></div>
            <div className="mt-3 rounded-xl border border-primary/20 bg-primary/5 p-3"><p className="text-sm font-medium">Notification inbox (Android)</p><p className="mt-1 text-xs text-muted-foreground">Hold notifications from distracting apps and read them when you choose. Content stays on this device, expires automatically, and calls, alarms, events and reminders always pass through.</p><Button asChild type="button" size="sm" variant="outline" className="mt-3"><Link href="/notification-inbox">Open notification inbox</Link></Button></div>
          </div>
          <div className="flex items-center justify-between gap-4 border-t border-border pt-5"><div><Label htmlFor="mentorJournalContext">Mentor journal default</Label><p className="text-xs text-muted-foreground">Include journal context by default in Mentor requests.</p></div><Switch id="mentorJournalContext" checked={mentorJournalContext} onCheckedChange={setMentorJournalContext} /></div>
          <Button onClick={saveSettings}>Save experience preferences</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sound Settings</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="allSounds">All Sounds</Label>
              <p className="text-sm text-muted-foreground">
                Master control for all sound effects
              </p>
            </div>
            <Switch
              id="allSounds"
              checked={soundsEnabled}
              onCheckedChange={(checked) => {
                setSoundsEnabled(checked);
                if (checked) soundManager.playClick();
              }}
            />
          </div>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="uiSounds">UI Sounds</Label>
              <p className="text-sm text-muted-foreground">
                Clicks, toggles, and button sounds
              </p>
            </div>
            <Switch
              id="uiSounds"
              checked={uiSounds}
              onCheckedChange={(checked) => {
                setUiSounds(checked);
                if (checked) soundManager.playClick();
              }}
              disabled={!soundsEnabled}
            />
          </div>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="notificationSounds">Notification Sounds</Label>
              <p className="text-sm text-muted-foreground">
                Chat messages and alerts
              </p>
            </div>
            <Switch
              id="notificationSounds"
              checked={notificationSounds}
              onCheckedChange={(checked) => {
                setNotificationSounds(checked);
                if (checked) soundManager.playMessageNotification();
              }}
              disabled={!soundsEnabled}
            />
          </div>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="timerSounds">Timer Sounds</Label>
              <p className="text-sm text-muted-foreground">
                Pomodoro completion alerts
              </p>
            </div>
            <Switch
              id="timerSounds"
              checked={timerSounds}
              onCheckedChange={(checked) => {
                setTimerSounds(checked);
                if (checked) soundManager.playTimerComplete();
              }}
              disabled={!soundsEnabled}
            />
          </div>
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="authSounds">Login Sounds</Label>
              <p className="text-sm text-muted-foreground">
                Sign in and authentication sounds
              </p>
            </div>
            <Switch
              id="authSounds"
              checked={authSounds}
              onCheckedChange={(checked) => {
                setAuthSounds(checked);
                if (checked) soundManager.playLogin();
              }}
              disabled={!soundsEnabled}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Privacy</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="showProfile">Show Profile in Chat</Label>
              <p className="text-sm text-muted-foreground">
                Allow other users to view your profile details when they click your name in chat
              </p>
            </div>
            <Switch
              id="showProfile"
              checked={showProfile}
              onCheckedChange={setShowProfile}
            />
          </div>
          <Button onClick={saveSettings}>Save Settings</Button>
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="h-5 w-5" />
            Danger Zone
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label>Permanently delete account</Label>
              <p className="text-sm text-muted-foreground">
                Removes your profile and every task, goal, journal, note, schedule, message, and
                study record. This cannot be undone — deletion is verified with a code sent to
                your email.
              </p>
            </div>
            <Button variant="destructive" onClick={openDeleteDialog} className="shrink-0 gap-2">
              <Trash2 className="h-4 w-4" />
              Delete account
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-4">
            {/* Clickable avatar with camera overlay */}
            <button
              type="button"
              className="relative group rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              onClick={() => setShowAvatarDialog(true)}
              title="Change profile photo"
            >
              <img
                src={getAvatarUrl(user)}
                alt={user?.name}
                className="h-20 w-20 rounded-full object-cover ring-2 ring-border group-hover:ring-primary transition-all"
              />
              <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
                <Camera className="h-6 w-6 text-white" />
              </span>
            </button>
            <div>
              <p className="font-medium text-lg">{user?.name}</p>
              <p className="text-sm text-muted-foreground">{user?.email}</p>
              {!(user as any)?.emailVerified && (
                <Button
                  variant="link"
                  className="h-auto p-0 text-xs text-primary"
                  onClick={handleStartVerification}
                  disabled={isVerifying}
                >
                  {isVerifying ? 'Sending...' : 'Verify Email'}
                </Button>
              )}
              {(user as any)?.username && (
                <p className="text-sm text-muted-foreground">@{(user as any).username}</p>
              )}
              <button
                type="button"
                onClick={() => setShowAvatarDialog(true)}
                className="text-xs text-primary hover:underline mt-1"
              >
                Change photo
              </button>
            </div>
          </div>
          <div className="grid gap-4 pt-4 border-t sm:grid-cols-2">
            <div>
              <p className="text-sm text-muted-foreground">Total Points</p>
              <p className="text-2xl font-bold">{user?.totalPoints}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Current Streak</p>
              <p className="text-2xl font-bold">{user?.streak} days</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Avatar Upload Dialog — full editing freedom */}
      <Dialog open={showAvatarDialog} onOpenChange={(o) => { setShowAvatarDialog(o); if (!o) { setSelectedFile(null); setPreviewUrl(null); } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Profile Photo</DialogTitle>
            <DialogDescription>You can change your photo anytime.</DialogDescription>
          </DialogHeader>

          {/* Always-visible current → new avatar comparison */}
          <div className="flex items-center justify-center gap-6 py-2">
            {/* Current */}
            <div className="flex flex-col items-center gap-1">
              <img
                src={getAvatarUrl(user)}
                alt="Current"
                className="h-16 w-16 rounded-full object-cover ring-2 ring-border"
              />
              <span className="text-[10px] text-muted-foreground">Current</span>
            </div>

            {previewUrl && (
              <>
                <span className="text-muted-foreground text-lg">→</span>
                {/* New preview */}
                <div className="flex flex-col items-center gap-1 relative">
                  <img
                    src={previewUrl}
                    alt="New"
                    className="h-16 w-16 rounded-full object-cover ring-2 ring-primary"
                  />
                  <span className="text-[10px] text-primary font-medium">New</span>
                  <button
                    type="button"
                    onClick={() => { setPreviewUrl(null); setSelectedFile(null); if (fileInputRef.current) fileInputRef.current.value = ''; }}
                    className="absolute -top-1 -right-1 bg-destructive text-white rounded-full p-0.5 shadow"
                    title="Remove selection"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Upload zone — always visible so they can always pick/change a file */}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault(); setDragOver(false);
              const f = e.dataTransfer.files[0];
              if (f) handleFileSelect(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl py-5 cursor-pointer text-center transition-all ${dragOver ? 'border-primary bg-primary/5 scale-[1.01]' : 'border-border hover:border-primary/60 hover:bg-muted/30'
              }`}
          >
            <Upload className="h-6 w-6 mx-auto text-muted-foreground mb-1.5" />
            <p className="text-sm font-medium">
              {selectedFile ? 'Click to choose a different photo' : 'Click or drag & drop a photo'}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">JPEG, PNG, WebP · Max 5 MB</p>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFileSelect(f); }}
            />
          </div>

          {/* Action buttons — all always shown */}
          <div className="flex flex-col gap-2">
            <Button
              onClick={handleUploadAvatar}
              disabled={!selectedFile || avatarUploading}
              className="w-full"
            >
              {avatarUploading ? 'Uploading…' : selectedFile ? '✓ Save New Photo' : 'Select a photo above to upload'}
            </Button>

            <Button variant="ghost" onClick={handleResetAvatar} disabled={avatarUploading} className="w-full gap-2 text-muted-foreground text-xs">
              <RefreshCw className="h-3.5 w-3.5" />
              Reset to generated avatar
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Verify Email Dialog */}
      <Dialog open={showVerifyDialog} onOpenChange={setShowVerifyDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enter Verification Code</DialogTitle>
            <DialogDescription>
              We sent a 6-digit code to {user?.email}. Please enter it below.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Input
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder="123456"
              maxLength={6}
              className="text-center text-2xl tracking-widest"
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowVerifyDialog(false)}>Cancel</Button>
            <Button onClick={handleVerifyOtp} disabled={isVerifying || otp.length < 6}>
              {isVerifying ? 'Verifying...' : 'Verify'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Permanent Account Deletion Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={(o) => { if (!deleteBusy) setShowDeleteDialog(o); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Delete your account?
            </DialogTitle>
            <DialogDescription>
              This permanently removes your profile and all of your data. There is no recovery.
            </DialogDescription>
          </DialogHeader>
          {deleteStep === 'confirm' ? (
            <div className="space-y-4 py-2">
              <p className="text-sm text-muted-foreground">
                We will email a 6-digit verification code to <span className="font-medium text-foreground">{user?.email}</span>.
                Enter it on the next step to confirm the deletion.
              </p>
              <div className="flex justify-end gap-3">
                <Button variant="outline" onClick={() => setShowDeleteDialog(false)}>Cancel</Button>
                <Button variant="destructive" onClick={handleRequestDeletion} disabled={deleteBusy}>
                  {deleteBusy ? 'Sending...' : 'Send verification code'}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 py-2">
              <p className="text-sm text-muted-foreground">
                Enter the 6-digit code we sent to <span className="font-medium text-foreground">{user?.email}</span>.
                The code expires in 10 minutes.
              </p>
              <Input
                value={deleteOtp}
                onChange={(e) => setDeleteOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                maxLength={6}
                inputMode="numeric"
                className="text-center text-2xl tracking-widest"
              />
              <label className="flex items-start gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={deleteAck}
                  onChange={(e) => setDeleteAck(e.target.checked)}
                  className="mt-1 accent-red-600"
                />
                <span>
                  I understand this permanently deletes my account and all my data, and that this
                  cannot be undone.
                </span>
              </label>
              <div className="flex justify-end gap-3">
                <Button variant="outline" onClick={() => setDeleteStep('confirm')} disabled={deleteBusy}>
                  Back
                </Button>
                <Button
                  variant="destructive"
                  onClick={handleConfirmDeletion}
                  disabled={deleteBusy || deleteOtp.length < 6 || !deleteAck}
                >
                  {deleteBusy ? 'Deleting...' : 'Permanently delete my account'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
