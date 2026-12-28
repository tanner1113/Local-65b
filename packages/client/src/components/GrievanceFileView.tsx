import { useEffect, useMemo, useState } from 'react';
import { GRIEVANCE_STATUSES, type GrievanceFile, type GrievanceMetadata, type GrievanceStatus, type PdfDocument } from '@gfs/shared';
import { api, errorMessage, isFeatureUnavailable } from '../api/client';
import { downloadBlob, ensurePdfName, formatBytes, printUrl } from '../lib/format';
import { ConfirmDialog } from './ConfirmDialog';
import { PdfViewer } from './PdfViewer';
import { Button, Card, Field, Notice, SelectInput, StatusBadge, TextArea, TextInput } from './ui';

interface GrievanceFileViewProps {
  cabinet: string;
  drawer: string;
  fileName: string;
  initialDocument?: string | null;
  onRenamed: (name: string) => void;
  onTrashed: () => void;
}

export function GrievanceFileView({
  cabinet,
  drawer,
  fileName,
  initialDocument,
  onRenamed,
  onTrashed,
}: GrievanceFileViewProps) {
  const [file, setFile] = useState<GrievanceFile | null>(null);
  const [documents, setDocuments] = useState<PdfDocument[]>([]);
  const [selected, setSelected] = useState<string | null>(initialDocument ?? null);
  const [metadata, setMetadata] = useState<GrievanceMetadata>({});
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [includeCover, setIncludeCover] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState(fileName);
  const [trashTarget, setTrashTarget] = useState<'file' | 'document' | null>(null);
  const [appendOpen, setAppendOpen] = useState(false);
  const [appendFiles, setAppendFiles] = useState<File[]>([]);
  const [appendName, setAppendName] = useState('');
  const [appendToSelected, setAppendToSelected] = useState(true);

  const selectedDoc = useMemo(
    () => documents.find((item) => item.filename === selected) ?? documents[0] ?? null,
    [documents, selected],
  );

  const load = async () => {
    const [nextFile, nextDocs, nextMeta] = await Promise.all([
      api.getFile(cabinet, drawer, fileName),
      api.listDocuments(cabinet, drawer, fileName),
      api.getMetadata(cabinet, drawer, fileName),
    ]);
    setFile(nextFile);
    setDocuments(nextDocs);
    setMetadata(nextMeta);
    setSelected((current) => {
      if (current && nextDocs.some((item) => item.filename === current)) {
        return current;
      }
      if (initialDocument && nextDocs.some((item) => item.filename === initialDocument)) {
        return initialDocument;
      }
      return nextDocs[0]?.filename ?? null;
    });
  };

  useEffect(() => {
    let cancelled = false;
    setError(null);
    load().catch((err: unknown) => {
      if (!cancelled) setError(errorMessage(err));
    });
    return () => {
      cancelled = true;
    };
    // Reload when the open File changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cabinet, drawer, fileName, initialDocument]);

  const uploadPdf = async (list: FileList | null) => {
    const pdf = list?.[0];
    if (!pdf) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await api.uploadDocument(cabinet, drawer, fileName, pdf);
      await load();
      setSelected(saved.filename);
      setNotice(`Saved ${saved.filename}.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const saveDetails = async () => {
    setBusy(true);
    setError(null);
    try {
      const saved = await api.saveMetadata(cabinet, drawer, fileName, cleanMetadata(metadata));
      setMetadata(saved);
      setNotice('Grievance details saved.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const exportPacket = async () => {
    setBusy(true);
    setError(null);
    try {
      const blob = await api.exportPacket({
        cabinet,
        drawer,
        file: fileName,
        includeCoverSheet: includeCover,
      });
      downloadBlob(blob, `${fileName}-packet.pdf`);
      setNotice('Packet downloaded. You can print it from your downloads.');
    } catch (err) {
      if (isFeatureUnavailable(err)) {
        setError('Packet export is not connected yet. You can still open, download, and print each PDF.');
      } else {
        setError(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const appendPages = async () => {
    if (appendFiles.length === 0) {
      setError('Choose photos or a PDF to add.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const onlyPdf = appendFiles.length === 1 && appendFiles[0]?.type === 'application/pdf' && !appendToSelected;
      if (onlyPdf && appendFiles[0]) {
        const saved = await api.uploadDocument(cabinet, drawer, fileName, appendFiles[0]);
        await load();
        setSelected(saved.filename);
      } else {
        const body = new FormData();
        for (const item of appendFiles) {
          body.append('files', item);
        }
        body.append('cabinet', cabinet);
        body.append('drawer', drawer);
        body.append('file', fileName);
        body.append('filename', ensurePdfName(appendName || appendFiles[0]?.name || 'pages'));
        body.append('createIfMissing', 'false');
        if (appendToSelected && selectedDoc) {
          body.append('appendToFilename', selectedDoc.filename);
        }
        const result = await api.fromImages(body);
        await load();
        if (result.document) {
          setSelected(result.document.filename);
        }
      }
      setAppendOpen(false);
      setAppendFiles([]);
      setAppendName('');
      setNotice('Pages saved in this File.');
    } catch (err) {
      if (isFeatureUnavailable(err)) {
        setError('Adding pages from photos is not connected yet. You can still upload a PDF.');
      } else {
        setError(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const confirmTrash = async () => {
    setBusy(true);
    setError(null);
    try {
      if (trashTarget === 'file') {
        await api.trashFile(cabinet, drawer, fileName);
        onTrashed();
        return;
      }
      if (trashTarget === 'document' && selectedDoc) {
        await api.trashDocument(cabinet, drawer, fileName, selectedDoc.filename);
        await load();
        setNotice('PDF moved to Safe Trash.');
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
      setTrashTarget(null);
    }
  };

  const rename = async () => {
    const name = renameValue.trim();
    if (!name) return;
    setBusy(true);
    try {
      const renamed = await api.renameFile(cabinet, drawer, fileName, name);
      setRenameOpen(false);
      onRenamed(renamed.name);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-navy-dark">{file?.name ?? fileName}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusBadge status={metadata.status} />
            {metadata.grievanceNumber ? <span className="text-base font-semibold">#{metadata.grievanceNumber}</span> : null}
            {metadata.grievantName ? <span className="text-base">{metadata.grievantName}</span> : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" tone="secondary" onClick={() => { setRenameValue(fileName); setRenameOpen(true); }}>
            Rename File
          </Button>
          <Button type="button" tone="danger" onClick={() => setTrashTarget('file')}>
            Move File to Trash
          </Button>
        </div>
      </div>

      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="ok">{notice}</Notice> : null}

      <Card className="bg-manila">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-2xl font-bold text-navy-dark">Export Full Grievance Packet</h2>
            <p className="mt-1 text-base text-slate-800">Combine every PDF in this File into one packet for a meeting or hearing.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label className="flex min-h-12 items-center gap-2 text-base font-semibold">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={includeCover}
                onChange={(event) => setIncludeCover(event.target.checked)}
              />
              Include summary cover sheet
            </label>
            <Button type="button" onClick={() => void exportPacket()} disabled={busy || documents.length === 0}>
              Export Full Grievance Packet
            </Button>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 2xl:grid-cols-[18rem_minmax(0,1fr)_20rem]">
        <Card>
          <h2 className="text-xl font-bold text-navy-dark">Documents</h2>
          <div className="mt-3 grid gap-2">
            <label className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-xl bg-navy px-4 py-2 text-base font-bold text-white">
              Upload PDF
              <input
                type="file"
                accept="application/pdf"
                className="sr-only"
                onChange={(event) => {
                  void uploadPdf(event.target.files);
                  event.target.value = '';
                }}
              />
            </label>
            <Button type="button" tone="secondary" onClick={() => setAppendOpen((open) => !open)}>
              Add / Append Pages
            </Button>
          </div>
          {appendOpen ? (
            <div className="mt-3 grid gap-2 rounded-xl border border-slate-300 bg-paper p-3">
              <input
                type="file"
                accept="image/*,application/pdf"
                multiple
                onChange={(event) => setAppendFiles(Array.from(event.target.files ?? []))}
              />
              <TextInput
                value={appendName}
                onChange={(event) => setAppendName(event.target.value)}
                placeholder="New PDF name"
              />
              <label className="flex items-center gap-2 text-base font-semibold">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={appendToSelected}
                  onChange={(event) => setAppendToSelected(event.target.checked)}
                  disabled={!selectedDoc}
                />
                Add to the open PDF
              </label>
              <Button type="button" onClick={() => void appendPages()} disabled={busy}>
                Save pages
              </Button>
            </div>
          ) : null}
          <ul className="mt-4 grid gap-2">
            {documents.length === 0 ? <li className="text-base text-slate-700">No PDFs in this File yet.</li> : null}
            {documents.map((doc) => (
              <li key={doc.filename}>
                <button
                  type="button"
                  onClick={() => setSelected(doc.filename)}
                  className={`w-full rounded-xl border-2 px-3 py-3 text-left ${
                    selectedDoc?.filename === doc.filename ? 'border-navy bg-manila' : 'border-slate-300 bg-white'
                  }`}
                >
                  <span className="block text-base font-bold text-navy-dark">{doc.filename}</span>
                  <span className="block text-sm text-slate-600">{formatBytes(doc.sizeBytes)}</span>
                </button>
              </li>
            ))}
          </ul>
          {selectedDoc ? (
            <div className="mt-4 grid gap-2">
              <Button type="button" tone="secondary" onClick={() => printUrl(api.documentStreamUrl(cabinet, drawer, fileName, selectedDoc.filename))}>
                Print
              </Button>
              <a
                className="inline-flex min-h-12 items-center justify-center rounded-xl border-2 border-navy bg-white px-4 py-2 text-base font-bold text-navy"
                href={api.documentDownloadUrl(cabinet, drawer, fileName, selectedDoc.filename)}
              >
                Download
              </a>
              <Button type="button" tone="danger" onClick={() => setTrashTarget('document')}>
                Move PDF to Trash
              </Button>
            </div>
          ) : null}
        </Card>

        <div>
          {selectedDoc ? (
            <PdfViewer
              title={selectedDoc.filename}
              streamUrl={api.documentStreamUrl(cabinet, drawer, fileName, selectedDoc.filename)}
              downloadUrl={api.documentDownloadUrl(cabinet, drawer, fileName, selectedDoc.filename)}
            />
          ) : (
            <Card>
              <p className="text-lg text-slate-700">Upload a PDF or add pages to see it here.</p>
            </Card>
          )}
        </div>

        <Card>
          <button
            type="button"
            className="flex min-h-12 w-full items-center justify-between text-left text-xl font-bold text-navy-dark"
            onClick={() => setDetailsOpen((open) => !open)}
          >
            Grievance Details
            <span>{detailsOpen ? 'Hide' : 'Show'}</span>
          </button>
          {detailsOpen ? (
            <div className="mt-3 grid gap-3">
              <Field label="Grievance #">
                <TextInput
                  value={metadata.grievanceNumber ?? ''}
                  onChange={(event) => setMetadata({ ...metadata, grievanceNumber: event.target.value })}
                />
              </Field>
              <Field label="Grievant Name">
                <TextInput
                  value={metadata.grievantName ?? ''}
                  onChange={(event) => setMetadata({ ...metadata, grievantName: event.target.value })}
                />
              </Field>
              <Field label="Date Filed">
                <TextInput
                  type="date"
                  value={metadata.dateFiled ?? ''}
                  onChange={(event) => setMetadata({ ...metadata, dateFiled: event.target.value })}
                />
              </Field>
              <Field label="Department">
                <TextInput
                  value={metadata.department ?? ''}
                  onChange={(event) => setMetadata({ ...metadata, department: event.target.value })}
                />
              </Field>
              <Field label="Contract Article">
                <TextInput
                  value={metadata.contractArticle ?? ''}
                  onChange={(event) => setMetadata({ ...metadata, contractArticle: event.target.value })}
                />
              </Field>
              <Field label="Status">
                <SelectInput
                  value={metadata.status ?? ''}
                  onChange={(event) =>
                    setMetadata({
                      ...metadata,
                      status: (event.target.value || undefined) as GrievanceStatus | undefined,
                    })
                  }
                >
                  <option value="">No status yet</option>
                  {GRIEVANCE_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Notes">
                <TextArea
                  value={metadata.notes ?? ''}
                  onChange={(event) => setMetadata({ ...metadata, notes: event.target.value })}
                />
              </Field>
              <Button type="button" onClick={() => void saveDetails()} disabled={busy}>
                Save details
              </Button>
            </div>
          ) : null}
        </Card>
      </div>

      {renameOpen ? (
        <Card>
          <Field label="New File name">
            <TextInput value={renameValue} onChange={(event) => setRenameValue(event.target.value)} />
          </Field>
          <div className="mt-3 flex gap-2">
            <Button type="button" onClick={() => void rename()} disabled={busy}>
              Save name
            </Button>
            <Button type="button" tone="secondary" onClick={() => setRenameOpen(false)}>
              Cancel
            </Button>
          </div>
        </Card>
      ) : null}

      <ConfirmDialog
        open={trashTarget !== null}
        title={trashTarget === 'file' ? 'Move this File to Safe Trash?' : 'Move this PDF to Safe Trash?'}
        message="You can restore it later from Safe Trash."
        confirmLabel="Move to Trash"
        danger
        busy={busy}
        onConfirm={() => void confirmTrash()}
        onCancel={() => setTrashTarget(null)}
      />
    </div>
  );
}

function cleanMetadata(metadata: GrievanceMetadata): GrievanceMetadata {
  const next: GrievanceMetadata = {};
  if (metadata.grievanceNumber?.trim()) next.grievanceNumber = metadata.grievanceNumber.trim();
  if (metadata.grievantName?.trim()) next.grievantName = metadata.grievantName.trim();
  if (metadata.dateFiled?.trim()) next.dateFiled = metadata.dateFiled.trim();
  if (metadata.department?.trim()) next.department = metadata.department.trim();
  if (metadata.contractArticle?.trim()) next.contractArticle = metadata.contractArticle.trim();
  if (metadata.status) next.status = metadata.status;
  if (metadata.notes?.trim()) next.notes = metadata.notes.trim();
  return next;
}
