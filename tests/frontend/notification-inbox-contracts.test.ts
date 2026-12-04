import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const read = (file: string) => readFile(path.join(process.cwd(), file), 'utf8');

const exists = async (relative: string): Promise<boolean> => {
  try {
    await stat(path.join(process.cwd(), relative));
    return true;
  } catch {
    return false;
  }
};

/**
 * Source-level contracts for the local notification inbox.
 *
 * The feature reads the most sensitive data this app touches, so several guarantees
 * are enforced structurally: no network path, safety categories always pass through,
 * the stored list is bounded, and the web UI cannot widen what the listener holds.
 */

const INBOX_SOURCES = [
  'resources/android/guard/NotificationInboxPolicy.kt',
  'resources/android/guard/NotificationInboxStore.kt',
  'resources/android/guard/NotificationInbox.kt',
  'resources/android/guard/NotificationInboxNotifier.kt',
  'resources/android/guard/NotificationGuardService.kt',
];

test('the inbox has a policy, a bounded store, a capture adapter and a summary', async () => {
  for (const file of INBOX_SOURCES) {
    assert.ok(await exists(file), `missing inbox source: ${file}`);
  }
  assert.ok(await exists('resources/android/toolkit-tests/NotificationInboxPolicyTest.kt'));
  assert.ok(await exists('src/views/NotificationInbox.tsx'));
  assert.ok(await exists('app/notification-inbox/page.tsx'));
});

test('safety-critical categories always pass through', async () => {
  const policy = await read('resources/android/guard/NotificationInboxPolicy.kt');
  for (const category of [
    'call',
    'alarm',
    'event',
    'reminder',
    'transport',
    'progress',
    'service',
    'system',
    'navigation',
  ]) {
    assert.match(policy, new RegExp(`"${category}"`), `missing safe category: ${category}`);
  }
  // The decision must happen before any cancellation; the listener calls the policy.
  assert.match(policy, /if \(category != null && category in SAFE_CATEGORIES\) return false/);
});

test('the inbox is opt-in per app and skips ongoing or empty alerts', async () => {
  const policy = await read('resources/android/guard/NotificationInboxPolicy.kt');
  assert.match(policy, /candidate\.packageName == selfPackage/);
  assert.match(policy, /candidate\.packageName !in blockedPackages/);
  assert.match(policy, /candidate\.isOngoing/);
  assert.match(policy, /candidate\.isGroupSummary/);
  assert.match(policy, /candidate\.hasText/);
  assert.match(policy, /onlyDuringFocus && !focusActive/);

  const service = await read('resources/android/guard/NotificationGuardService.kt');
  // Ongoing notifications are never cancelled by either path.
  assert.match(service, /if \(notification\.isOngoing\) return/);
  // Android 8 is the floor: cancelling without a re-present path would lose the alert.
  assert.match(service, /Build\.VERSION\.SDK_INT < Build\.VERSION_CODES\.O/);
});

test('captured notifications are cancelled before the local copy is stored', async () => {
  const service = await read('resources/android/guard/NotificationGuardService.kt');
  const capture = service.indexOf('NotificationInbox.captureIfWanted');
  const cancel = service.indexOf('cancelNotification(key)');
  const store = service.indexOf('NotificationInboxStore.add');
  assert.ok(capture >= 0, 'listener does not consult the inbox policy');
  assert.ok(cancel > capture, 'the original notification is not cancelled after capture');
  assert.ok(store > cancel, 'the local copy must be written after the original is cancelled');

  // The inbox path precedes focus holding, so a held alert cannot also be snoozed.
  const focusPath = service.indexOf('if (!guard.notificationGuard)');
  assert.ok(focusPath > store, 'the inbox path must run before the focus-snooze path');
});

test('stored items are bounded and expire', async () => {
  const store = await read('resources/android/guard/NotificationInboxStore.kt');
  assert.match(store, /const val MAX_ITEMS = 200/);
  assert.match(store, /const val MIN_RETENTION_DAYS = 1/);
  assert.match(store, /const val MAX_RETENTION_DAYS = 30/);
  assert.match(store, /const val DEFAULT_RETENTION_DAYS = 7/);
  assert.match(store, /const val MAX_BLOCKED_PACKAGES = 50/);
  assert.match(store, /\.take\(MAX_ITEMS\)/);
  assert.match(store, /retentionCutoffMs/);
  assert.match(store, /fun prune\(context: Context\)/);
  assert.match(store, /fun clear\(context: Context\)/);
  // Titles and text are truncated before they are written and again when read back.
  assert.match(store, /MAX_TITLE_LENGTH/);
  assert.match(store, /MAX_TEXT_LENGTH/);
});

test('nothing in the inbox can send notification content off the device', async () => {
  for (const file of INBOX_SOURCES) {
    const source = await read(file);
    assert.doesNotMatch(source, /\bHttpURLConnection\b/, `${file} opens an HTTP connection`);
    assert.doesNotMatch(source, /\bOkHttpClient\b/, `${file} uses OkHttp`);
    assert.doesNotMatch(source, /\bRetrofit\b/, `${file} uses Retrofit`);
    assert.doesNotMatch(source, /\bfetch\s*\(/, `${file} calls fetch`);
    assert.doesNotMatch(source, /\bURL\s*\(/, `${file} constructs a URL`);
    assert.doesNotMatch(source, /\bWorkManager\b/, `${file} schedules background upload`);
  }
});

test('the summary notification is quiet and carries no notification text', async () => {
  const notifier = await read('resources/android/guard/NotificationInboxNotifier.kt');
  assert.match(notifier, /IMPORTANCE_LOW/);
  assert.match(notifier, /setSilent\(true\)/);
  assert.match(notifier, /setOnlyAlertOnce\(true\)/);
  // Only a count and a route hint; app labels and titles stay on the inbox page.
  assert.doesNotMatch(notifier, /summary\.items/, 'summary notification must not render held items');
  assert.match(notifier, /MainActivity::class\.java/);
  assert.match(notifier, /NotificationInboxStore\.summary/);
});

test('the plugin is the only WebView-facing inbox surface and validates writes', async () => {
  const plugin = await read('resources/android/toolkit/StudyToolkitPlugin.kt');

  for (const method of [
    'getNotificationInbox',
    'setNotificationInboxEnabled',
    'setNotificationInboxBlockedApps',
    'setNotificationInboxSettings',
    'getNotificationInboxItems',
    'deleteNotificationInboxItem',
    'clearNotificationInbox',
    'openNotificationAccessSettings',
  ]) {
    assert.match(plugin, new RegExp(`fun ${method}\\(call: PluginCall\\)`), `missing ${method}`);
  }

  assert.match(plugin, /validatedPackages\(call, "blockedPackages"\)/);
  assert.match(
    plugin,
    /retentionDays in NotificationInboxStore\.MIN_RETENTION_DAYS\.\.NotificationInboxStore\.MAX_RETENTION_DAYS/
  );
  assert.match(plugin, /requested\.coerceIn\(1, NotificationInboxStore\.MAX_ITEMS\)/);
  assert.match(plugin, /id\.length <= MAX_INBOX_ID_LENGTH/);
  assert.match(plugin, /NotificationGuardService\.isAccessGranted/);
  assert.match(plugin, /NotificationGuardService\.accessSettingsIntent/);
});

test('the web bridge mirrors the limits and degrades safely on the web', async () => {
  const bridge = await read('src/lib/studyToolkit.ts');
  assert.match(bridge, /export interface NotificationInboxConfig/);
  assert.match(bridge, /export interface NotificationInboxItem/);
  assert.match(bridge, /export const MAX_INBOX_ITEMS = 200/);
  assert.match(bridge, /export const MAX_INBOX_BLOCKED_APPS = 50/);
  assert.match(bridge, /export const MAX_INBOX_RETENTION_DAYS = 30/);

  for (const fn of [
    'getNotificationInbox',
    'getNotificationInboxItems',
    'setNotificationInboxEnabled',
    'setNotificationInboxBlockedApps',
    'setNotificationInboxSettings',
    'deleteNotificationInboxItem',
    'clearNotificationInbox',
    'openNotificationAccessSettings',
  ]) {
    assert.match(bridge, new RegExp(`export async function ${fn}\\b`), `missing bridge fn ${fn}`);
  }

  // Every reader/writer returns a safe default instead of throwing when there is no
  // native plugin (the web build).
  assert.match(bridge, /if \(!plugin\) return emptyNotificationInboxConfig\(\)/);
  assert.match(bridge, /if \(!plugin\) return \[\]/);
  assert.match(bridge, /if \(!plugin\) return null/);
});

test('the page is routed and linked from the two existing settings surfaces', async () => {
  const route = await read('app/notification-inbox/page.tsx');
  assert.match(route, /<AuthGuard>/);
  assert.match(route, /<Layout>/);
  assert.match(route, /<NotificationInbox \/>/);

  const settings = await read('src/views/Settings.tsx');
  assert.match(settings, /href="\/notification-inbox"/);

  const tools = await read('src/views/FocusTools.tsx');
  assert.match(tools, /href="\/notification-inbox"/);
});

test('the page states the local-only guarantee and shows no monetization', async () => {
  const view = await read('src/views/NotificationInbox.tsx');
  assert.match(view, /never uploaded/i);
  assert.match(view, /Titles and text never leave this\s+device/i);
  assert.match(view, /Calls, alarms, calendar events/i);
  assert.doesNotMatch(view, /upgrade|premium|subscribe|purchase|paywall/i);
});
