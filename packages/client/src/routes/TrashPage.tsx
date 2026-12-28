import { useEffect, useState } from 'react';
import type { SafeTrashItem } from '@gfs/shared';
import { api, errorMessage } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Button, Card, Notice, PageTitle } from '../components/ui';
import { formatWhen, originalLocationLabel, trashKindLabel } from '../lib/format';

export function TrashPage() {
  const [items, setItems] = useState<SafeTrashItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [foreverItem, setForeverItem] = useState<SafeTrashItem | null>(null);

  const load = async () => {
    try {
      setItems(await api.listTrash());
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const restore = async (item: SafeTrashItem) => {
    setBusyId(item.id);
    setError(null);
    try {
      await api.restoreTrash(item.id);
      setNotice(`${item.name} is back in its original place.`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const deleteForever = async () => {
    if (!foreverItem) return;
    setBusyId(foreverItem.id);
    try {
      await api.deleteTrashForever(foreverItem.id);
      setNotice(`${foreverItem.name} was deleted forever.`);
      setForeverItem(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <PageTitle
        title="Safe Trash"
        detail="Deleted Cabinets, Drawers, Files, and PDFs wait here. Restore puts them back where they were."
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="ok">{notice}</Notice> : null}
      <div className="mt-4 grid gap-3">
        {items.length === 0 ? (
          <Card>
            <p className="text-lg">Safe Trash is empty.</p>
          </Card>
        ) : null}
        {items.map((item) => (
          <Card key={item.id} className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-sm font-bold uppercase tracking-wide text-steel">{trashKindLabel(item.itemType)}</p>
              <h2 className="text-2xl font-bold text-navy-dark">{item.name}</h2>
              <p className="mt-1 text-base text-slate-700">Original place: {originalLocationLabel(item.originalRelativePath)}</p>
              <p className="text-base text-slate-700">Deleted {formatWhen(item.deletedAt)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" tone="ok" onClick={() => void restore(item)} disabled={busyId === item.id}>
                Restore
              </Button>
              <Button type="button" tone="danger" onClick={() => setForeverItem(item)} disabled={busyId === item.id}>
                Delete Forever
              </Button>
            </div>
          </Card>
        ))}
      </div>
      <ConfirmDialog
        open={foreverItem !== null}
        title="Delete forever?"
        message={
          foreverItem
            ? `${foreverItem.name} will be gone for good. This cannot be undone.`
            : ''
        }
        confirmLabel="Delete Forever"
        danger
        busy={busyId !== null}
        onConfirm={() => void deleteForever()}
        onCancel={() => setForeverItem(null)}
      />
    </div>
  );
}
