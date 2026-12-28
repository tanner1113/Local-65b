import { useEffect, useMemo, useRef, useState } from 'react';
import type { Cabinet, Drawer, GrievanceFile } from '@gfs/shared';
import { remoteApi } from '../api/remote';

interface CropInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface ScanPageItem {
  id: string;
  file: File;
  previewUrl: string;
  rotation: number;
  enhance: boolean;
  crop: CropInsets;
}

const EMPTY_CROP: CropInsets = { top: 0, right: 0, bottom: 0, left: 0 };

function newId(): string {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function loadBitmap(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return await createImageBitmap(file);
  }
}

function applyEnhance(image: ImageData): void {
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
    const contrasted = Math.max(0, Math.min(255, (gray - 128) * 1.7 + 128));
    const value = contrasted > 168 ? 255 : 0;
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
  }
}

async function renderPage(page: ScanPageItem): Promise<Blob> {
  const bitmap = await loadBitmap(page.file);
  const rotation = ((page.rotation % 360) + 360) % 360;
  const swapped = rotation === 90 || rotation === 270;
  const sourceWidth = swapped ? bitmap.height : bitmap.width;
  const sourceHeight = swapped ? bitmap.width : bitmap.height;

  const rotated = document.createElement('canvas');
  rotated.width = sourceWidth;
  rotated.height = sourceHeight;
  const rotatedCtx = rotated.getContext('2d');
  if (!rotatedCtx) {
    throw new Error('This phone cannot prepare the photo.');
  }
  rotatedCtx.translate(sourceWidth / 2, sourceHeight / 2);
  rotatedCtx.rotate((rotation * Math.PI) / 180);
  rotatedCtx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  bitmap.close();

  const left = Math.round((page.crop.left / 100) * sourceWidth);
  const right = Math.round((page.crop.right / 100) * sourceWidth);
  const top = Math.round((page.crop.top / 100) * sourceHeight);
  const bottom = Math.round((page.crop.bottom / 100) * sourceHeight);
  const cropWidth = Math.max(8, sourceWidth - left - right);
  const cropHeight = Math.max(8, sourceHeight - top - bottom);

  const output = document.createElement('canvas');
  output.width = cropWidth;
  output.height = cropHeight;
  const outputCtx = output.getContext('2d');
  if (!outputCtx) {
    throw new Error('This phone cannot prepare the photo.');
  }
  outputCtx.drawImage(rotated, left, top, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
  if (page.enhance) {
    const pixels = outputCtx.getImageData(0, 0, cropWidth, cropHeight);
    applyEnhance(pixels);
    outputCtx.putImageData(pixels, 0, 0);
  }

  const blob = await new Promise<Blob | null>((resolve) => output.toBlob(resolve, 'image/jpeg', 0.9));
  if (!blob) {
    throw new Error('Could not save that page.');
  }
  return blob;
}

export function PhoneScanner() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [pages, setPages] = useState<ScanPageItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [destination, setDestination] = useState<'inbox' | 'file'>('inbox');
  const [cabinets, setCabinets] = useState<Cabinet[]>([]);
  const [drawers, setDrawers] = useState<Drawer[]>([]);
  const [files, setFiles] = useState<GrievanceFile[]>([]);
  const [cabinet, setCabinet] = useState('');
  const [drawer, setDrawer] = useState('');
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selected = pages.find((page) => page.id === selectedId) ?? pages[0] ?? null;

  useEffect(() => {
    return () => {
      for (const page of pages) {
        URL.revokeObjectURL(page.previewUrl);
      }
    };
    // Revoke previews only when the scanner unmounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (destination !== 'file') {
      return;
    }
    remoteApi
      .listCabinets()
      .then(setCabinets)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load cabinets.'));
  }, [destination]);

  useEffect(() => {
    if (!cabinet) {
      setDrawers([]);
      return;
    }
    remoteApi
      .listDrawers(cabinet)
      .then(setDrawers)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load drawers.'));
  }, [cabinet]);

  useEffect(() => {
    if (!cabinet || !drawer) {
      setFiles([]);
      return;
    }
    remoteApi
      .listFiles(cabinet, drawer)
      .then(setFiles)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load files.'));
  }, [cabinet, drawer]);

  useEffect(() => {
    if (!selected) {
      return;
    }
    let cancelled = false;
    renderPage(selected)
      .then((blob) => {
        if (cancelled) {
          return;
        }
        const nextUrl = URL.createObjectURL(blob);
        setPages((current) =>
          current.map((page) => {
            if (page.id !== selected.id) {
              return page;
            }
            URL.revokeObjectURL(page.previewUrl);
            return { ...page, previewUrl: nextUrl };
          }),
        );
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not preview that page.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selected?.id, selected?.rotation, selected?.enhance, selected?.crop.top, selected?.crop.right, selected?.crop.bottom, selected?.crop.left]);

  const canSend = useMemo(() => {
    if (pages.length === 0 || busy) {
      return false;
    }
    if (destination === 'inbox') {
      return true;
    }
    return Boolean(cabinet && drawer && fileName);
  }, [pages.length, busy, destination, cabinet, drawer, fileName]);

  function addFiles(list: FileList | null) {
    if (!list || list.length === 0) {
      return;
    }
    const added = Array.from(list).map((file) => ({
      id: newId(),
      file,
      previewUrl: URL.createObjectURL(file),
      rotation: 0,
      enhance: false,
      crop: { ...EMPTY_CROP },
    }));
    setPages((current) => [...current, ...added]);
    setSelectedId(added[0]?.id ?? null);
    setMessage(null);
    setError(null);
  }

  function updateSelected(patch: Partial<ScanPageItem>) {
    if (!selected) {
      return;
    }
    setPages((current) => current.map((page) => (page.id === selected.id ? { ...page, ...patch } : page)));
  }

  function moveSelected(direction: -1 | 1) {
    if (!selected) {
      return;
    }
    setPages((current) => {
      const index = current.findIndex((page) => page.id === selected.id);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) {
        return current;
      }
      const copy = [...current];
      const [item] = copy.splice(index, 1);
      if (!item) {
        return current;
      }
      copy.splice(nextIndex, 0, item);
      return copy;
    });
  }

  function removeSelected() {
    if (!selected) {
      return;
    }
    URL.revokeObjectURL(selected.previewUrl);
    setPages((current) => {
      const next = current.filter((page) => page.id !== selected.id);
      setSelectedId(next[0]?.id ?? null);
      return next;
    });
  }

  async function sendPages() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const form = new FormData();
      for (const [index, page] of pages.entries()) {
        const blob = await renderPage(page);
        form.append('files', blob, `page-${index + 1}.jpg`);
      }
      form.append('filename', `Phone-scan-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.pdf`);
      form.append('enhance', 'false');
      if (destination === 'inbox') {
        form.append('sendToInbox', 'true');
      } else {
        form.append('sendToInbox', 'false');
        form.append('cabinet', cabinet);
        form.append('drawer', drawer);
        form.append('file', fileName);
        form.append('createIfMissing', 'false');
      }
      await remoteApi.uploadPhoneScan(form);
      for (const page of pages) {
        URL.revokeObjectURL(page.previewUrl);
      }
      setPages([]);
      setSelectedId(null);
      setMessage(
        destination === 'inbox'
          ? 'Pages sent to the Copier Inbox. An Officer or Steward can file them next.'
          : 'Pages saved into the grievance File.',
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not send the pages. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-lg space-y-4">
      <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Phone scanner</p>
        <h1 className="mt-2 text-3xl font-bold text-slate-900">Scan pages</h1>
        <p className="mt-2 text-lg text-slate-700">
          Take a photo of each page. You can turn, crop, and darken the page before sending it to the union hall computer.
        </p>
        <input
          ref={inputRef}
          className="hidden"
          type="file"
          accept="image/*"
          capture="environment"
          multiple
          onChange={(event) => {
            addFiles(event.target.files);
            event.target.value = '';
          }}
        />
        <button
          type="button"
          className="mt-4 min-h-14 w-full rounded-xl bg-slate-900 px-4 text-xl font-semibold text-white"
          onClick={() => inputRef.current?.click()}
        >
          Take Photo / Add Page
        </button>
      </div>

      {pages.length > 0 ? (
        <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-sm">
          <div className="flex gap-2 overflow-x-auto pb-2">
            {pages.map((page, index) => (
              <button
                key={page.id}
                type="button"
                className={`min-h-12 shrink-0 rounded-lg px-3 text-base font-semibold ${
                  selected?.id === page.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-800'
                }`}
                onClick={() => setSelectedId(page.id)}
              >
                Page {index + 1}
              </button>
            ))}
          </div>

          {selected ? (
            <>
              <img
                src={selected.previewUrl}
                alt="Current page preview"
                className="mt-3 max-h-96 w-full rounded-xl border border-slate-200 object-contain bg-slate-50"
              />
              <div className="mt-4 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  className="min-h-14 rounded-xl bg-slate-100 px-3 text-lg font-semibold"
                  onClick={() => updateSelected({ rotation: (selected.rotation + 90) % 360 })}
                >
                  Turn page
                </button>
                <button
                  type="button"
                  className={`min-h-14 rounded-xl px-3 text-lg font-semibold ${
                    selected.enhance ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-800'
                  }`}
                  onClick={() => updateSelected({ enhance: !selected.enhance })}
                >
                  {selected.enhance ? 'Black & white on' : 'Black & white'}
                </button>
                <button
                  type="button"
                  className="min-h-14 rounded-xl bg-slate-100 px-3 text-lg font-semibold"
                  onClick={() => moveSelected(-1)}
                >
                  Move earlier
                </button>
                <button
                  type="button"
                  className="min-h-14 rounded-xl bg-slate-100 px-3 text-lg font-semibold"
                  onClick={() => moveSelected(1)}
                >
                  Move later
                </button>
              </div>
              <button
                type="button"
                className="mt-3 min-h-14 w-full rounded-xl bg-red-50 px-3 text-lg font-semibold text-red-800"
                onClick={removeSelected}
              >
                Remove this page
              </button>

              <div className="mt-5 space-y-3">
                <p className="text-base font-semibold text-slate-800">Crop edges</p>
                {(['top', 'bottom', 'left', 'right'] as const).map((edge) => (
                  <label key={edge} className="block text-base text-slate-700">
                    {edge[0]!.toUpperCase() + edge.slice(1)} {selected.crop[edge]}%
                    <input
                      className="mt-1 w-full"
                      type="range"
                      min={0}
                      max={40}
                      value={selected.crop[edge]}
                      onChange={(event) =>
                        updateSelected({
                          crop: { ...selected.crop, [edge]: Number(event.target.value) },
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-sm">
        <p className="text-base font-semibold text-slate-800">Where should these pages go?</p>
        <button
          type="button"
          className={`mt-3 min-h-14 w-full rounded-xl px-4 text-lg font-semibold ${
            destination === 'inbox' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-800'
          }`}
          onClick={() => setDestination('inbox')}
        >
          Send to Copier Inbox (Recommended)
        </button>
        <button
          type="button"
          className={`mt-3 min-h-14 w-full rounded-xl px-4 text-lg font-semibold ${
            destination === 'file' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-800'
          }`}
          onClick={() => setDestination('file')}
        >
          Choose Cabinet / Drawer / File
        </button>

        {destination === 'file' ? (
          <div className="mt-4 space-y-3">
            <label className="block text-base font-semibold">
              Cabinet
              <select
                className="mt-1 min-h-14 w-full rounded-xl border border-slate-400 px-3 text-lg"
                value={cabinet}
                onChange={(event) => {
                  setCabinet(event.target.value);
                  setDrawer('');
                  setFileName('');
                }}
              >
                <option value="">Choose a cabinet</option>
                {cabinets.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-base font-semibold">
              Drawer
              <select
                className="mt-1 min-h-14 w-full rounded-xl border border-slate-400 px-3 text-lg"
                value={drawer}
                onChange={(event) => {
                  setDrawer(event.target.value);
                  setFileName('');
                }}
              >
                <option value="">Choose a drawer</option>
                {drawers.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-base font-semibold">
              File
              <select
                className="mt-1 min-h-14 w-full rounded-xl border border-slate-400 px-3 text-lg"
                value={fileName}
                onChange={(event) => setFileName(event.target.value)}
              >
                <option value="">Choose a file</option>
                {files.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : null}

        <button
          type="button"
          disabled={!canSend}
          className="mt-4 min-h-14 w-full rounded-xl bg-emerald-700 px-4 text-xl font-semibold text-white disabled:bg-slate-400"
          onClick={() => void sendPages()}
        >
          {busy ? 'Sending…' : 'Send pages'}
        </button>
        {message ? <p className="mt-3 rounded-xl bg-emerald-50 px-4 py-3 text-base text-emerald-900">{message}</p> : null}
        {error ? (
          <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-base font-semibold text-red-800" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </section>
  );
}
