import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, errorMessage, isFeatureUnavailable } from '../api/client';
import type { PairInfo, ScannerDevice, ScannerPagePreview } from '../api/types';
import { emptyDestination, FilingDestination, type FilingDestinationValue } from '../components/FilingDestination';
import { PhoneScanSlot } from '../components/PhoneScanSlot';
import { Button, Card, Field, Notice, PageTitle, SelectInput, TextInput, UnavailableNotice } from '../components/ui';
import { ensurePdfName } from '../lib/format';
import { useIsMobile } from '../lib/hooks';

type ScanTab = 'printer' | 'phone' | 'upload';

interface LocalPage {
  id: string;
  file: File;
  previewUrl: string;
  rotation: number;
}

export function ScanPage() {
  const [params] = useSearchParams();
  const isMobile = useIsMobile();
  const phoneMode = params.get('mode') === 'phone' || isMobile;
  const [tab, setTab] = useState<ScanTab>(params.get('mode') === 'phone' || isMobile ? 'phone' : 'printer');

  return (
    <div>
      <PageTitle title="Scan" detail="Scan from the printer, use a phone, or upload photos and PDFs." />
      {phoneMode && params.get('mode') === 'phone' ? (
        <PhoneTab forcePhone />
      ) : (
        <>
          <div className="mb-4 grid gap-2 sm:grid-cols-3">
            <TabButton active={tab === 'printer'} onClick={() => setTab('printer')} label="Scan from Printer" />
            <TabButton active={tab === 'phone'} onClick={() => setTab('phone')} label="Scan with Phone" />
            <TabButton active={tab === 'upload'} onClick={() => setTab('upload')} label="Upload Photos or PDFs" />
          </div>
          {tab === 'printer' ? <PrinterTab /> : null}
          {tab === 'phone' ? <PhoneTab forcePhone={phoneMode} /> : null}
          {tab === 'upload' ? <UploadTab /> : null}
        </>
      )}
    </div>
  );
}

function TabButton({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-14 rounded-2xl px-4 py-3 text-lg font-bold ${active ? 'bg-navy text-white' : 'bg-white text-navy-dark border-2 border-slate-300'}`}
    >
      {label}
    </button>
  );
}

function PrinterTab() {
  const [devices, setDevices] = useState<ScannerDevice[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [source, setSource] = useState<'flatbed' | 'feeder'>('flatbed');
  const [colorMode, setColorMode] = useState<'color' | 'bw'>('color');
  const [jobId, setJobId] = useState<string | null>(null);
  const [pages, setPages] = useState<Array<ScannerPagePreview & { rotation: number }>>([]);
  const [destination, setDestination] = useState<FilingDestinationValue>(emptyDestination());
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mockMode, setMockMode] = useState(false);

  useEffect(() => {
    api
      .scannerDevices()
      .then((response) => {
        setDevices(response.devices);
        setDeviceId(response.devices[0]?.id ?? '');
        setMockMode(response.mockMode);
        setUnavailable(false);
      })
      .catch((err: unknown) => {
        if (isFeatureUnavailable(err)) {
          setUnavailable(true);
        } else {
          setError(errorMessage(err));
        }
      });
  }, []);

  const scanPage = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await api.scannerScan({
        deviceId: deviceId || undefined,
        source,
        colorMode,
      });
      setJobId(response.job.id);
      setPages((current) => [
        ...current,
        ...response.pages.map((page) => ({ ...page, rotation: 0 })),
      ]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const movePage = (index: number, direction: -1 | 1) => {
    const next = index + direction;
    if (next < 0 || next >= pages.length) return;
    const copy = [...pages];
    const current = copy[index];
    const swap = copy[next];
    if (!current || !swap) return;
    copy[index] = swap;
    copy[next] = current;
    setPages(copy);
  };

  const save = async () => {
    if (!jobId) return;
    if (!destination.cabinet.trim() || !destination.drawer.trim() || !destination.file.trim()) {
      setError('Choose a Cabinet, Drawer, and File before saving.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api.saveScannerJob(jobId, {
        cabinet: destination.cabinet.trim(),
        drawer: destination.drawer.trim(),
        file: destination.file.trim(),
        filename: ensurePdfName(destination.filename || 'scan'),
        pages: pages.map((page) => ({ pageId: page.pageId, rotation: page.rotation })),
        appendToFilename: destination.appendToFilename || undefined,
        createIfMissing: true,
      });
      setNotice(`Saved ${result.document.filename}.`);
      setPages([]);
      setJobId(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (unavailable) {
    return (
      <UnavailableNotice
        title="Printer scanning is not connected yet"
        detail="You can still upload photos or PDFs, or file scans from the Copier Inbox."
      />
    );
  }

  return (
    <Card>
      <h2 className="text-2xl font-bold text-navy-dark">Scan from Printer (Windows WIA)</h2>
      {mockMode ? <p className="mt-2 text-base text-slate-700">Practice scanner mode is on for this computer.</p> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="ok">{notice}</Notice> : null}
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <Field label="Scanner">
          <SelectInput value={deviceId} onChange={(event) => setDeviceId(event.target.value)}>
            {devices.length === 0 ? <option value="">No scanner found</option> : null}
            {devices.map((device) => (
              <option key={device.id} value={device.id}>
                {device.name}
              </option>
            ))}
          </SelectInput>
        </Field>
        <Field label="Paper">
          <div className="flex gap-2">
            <Button type="button" tone={source === 'flatbed' ? 'primary' : 'secondary'} onClick={() => setSource('flatbed')}>
              Flatbed
            </Button>
            <Button type="button" tone={source === 'feeder' ? 'primary' : 'secondary'} onClick={() => setSource('feeder')}>
              Feeder
            </Button>
          </div>
        </Field>
        <Field label="Color">
          <div className="flex gap-2">
            <Button type="button" tone={colorMode === 'color' ? 'primary' : 'secondary'} onClick={() => setColorMode('color')}>
              Color
            </Button>
            <Button type="button" tone={colorMode === 'bw' ? 'primary' : 'secondary'} onClick={() => setColorMode('bw')}>
              Black and white
            </Button>
          </div>
        </Field>
      </div>
      <div className="mt-4">
        <Button type="button" onClick={() => void scanPage()} disabled={busy}>
          {busy ? 'Scanning…' : 'Scan Page'}
        </Button>
      </div>
      {pages.length > 0 ? (
        <div className="mt-5 grid gap-3">
          <h3 className="text-xl font-bold">Pages</h3>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {pages.map((page, index) => (
              <li key={page.pageId} className="rounded-xl border border-slate-300 bg-paper p-3">
                <img
                  src={page.previewUrl || api.scannerPageUrl(page.pageId)}
                  alt={`Page ${index + 1}`}
                  className="mx-auto max-h-48 object-contain"
                  style={{ transform: `rotate(${page.rotation}deg)` }}
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    tone="secondary"
                    onClick={() =>
                      setPages((current) =>
                        current.map((item) =>
                          item.pageId === page.pageId ? { ...item, rotation: (item.rotation + 90) % 360 } : item,
                        ),
                      )
                    }
                  >
                    Rotate 90
                  </Button>
                  <Button type="button" tone="secondary" onClick={() => movePage(index, -1)}>
                    Move Up
                  </Button>
                  <Button type="button" tone="secondary" onClick={() => movePage(index, 1)}>
                    Move Down
                  </Button>
                  <Button
                    type="button"
                    tone="danger"
                    onClick={() => setPages((current) => current.filter((item) => item.pageId !== page.pageId))}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <FilingDestination value={destination} onChange={setDestination} />
          <Button type="button" onClick={() => void save()} disabled={busy || pages.length === 0}>
            Save to File
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

function PhoneTab({ forcePhone }: { forcePhone: boolean }) {
  const [info, setInfo] = useState<PairInfo | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .pairInfo()
      .then((response) => {
        setInfo(response);
        setUnavailable(false);
      })
      .catch((err: unknown) => {
        if (isFeatureUnavailable(err)) {
          setUnavailable(true);
        } else {
          setError(errorMessage(err));
        }
      });
  }, []);

  const slotProps = useMemo(
    () => ({
      mode: 'phone' as const,
      pairInfo: info,
      localUrls: info?.localUrls ?? [],
      remoteUrl: info?.remoteUrl ?? null,
      qrDataUrl: info?.qrDataUrl ?? null,
    }),
    [info],
  );

  return (
    <div className="grid gap-4">
      {forcePhone ? <PhoneScanSlot {...slotProps} /> : null}
      <Card>
        <h2 className="text-2xl font-bold text-navy-dark">Scan with Phone</h2>
        <p className="mt-2 text-lg text-slate-700">
          Open the camera on a phone, scan the code, and the phone can send pages to this computer.
        </p>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {unavailable ? (
          <p className="mt-3 text-lg">Phone pairing is not connected yet. You can still upload photos from the phone.</p>
        ) : null}
        {info ? (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <img src={info.qrDataUrl} alt="QR code to open phone scanning" className="mx-auto h-56 w-56 rounded-xl border border-slate-300 bg-white p-2" />
              {info.remoteQrDataUrl ? (
                <img
                  src={info.remoteQrDataUrl}
                  alt="QR code for remote phone scanning"
                  className="mx-auto mt-3 h-40 w-40 rounded-xl border border-slate-300 bg-white p-2"
                />
              ) : null}
            </div>
            <div className="grid gap-2">
              <p className="text-base font-bold">On the union hall Wi-Fi</p>
              {info.localUrls.map((url) => (
                <a key={url} href={url} className="break-all text-base font-semibold text-navy underline">
                  {url}
                </a>
              ))}
              {info.remoteUrl ? (
                <>
                  <p className="mt-2 text-base font-bold">Away from the hall</p>
                  <a href={info.remoteUrl} className="break-all text-base font-semibold text-navy underline">
                    {info.remoteUrl}
                  </a>
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </Card>
      {!forcePhone ? <PhoneScanSlot {...slotProps} /> : null}
    </div>
  );
}

function UploadTab() {
  const [pages, setPages] = useState<LocalPage[]>([]);
  const [enhance, setEnhance] = useState(false);
  const [sendToInbox, setSendToInbox] = useState(false);
  const [destination, setDestination] = useState<FilingDestinationValue>(emptyDestination());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    return () => {
      for (const page of pages) {
        URL.revokeObjectURL(page.previewUrl);
      }
    };
    // Revoke previews when leaving the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addFiles = (list: FileList | File[]) => {
    const next = Array.from(list).map((file) => ({
      id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(16).slice(2)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      rotation: 0,
    }));
    setPages((current) => [...current, ...next]);
  };

  const movePage = (index: number, direction: -1 | 1) => {
    const next = index + direction;
    if (next < 0 || next >= pages.length) return;
    const copy = [...pages];
    const current = copy[index];
    const swap = copy[next];
    if (!current || !swap) return;
    copy[index] = swap;
    copy[next] = current;
    setPages(copy);
  };

  const save = async () => {
    if (pages.length === 0) {
      setError('Add at least one photo or PDF.');
      return;
    }
    if (!sendToInbox && (!destination.cabinet.trim() || !destination.drawer.trim() || !destination.file.trim())) {
      setError('Choose a Cabinet, Drawer, and File, or send the PDF to the Copier Inbox.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      for (const page of pages) {
        body.append('files', page.file);
      }
      body.append('rotations', JSON.stringify(pages.map((page) => page.rotation)));
      body.append('enhance', enhance ? 'true' : 'false');
      body.append('createIfMissing', 'true');
      body.append('sendToInbox', sendToInbox ? 'true' : 'false');
      if (!sendToInbox) {
        body.append('cabinet', destination.cabinet.trim());
        body.append('drawer', destination.drawer.trim());
        body.append('file', destination.file.trim());
        body.append('filename', ensurePdfName(destination.filename || pages[0]?.file.name || 'upload'));
        if (destination.appendToFilename) {
          body.append('appendToFilename', destination.appendToFilename);
        }
      }
      const result = await api.fromImages(body);
      setNotice(result.inboxItem ? 'Saved to the Copier Inbox.' : `Saved ${result.document?.filename ?? 'the PDF'}.`);
      for (const page of pages) {
        URL.revokeObjectURL(page.previewUrl);
      }
      setPages([]);
    } catch (err) {
      if (isFeatureUnavailable(err)) {
        setError('Photo upload is not connected yet. You can still upload a finished PDF from inside a File.');
      } else {
        setError(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <h2 className="text-2xl font-bold text-navy-dark">Upload Photos or PDFs</h2>
      <div
        className={`mt-4 rounded-2xl border-4 border-dashed p-8 text-center ${dragOver ? 'border-navy bg-manila' : 'border-slate-400 bg-paper'}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          addFiles(event.dataTransfer.files);
        }}
      >
        <p className="text-xl font-bold text-navy-dark">Drop photos or PDFs here</p>
        <p className="mt-2 text-base text-slate-700">You can also choose files from this computer or phone.</p>
        <label className="mt-4 inline-flex min-h-12 cursor-pointer items-center justify-center rounded-xl bg-navy px-4 py-2 text-base font-bold text-white">
          Choose files
          <input
            type="file"
            accept="image/*,application/pdf"
            multiple
            className="sr-only"
            onChange={(event) => {
              if (event.target.files) addFiles(event.target.files);
              event.target.value = '';
            }}
          />
        </label>
      </div>

      {error ? (
        <div className="mt-4">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}
      {notice ? (
        <div className="mt-4">
          <Notice tone="ok">{notice}</Notice>
        </div>
      ) : null}

      {pages.length > 0 ? (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {pages.map((page, index) => (
            <li key={page.id} className="rounded-xl border border-slate-300 bg-white p-3">
              {page.file.type.startsWith('image/') ? (
                <img
                  src={page.previewUrl}
                  alt={page.file.name}
                  className="mx-auto max-h-48 object-contain"
                  style={{
                    transform: `rotate(${page.rotation}deg)`,
                    filter: enhance ? 'contrast(1.25) grayscale(0.15)' : undefined,
                  }}
                />
              ) : (
                <p className="py-8 text-center font-bold">{page.file.name}</p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  type="button"
                  tone="secondary"
                  onClick={() =>
                    setPages((current) =>
                      current.map((item) => (item.id === page.id ? { ...item, rotation: (item.rotation + 90) % 360 } : item)),
                    )
                  }
                >
                  Rotate 90
                </Button>
                <Button type="button" tone="secondary" onClick={() => movePage(index, -1)}>
                  Move Up
                </Button>
                <Button type="button" tone="secondary" onClick={() => movePage(index, 1)}>
                  Move Down
                </Button>
                <Button
                  type="button"
                  tone="danger"
                  onClick={() => {
                    URL.revokeObjectURL(page.previewUrl);
                    setPages((current) => current.filter((item) => item.id !== page.id));
                  }}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-4 grid gap-3">
        <label className="flex min-h-12 items-center gap-2 text-base font-semibold">
          <input type="checkbox" className="h-5 w-5" checked={enhance} onChange={(event) => setEnhance(event.target.checked)} />
          Make pages easier to read
        </label>
        <label className="flex min-h-12 items-center gap-2 text-base font-semibold">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={sendToInbox}
            onChange={(event) => setSendToInbox(event.target.checked)}
          />
          Send to Copier Inbox instead of a File
        </label>
        {!sendToInbox ? <FilingDestination value={destination} onChange={setDestination} showFilename={false} /> : null}
        {!sendToInbox ? (
          <Field label="PDF name">
            <TextInput
              value={destination.filename}
              onChange={(event) => setDestination({ ...destination, filename: event.target.value })}
              placeholder="scan.pdf"
            />
          </Field>
        ) : null}
        <Button type="button" onClick={() => void save()} disabled={busy}>
          {busy ? 'Saving…' : 'Save PDF'}
        </Button>
      </div>
    </Card>
  );
}
