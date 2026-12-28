import { lazy, Suspense, useMemo, type ComponentType } from 'react';

type RemoteSettingsComponent = ComponentType;
import { Card } from './ui';

const remoteModules = import.meta.glob<{
  default?: ComponentType;
  RemoteAccessSettings?: ComponentType;
}>('./RemoteAccessSettings.tsx');

function RemoteAccessFallback() {
  return (
    <Card>
      <h2 className="text-2xl font-bold text-navy-dark">Remote access</h2>
      <p className="mt-2 text-lg text-slate-700">
        Phone sign-in and remote access settings will appear in this section when that part of the program is
        connected. Grievance files stay on this computer.
      </p>
    </Card>
  );
}

export function RemoteAccessSlot() {
  const loader = useMemo(() => Object.values(remoteModules)[0], []);
  const Settings = useMemo(() => {
    if (!loader) {
      return null;
    }
    return lazy(async (): Promise<{ default: RemoteSettingsComponent }> => {
      const mod = await loader();
      const component = mod.RemoteAccessSettings ?? mod.default;
      if (!component) {
        return { default: RemoteAccessFallback };
      }
      return { default: component };
    });
  }, [loader]);

  if (!Settings) {
    return <RemoteAccessFallback />;
  }

  return (
    <Suspense fallback={<p className="text-lg">Loading remote access settings…</p>}>
      <Settings />
    </Suspense>
  );
}
