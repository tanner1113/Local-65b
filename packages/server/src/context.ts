import { randomBytes, scryptSync } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AppSettings, AppSettingsUpdate } from '@gfs/shared';
import { AppEvents } from './events.js';
import { RootNotConfiguredError } from './errors.js';
import { ensureDir } from './services/paths.js';
import { SettingsStore, toPublicSettings, type StoredSettings } from './services/settings-store.js';
import { StorageService } from './services/storage.js';

export interface AppContextOptions {
  configPath: string;
  rootPath?: string | null;
}

export class AppContext {
  readonly events = new AppEvents();
  readonly settingsStore: SettingsStore;
  private stored: StoredSettings;
  private storageService: StorageService | null = null;

  constructor(options: AppContextOptions) {
    this.settingsStore = new SettingsStore(options.configPath);
    this.stored = this.settingsStore.load();
    if (options.rootPath) {
      this.stored = this.settingsStore.save({ rootPath: options.rootPath });
    }
    this.openStorageIfConfigured();
  }

  get settings(): AppSettings {
    return toPublicSettings(this.stored);
  }

  get storedSettings(): StoredSettings {
    return this.stored;
  }

  get storage(): StorageService {
    if (!this.storageService) {
      throw new RootNotConfiguredError();
    }
    return this.storageService;
  }

  get maybeStorage(): StorageService | null {
    return this.storageService;
  }

  updateSettings(update: AppSettingsUpdate): AppSettings {
    if (update.rootPath) {
      const resolved = path.resolve(update.rootPath);
      ensureDir(resolved);
      update = { ...update, rootPath: resolved };
    }
    if (update.copierInboxPath) {
      const resolved = path.resolve(update.copierInboxPath);
      ensureDir(resolved);
      update = { ...update, copierInboxPath: resolved };
    }

    const hashes: { officerPasswordHash?: string | null; stewardPasswordHash?: string | null } = {};
    if (update.remote?.officerPassword !== undefined) {
      hashes.officerPasswordHash = update.remote.officerPassword
        ? hashSecret(update.remote.officerPassword)
        : null;
    }
    if (update.remote?.stewardPassword !== undefined) {
      hashes.stewardPasswordHash = update.remote.stewardPassword
        ? hashSecret(update.remote.stewardPassword)
        : null;
    }

    const previousRoot = this.stored.rootPath;
    this.stored = this.settingsStore.save(update, hashes);
    if (this.stored.rootPath !== previousRoot) {
      this.reopenStorage();
    }
    this.events.emitStorageMutation('settings.updated', {
      itemType: 'settings',
      relativePath: null,
      absolutePath: this.settingsStore.path,
    });
    return this.settings;
  }

  /**
   * OCR worker hook. Persists extracted text into the FTS index.
   */
  updateDocumentOcrText(relativePath: string, ocrText: string): void {
    this.storage.updateDocumentOcrText(relativePath, ocrText);
  }

  /**
   * OCR worker hook. Re-queues a document for background OCR.
   */
  queueDocumentOcr(relativePath: string): void {
    this.storage.queueDocumentOcr(relativePath);
  }

  rebuildIndexFromDisk(): { cabinets: number; drawers: number; files: number; documents: number } {
    return this.storage.rebuildIndexFromDisk();
  }

  close(): void {
    this.storageService?.close();
    this.storageService = null;
  }

  private openStorageIfConfigured(): void {
    if (!this.stored.rootPath) {
      return;
    }
    if (!fs.existsSync(this.stored.rootPath)) {
      ensureDir(this.stored.rootPath);
    }
    this.storageService = new StorageService(this.stored.rootPath, this.events);
  }

  private reopenStorage(): void {
    this.storageService?.close();
    this.storageService = null;
    this.openStorageIfConfigured();
  }
}

function hashSecret(value: string): string {
  // Core stores a scrypt hash so Settings never writes a raw password.
  // remote-phone-auth owns verification, sessions, and may replace this format.
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(value, salt, 32).toString('hex');
  return `scrypt:${salt}:${hash}`;
}
