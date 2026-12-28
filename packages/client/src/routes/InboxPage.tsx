import { useEffect, useState } from 'react';
import type { CopierInboxItem } from '@gfs/shared';
import { api, errorMessage, isFeatureUnavailable } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PdfCanvas } from '../components/PdfCanvas';
import { emptyDestination, FilingDestination, type FilingDestinationValue } from '../components/FilingDestination';
import { useHallStatus } from '../components/HallStatus';
import { Button, Card, Notice, PageTitle, UnavailableNotice } from '../components/ui';
import { ensurePdfName, formatBytes, formatWhen } from '../lib/format';

export function InboxPage() {
  const { refresh } = useHallStatus();
  const [items, setItems] = useState<CopierInboxItem[]>([]);
  const [inboxPath, setInboxPath] = useState<string | null>(null);
  const [watching, setWatching] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [destination, setDestination] = useState<FilingDestinationValue>(emptyDestination());
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);

  const selected = items.find((item) => item.id === selectedId) ?? items[0] ?? null;

  const load = async () => {
    try {
      const response = await api.listInbox();
      setItems(response.items);
      setInboxPath(response.inboxPath);
      setWatching(response.watching);
      setUnavailable(false);
      setError(null);
      setSelectedId((current) => {
        if (current && response.items.some((item) => item.id === current)) {
          return current;
        }
        return response.items[0]?.id ?? null;
      });
    } catch (err) {
      if (isFeatureUnavailable(err)) {
        setUnavailable(true);
      } else {
        setError(errorMessage(err));
      }
    }
  };

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      void load();
    }, 8000);
    return () => window.clearInterval(timer);
  }, []);

  const fileScan = async () => {
    if (!selected) return;
    if (!destination.cabinet.trim() || !destination.drawer.trim() || !destination.file.trim()) {
      setError('Choose a Cabinet, Drawer, and File before filing this scan.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.fileInboxItem(selected.id, {
        cabinet: destination.cabinet.trim(),
        drawer: destination.drawer.trim(),
        file: destination.file.trim(),
        filename: destination.filename.trim() ? ensurePdfName(destination.filename) : undefined,
        appendToFilename: destination.appendToFilename || undefined,
        createIfMissing: true,
      });
      setNotice('Scan filed.');
      setDestination(emptyDestination());
      await load();
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const trashScan = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await api.trashInboxItem(selected.id);
      setTrashOpen(false);
      setNotice('Scan moved to Safe Trash.');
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
        <PageTitle title="Copier Inbox" />
        <UnavailableNotice
          title="Inbox is not connected yet"
          detail="When the copier watcher is turned on, new scans will wait here so you can file them into a Cabinet, Drawer, and File."
        />
      </div>
    );
  }

  const previewIsImage = selected ? selected.mimeType.startsWith('image/') : false;

  return (
    <div>
      <PageTitle
        title="Copier Inbox"
        detail="Scans from the office copier wait here until you file them. Nothing is lost while they wait."
      />
      {inboxPath ? (
        <p className="mb-4 text-base text-slate-700">
          Watching {inboxPath}
          {watching ? '' : ' (not watching right now)'}
        </p>
      ) : (
        <Notice tone="warn">The Copier Inbox folder is not set yet. An officer can set it in Settings.</Notice>
      )}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="ok">{notice}</Notice> : null}

      {items.length === 0 ? (
        <Card className="mt-4">
          <p className="text-lg">No scans waiting. When the copier saves a scan, it will show up here.</p>
        </Card>
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <Card>
            <h2 className="text-xl font-bold text-navy-dark">Waiting scans</h2>
            <ul className="mt-3 grid gap-2">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full rounded-xl border-2 px-3 py-3 text-left ${
                      selected?.id === item.id ? 'border-navy bg-manila' : 'border-slate-300 bg-white'
                    }`}
                  >
                    <span className="block font-bold">{item.filename}</span>
                    <span className="block text-sm text-slate-600">
                      {formatBytes(item.sizeBytes)} · {formatWhen(item.detectedAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>

          {selected ? (
            <div className="grid gap-4 xl:grid-cols-2">
              <Card>
                <h2 className="text-xl font-bold text-navy-dark">Preview</h2>
                <div className="mt-3 min-h-[24rem] overflow-hidden rounded-xl border border-slate-300 bg-slate-100">
                  {previewIsImage ? (
                    <img
                      src={api.inboxPreviewUrl(selected.id)}
                      alt={selected.filename}
                      className="max-h-[36rem] w-full object-contain"
                    />
                  ) : (
                    <PdfCanvas url={api.inboxPreviewUrl(selected.id)} title={selected.filename} />
                  )}
                </div>
              </Card>
              <Card>
                <h2 className="text-xl font-bold text-navy-dark">File This Scan</h2>
                <div className="mt-3">
                  <FilingDestination value={destination} onChange={setDestination} />
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button type="button" onClick={() => void fileScan()} disabled={busy}>
                    File This Scan
                  </Button>
                  <Button type="button" tone="danger" onClick={() => setTrashOpen(true)} disabled={busy}>
                    Move to Trash
                  </Button>
                </div>
              </Card>
            </div>
          ) : null}
        </div>
      )}

      <ConfirmDialog
        open={trashOpen}
        title="Move this scan to Safe Trash?"
        message="You can restore it later if it was a mistake."
        confirmLabel="Move to Trash"
        danger
        busy={busy}
        onConfirm={() => void trashScan()}
        onCancel={() => setTrashOpen(false)}
      />
    </div>
  );
}
