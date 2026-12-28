import { useState } from 'react';
import { api, errorMessage } from '../api/client';
import { useHallStatus } from './HallStatus';
import { Button, Card, Field, Notice, TextInput } from './ui';

export function SetupWizard() {
  const { settings, refresh } = useHallStatus();
  const [rootPath, setRootPath] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (settings?.rootPath) {
    return null;
  }

  const save = async () => {
    const path = rootPath.trim();
    if (!path) {
      setError('Type the folder where grievance files should live.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.updateSettings({ rootPath: path });
      await refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mb-5 border-manila-dark bg-manila">
      <h2 className="text-2xl font-bold text-navy-dark">Welcome. Choose the filing folder.</h2>
      <p className="mt-2 text-lg text-slate-800">
        Pick one folder on this computer for all Local 65B grievance files. Cabinets, Drawers, and Files will live
        inside that folder. Example: C:\Local65B-Grievances
      </p>
      <div className="mt-4 grid gap-3">
        <Field label="Filing folder">
          <TextInput
            value={rootPath}
            onChange={(event) => setRootPath(event.target.value)}
            placeholder="C:\Local65B-Grievances"
            autoComplete="off"
          />
        </Field>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <div>
          <Button type="button" onClick={() => void save()} disabled={busy}>
            {busy ? 'Saving…' : 'Save filing folder'}
          </Button>
        </div>
      </div>
    </Card>
  );
}
