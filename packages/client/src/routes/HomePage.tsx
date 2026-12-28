import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Cabinet, Drawer, GrievanceFile } from '@gfs/shared';
import { api, errorMessage } from '../api/client';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { GrievanceFileView } from '../components/GrievanceFileView';
import { useHallStatus } from '../components/HallStatus';
import { Button, Card, Field, Notice, PageTitle, StatusBadge, TextInput } from '../components/ui';
import { fileHref } from '../lib/format';

type TrashTarget =
  | { kind: 'cabinet'; name: string }
  | { kind: 'drawer'; name: string }
  | { kind: 'file'; name: string };

export function HomePage() {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const cabinet = params.cabinet;
  const drawer = params.drawer;
  const file = params.file;
  const openDoc = searchParams.get('doc');
  const { settings } = useHallStatus();
  const rootPath = settings?.rootPath ?? null;

  const [cabinets, setCabinets] = useState<Cabinet[]>([]);
  const [drawers, setDrawers] = useState<Drawer[]>([]);
  const [files, setFiles] = useState<GrievanceFile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [trashTarget, setTrashTarget] = useState<TrashTarget | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      if (!cabinet) {
        setCabinets(await api.listCabinets());
      } else if (!drawer) {
        setDrawers(await api.listDrawers(cabinet));
      } else if (!file) {
        setFiles(await api.listFiles(cabinet, drawer));
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cabinet, drawer, file, rootPath]);

  const createItem = async () => {
    const name = createName.trim();
    if (!name) return;
    setBusy(true);
    setError(null);
    try {
      if (!cabinet) {
        const created = await api.createCabinet(name);
        navigate(fileHref(created.name));
      } else if (!drawer) {
        const created = await api.createDrawer(cabinet, name);
        navigate(fileHref(cabinet, created.name));
      } else {
        const created = await api.createFile(cabinet, drawer, name);
        navigate(fileHref(cabinet, drawer, created.name));
      }
      setCreateOpen(false);
      setCreateName('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const saveRename = async () => {
    if (!renameTarget) return;
    const name = renameValue.trim();
    if (!name) return;
    setBusy(true);
    setError(null);
    try {
      if (!cabinet) {
        const renamed = await api.renameCabinet(renameTarget, name);
        setRenameTarget(null);
        await load();
        if (cabinet === renameTarget) navigate(fileHref(renamed.name));
      } else if (!drawer) {
        await api.renameDrawer(cabinet, renameTarget, name);
        setRenameTarget(null);
        await load();
      } else {
        await api.renameFile(cabinet, drawer, renameTarget, name);
        setRenameTarget(null);
        await load();
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmTrash = async () => {
    if (!trashTarget) return;
    setBusy(true);
    setError(null);
    try {
      if (trashTarget.kind === 'cabinet') {
        await api.trashCabinet(trashTarget.name);
      } else if (trashTarget.kind === 'drawer' && cabinet) {
        await api.trashDrawer(cabinet, trashTarget.name);
      } else if (trashTarget.kind === 'file' && cabinet && drawer) {
        await api.trashFile(cabinet, drawer, trashTarget.name);
      }
      setTrashTarget(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
      setTrashTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const createLabel = !cabinet ? 'New Cabinet' : !drawer ? 'New Drawer' : 'New File';

  return (
    <div>
      <nav aria-label="Filing path" className="mb-4 flex flex-wrap items-center gap-2 text-base font-semibold">
        <Link to="/" className="text-navy underline">
          All Cabinets
        </Link>
        {cabinet ? (
          <>
            <span aria-hidden="true">→</span>
            <Link to={fileHref(cabinet)} className="text-navy underline">
              {cabinet}
            </Link>
          </>
        ) : null}
        {cabinet && drawer ? (
          <>
            <span aria-hidden="true">→</span>
            <Link to={fileHref(cabinet, drawer)} className="text-navy underline">
              {drawer}
            </Link>
          </>
        ) : null}
        {cabinet && drawer && file ? (
          <>
            <span aria-hidden="true">→</span>
            <span>{file}</span>
          </>
        ) : null}
      </nav>

      {file && cabinet && drawer ? (
        <GrievanceFileView
          cabinet={cabinet}
          drawer={drawer}
          fileName={file}
          initialDocument={openDoc}
          onRenamed={(name) => navigate(fileHref(cabinet, drawer, name))}
          onTrashed={() => navigate(fileHref(cabinet, drawer))}
        />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <PageTitle
              title={!cabinet ? 'Filing Cabinets' : !drawer ? cabinet : drawer}
              detail={
                !cabinet
                  ? 'Open a Cabinet, then a Drawer, then a File. Every grievance stays in a regular folder on this computer.'
                  : !drawer
                    ? 'Open a Drawer to see the Files inside.'
                    : 'Open a File to read PDFs, add pages, or fill in grievance details.'
              }
            />
            <Button type="button" onClick={() => setCreateOpen(true)}>
              {createLabel}
            </Button>
          </div>

          {error ? <Notice tone="error">{error}</Notice> : null}
          {loading ? <p className="text-lg">Loading…</p> : null}

          {createOpen ? (
            <Card className="mb-4">
              <Field label={createLabel.replace('New ', '') + ' name'}>
                <TextInput value={createName} onChange={(event) => setCreateName(event.target.value)} autoFocus />
              </Field>
              <div className="mt-3 flex gap-2">
                <Button type="button" onClick={() => void createItem()} disabled={busy}>
                  Create
                </Button>
                <Button type="button" tone="secondary" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
              </div>
            </Card>
          ) : null}

          {renameTarget ? (
            <Card className="mb-4">
              <Field label="New name">
                <TextInput value={renameValue} onChange={(event) => setRenameValue(event.target.value)} />
              </Field>
              <div className="mt-3 flex gap-2">
                <Button type="button" onClick={() => void saveRename()} disabled={busy}>
                  Save name
                </Button>
                <Button type="button" tone="secondary" onClick={() => setRenameTarget(null)}>
                  Cancel
                </Button>
              </div>
            </Card>
          ) : null}

          {!cabinet ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {cabinets.length === 0 && !loading ? (
                <Card>
                  <p className="text-lg">No Cabinets yet. Create the first one to start filing.</p>
                </Card>
              ) : null}
              {cabinets.map((item) => (
                <Card key={item.name} className="border-navy">
                  <Link to={fileHref(item.name)} className="block">
                    <div className="mb-3 h-3 rounded-full bg-navy" />
                    <h2 className="text-2xl font-bold text-navy-dark">{item.name}</h2>
                    <p className="mt-1 text-base text-slate-700">
                      {item.drawerCount} {item.drawerCount === 1 ? 'Drawer' : 'Drawers'}
                    </p>
                  </Link>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" onClick={() => navigate(fileHref(item.name))}>
                      Open
                    </Button>
                    <Button
                      type="button"
                      tone="secondary"
                      onClick={() => {
                        setRenameTarget(item.name);
                        setRenameValue(item.name);
                      }}
                    >
                      Rename
                    </Button>
                    <Button type="button" tone="danger" onClick={() => setTrashTarget({ kind: 'cabinet', name: item.name })}>
                      Move to Trash
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          ) : null}

          {cabinet && !drawer ? (
            <div className="grid gap-3">
              {drawers.length === 0 && !loading ? (
                <Card>
                  <p className="text-lg">No Drawers in this Cabinet yet.</p>
                </Card>
              ) : null}
              {drawers.map((item) => (
                <Card key={item.name} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <Link to={fileHref(cabinet, item.name)} className="min-w-0 flex-1">
                    <div className="mb-2 h-8 rounded-lg bg-steel" />
                    <h2 className="text-2xl font-bold text-navy-dark">{item.name}</h2>
                    <p className="text-base text-slate-700">
                      {item.fileCount} {item.fileCount === 1 ? 'File' : 'Files'}
                    </p>
                  </Link>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" onClick={() => navigate(fileHref(cabinet, item.name))}>
                      Open
                    </Button>
                    <Button
                      type="button"
                      tone="secondary"
                      onClick={() => {
                        setRenameTarget(item.name);
                        setRenameValue(item.name);
                      }}
                    >
                      Rename
                    </Button>
                    <Button type="button" tone="danger" onClick={() => setTrashTarget({ kind: 'drawer', name: item.name })}>
                      Move to Trash
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          ) : null}

          {cabinet && drawer && !file ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {files.length === 0 && !loading ? (
                <Card>
                  <p className="text-lg">No Files in this Drawer yet.</p>
                </Card>
              ) : null}
              {files.map((item) => (
                <Card key={item.name} className="border-manila-dark bg-manila">
                  <Link to={fileHref(cabinet, drawer, item.name)} className="block">
                    <p className="text-sm font-bold uppercase tracking-wide text-navy">File</p>
                    <h2 className="mt-1 text-2xl font-bold text-navy-dark">{item.name}</h2>
                    {item.metadata.grievanceNumber ? (
                      <p className="mt-2 text-base font-semibold">Grievance #{item.metadata.grievanceNumber}</p>
                    ) : null}
                    {item.metadata.grievantName ? <p className="text-base">{item.metadata.grievantName}</p> : null}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <StatusBadge status={item.metadata.status} />
                      <span className="text-base font-semibold">
                        {item.documentCount} {item.documentCount === 1 ? 'PDF' : 'PDFs'}
                      </span>
                    </div>
                  </Link>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" onClick={() => navigate(fileHref(cabinet, drawer, item.name))}>
                      Open
                    </Button>
                    <Button
                      type="button"
                      tone="secondary"
                      onClick={() => {
                        setRenameTarget(item.name);
                        setRenameValue(item.name);
                      }}
                    >
                      Rename
                    </Button>
                    <Button type="button" tone="danger" onClick={() => setTrashTarget({ kind: 'file', name: item.name })}>
                      Move to Trash
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          ) : null}
        </>
      )}

      <ConfirmDialog
        open={trashTarget !== null}
        title="Move to Safe Trash?"
        message={
          trashTarget
            ? `${trashTarget.name} will move to Safe Trash. You can restore it later.`
            : ''
        }
        confirmLabel="Move to Trash"
        danger
        busy={busy}
        onConfirm={() => void confirmTrash()}
        onCancel={() => setTrashTarget(null)}
      />
    </div>
  );
}
