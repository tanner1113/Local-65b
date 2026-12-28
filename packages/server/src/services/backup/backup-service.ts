import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { StorageMutationEvent } from '@gfs/shared';
import type { AppContext } from '../../context.js';
import { AppError } from '../../errors.js';
import { CompositeDriveDetector, resolvePairedDrive } from './drive-detector.js';
import { backupDebounceMs, backupPollIntervalMs, backupWatcherDisabled } from './env.js';
import { BackupHistoryStore, BackupManifestStore } from './history-store.js';
import {
  countPendingAgainstManifest,
  filesDiffer,
  manifestFromInventory,
  walkBackupTree,
} from './inventory.js';
import { markerMatchesDrive, readBackupMarker, writeBackupMarker } from './marker.js';
import { isUsbPaired, readBackupPairing, writeBackupPairing } from './pairing-settings.js';
import {
  assertNotWorkingRoot,
  directoryIsPresent,
  resolveExistingDirectory,
  resolveOrCreateDirectory,
} from './paths.js';
import { syncWorkingRootToTarget, usbBackupRoot } from './sync-engine.js';
import {
  BACKUP_APP_ID,
  BACKUP_FOLDER_NAME,
  DEFAULT_USB_LABEL,
  type BackupHistoryEntry,
  type BackupStatusResponse,
  type DetectedBackupDrive,
} from './types.js';
import { BackupDriveWatcher } from './watcher.js';

const MUTATION_TYPES_TO_IGNORE = new Set(['settings.updated', 'index.rebuilt']);

export class BackupService {
  private readonly detector: CompositeDriveDetector;
  private readonly historyStore: BackupHistoryStore;
  private readonly manifestStore: BackupManifestStore;
  private readonly watcher: BackupDriveWatcher;
  private history: BackupHistoryEntry[];
  private lastSyncedAt: string | null = null;
  private lastError: string | null = null;
  private usbConnected = false;
  private pendingFilesCount = 0;
  private syncing = false;
  private stopped = false;
  private suppressMutations = false;
  private debounceTimer: NodeJS.Timeout | null = null;
  private inFlight: Promise<unknown> = Promise.resolve();
  private unsubscribe: (() => void) | null = null;

  constructor(private readonly ctx: AppContext) {
    const configDir = path.dirname(this.ctx.settingsStore.path);
    this.historyStore = new BackupHistoryStore(path.join(configDir, 'backup-history.json'));
    this.manifestStore = new BackupManifestStore(path.join(configDir, 'backup-usb-manifest.json'));
    this.history = this.historyStore.load();
    this.lastSyncedAt = this.history.find((entry) => entry.status === 'ok')?.timestamp ?? null;
    this.detector = new CompositeDriveDetector({
      markerName: () => readBackupPairing(this.ctx).driveMarkerName,
      pairedDriveId: () => readBackupPairing(this.ctx).usbDriveId,
      pairedDrivePath: () => readBackupPairing(this.ctx).usbBackupPath,
    });
    this.watcher = new BackupDriveWatcher(backupPollIntervalMs(), () => this.onWatchTick());
  }

  start(): void {
    this.unsubscribe = this.ctx.events.onStorageMutation((event) => this.onStorageMutation(event));
    if (!backupWatcherDisabled()) {
      this.watcher.start();
    }
    void this.refreshConnectionState();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    await this.watcher.stop();
    await this.inFlight.catch(() => undefined);
  }

  async listDrives(): Promise<DetectedBackupDrive[]> {
    return this.detector.listDrives();
  }

  async getStatus(): Promise<BackupStatusResponse> {
    await this.refreshConnectionState();
    return this.buildStatus();
  }

  async pairUsb(drivePath: string, label?: string): Promise<{ paired: true; driveId: string; status: BackupStatusResponse }> {
    const resolved = resolveExistingDirectory(drivePath, 'Backup drive path');
    assertNotWorkingRoot(resolved, this.ctx.settings.rootPath, 'Backup drive path');

    const pairing = readBackupPairing(this.ctx);
    const existing = readBackupMarker(resolved, pairing.driveMarkerName);
    if (fs.existsSync(path.join(resolved, pairing.driveMarkerName)) && !existing) {
      throw new AppError(
        409,
        'UNRECOGNIZED_BACKUP_DRIVE',
        'That folder already has a backup marker this app does not recognize',
      );
    }

    const driveId = existing?.driveId ?? randomUUID();
    const driveLabel = (label?.trim() || existing?.label || DEFAULT_USB_LABEL).slice(0, 120);
    const pairedAt = existing?.pairedAt ?? new Date().toISOString();
    writeBackupMarker(
      resolved,
      { driveId, label: driveLabel, pairedAt, app: BACKUP_APP_ID },
      pairing.driveMarkerName,
    );

    this.withSuppressedMutations(() => {
      writeBackupPairing(this.ctx, {
        enabled: true,
        usbBackupPath: resolved,
        usbDriveId: driveId,
        usbLabel: driveLabel,
        usbPairedAt: pairedAt,
      });
    });

    if (this.ctx.settings.rootPath) {
      await this.syncNow();
    } else {
      await this.refreshConnectionState();
    }

    return { paired: true, driveId, status: await this.getStatus() };
  }

  async unpairUsb(): Promise<{ ok: true; status: BackupStatusResponse }> {
    this.withSuppressedMutations(() => {
      writeBackupPairing(this.ctx, {
        usbBackupPath: null,
        usbDriveId: null,
        usbLabel: null,
        usbPairedAt: null,
      });
    });
    this.usbConnected = false;
    this.pendingFilesCount = 0;
    this.lastError = null;
    return { ok: true, status: await this.getStatus() };
  }

  async setMirror(enabled: boolean, mirrorPath: string | null): Promise<{ ok: true; status: BackupStatusResponse }> {
    let resolved: string | null = null;
    if (enabled) {
      if (!mirrorPath || !mirrorPath.trim()) {
        throw new AppError(400, 'INVALID_BACKUP_PATH', 'Choose a folder for the second-drive mirror');
      }
      resolved = resolveOrCreateDirectory(mirrorPath, 'Mirror path');
      assertNotWorkingRoot(resolved, this.ctx.settings.rootPath, 'Mirror path');
    } else if (mirrorPath && mirrorPath.trim()) {
      resolved = path.resolve(mirrorPath);
    }

    this.withSuppressedMutations(() => {
      writeBackupPairing(this.ctx, {
        mirrorEnabled: enabled,
        secondDriveMirrorPath: enabled ? resolved : resolved ?? readBackupPairing(this.ctx).secondDriveMirrorPath,
      });
    });

    if (enabled && this.ctx.settings.rootPath) {
      await this.syncNow();
    }

    return { ok: true, status: await this.getStatus() };
  }

  async syncNow(): Promise<{ ok: true; copied: number; archived: number; status: BackupStatusResponse }> {
    const result = await this.runExclusive(() => this.performSync());
    return { ok: true, copied: result.copied, archived: result.archived, status: await this.getStatus() };
  }

  private onStorageMutation(event: StorageMutationEvent): void {
    if (this.stopped || this.suppressMutations || MUTATION_TYPES_TO_IGNORE.has(event.type)) {
      return;
    }
    this.scheduleSync();
  }

  private scheduleSync(): void {
    if (this.stopped) {
      return;
    }
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.runExclusive(() => this.performSync()).catch(() => undefined);
    }, backupDebounceMs());
    this.debounceTimer.unref();
  }

  private async onWatchTick(): Promise<void> {
    if (this.stopped) {
      return;
    }
    const previouslyConnected = this.usbConnected;
    await this.refreshConnectionState();
    const pairing = readBackupPairing(this.ctx);
    if (!isUsbPaired(pairing)) {
      return;
    }
    if (this.usbConnected && (!previouslyConnected || this.pendingFilesCount > 0)) {
      await this.runExclusive(() => this.performSync());
    }
  }

  private async performSync(): Promise<{ copied: number; archived: number }> {
    if (this.stopped) {
      return { copied: 0, archived: 0 };
    }
    const rootPath = this.ctx.settings.rootPath;
    if (!rootPath) {
      await this.refreshConnectionState();
      return { copied: 0, archived: 0 };
    }

    this.syncing = true;
    let copied = 0;
    let archived = 0;
    const errors: string[] = [];

    try {
      await this.refreshConnectionState();
      const pairing = readBackupPairing(this.ctx);

      if (isUsbPaired(pairing)) {
        const usbResult = await this.syncUsb(rootPath, pairing.usbBackupPath, pairing.usbDriveId, pairing.driveMarkerName);
        copied += usbResult.copied;
        archived += usbResult.archived;
        if (usbResult.error) {
          errors.push(usbResult.error);
        }
      }

      if (pairing.mirrorEnabled && pairing.secondDriveMirrorPath) {
        const mirrorResult = await this.syncMirror(rootPath, pairing.secondDriveMirrorPath);
        copied += mirrorResult.copied;
        archived += mirrorResult.archived;
        if (mirrorResult.error) {
          errors.push(mirrorResult.error);
        }
      }

      this.lastError = errors[0] ?? null;
    } finally {
      this.syncing = false;
      await this.refreshConnectionState();
    }

    return { copied, archived };
  }

  private async syncUsb(
    rootPath: string,
    drivePath: string | null,
    driveId: string | null,
    markerName: string,
  ): Promise<{ copied: number; archived: number; error?: string }> {
    const resolved = await resolvePairedDrive(this.detector, driveId, drivePath, markerName);
    if (resolved.kind === 'missing') {
      return { copied: 0, archived: 0 };
    }
    if (resolved.kind === 'mismatch') {
      const message = 'Refusing to write to a USB drive whose backup marker does not match the paired drive';
      this.recordHistory({
        timestamp: new Date().toISOString(),
        target: 'usb',
        copied: 0,
        archived: 0,
        status: 'error',
        message,
      });
      return { copied: 0, archived: 0, error: message };
    }

    const connected = resolved.drive;
    const marker = readBackupMarker(connected.path, markerName);
    if (!markerMatchesDrive(marker, driveId)) {
      const message = 'Refusing to write to a USB drive whose backup marker does not match the paired drive';
      this.recordHistory({
        timestamp: new Date().toISOString(),
        target: 'usb',
        copied: 0,
        archived: 0,
        status: 'error',
        message,
      });
      return { copied: 0, archived: 0, error: message };
    }

    if (connected.path !== drivePath) {
      this.withSuppressedMutations(() => {
        writeBackupPairing(this.ctx, { usbBackupPath: connected.path, usbLabel: connected.label });
      });
    }

    try {
      const targetRoot = usbBackupRoot(connected.path, BACKUP_FOLDER_NAME);
      const result = await syncWorkingRootToTarget({ sourceRoot: rootPath, targetRoot });
      this.manifestStore.save(manifestFromInventory(walkBackupTree(rootPath)));
      if (result.copied > 0 || result.archived > 0) {
        this.recordHistory({
          timestamp: new Date().toISOString(),
          target: 'usb',
          copied: result.copied,
          archived: result.archived,
          status: 'ok',
        });
        this.lastSyncedAt = new Date().toISOString();
      } else if (!this.lastSyncedAt) {
        this.lastSyncedAt = new Date().toISOString();
      }
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'USB backup sync failed';
      this.recordHistory({
        timestamp: new Date().toISOString(),
        target: 'usb',
        copied: 0,
        archived: 0,
        status: 'error',
        message,
      });
      return { copied: 0, archived: 0, error: message };
    }
  }

  private async syncMirror(
    rootPath: string,
    mirrorPath: string,
  ): Promise<{ copied: number; archived: number; error?: string }> {
    try {
      const resolved = resolveOrCreateDirectory(mirrorPath, 'Mirror path');
      assertNotWorkingRoot(resolved, rootPath, 'Mirror path');
      const result = await syncWorkingRootToTarget({ sourceRoot: rootPath, targetRoot: resolved });
      this.recordHistory({
        timestamp: new Date().toISOString(),
        target: 'mirror',
        copied: result.copied,
        archived: result.archived,
        status: 'ok',
      });
      this.lastSyncedAt = new Date().toISOString();
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Second-drive mirror sync failed';
      this.recordHistory({
        timestamp: new Date().toISOString(),
        target: 'mirror',
        copied: 0,
        archived: 0,
        status: 'error',
        message,
      });
      return { copied: 0, archived: 0, error: message };
    }
  }

  private async refreshConnectionState(): Promise<void> {
    const pairing = readBackupPairing(this.ctx);
    const rootPath = this.ctx.settings.rootPath;

    if (!isUsbPaired(pairing)) {
      this.usbConnected = false;
      this.pendingFilesCount = 0;
      return;
    }

    const resolved = await resolvePairedDrive(
      this.detector,
      pairing.usbDriveId,
      pairing.usbBackupPath,
      pairing.driveMarkerName,
    );
    const connected = resolved.kind === 'connected' ? resolved.drive : null;
    this.usbConnected = Boolean(connected);
    if (resolved.kind === 'mismatch') {
      this.lastError = 'Refusing to write to a USB drive whose backup marker does not match the paired drive';
    } else if (this.lastError?.includes('marker does not match')) {
      this.lastError = null;
    }

    if (!rootPath || !directoryIsPresent(rootPath)) {
      this.pendingFilesCount = 0;
      return;
    }

    const source = walkBackupTree(rootPath);
    if (connected) {
      const targetRoot = usbBackupRoot(connected.path, BACKUP_FOLDER_NAME);
      this.pendingFilesCount = await countPendingAgainstLiveTarget(rootPath, source, targetRoot);
    } else {
      this.pendingFilesCount = countPendingAgainstManifest(source, this.manifestStore.load());
    }
  }

  private buildStatus(): BackupStatusResponse {
    const pairing = readBackupPairing(this.ctx);
    const usbPaired = isUsbPaired(pairing);
    const rootConfigured = Boolean(this.ctx.settings.rootPath);
    let state: BackupStatusResponse['state'] = 'unconfigured';

    if (this.syncing) {
      state = 'syncing';
    } else if (this.lastError) {
      state = 'error';
    } else if (!rootConfigured || (!usbPaired && !pairing.mirrorEnabled)) {
      state = 'unconfigured';
    } else if (usbPaired && !this.usbConnected) {
      state = 'pending';
    } else if (this.pendingFilesCount > 0) {
      state = 'pending';
    } else {
      state = 'synced';
    }

    return {
      state,
      usbPaired,
      usbConnected: this.usbConnected,
      usbDriveId: pairing.usbDriveId,
      usbDrivePath: pairing.usbBackupPath,
      usbLabel: pairing.usbLabel,
      pendingFilesCount: this.pendingFilesCount,
      mirrorEnabled: pairing.mirrorEnabled,
      mirrorPath: pairing.secondDriveMirrorPath,
      lastSyncedAt: this.lastSyncedAt,
      lastError: this.lastError,
      history: this.history.slice(0, 20),
    };
  }

  private recordHistory(entry: BackupHistoryEntry): void {
    this.history = [entry, ...this.history].slice(0, 40);
    try {
      this.historyStore.save(this.history);
    } catch {
      // History persistence is best-effort.
    }
  }

  private withSuppressedMutations(work: () => void): void {
    this.suppressMutations = true;
    try {
      work();
    } finally {
      this.suppressMutations = false;
    }
  }

  private runExclusive<T>(work: () => Promise<T>): Promise<T> {
    const run = this.inFlight.then(work, work);
    this.inFlight = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}

async function countPendingAgainstLiveTarget(
  sourceRoot: string,
  source: ReturnType<typeof walkBackupTree>,
  targetRoot: string,
): Promise<number> {
  if (!directoryIsPresent(targetRoot)) {
    return source.files.size;
  }
  const target = walkBackupTree(targetRoot);
  let pending = 0;
  for (const [relativePath, fingerprint] of source.files) {
    const existing = target.files.get(relativePath);
    const sourcePath = path.join(sourceRoot, ...relativePath.split('/'));
    const targetPath = path.join(targetRoot, ...relativePath.split('/'));
    if (await filesDiffer(sourcePath, targetPath, fingerprint, existing)) {
      pending += 1;
    }
  }
  for (const relativePath of target.files.keys()) {
    if (!source.files.has(relativePath)) {
      pending += 1;
    }
  }
  return pending;
}
