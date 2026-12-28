import os from 'node:os';
import QRCode from 'qrcode';
import { DEFAULT_SERVER_PORT } from '@gfs/shared';

export const PHONE_SCAN_PATH = '/scan?mode=phone';

export function listLanIPv4Addresses(): string[] {
  const addresses: string[] = [];
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    if (!entries) {
      continue;
    }
    for (const entry of entries) {
      if (entry.internal || entry.family !== 'IPv4') {
        continue;
      }
      if (entry.address.startsWith('169.254.')) {
        continue;
      }
      addresses.push(entry.address);
    }
  }
  return [...new Set(addresses)];
}

export function resolveListenPort(hostHeader: string | undefined, boundPort: number | null): number {
  if (boundPort && boundPort > 0) {
    return boundPort;
  }
  const match = hostHeader?.match(/:(\d+)$/);
  if (match?.[1]) {
    const parsed = Number(match[1]);
    if (Number.isInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }
  const envPort = Number(process.env.GFS_PORT ?? DEFAULT_SERVER_PORT);
  return Number.isInteger(envPort) && envPort > 0 ? envPort : DEFAULT_SERVER_PORT;
}

export function buildLocalUrls(addresses: string[], port: number): string[] {
  return addresses.map((address) => `http://${address}:${port}`);
}

export async function qrDataUrl(target: string): Promise<string> {
  return QRCode.toDataURL(target, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 280,
    color: { dark: '#0f172a', light: '#ffffff' },
  });
}

export function phoneScanUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/$/, '')}${PHONE_SCAN_PATH}`;
}
