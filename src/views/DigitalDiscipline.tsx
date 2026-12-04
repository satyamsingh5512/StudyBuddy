'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAtomValue } from 'jotai';
import { AlertTriangle, CheckCircle2, ExternalLink, LockKeyhole, ShieldAlert, Smartphone, Trash2, XCircle } from 'lucide-react';
import { userAtom } from '@/store/atoms';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import {
  clearNativeFocusHistory,
  clearNativeUsageData,
  disableNativeDigitalDisciplineMonitoring,
  getDigitalDisciplineDiagnostics,
  getNativeDigitalUsageSummary,
  getProgressState,
  getProtectedApplications,
  isDigitalDisciplineNativeAvailable,
  openDigitalDisciplinePermission,
  saveProtectedApplications,
  setConsumerDigitalDisciplineMonitoring,
  setDailyFocusGoalMinutes,
  setDigitalDisciplineFeatureFlags,
  setFocusBubbleEnabled,
  setProgressNotificationsEnabled,
  type DigitalDisciplineDiagnostics,
  type DigitalUsageSummary,
  type ProgressState,
  type ProtectedApplication,
  type ProtectedAppPolicy,
} from '@/lib/digitalDiscipline';

const formatDuration = (milliseconds?: number) => {
  const seconds = Math.max(0, Math.floor((milliseconds ?? 0) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
};

/**
 * Common feed apps, so nobody has to know a package name to use anti-doomscroll.
 * Adding one that is not installed is harmless: it simply never comes to the front.
 */
const QUICK_ADD_APPS = [
  { label: 'Instagram', packageName: 'com.instagram.android' },
  { label: 'YouTube', packageName: 'com.google.android.youtube' },
  { label: 'TikTok', packageName: 'com.zhiliaoapp.musically' },
  { label: 'Facebook', packageName: 'com.facebook.katana' },
  { label: 'Snapchat', packageName: 'com.snapchat.android' },
  { label: 'X', packageName: 'com.twitter.android' },
  { label: 'Reddit', packageName: 'com.reddit.frontpage' },
] as const;

type PermissionKey = 'usage' | 'overlay' | 'notifications' | 'battery';

export default function DigitalDiscipline() {
  const user = useAtomValue(userAtom);
  const { toast } = useToast();
  const [diagnostics, setDiagnostics] = useState<DigitalDisciplineDiagnostics | null>(null);
  const [usage, setUsage] = useState<DigitalUsageSummary | null>(null);
  const [apps, setApps] = useState<ProtectedApplication[]>([]);
  const [packageName, setPackageName] = useState('');
  const [policy, setPolicy] = useState<ProtectedAppPolicy>('INTERVENE');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ProgressState | null>(null);
  const [goalInput, setGoalInput] = useState('');

  const nativeAvailable = isDigitalDisciplineNativeAvailable();
  const userId = user?.id ?? '';

  const refresh = useCallback(async () => {
    if (!nativeAvailable || !userId) return;
    try {
      const [nextDiagnostics, nextUsage, nextApps, nextProgress] = await Promise.all([
        getDigitalDisciplineDiagnostics(),
        getNativeDigitalUsageSummary(userId),
        getProtectedApplications(userId),
        getProgressState(userId),
      ]);
      setDiagnostics(nextDiagnostics);
      setUsage(nextUsage);
      setApps(nextApps);
      setProgress(nextProgress);
      // Seeded from the device so the field never contradicts the stored goal.
      setGoalInput((current) => current || String(nextProgress?.dailyGoalMinutes ?? 120));
    } catch (error) {
      toast({
        title: 'Digital Discipline needs attention',
        description: error instanceof Error ? error.message : 'Could not read local Android status.',
        variant: 'destructive',
      });
    }
  }, [nativeAvailable, toast, userId]);

  useEffect(() => {
    void refresh();
    window.addEventListener('studybuddy:app-resumed', refresh);
    return () => window.removeEventListener('studybuddy:app-resumed', refresh);
  }, [refresh]);

  const permissions = useMemo(() => [
    {
      key: 'usage' as PermissionKey,
      name: 'Usage Access',
      granted: diagnostics?.usageAccess ?? false,
      why: 'Reads aggregate app foreground time locally for your device analytics and configured rules. It does not read app content.',
    },
    {
      key: 'overlay' as PermissionKey,
      name: 'Intervention overlay',
      granted: diagnostics?.overlay ?? false,
      why: 'Shows the visible 10-second consumer intervention over a configured distracting app. Without it, no consumer intervention is started.',
    },
    {
      key: 'notifications' as PermissionKey,
      name: 'Notifications',
      granted: diagnostics?.notifications ?? false,
      why: 'Keeps the user-enabled foreground service visible and lets Android show delivery status. Monitoring still has a clear fallback if denied.',
    },
    {
      key: 'battery' as PermissionKey,
      name: 'Battery optimization',
      granted: diagnostics?.batteryOptimizationsIgnored ?? false,
      why: 'Optional OEM reliability setting. StudyBuddy never changes this automatically; background service reliability may be lower when it remains optimized.',
    },
  ], [diagnostics]);

  if (!nativeAvailable) {
    return (
      <div className="mx-auto max-w-4xl space-y-5 pb-12">
        <div className="pt-4"><h1 className="text-3xl font-bold">Digital Discipline</h1><p className="mt-1 text-sm text-muted-foreground">Local device analytics and enforcement are available only in the StudyBuddy Android app.</p></div>
        <Card className="p-6"><div className="flex gap-3"><Smartphone className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" /><div><p className="font-semibold">Android capability required</p><p className="mt-1 text-sm text-muted-foreground">The web version remains a normal StudyBuddy experience. It does not claim to monitor or control other apps.</p></div></div></Card>
      </div>
    );
  }

  /**
   * Reports a failed native call.
   *
   * These handlers previously used try/finally with no catch, so a plugin
   * rejection (for example "Unable to open Usage Access settings" on a device
   * without that screen) became an unhandled promise rejection and the UI
   * silently did nothing.
   */
  const reportFailure = (fallback: string) => (error: unknown) => {
    toast({
      title: 'Action failed',
      description: error instanceof Error && error.message ? error.message : fallback,
      variant: 'destructive',
    });
  };

  const openPermission = async (key: PermissionKey) => {
    setBusy(true);
    try {
      await openDigitalDisciplinePermission(key);
      toast({
        title: 'Android Settings opened',
        description: 'Grant the permission if it matches what you want. Return to this page to verify.',
      });
    } catch (error) {
      reportFailure('Android could not open that settings screen on this device.')(error);
    } finally {
      // Keep busy true until user returns and refreshes
      setTimeout(() => setBusy(false), 500);
    }
  };

  const updateConsumerMonitoring = async (enabled: boolean) => {
    setBusy(true);
    try {
      const next = await setConsumerDigitalDisciplineMonitoring(userId, enabled);
      setDiagnostics(next);
      const missing = [
        !next?.usageAccess && 'Usage Access',
        !next?.overlay && 'Display over other apps',
      ].filter(Boolean).join(' and ');
      toast({
        title: enabled && next?.consumerMonitoringEnabled ? 'Anti-doomscroll is on' : enabled ? 'Anti-doomscroll is still off' : 'Anti-doomscroll is off',
        description: enabled && !next?.consumerMonitoringEnabled
          ? `It needs ${missing || 'Usage Access and Display over other apps'}. Grant it in the Permission Center above, then try again.`
          : enabled ? 'Start a focus timer, then open one of the apps below to see it work.' : 'No app will be interrupted.',
        variant: enabled && !next?.consumerMonitoringEnabled ? 'destructive' : undefined,
      });
    } catch (error) {
      reportFailure('Consumer monitoring could not be updated.')(error);
    } finally {
      setBusy(false);
    }
  };

  /**
   * Saves the rule list on every change. Adding an app used to change page state
   * only, and nothing reached the device until a separate "Save" button was
   * pressed — so an app that looked configured was never actually intervened on.
   */
  const commitApps = async (next: ProtectedApplication[], message: string) => {
    const previous = apps;
    setApps(next);
    setBusy(true);
    try {
      await saveProtectedApplications(userId, next);
      toast({ title: 'Saved on this device', description: message });
    } catch (error) {
      setApps(previous);
      reportFailure('The protected-app rules could not be saved on this device.')(error);
    } finally {
      setBusy(false);
    }
  };

  const addProtectedApp = (candidate = packageName, label?: string) => {
    const normalized = candidate.trim();
    if (!/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/.test(normalized)) {
      toast({ title: 'Enter a package name', description: 'Example: com.instagram.android. StudyBuddy does not request a broad installed-app inventory.', variant: 'destructive' });
      return;
    }
    const next = [
      ...apps.filter((app) => app.packageName !== normalized),
      { packageName: normalized, displayName: label || normalized, category: 'SOCIAL', policy, scheduleType: 'FOCUS_SESSIONS' } as ProtectedApplication,
    ];
    setPackageName('');
    void commitApps(next, `${label || normalized} will be interrupted while a focus timer runs.`);
  };

  const removeProtectedApp = (target: string) => {
    void commitApps(apps.filter((app) => app.packageName !== target), `${target} is no longer interrupted.`);
  };

  const setFlag = async (name: 'usageAnalytics' | 'antiDoomscroll', enabled: boolean) => {
    setBusy(true);
    try {
      const next = await setDigitalDisciplineFeatureFlags(userId, { [name]: enabled });
      setDiagnostics(next);
      if (name === 'antiDoomscroll' && enabled && !next?.featureFlags?.antiDoomscroll) {
        const missing = [
          !next?.usageAccess && 'Usage Access',
          !next?.overlay && 'Display over other apps',
        ].filter(Boolean).join(' and ');
        toast({
          title: 'Anti-doomscroll is still off',
          description: `It needs ${missing || 'Usage Access and Display over other apps'}. Grant it in the Permission Center above, then switch it on again.`,
          variant: 'destructive',
        });
      }
    } catch (error) {
      reportFailure('That setting could not be changed.')(error);
    } finally {
      setBusy(false);
    }
  };

  const deleteLocal = async (action: 'usage' | 'focus' | 'disable') => {
    setBusy(true);
    try {
      if (action === 'usage') await clearNativeUsageData(userId);
      if (action === 'focus') await clearNativeFocusHistory(userId);
      if (action === 'disable') await disableNativeDigitalDisciplineMonitoring();
      await refresh();
      toast({ title: action === 'disable' ? 'Monitoring disabled' : 'Local data cleared', description: 'The operation affects this device only. Existing StudyBuddy account data is unchanged.' });
    } catch (error) {
      reportFailure('The local data operation did not complete.')(error);
    } finally {
      setBusy(false);
    }
  };

  const toggleFocusBubble = async (enabled: boolean) => {
    setBusy(true);
    try {
      const next = await setFocusBubbleEnabled(enabled);
      if (enabled && !next.enabled) {
        // The native layer refuses without the overlay permission, and explains
        // why. Surface that instead of appearing to have saved a setting.
        setDiagnostics(await getDigitalDisciplineDiagnostics());
        toast({
          title: 'Focus bubble not enabled',
          description: next.explanation ?? 'The focus bubble needs the overlay permission before it can appear over other apps.',
          variant: 'destructive',
        });
        return;
      }
      setDiagnostics(await getDigitalDisciplineDiagnostics());
      toast({
        title: enabled ? 'Focus bubble enabled' : 'Focus bubble disabled',
        description: enabled
          ? 'A draggable bubble now sits over other apps so you can start or stop a quick focus session without leaving your app.'
          : 'The bubble has been removed.',
      });
    } catch (error) {
      reportFailure('The focus bubble could not be updated.')(error);
    } finally {
      setBusy(false);
    }
  };

  const toggleProgressNotifications = async (enabled: boolean) => {
    setBusy(true);
    try {
      const applied = await setProgressNotificationsEnabled(userId, enabled);
      setProgress(await getProgressState(userId));
      toast({
        title: applied === enabled ? 'Progress notifications updated' : 'Progress notifications unchanged',
        description: enabled
          ? 'At most one notification a day, and only when you actually hit your goal or a milestone.'
          : 'StudyBuddy will no longer send encouragement notifications.',
      });
    } catch (error) {
      reportFailure('That setting could not be changed.')(error);
    } finally {
      setBusy(false);
    }
  };

  const saveFocusGoal = async () => {
    const parsed = Number.parseInt(goalInput, 10);
    if (!Number.isFinite(parsed) || parsed < 5 || parsed > 1440) {
      toast({
        title: 'Enter a goal between 5 and 1440 minutes',
        description: 'This is your own target, used by the weekly goal widget and progress notifications.',
        variant: 'destructive',
      });
      return;
    }
    setBusy(true);
    try {
      const stored = await setDailyFocusGoalMinutes(userId, parsed);
      setProgress(await getProgressState(userId));
      if (stored !== null) setGoalInput(String(stored));
      toast({ title: 'Daily focus goal saved', description: `${stored ?? parsed} minutes a day.` });
    } catch (error) {
      reportFailure('The focus goal could not be saved on this device.')(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 pb-12">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3 pt-4">
        <div className="min-w-0"><h1 className="text-3xl font-bold">Digital Discipline</h1><p className="mt-1 text-sm text-muted-foreground">Local-first Android measurement and user-configured, explainable interventions.</p></div>
        <span className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold ${diagnostics?.controlLevel === 'MANAGED' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'}`}>Device Control Level: {diagnostics?.controlLevel === 'MANAGED' ? 'Managed' : 'Standard'}</span>
      </div>

      <Card><CardHeader><CardTitle>Today — local estimates</CardTitle></CardHeader><CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          ['Screen Time', formatDuration(usage?.screenTimeMs)], ['Study Time', formatDuration(usage?.studyTimeMs)], ['Focus Time', formatDuration(usage?.focusTimeMs)],
          ['Doomscroll Time', formatDuration(usage?.doomscrollTimeMs)], ['Blocked Attempts', String(usage?.blockedAttempts ?? 0)], ['Time Recovered', `~${formatDuration(usage?.estimatedRecoveredMs)}`],
        ].map(([label, value]) => <div key={label} className="min-w-0 rounded-xl border border-hairline bg-surface-muted/40 p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 truncate text-lg font-semibold tabular-nums">{value}</p></div>)}
      </CardContent></Card>

      <Card><CardHeader><CardTitle className="flex items-center justify-between gap-3">Permission Center <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void refresh()}>Refresh</Button></CardTitle></CardHeader><CardContent className="space-y-3">
        {permissions.map((permission) => <div key={permission.key} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline p-3"><div className="min-w-0 flex-1"><p className="flex items-center gap-2 text-sm font-semibold">{permission.granted ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" /> : <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />}{permission.name}: {permission.granted ? 'Granted' : 'Not Granted'}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{permission.why}</p></div><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void openPermission(permission.key)}>{permission.granted ? 'Verify' : 'Open Settings'} <ExternalLink className="ml-1 h-3.5 w-3.5" aria-hidden="true" /></Button></div>)}
        <p className="text-xs text-muted-foreground">Shorts/Reels blocking inside YouTube and Instagram uses Android Accessibility and is set up separately in <Link href="/focus-tools" className="underline">Focus tools</Link>. The anti-doomscroll below only needs Usage Access and the overlay.</p>
      </CardContent></Card>

      <Card><CardHeader><CardTitle>Anti-doomscroll</CardTitle></CardHeader><CardContent className="space-y-4"><div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 text-sm"><p className="font-medium">While a focus timer is running, opening an app below shows a 10-second pause and then returns you to StudyBuddy.</p><p className="mt-1 text-xs leading-5 text-muted-foreground">It does nothing outside a focus session. For Shorts/Reels blocking at any time, use <Link href="/focus-tools" className="underline">Focus tools</Link>. “Block” behaves like Intervene unless this device is provisioned as a managed device; it does not force-stop the app.</p></div>
        <ul className="space-y-1 text-sm" aria-label="Anti-doomscroll readiness">{([
          [diagnostics?.usageAccess ?? false, 'Usage Access granted'],
          [diagnostics?.overlay ?? false, 'Display over other apps granted'],
          [diagnostics?.consumerMonitoringEnabled ?? false, 'Anti-doomscroll switched on'],
          [apps.some((app) => app.policy === 'INTERVENE' || app.policy === 'BLOCK'), 'At least one app set to Intervene or Block'],
        ] as const).map(([ok, label]) => <li key={label} className="flex items-center gap-2">{ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" /> : <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />}<span className={ok ? '' : 'font-medium'}>{label}{ok ? '' : ' — needed'}</span></li>)}</ul>
        <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy || diagnostics?.consumerMonitoringEnabled} onClick={() => void updateConsumerMonitoring(true)}>Turn on anti-doomscroll</Button><Button type="button" variant="outline" disabled={busy || !diagnostics?.consumerMonitoringEnabled} onClick={() => void updateConsumerMonitoring(false)}>Turn off</Button></div>
        <div><p className="mb-2 text-xs text-muted-foreground">Quick add</p><div className="flex flex-wrap gap-2">{QUICK_ADD_APPS.filter((preset) => !apps.some((app) => app.packageName === preset.packageName)).map((preset) => <Button key={preset.packageName} type="button" size="sm" variant="outline" className="min-h-10" disabled={busy} onClick={() => addProtectedApp(preset.packageName, preset.label)}>+ {preset.label}</Button>)}</div></div>
        <div className="grid gap-3 rounded-xl border border-hairline p-3 sm:grid-cols-[1fr_auto_auto]"><div><Label htmlFor="protected-package">Other app (package name)</Label><Input id="protected-package" value={packageName} onChange={(event) => setPackageName(event.target.value)} placeholder="com.example.app" autoCapitalize="none" autoCorrect="off" /></div><div><Label htmlFor="protected-policy">Policy</Label><select id="protected-policy" value={policy} onChange={(event) => setPolicy(event.target.value as ProtectedAppPolicy)} className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="INTERVENE">Intervene</option><option value="BLOCK">Block (managed only when available)</option><option value="WARN">Warn (log only, no pause)</option><option value="ALLOW">Allow</option></select></div><Button type="button" className="self-end" variant="outline" disabled={busy} onClick={() => addProtectedApp()}>Add</Button></div>
        <ul className="space-y-2">{apps.map((app) => <li key={app.packageName} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-hairline p-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{app.displayName || app.packageName}</p><p className="truncate font-mono text-xs text-muted-foreground">{app.packageName} · {app.policy.toLowerCase()} during focus</p></div><Button type="button" size="icon" variant="ghost" disabled={busy} aria-label={`Remove ${app.packageName}`} onClick={() => removeProtectedApp(app.packageName)}><XCircle className="h-4 w-4" aria-hidden="true" /></Button></li>)}</ul>
      </CardContent></Card>

      <Card><CardHeader><CardTitle>Usage analytics</CardTitle></CardHeader><CardContent className="grid gap-3">{([
        ['usageAnalytics', 'Usage analytics', 'Aggregate UsageStats locally every six hours when Usage Access is granted.'],
      ] as const).map(([key, title, detail]) => <div key={key} className="flex items-start justify-between gap-3 rounded-xl border border-hairline p-3"><div><p className="text-sm font-semibold">{title}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p></div><Button type="button" size="sm" variant={diagnostics?.featureFlags?.[key] ? 'default' : 'outline'} disabled={busy} onClick={() => void setFlag(key, !diagnostics?.featureFlags?.[key])}>{diagnostics?.featureFlags?.[key] ? 'On' : 'Off'}</Button></div>)}</CardContent></Card>

      <Card><CardHeader><CardTitle>Home screen and reminders</CardTitle></CardHeader><CardContent className="space-y-4">
        <p className="text-xs leading-5 text-muted-foreground">The home-screen widgets, focus bubble, and progress notifications all read data already stored on this device. Nothing here is compared against other users or uploaded anywhere.</p>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex items-start justify-between gap-3 rounded-xl border border-hairline p-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">Focus bubble</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">A draggable bubble over other apps for starting and stopping a 5 or 25 minute session. It only starts and stops focus; it never blocks or force-stops an app.</p>
              {!diagnostics?.overlay && <p className="mt-1 text-xs leading-5 text-amber-700 dark:text-amber-300">Needs the overlay permission. Grant it in Permission Center first.</p>}
            </div>
            <Button type="button" size="sm" variant={diagnostics?.focusBubbleEnabled ? 'default' : 'outline'} disabled={busy} onClick={() => void toggleFocusBubble(!diagnostics?.focusBubbleEnabled)}>{diagnostics?.focusBubbleEnabled ? 'On' : 'Off'}</Button>
          </div>

          <div className="flex items-start justify-between gap-3 rounded-xl border border-hairline p-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">Progress notifications</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">At most one a day, and only when you actually reached your goal or a milestone. An unmet goal is never reported as a success.</p>
            </div>
            <Button type="button" size="sm" variant={progress?.enabled ? 'default' : 'outline'} disabled={busy} onClick={() => void toggleProgressNotifications(!progress?.enabled)}>{progress?.enabled ? 'On' : 'Off'}</Button>
          </div>
        </div>

        <div className="grid gap-3 rounded-xl border border-hairline p-3 sm:grid-cols-[1fr_auto]">
          <div>
            <Label htmlFor="daily-focus-goal">Daily focus goal (minutes)</Label>
            <Input id="daily-focus-goal" inputMode="numeric" value={goalInput} onChange={(event) => setGoalInput(event.target.value)} className="mt-1" />
            <p className="mt-1 text-xs leading-5 text-muted-foreground">Used by the weekly goal widget and the progress notifications. 5 to 1440.</p>
          </div>
          <Button type="button" className="self-end" variant="outline" disabled={busy} onClick={() => void saveFocusGoal()}>Save goal</Button>
        </div>

        {progress && <div className="rounded-xl border border-hairline p-3">
          <p className="text-sm font-semibold">Where you actually are</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {formatDuration(progress.todayFocusMinutes * 60_000)} focused today against a {progress.dailyGoalMinutes}-minute goal{progress.goalMet ? ' — goal met' : ''}. {progress.streakDays > 0 ? `${progress.streakDays}-day streak.` : 'No active streak.'}
          </p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">A streak continues while you focus at least once a day; it is not extended by opening the app, and it ends if a full day is missed.</p>
        </div>}
      </CardContent></Card>

      <Card><CardHeader><CardTitle>Managed Device / Hardcore Enforcement</CardTitle></CardHeader><CardContent className="space-y-3"><div className="flex gap-3"><LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" /><p className="text-sm text-muted-foreground">{diagnostics?.deviceOwner ? 'This device reports Device Owner status. Managed lock-task and package-suspension calls remain explicit and require verified provisioning.' : 'This is not a managed device. Consumer mode cannot lock the phone, force-stop apps, or suspend packages. Device Owner provisioning is a separate administrative process and is never enabled from this screen.'}</p></div><p className="text-xs text-muted-foreground">Use the repository’s MANAGED_DEVICE_SETUP.md before testing Device Owner mode. Preserve emergency access and a documented recovery path.</p></CardContent></Card>

      <Card><CardHeader><CardTitle>Local privacy controls</CardTitle></CardHeader><CardContent className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={busy} onClick={() => void deleteLocal('usage')}><Trash2 className="mr-1.5 h-4 w-4" aria-hidden="true" />Delete usage data</Button><Button type="button" variant="outline" disabled={busy} onClick={() => void deleteLocal('focus')}>Clear focus history</Button><Button type="button" variant="destructive" disabled={busy} onClick={() => void deleteLocal('disable')}><ShieldAlert className="mr-1.5 h-4 w-4" aria-hidden="true" />Disable monitoring</Button></CardContent></Card>
    </div>
  );
}
