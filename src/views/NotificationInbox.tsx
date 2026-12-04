'use client';

/**
 * Notification inbox — the local-only surface for held notifications.
 *
 * Why this page exists: a notification is often the thing that ends a study block,
 * and a feed app is designed to make opening it feel urgent. Holding those alerts and
 * showing them later turns an interruption into something the user chooses to read.
 *
 * The privacy stance is the design constraint, not a footnote:
 * - only apps the user explicitly selects are held;
 * - calls, alarms, events, reminders and navigation always pass through;
 * - nothing is uploaded, and there is no server-side copy;
 * - the list is capped, expires on a retention window, and can be cleared in one tap.
 *
 * A write applies the config the plugin returns rather than re-reading everything, so
 * one round-trip updates the page. The full read is reserved for first load and for
 * returning from Android's notification-access screen.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Bell,
  Info,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/use-toast';
import { SwitchRow } from '@/components/focus-tools/shared';
import {
  MAX_INBOX_BLOCKED_APPS,
  MAX_INBOX_ITEMS,
  clearNotificationInbox,
  deleteNotificationInboxItem,
  emptyNotificationInboxConfig,
  getNotificationInbox,
  getNotificationInboxItems,
  isStudyToolkitAvailable,
  listLaunchableApps,
  openNotificationAccessSettings,
  setNotificationInboxBlockedApps,
  setNotificationInboxEnabled,
  setNotificationInboxSettings,
  type LaunchableApp,
  type NotificationInboxConfig,
  type NotificationInboxItem,
} from '@/lib/studyToolkit';

/** Labels for the packages the native side suggests, so they read well before the
 * installed-app list arrives. The list itself is still the source of truth. */
const KNOWN_APP_LABELS: Record<string, string> = {
  'com.google.android.youtube': 'YouTube',
  'com.instagram.android': 'Instagram',
  'com.zhiliaoapp.musically': 'TikTok',
  'com.facebook.katana': 'Facebook',
  'com.snapchat.android': 'Snapchat',
  'com.twitter.android': 'X',
  'com.reddit.frontpage': 'Reddit',
  'com.pinterest': 'Pinterest',
};

const RETENTION_OPTIONS = [1, 3, 7, 14, 30];

function formatWhen(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return 'Unknown time';
  const diff = Date.now() - ms;
  if (diff >= 0 && diff < 60_000) return 'Just now';
  if (diff >= 0 && diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff >= 0 && diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return new Date(ms).toLocaleDateString();
}

export default function NotificationInbox() {
  const { toast } = useToast();
  const nativeAvailable = isStudyToolkitAvailable();

  const [config, setConfig] = useState<NotificationInboxConfig>(() =>
    emptyNotificationInboxConfig()
  );
  const [items, setItems] = useState<NotificationInboxItem[]>([]);
  const [apps, setApps] = useState<LaunchableApp[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(nativeAvailable);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const selected = useMemo(() => new Set(config.blockedPackages), [config.blockedPackages]);

  const refresh = useCallback(async () => {
    if (!nativeAvailable) {
      setLoading(false);
      return;
    }
    try {
      const [nextConfig, nextItems, nextApps] = await Promise.all([
        getNotificationInbox(),
        getNotificationInboxItems(MAX_INBOX_ITEMS),
        listLaunchableApps().catch(() => [] as LaunchableApp[]),
      ]);
      setConfig(nextConfig);
      setItems(nextItems);
      setApps(nextApps);
    } catch {
      // Keep the previous snapshot rather than blanking the page.
      toast({
        title: 'Could not read the inbox',
        description: 'Reopen this page to try again.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [nativeAvailable, toast]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Notification access is granted in Android settings, so the only reliable moment to
  // re-check it is when StudyBuddy returns to the foreground.
  useEffect(() => {
    if (!nativeAvailable) return;
    const onResumed = () => void refresh();
    window.addEventListener('studybuddy:app-resumed', onResumed);
    return () => window.removeEventListener('studybuddy:app-resumed', onResumed);
  }, [nativeAvailable, refresh]);

  useEffect(() => {
    if (!confirmClear) return;
    const timer = setTimeout(() => setConfirmClear(false), 4000);
    return () => clearTimeout(timer);
  }, [confirmClear]);

  const run = useCallback(
    (key: string, action: () => Promise<void>, successMessage?: string) => {
      setBusy(key);
      void (async () => {
        try {
          await action();
          if (successMessage) toast({ title: successMessage });
        } catch (error) {
          toast({
            title: 'That change was not applied',
            description:
              error instanceof Error ? error.message : 'The device rejected the request.',
            variant: 'destructive',
          });
        } finally {
          setBusy(null);
        }
      })();
    },
    [toast]
  );

  const applyPackages = useCallback(
    (next: string[], successMessage?: string) => {
      const unique = Array.from(new Set(next)).slice(0, MAX_INBOX_BLOCKED_APPS);
      run('apps', async () => {
        const applied = await setNotificationInboxBlockedApps(unique);
        if (applied) setConfig(applied);
      }, successMessage);
    },
    [run]
  );

  const toggleApp = useCallback(
    (packageName: string) => {
      if (busy !== null) return;
      if (selected.has(packageName)) {
        applyPackages(config.blockedPackages.filter((entry) => entry !== packageName));
        return;
      }
      const limit = config.maxBlockedPackages || MAX_INBOX_BLOCKED_APPS;
      if (config.blockedPackages.length >= limit) {
        toast({
          title: 'That is the limit',
          description: `You can hold notifications from up to ${limit} apps.`,
          variant: 'destructive',
        });
        return;
      }
      applyPackages([...config.blockedPackages, packageName]);
    },
    [applyPackages, busy, config.blockedPackages, config.maxBlockedPackages, selected, toast]
  );

  const appOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const pkg of config.suggestedPackages) {
      map.set(pkg, KNOWN_APP_LABELS[pkg] ?? pkg);
    }
    for (const app of apps) {
      map.set(app.packageName, app.label);
    }
    for (const pkg of config.blockedPackages) {
      if (!map.has(pkg)) map.set(pkg, KNOWN_APP_LABELS[pkg] ?? pkg);
    }
    return [...map.entries()]
      .map(([packageName, label]) => ({ packageName, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [apps, config.blockedPackages, config.suggestedPackages]);

  const suggested = useMemo(
    () =>
      config.suggestedPackages.map((packageName) => ({
        packageName,
        label:
          appOptions.find((entry) => entry.packageName === packageName)?.label ??
          KNOWN_APP_LABELS[packageName] ??
          packageName,
      })),
    [appOptions, config.suggestedPackages]
  );

  const filteredApps = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const source = needle
      ? appOptions.filter(
          (app) =>
            app.label.toLowerCase().includes(needle) ||
            app.packageName.toLowerCase().includes(needle)
        )
      : appOptions;
    return [...source]
      .sort((a, b) => {
        const selectedDelta =
          Number(selected.has(b.packageName)) - Number(selected.has(a.packageName));
        return selectedDelta !== 0 ? selectedDelta : a.label.localeCompare(b.label);
      })
      .slice(0, 120);
  }, [appOptions, query, selected]);

  const retentionOptions = useMemo(() => {
    const values = new Set(
      RETENTION_OPTIONS.filter(
        (days) => days >= config.minRetentionDays && days <= config.maxRetentionDays
      )
    );
    values.add(config.retentionDays);
    return [...values].sort((a, b) => a - b);
  }, [config.maxRetentionDays, config.minRetentionDays, config.retentionDays]);

  const disabled = !nativeAvailable || busy !== null;

  const toggleEnabled = (enabled: boolean) => {
    run(
      'enabled',
      async () => {
        const applied = await setNotificationInboxEnabled(enabled);
        if (applied) setConfig(applied);
      },
      enabled ? 'Notification inbox on' : 'Notification inbox off'
    );
  };

  const grantAccess = () => {
    run(
      'permission',
      async () => {
        const opened = await openNotificationAccessSettings();
        if (!opened) throw new Error('Android did not open the notification access screen.');
      },
      'Turn on access for StudyBuddy, then come back.'
    );
  };

  const setOnlyDuringFocus = (onlyDuringFocus: boolean) => {
    run('focus-only', async () => {
      const applied = await setNotificationInboxSettings({ onlyDuringFocus });
      if (applied) setConfig(applied);
    });
  };

  const setRetention = (retentionDays: number) => {
    if (!Number.isFinite(retentionDays)) return;
    run('retention', async () => {
      const applied = await setNotificationInboxSettings({ retentionDays });
      if (applied) {
        setConfig(applied);
        // The native side prunes on the write; mirror that immediately so an expired
        // row does not sit on screen until the next refresh.
        const cutoff = Date.now() - applied.retentionDays * 86_400_000;
        setItems((current) => current.filter((item) => item.postedAt >= cutoff));
      }
    });
  };

  const removeItem = (item: NotificationInboxItem) => {
    run(
      `delete-${item.id}`,
      async () => {
        const applied = await deleteNotificationInboxItem(item.id);
        if (applied) setConfig(applied);
        setItems((current) => current.filter((entry) => entry.id !== item.id));
      },
      'Notification removed'
    );
  };

  const clearAll = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    run(
      'clear',
      async () => {
        const applied = await clearNotificationInbox();
        if (applied) setConfig(applied);
        setItems([]);
      },
      'Inbox cleared'
    );
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-3 py-6 sm:px-6">
      <header className="space-y-2">
        <div className="flex items-center gap-2">
          <Bell aria-hidden="true" className="h-6 w-6 shrink-0 text-primary" />
          <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight sm:text-3xl">
            Notification inbox
          </h1>
        </div>
        <p className="text-sm text-muted-foreground">
          Hold alerts from the apps that pull you out of study, then read them when you choose. The
          original notification is dismissed and a copy stays here. Titles and text never leave this
          device.
        </p>
        <p className="text-xs text-muted-foreground">
          <Link href="/focus-tools" className="underline underline-offset-2">
            Back to Focus tools
          </Link>
        </p>
      </header>

      {!nativeAvailable && (
        <div className="flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4">
          <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <p className="text-sm text-muted-foreground">
            The inbox runs on the device, so it needs the StudyBuddy Android app. A browser cannot
            read another app&apos;s notifications. Nothing on this page uploads anything; the
            Android build keeps held notifications in local storage only.
          </p>
        </div>
      )}

      {loading ? (
        <div className="flex min-h-[240px] items-center justify-center rounded-xl border border-border/60">
          <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-muted-foreground" />
          <span className="sr-only">Loading the inbox</span>
        </div>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="break-words">Holding</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <SwitchRow
                id="inbox-enabled"
                label="Hold notifications"
                hint={
                  <p className="break-words text-xs text-muted-foreground">
                    Selected apps&apos; alerts are removed from the shade and kept here.
                  </p>
                }
              >
                <Switch
                  checked={config.enabled}
                  onCheckedChange={toggleEnabled}
                  disabled={disabled}
                />
              </SwitchRow>

              <div className="flex flex-col gap-3 rounded-lg border border-border/60 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-2">
                  {config.permissionGranted ? (
                    <ShieldCheck
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                    />
                  ) : (
                    <ShieldAlert
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                    />
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <p className="break-words text-sm font-medium">
                      {config.permissionGranted
                        ? 'Notification access granted'
                        : 'Notification access is off'}
                    </p>
                    <p className="break-words text-xs text-muted-foreground">
                      {config.permissionGranted
                        ? 'Android lets StudyBuddy see new notifications. You can revoke this at any time in system settings.'
                        : 'Android must allow StudyBuddy to see notifications before any can be held.'}
                    </p>
                  </div>
                </div>
                {!config.permissionGranted && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={grantAccess}
                    disabled={disabled}
                    className="shrink-0"
                  >
                    Grant access
                  </Button>
                )}
              </div>

              <SwitchRow
                id="inbox-focus-only"
                label="Only during focus"
                hint={
                  <p className="break-words text-xs text-muted-foreground">
                    Outside a focus session, notifications arrive normally.
                  </p>
                }
              >
                <Switch
                  checked={config.onlyDuringFocus}
                  onCheckedChange={setOnlyDuringFocus}
                  disabled={disabled}
                />
              </SwitchRow>

              <div className="flex flex-col gap-2 rounded-lg border border-border/60 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-0.5">
                  <label htmlFor="inbox-retention" className="block break-words text-sm font-medium">
                    Keep held notifications for
                  </label>
                  <p className="break-words text-xs text-muted-foreground">
                    Older items are deleted automatically. This does not affect the app&apos;s other
                    data.
                  </p>
                </div>
                <select
                  id="inbox-retention"
                  value={config.retentionDays}
                  onChange={(event) => setRetention(Number(event.target.value))}
                  disabled={disabled}
                  className="h-10 min-w-[7rem] shrink-0 rounded-md border border-input bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {retentionOptions.map((days) => (
                    <option key={days} value={days}>
                      {days} {days === 1 ? 'day' : 'days'}
                    </option>
                  ))}
                </select>
              </div>

              <p className="break-words text-xs text-muted-foreground">
                Held notifications are stored on this phone only. They are never uploaded, and
                clearing them removes them permanently.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="break-words">Apps to hold</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="break-words text-sm text-muted-foreground">
                Only notifications from these apps are held. Calls, alarms, calendar events,
                reminders and navigation always pass through.
              </p>

              {config.enabled && config.blockedPackages.length === 0 && (
                <p className="break-words rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                  Holding is on, but no app is selected yet. Choose at least one below or use the
                  suggested apps; until then, nothing is held.
                </p>
              )}

              {suggested.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {suggested.map((app) => {
                    const active = selected.has(app.packageName);
                    return (
                      <button
                        key={app.packageName}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleApp(app.packageName)}
                        disabled={disabled}
                        className={`min-h-10 rounded-full border px-3 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                          active
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-background text-foreground hover:bg-muted'
                        }`}
                      >
                        {app.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search installed apps"
                  aria-label="Search installed apps"
                  disabled={disabled}
                  className="min-w-0 flex-1"
                />
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const next = Array.from(
                        new Set([...config.blockedPackages, ...config.suggestedPackages])
                      ).slice(0, config.maxBlockedPackages || MAX_INBOX_BLOCKED_APPS);
                      applyPackages(next, 'Suggested apps selected');
                    }}
                    disabled={disabled || config.suggestedPackages.length === 0}
                  >
                    Use suggested
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => applyPackages([], 'Selected apps cleared')}
                    disabled={disabled || config.blockedPackages.length === 0}
                  >
                    Clear
                  </Button>
                </div>
              </div>

              <p className="text-xs text-muted-foreground">
                {config.blockedPackages.length} of {config.maxBlockedPackages} apps selected
              </p>

              <div className="max-h-72 space-y-1 overflow-y-auto rounded-xl border border-border/60 p-2">
                {filteredApps.length === 0 ? (
                  <p className="px-2 py-6 text-center text-sm text-muted-foreground">
                    {query.trim()
                      ? 'No installed app matches that search.'
                      : 'No installed apps to list yet.'}
                  </p>
                ) : (
                  filteredApps.map((app) => (
                    <label
                      key={app.packageName}
                      className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm hover:bg-muted"
                    >
                      <input
                        type="checkbox"
                        className="h-5 w-5 shrink-0 rounded border-border"
                        checked={selected.has(app.packageName)}
                        disabled={disabled}
                        onChange={() => toggleApp(app.packageName)}
                      />
                      <span className="min-w-0 flex-1 break-words">{app.label}</span>
                      <span className="hidden shrink-0 font-mono text-[10px] text-muted-foreground sm:inline">
                        {app.packageName}
                      </span>
                    </label>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="break-words">Held notifications</CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{items.length}</Badge>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void refresh()}
                    disabled={disabled}
                  >
                    <RefreshCw aria-hidden="true" className="h-4 w-4" />
                    Refresh
                  </Button>
                  <Button
                    type="button"
                    variant={confirmClear ? 'destructive' : 'outline'}
                    size="sm"
                    onClick={clearAll}
                    disabled={disabled || items.length === 0}
                  >
                    {confirmClear ? 'Tap again to clear all' : 'Clear all'}
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {items.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border/60 px-4 py-10 text-center">
                  <Bell aria-hidden="true" className="h-6 w-6 text-muted-foreground" />
                  <p className="text-sm font-medium">Nothing held yet</p>
                  <p className="max-w-sm text-xs text-muted-foreground">
                    When a selected app posts an alert during a held window, the alert leaves the
                    shade and appears here.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="flex min-w-0 items-start gap-3 rounded-xl border border-border/60 p-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">{item.appLabel}</span>
                          {item.channelName && <span className="break-words">{item.channelName}</span>}
                          <time
                            dateTime={
                              item.postedAt > 0 ? new Date(item.postedAt).toISOString() : undefined
                            }
                            suppressHydrationWarning
                          >
                            {formatWhen(item.postedAt)}
                          </time>
                        </div>
                        <p className="break-words text-sm font-medium">
                          {item.title || 'Notification'}
                        </p>
                        {item.text && (
                          <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
                            {item.text}
                          </p>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeItem(item)}
                        disabled={disabled}
                        aria-label={`Remove held notification from ${item.appLabel}`}
                        className="shrink-0"
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
