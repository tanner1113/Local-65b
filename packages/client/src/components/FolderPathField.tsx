import { useState } from 'react';
import { Button, Field, TextInput } from './ui';

interface FolderPathFieldProps {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export function canPickFolder(): boolean {
  return typeof window !== 'undefined' && typeof window.gfs?.pickFolder === 'function';
}

export function FolderPathField({ label, hint, value, onChange, placeholder }: FolderPathFieldProps) {
  const [busy, setBusy] = useState(false);
  const showBrowse = canPickFolder();

  const browse = async () => {
    if (!window.gfs?.pickFolder) {
      return;
    }
    setBusy(true);
    try {
      const picked = await window.gfs.pickFolder();
      if (picked) {
        onChange(picked);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Field label={label} hint={hint}>
      <div className="flex flex-col gap-2 sm:flex-row">
        <TextInput
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          autoComplete="off"
        />
        {showBrowse ? (
          <Button type="button" tone="secondary" onClick={() => void browse()} disabled={busy}>
            {busy ? 'Opening…' : 'Browse...'}
          </Button>
        ) : null}
      </div>
    </Field>
  );
}
