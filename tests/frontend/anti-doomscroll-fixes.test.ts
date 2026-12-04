import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

test('anti-doomscroll flag is the real consumer monitoring switch, not a dead stored flag', () => {
  const prefs = read('resources/android/digitaldiscipline/PreferencesAndSecurity.kt');
  const plugin = read('resources/android/digitaldiscipline/DigitalDisciplinePlugin.kt');
  assert.match(prefs, /"antiDoomscroll" to \(data\[consumerMonitoring\]/);
  assert.match(plugin, /values\.remove\("antiDoomscroll"\)/);
  assert.match(plugin, /private fun applyConsumerMonitoring\(enable: Boolean\): String\?/);
});

test('consumer service calls startForeground before refusing, so a refused start cannot crash the app', () => {
  const service = read('resources/android/digitaldiscipline/ConsumerEnforcementService.kt');
  const start = service.indexOf('override fun onStartCommand');
  const body = service.slice(start, service.indexOf('private fun createChannel'));
  assert.ok(body.indexOf('startForeground(notificationId') < body.indexOf('stopSelf()'));
});

test('foreground app is remembered between polls instead of a 15 s window', () => {
  const service = read('resources/android/digitaldiscipline/ConsumerEnforcementService.kt');
  assert.doesNotMatch(service, /now - 15_000L/);
  assert.match(service, /lastForegroundPackage/);
  assert.match(service, /isKeyguardLocked/);
});

test('saving protected apps replaces the list so a removed app stops being interrupted', () => {
  const plugin = read('resources/android/digitaldiscipline/DigitalDisciplinePlugin.kt');
  const dao = read('resources/android/digitaldiscipline/DigitalDisciplineDatabase.kt');
  assert.match(dao, /DELETE FROM protected_apps WHERE userId = :userId/);
  assert.match(plugin, /runInTransaction \{\s*dao\.deleteProtectedApps\(userId\)\s*dao\.upsertProtectedApps\(records\)/);
});

test('protected apps are saved on add/remove, with no separate save step to forget', () => {
  const view = read('src/views/DigitalDiscipline.tsx');
  assert.match(view, /const commitApps = async/);
  assert.doesNotMatch(view, /Save protected-app rules/);
  assert.doesNotMatch(view, /registers no AccessibilityService/);
});

test('shorts detector no longer treats an always-visible nav tab label as the feed', () => {
  const detector = read('resources/android/shortsblock/ShortFormDetector.kt');
  assert.doesNotMatch(detector, /text\.contains\("shorts"\)/);
  assert.doesNotMatch(detector, /"clips_viewer", "clips_tab"/);
  assert.match(detector, /if \(node\.isSelected\)/);
});
