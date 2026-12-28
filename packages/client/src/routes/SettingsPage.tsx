import { useEffect, useState } from 'react';
import { api, errorMessage, isFeatureUnavailable } from '../api/client';
import type { OcrStatus } from '../api/types';
import { useHallStatus } from '../components/HallStatus';
import { FolderPathField } from '../components/FolderPathField';
import { RemoteAccessSettings } from '../components/RemoteAccessSettings';
import { Button, Card, Notice, PageTitle } from '../components/ui';

export function SettingsPage() {
  const { settings, refresh } = useHallStatus();
  const [rootPath, setRootPath] = useState('');
  const [copierInboxPath, setCopierInboxPath] = useState('');
  const [ocr, setOcr] = useState<OcrStatus | null>(null);
  const [ocrUnavailable, setOcrUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setRootPath(settings?.rootPath ?? '');
    setCopierInboxPath(settings?.copierInboxPath ?? '');
  }, [settings]);

  const loadOcr = async () => {
    try {
      setOcr(await api.ocrStatus());
      setOcrUnavailable(false);
    } catch (err) {
      if (isFeatureUnavailable(err)) {
        try {
          const pending = await api.ocrPending();
          setOcr({
            running: false,
            pendingCount: pending.documents.length,
            processedCount: 0,
            failedCount: 0,
            currentDocument: null,
          });
          setOcrUnavailable(false);
        } catch {
          setOcrUnavailable(true);
        }
      } else {
        setError(errorMessage(err));
      }
    }
  };

  useEffect(() => {
    void loadOcr();
  }, []);

  const saveFolders = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.updateSettings({
        rootPath: rootPath.trim() || null,
        copierInboxPath: copierInboxPath.trim() || null,
      });
      await refresh();
      setNotice('Folders saved.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const rebuild = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.rebuildIndex();
      setNotice(
        `Search is up to date. Found ${countLabel(result.cabinets, 'Cabinet', 'Cabinets')}, ${countLabel(result.drawers, 'Drawer', 'Drawers')}, ${countLabel(result.files, 'File', 'Files')}, and ${countLabel(result.documents, 'PDF', 'PDFs')}.`,
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const runOcr = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.runOcr();
      setNotice(result.started ? 'Reading scanned words now.' : 'Nothing waiting to read.');
      await loadOcr();
    } catch (err) {
      if (isFeatureUnavailable(err)) {
        setNotice('Reading scanned words is not connected yet.');
      } else {
        setError(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageTitle title="Settings" detail="Choose where files live, rebuild Search, and check scanned-word reading." />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="ok">{notice}</Notice> : null}

      <Card className="mt-4">
        <h2 className="text-2xl font-bold text-navy-dark">Folders</h2>
        <div className="mt-4 grid gap-4">
          <FolderPathField
            label="Working Filing Folder"
            hint="Example: C:\Local65B-Grievances"
            value={rootPath}
            onChange={setRootPath}
          />
          <FolderPathField
            label="Copier Inbox Folder"
            hint="The folder the office copier saves scans into. Example: C:\Local65B-Scan-Inbox"
            value={copierInboxPath}
            onChange={setCopierInboxPath}
          />
          <div>
            <Button type="button" onClick={() => void saveFolders()} disabled={busy}>
              Save folders
            </Button>
          </div>
        </div>
      </Card>

      <Card className="mt-4">
        <h2 className="text-2xl font-bold text-navy-dark">Search</h2>
        <p className="mt-2 text-lg text-slate-700">
          Rebuild Search if a File was copied in from File Explorer or Search looks out of date.
        </p>
        <div className="mt-3">
          <Button type="button" onClick={() => void rebuild()} disabled={busy}>
            Rebuild Search Index
          </Button>
        </div>
      </Card>

      <Card className="mt-4">
        <h2 className="text-2xl font-bold text-navy-dark">Reading scanned words</h2>
        <p className="mt-2 text-lg text-slate-700">
          The computer reads the words on each scanned page so Search can find a member name or grievance number.
        </p>
        {ocrUnavailable ? (
          <p className="mt-3 text-base">Word reading status is not available yet.</p>
        ) : ocr ? (
          <ul className="mt-3 grid gap-1 text-base">
            <li>Waiting: {ocr.pendingCount}</li>
            <li>Finished: {ocr.processedCount}</li>
            <li>Could not read: {ocr.failedCount}</li>
            <li>{ocr.running ? 'Reading now' : 'Idle'}</li>
            {ocr.currentDocument ? <li>Current PDF: {ocr.currentDocument}</li> : null}
          </ul>
        ) : (
          <p className="mt-3 text-base">Checking…</p>
        )}
        <div className="mt-3">
          <Button type="button" onClick={() => void runOcr()} disabled={busy}>
            Run OCR Now
          </Button>
        </div>
      </Card>

      <div className="mt-4">
        <RemoteAccessSettings />
      </div>
    </div>
  );
}

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
