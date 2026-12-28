import { lazy, Suspense, useMemo, type ComponentType } from 'react';
import type { PairInfo } from '../api/types';
import { Card } from './ui';

export interface PhoneScannerProps {
  mode: 'phone';
  pairInfo: PairInfo | null;
  localUrls: string[];
  remoteUrl: string | null;
  qrDataUrl: string | null;
}

const phoneScannerModules = import.meta.glob<{
  default?: ComponentType<PhoneScannerProps>;
  PhoneScanner?: ComponentType<PhoneScannerProps>;
}>('./PhoneScanner.tsx');

function PhoneScannerFallback() {
  return (
    <Card className="border-manila-dark bg-manila">
      <h2 className="text-2xl font-bold text-navy-dark">Phone scanning</h2>
      <p className="mt-2 text-lg text-slate-800">
        This phone page is ready for the camera scanner. Until that scanner is connected, take photos with the phone
        camera and use Upload Photos or PDFs, or drop the scans in the Copier Inbox.
      </p>
    </Card>
  );
}

export function PhoneScanSlot(props: PhoneScannerProps) {
  const loader = useMemo(() => Object.values(phoneScannerModules)[0], []);
  const Scanner = useMemo(() => {
    if (!loader) {
      return null;
    }
    return lazy(async (): Promise<{ default: ComponentType<PhoneScannerProps> }> => {
      const mod = await loader();
      const component = mod.PhoneScanner ?? mod.default;
      if (!component) {
        return { default: PhoneScannerFallback as ComponentType<PhoneScannerProps> };
      }
      return { default: component };
    });
  }, [loader]);

  if (!Scanner) {
    return <PhoneScannerFallback />;
  }

  return (
    <Suspense fallback={<p className="text-lg">Opening the phone scanner…</p>}>
      <Scanner {...props} />
    </Suspense>
  );
}
