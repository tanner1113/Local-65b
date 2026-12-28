import { useEffect, useState } from 'react';
import { api, errorMessage, isFeatureUnavailable } from '../api/client';
import type { BackupDrive, BackupStatusView } from '../api/types';
import { useHallStatus } from '../components/HallStatus';
import { Button, Card, Field, Notice, PageTitle, TextInput, UnavailableNotice } from '../components/ui';
import { backupHealth, backupHealthLabel, pendingBackupCount } from '../lib/backup';
import { formatWhen } from '../lib/format';

export function BackupPage() {
  const { refresh } = useHallStatus();
  const [status, setStatus] = useState<BackupStatusView | null>(null);
  const [drives, setDrives] = useState<BackupDrive[]>([]);
  const [manualPath, setManualPath] = useState('');
  const [mirrorEnabled, setMirrorEnabled] = useState(false);
  const [mirrorPath, setMirrorPath] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const [drivesUnavailable, setDrivesUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const next = await api.backupStatus();
      setStatus(next);
      setMirrorEnabled(Boolean(next.mirrorEnabled ?? next.mirrorPath ?? next.secondDriveMirrorPath));
      setMirrorPath(next.mirrorPath ?? next.secondDriveMirrorPath ?? '');
      setUnavailable(false);
    } catch (err) {
      if (isFeatureUnavailable(err)) {
        setUnavailable(true);
      } else {
        setError(errorMessage(err));
      }
    }

    try {
      const response = await api.backupDrives();
      setDrives(response.drives);
      setDrivesUnavailable(false);
    } catch (err) {
      if (isFeatureUnavailable(err)) {
        setDrivesUnavailable(true);
      }
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const run = async (action: () => Promise<void>, okMessage: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setNotice(okMessage);
      await load();
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (unavailable) {
    return (
      <div>
        <PageTitle title="Backups" />
        <UnavailableNotice
          title="Backup tools are not connected yet"
          detail="Filing still works. When backup is turned on, this page will show the USB drive, waiting files, and sync history."
        />
      </div>
    );
  }

  const health = backupHealth(status);
  const pending = pendingBackupCount(status);
  const healthTone =
    health === 'synced' ? 'bg-ok text-white' : health === 'error' ? 'bg-red-800 text-white' : 'bg-amber-300 text-amber-950';

  return (
    <div>
      <PageTitle title="Backups" detail="Keep a second copy of every grievance on a USB drive. Filing never waits for backup." />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="ok">{notice}</Notice> : null}

      <Card className={`mt-4 ${healthTone}`}>
        <p className="text-sm font-bold uppercase tracking-wide">Backup health</p>
        <h2 className="mt-1 text-3xl font-bold">{backupHealthLabel(health)}</h2>
        <p className="mt-2 text-lg">
          {pending > 0 ? `${pending} files waiting to copy.` : 'No files waiting.'}
        </p>
        {status?.lastSyncedAt ? <p className="mt-1 text-base">Last sync: {formatWhen(status.lastSyncedAt)}</p> : null}
        {status?.lastError ? <p className="mt-1 text-base font-semibold">{status.lastError}</p> : null}
        <div className="mt-4">
          <Button
            type="button"
            tone="secondary"
            className="bg-white"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await api.syncBackup();
              }, 'Sync finished.')
            }
          >
            Sync Now
          </Button>
        </div>
      </Card>

      <Card className="mt-4">
        <h2 className="text-2xl font-bold text-navy-dark">USB Backup Drive</h2>
        <p className="mt-2 text-lg text-slate-700">
          Plug in the backup USB drive, then set it up once. After that, the computer copies new files whenever the drive is plugged in.
        </p>
        {status?.usbPaired ? (
          <p className="mt-3 text-base font-semibold">
            Paired drive: {status.usbLabel || status.usbDrivePath || 'Backup USB'}
            {status.usbConnected ? ' (plugged in)' : ' (not plugged in)'}
          </p>
        ) : (
          <p className="mt-3 text-base">No USB backup drive is set up yet.</p>
        )}
        {drivesUnavailable ? (
          <p className="mt-3 text-base">Drive list is not available yet. Type the drive path below.</p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {drives.map((drive) => (
              <li key={drive.path} className="flex flex-col gap-2 rounded-xl border border-slate-300 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-lg font-bold">{drive.label || drive.path}</p>
                  <p className="text-base text-slate-700">{drive.path}</p>
                </div>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await api.pairUsb(drive.path, drive.label);
                    }, 'Backup drive is set up.')
                  }
                >
                  Set Up as Backup Drive
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 grid gap-3">
          <Field label="Drive path" hint="Example: E:\">
            <TextInput value={manualPath} onChange={(event) => setManualPath(event.target.value)} placeholder="E:\" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={busy || !manualPath.trim()}
              onClick={() =>
                void run(async () => {
                  await api.pairUsb(manualPath.trim());
                }, 'Backup drive is set up.')
              }
            >
              Set Up as Backup Drive
            </Button>
            {status?.usbPaired ? (
              <Button
                type="button"
                tone="secondary"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await api.unpairUsb();
                  }, 'Backup drive unpaired. Files on the drive were left alone.')
                }
              >
                Unpair
              </Button>
            ) : null}
          </div>
        </div>
      </Card>

      <Card className="mt-4">
        <h2 className="text-2xl font-bold text-navy-dark">Second Internal Drive Mirror</h2>
        <p className="mt-2 text-lg text-slate-700">Optional. Keep another copy on a second drive inside this computer, such as D:\Local65B-Backup.</p>
        <label className="mt-3 flex min-h-12 items-center gap-2 text-base font-semibold">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={mirrorEnabled}
            onChange={(event) => setMirrorEnabled(event.target.checked)}
          />
          Keep a second copy on another drive
        </label>
        <div className="mt-3">
          <Field label="Mirror folder">
            <TextInput value={mirrorPath} onChange={(event) => setMirrorPath(event.target.value)} placeholder="D:\Local65B-Backup" />
          </Field>
        </div>
        <div className="mt-3">
          <Button
            type="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await api.updateMirror(mirrorEnabled, mirrorEnabled ? mirrorPath.trim() || null : null);
              }, 'Second drive mirror saved.')
            }
          >
            Save mirror settings
          </Button>
        </div>
      </Card>

      <Card className="mt-4">
        <h2 className="text-2xl font-bold text-navy-dark">Recent Sync History</h2>
        {!status?.history || status.history.length === 0 ? (
          <p className="mt-2 text-lg">No sync history yet.</p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {status.history.map((entry) => (
              <li key={`${entry.timestamp}-${entry.target}`} className="rounded-xl border border-slate-300 p-3">
                <p className="font-bold">
                  {formatWhen(entry.timestamp)} · {entry.target === 'usb' ? 'USB drive' : 'Second drive'} ·{' '}
                  {entry.status === 'ok' ? 'Copied' : 'Problem'}
                </p>
                <p className="text-base text-slate-700">
                  {entry.copied} copied, {entry.archived} archived
                  {entry.message ? ` · ${entry.message}` : ''}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
