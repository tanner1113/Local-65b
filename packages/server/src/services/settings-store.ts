import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AppSettings, AppSettingsUpdate, BackupSettings, RemoteAuthSettings } from '@gfs/shared';
import { ensureDir } from './paths.js';

export interface StoredRemoteAuth extends RemoteAuthSettings {
  officerPasswordHash: string | null;
  stewardPasswordHash: string | null;
}

export interface StoredSettings {
  rootPath: string | null;
  copierInboxPath: string | null;
  backup: BackupSettings;
  remote: StoredRemoteAuth;
}

const DEFAULT_BACKUP: BackupSettings = {
  enabled: true,
  usbBackupPath: null,
  secondDriveMirrorPath: null,
  driveMarkerName: '.gfs-backup-drive.json',
};

const DEFAULT_REMOTE: StoredRemoteAuth = {
  enabled: false,
  allowLanWithoutAuth: true,
  officerPasswordSet: false,
  stewardPasswordSet: false,
  officerPasswordHash: null,
  stewardPasswordHash: null,
  sessionTtlHours: 12,
  tailscaleEnabled: false,
  cloudflareTunnelEnabled: false,
  cloudflareTunnelUrl: null,
};

export function defaultConfigPath(): string {
  if (process.env.GFS_CONFIG_PATH) {
    return path.resolve(process.env.GFS_CONFIG_PATH);
  }
  return path.join(os.homedir(), '.local65b-gfs', 'config.json');
}

export function defaultSettings(): StoredSettings {
  return {
    rootPath: null,
    copierInboxPath: null,
    backup: { ...DEFAULT_BACKUP },
    remote: { ...DEFAULT_REMOTE },
  };
}

export function toPublicSettings(stored: StoredSettings): AppSettings {
  return {
    rootPath: stored.rootPath,
    copierInboxPath: stored.copierInboxPath,
    backup: { ...stored.backup },
    remote: {
      enabled: stored.remote.enabled,
      allowLanWithoutAuth: stored.remote.allowLanWithoutAuth,
      officerPasswordSet: Boolean(stored.remote.officerPasswordHash),
      stewardPasswordSet: Boolean(stored.remote.stewardPasswordHash),
      sessionTtlHours: stored.remote.sessionTtlHours,
      tailscaleEnabled: stored.remote.tailscaleEnabled,
      cloudflareTunnelEnabled: stored.remote.cloudflareTunnelEnabled,
      cloudflareTunnelUrl: stored.remote.cloudflareTunnelUrl,
    },
  };
}

export class SettingsStore {
  constructor(private readonly configPath: string) {}

  get path(): string {
    return this.configPath;
  }

  load(): StoredSettings {
    if (!fs.existsSync(this.configPath)) {
      const settings = defaultSettings();
      this.write(settings);
      return settings;
    }
    const raw = JSON.parse(fs.readFileSync(this.configPath, 'utf8')) as Partial<StoredSettings>;
    const defaults = defaultSettings();
    return {
      rootPath: raw.rootPath ?? defaults.rootPath,
      copierInboxPath: raw.copierInboxPath ?? defaults.copierInboxPath,
      backup: { ...defaults.backup, ...(raw.backup ?? {}) },
      remote: { ...defaults.remote, ...(raw.remote ?? {}) },
    };
  }

  save(update: AppSettingsUpdate, hashes?: { officerPasswordHash?: string | null; stewardPasswordHash?: string | null }): StoredSettings {
    const current = this.load();
    const next: StoredSettings = {
      rootPath: update.rootPath !== undefined ? update.rootPath : current.rootPath,
      copierInboxPath: update.copierInboxPath !== undefined ? update.copierInboxPath : current.copierInboxPath,
      backup: { ...current.backup, ...(update.backup ?? {}) },
      remote: {
        ...current.remote,
        enabled: update.remote?.enabled ?? current.remote.enabled,
        allowLanWithoutAuth: update.remote?.allowLanWithoutAuth ?? current.remote.allowLanWithoutAuth,
        sessionTtlHours: update.remote?.sessionTtlHours ?? current.remote.sessionTtlHours,
        tailscaleEnabled: update.remote?.tailscaleEnabled ?? current.remote.tailscaleEnabled,
        cloudflareTunnelEnabled: update.remote?.cloudflareTunnelEnabled ?? current.remote.cloudflareTunnelEnabled,
        cloudflareTunnelUrl:
          update.remote?.cloudflareTunnelUrl !== undefined
            ? update.remote.cloudflareTunnelUrl
            : current.remote.cloudflareTunnelUrl,
        officerPasswordHash:
          hashes?.officerPasswordHash !== undefined ? hashes.officerPasswordHash : current.remote.officerPasswordHash,
        stewardPasswordHash:
          hashes?.stewardPasswordHash !== undefined ? hashes.stewardPasswordHash : current.remote.stewardPasswordHash,
        officerPasswordSet: false,
        stewardPasswordSet: false,
      },
    };
    next.remote.officerPasswordSet = Boolean(next.remote.officerPasswordHash);
    next.remote.stewardPasswordSet = Boolean(next.remote.stewardPasswordHash);
    this.write(next);
    return next;
  }

  write(settings: StoredSettings): void {
    ensureDir(path.dirname(this.configPath));
    fs.writeFileSync(this.configPath, `${JSON.stringify(settings, null, 2)}\n`, 'utf8');
  }
}
