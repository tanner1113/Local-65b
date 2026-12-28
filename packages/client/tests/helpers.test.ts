import assert from 'node:assert/strict';
import test from 'node:test';
import {
  backupHealth,
  backupHealthCardClass,
  backupHealthLabel,
  pendingBackupCount,
  shouldShowBackupBanner,
} from '../src/lib/backup.ts';
import { fileHref, originalLocationLabel, trashKindLabel } from '../src/lib/format.ts';
import { splitMarkedSnippet } from '../src/lib/snippet.ts';

test('splitMarkedSnippet keeps highlighted words and strips other tags', () => {
  const parts = splitMarkedSnippet('Member <mark>Smith</mark> filed <b>today</b>');
  assert.deepEqual(parts, [
    { text: 'Member ', marked: false },
    { text: 'Smith', marked: true },
    { text: ' filed today', marked: false },
  ]);
});

test('backup banner shows only when the USB drive is unplugged and files are waiting', () => {
  assert.equal(
    shouldShowBackupBanner({
      state: 'pending',
      usbPaired: true,
      usbConnected: false,
      pendingFilesCount: 3,
      lastSyncedAt: null,
      lastError: null,
    }),
    true,
  );
  assert.equal(
    shouldShowBackupBanner({
      state: 'synced',
      usbPaired: true,
      usbConnected: true,
      pendingFilesCount: 0,
      lastSyncedAt: null,
      lastError: null,
    }),
    false,
  );
});

test('backup health cards keep dark text on a tinted background', () => {
  for (const health of ['synced', 'syncing', 'waiting', 'unconfigured', 'error'] as const) {
    const classes = backupHealthCardClass(health);
    assert.match(classes, /text-(green-950|navy-dark|amber-950|red-950)/);
    assert.doesNotMatch(classes, /text-white/);
  }
});

test('backup health labels stay plain English', () => {
  assert.equal(backupHealthLabel(backupHealth(null)), 'Not Set Up');
  assert.equal(
    backupHealth({
      state: 'synced',
      usbPaired: true,
      usbConnected: true,
      lastSyncedAt: null,
      lastError: null,
    }),
    'synced',
  );
  assert.equal(
    pendingBackupCount({
      state: 'waiting',
      usbPaired: true,
      usbConnected: false,
      pendingFileCount: 4,
      lastSyncedAt: null,
      lastError: null,
    }),
    4,
  );
});

test('file links and trash labels use Cabinet Drawer File words', () => {
  assert.equal(fileHref('2026 Grievances', 'Step 1', 'Smith', 'scan.pdf'), '/cabinet/2026%20Grievances/drawer/Step%201/file/Smith?doc=scan.pdf');
  assert.equal(originalLocationLabel('2026/Step 1/Smith/scan.pdf'), '2026 / Step 1 / Smith / scan.pdf');
  assert.equal(trashKindLabel('document'), 'PDF');
});
