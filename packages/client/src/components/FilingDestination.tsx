import { useEffect, useState } from 'react';
import type { Cabinet, Drawer, GrievanceFile, PdfDocument } from '@gfs/shared';
import { api, errorMessage } from '../api/client';
import { Field, SelectInput, TextInput } from './ui';

export interface FilingDestinationValue {
  cabinet: string;
  drawer: string;
  file: string;
  filename: string;
  appendToFilename: string;
}

interface FilingDestinationProps {
  value: FilingDestinationValue;
  onChange: (value: FilingDestinationValue) => void;
  showFilename?: boolean;
  showAppend?: boolean;
}

export function emptyDestination(): FilingDestinationValue {
  return { cabinet: '', drawer: '', file: '', filename: '', appendToFilename: '' };
}

export function FilingDestination({
  value,
  onChange,
  showFilename = true,
  showAppend = true,
}: FilingDestinationProps) {
  const [cabinets, setCabinets] = useState<Cabinet[]>([]);
  const [drawers, setDrawers] = useState<Drawer[]>([]);
  const [files, setFiles] = useState<GrievanceFile[]>([]);
  const [documents, setDocuments] = useState<PdfDocument[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .listCabinets()
      .then((items) => {
        if (!cancelled) setCabinets(items);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!value.cabinet) {
      setDrawers([]);
      return;
    }
    let cancelled = false;
    api
      .listDrawers(value.cabinet)
      .then((items) => {
        if (!cancelled) setDrawers(items);
      })
      .catch(() => {
        if (!cancelled) setDrawers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [value.cabinet]);

  useEffect(() => {
    if (!value.cabinet || !value.drawer) {
      setFiles([]);
      return;
    }
    let cancelled = false;
    api
      .listFiles(value.cabinet, value.drawer)
      .then((items) => {
        if (!cancelled) setFiles(items);
      })
      .catch(() => {
        if (!cancelled) setFiles([]);
      });
    return () => {
      cancelled = true;
    };
  }, [value.cabinet, value.drawer]);

  useEffect(() => {
    if (!showAppend || !value.cabinet || !value.drawer || !value.file) {
      setDocuments([]);
      return;
    }
    let cancelled = false;
    api
      .listDocuments(value.cabinet, value.drawer, value.file)
      .then((items) => {
        if (!cancelled) setDocuments(items);
      })
      .catch(() => {
        if (!cancelled) setDocuments([]);
      });
    return () => {
      cancelled = true;
    };
  }, [showAppend, value.cabinet, value.drawer, value.file]);

  const set = (patch: Partial<FilingDestinationValue>) => onChange({ ...value, ...patch });

  return (
    <div className="grid gap-4">
      {error ? <p className="text-base font-medium text-red-800">{error}</p> : null}
      <Field label="Cabinet" hint="Pick an existing Cabinet or type a new name.">
        <SelectInput
          value={cabinets.some((item) => item.name === value.cabinet) ? value.cabinet : ''}
          onChange={(event) => set({ cabinet: event.target.value, drawer: '', file: '', appendToFilename: '' })}
        >
          <option value="">Type a new Cabinet below</option>
          {cabinets.map((item) => (
            <option key={item.name} value={item.name}>
              {item.name}
            </option>
          ))}
        </SelectInput>
        <div className="mt-2">
          <TextInput
            value={value.cabinet}
            onChange={(event) => set({ cabinet: event.target.value, drawer: '', file: '', appendToFilename: '' })}
            placeholder="Cabinet name"
          />
        </div>
      </Field>
      <Field label="Drawer" hint="Pick an existing Drawer or type a new name.">
        <SelectInput
          value={drawers.some((item) => item.name === value.drawer) ? value.drawer : ''}
          onChange={(event) => set({ drawer: event.target.value, file: '', appendToFilename: '' })}
        >
          <option value="">Type a new Drawer below</option>
          {drawers.map((item) => (
            <option key={item.name} value={item.name}>
              {item.name}
            </option>
          ))}
        </SelectInput>
        <div className="mt-2">
          <TextInput
            value={value.drawer}
            onChange={(event) => set({ drawer: event.target.value, file: '', appendToFilename: '' })}
            placeholder="Drawer name"
          />
        </div>
      </Field>
      <Field label="File" hint="This is the grievance File. Pick one or type a new name.">
        <SelectInput
          value={files.some((item) => item.name === value.file) ? value.file : ''}
          onChange={(event) => set({ file: event.target.value, appendToFilename: '' })}
        >
          <option value="">Type a new File below</option>
          {files.map((item) => (
            <option key={item.name} value={item.name}>
              {item.name}
            </option>
          ))}
        </SelectInput>
        <div className="mt-2">
          <TextInput
            value={value.file}
            onChange={(event) => set({ file: event.target.value, appendToFilename: '' })}
            placeholder="File name, such as 2026-041 - J. Smith"
          />
        </div>
      </Field>
      {showFilename ? (
        <Field label="PDF name" hint="Optional. Leave blank to keep the scanned name.">
          <TextInput
            value={value.filename}
            onChange={(event) => set({ filename: event.target.value })}
            placeholder="01-Initial-Grievance.pdf"
          />
        </Field>
      ) : null}
      {showAppend ? (
        <Field label="Add to an existing PDF" hint="Optional. Choose a PDF already in this File to add these pages to the end.">
          <SelectInput
            value={value.appendToFilename}
            onChange={(event) => set({ appendToFilename: event.target.value })}
          >
            <option value="">Save as a new PDF</option>
            {documents.map((item) => (
              <option key={item.filename} value={item.filename}>
                {item.filename}
              </option>
            ))}
          </SelectInput>
        </Field>
      ) : null}
    </div>
  );
}
