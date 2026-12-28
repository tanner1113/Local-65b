import { PhoneScanner } from './PhoneScanner';
import type { PairInfo } from '../api/types';

export interface PhoneScannerProps {
  mode: 'phone';
  pairInfo: PairInfo | null;
  localUrls: string[];
  remoteUrl: string | null;
  qrDataUrl: string | null;
}

export function PhoneScanSlot(_props: PhoneScannerProps) {
  return <PhoneScanner />;
}
