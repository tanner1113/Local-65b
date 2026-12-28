import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AppSettings } from '@gfs/shared';
import { api, errorMessage, isFeatureUnavailable } from '../api/client';
import type { BackupStatusView } from '../api/types';

export interface HallStatusValue {
  settings: AppSettings | null;
  settingsError: string | null;
  inboxCount: number | null;
  inboxUnavailable: boolean;
  backup: BackupStatusView | null;
  backupUnavailable: boolean;
  refresh: () => Promise<void>;
}

const HallStatusContext = createContext<HallStatusValue | null>(null);

export function HallStatusProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [inboxCount, setInboxCount] = useState<number | null>(null);
  const [inboxUnavailable, setInboxUnavailable] = useState(false);
  const [backup, setBackup] = useState<BackupStatusView | null>(null);
  const [backupUnavailable, setBackupUnavailable] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const nextSettings = await api.getSettings();
      setSettings(nextSettings);
      setSettingsError(null);
    } catch (error) {
      setSettingsError(errorMessage(error));
    }

    try {
      const inbox = await api.listInbox();
      setInboxCount(inbox.items.length);
      setInboxUnavailable(false);
    } catch (error) {
      if (isFeatureUnavailable(error)) {
        setInboxUnavailable(true);
        setInboxCount(null);
      }
    }

    try {
      const status = await api.backupStatus();
      setBackup(status);
      setBackupUnavailable(false);
    } catch (error) {
      if (isFeatureUnavailable(error)) {
        setBackupUnavailable(true);
        setBackup(null);
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const value = useMemo(
    () => ({
      settings,
      settingsError,
      inboxCount,
      inboxUnavailable,
      backup,
      backupUnavailable,
      refresh,
    }),
    [settings, settingsError, inboxCount, inboxUnavailable, backup, backupUnavailable, refresh],
  );

  return <HallStatusContext.Provider value={value}>{children}</HallStatusContext.Provider>;
}

export function useHallStatus(): HallStatusValue {
  const value = useContext(HallStatusContext);
  if (!value) {
    throw new Error('Hall status is only available inside the app shell');
  }
  return value;
}
