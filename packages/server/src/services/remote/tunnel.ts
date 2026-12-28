import { execFile } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface TunnelStatus {
  tailscaleInstalled: boolean;
  tailscaleIp: string | null;
  cloudflaredInstalled: boolean;
  configuredRemoteUrl: string | null;
}

async function commandOutput(command: string, args: string[]): Promise<string | null> {
  try {
    const result = await execFileAsync(command, args, {
      timeout: 2500,
      windowsHide: true,
    });
    return `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
  } catch {
    return null;
  }
}

async function commandAvailable(command: string, versionArgs: string[]): Promise<boolean> {
  const output = await commandOutput(command, versionArgs);
  if (output !== null) {
    return true;
  }
  const lookup = process.platform === 'win32' ? 'where' : 'which';
  const found = await commandOutput(lookup, [command]);
  return Boolean(found);
}

function tailscaleIpFromInterfaces(): string | null {
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    if (!entries) {
      continue;
    }
    for (const entry of entries) {
      if (entry.family !== 'IPv4' || entry.internal) {
        continue;
      }
      const parts = entry.address.split('.').map(Number);
      const first = parts[0];
      const second = parts[1];
      if (first === 100 && second !== undefined && second >= 64 && second <= 127) {
        return entry.address;
      }
    }
  }
  return null;
}

export async function readTunnelStatus(configuredRemoteUrl: string | null): Promise<TunnelStatus> {
  const [tailscaleInstalled, cloudflaredInstalled, cliIp] = await Promise.all([
    commandAvailable('tailscale', ['version']),
    commandAvailable('cloudflared', ['--version']),
    commandOutput('tailscale', ['ip', '-4']),
  ]);

  const cliAddress = cliIp?.split(/\s+/).find((part) => /^\d+\.\d+\.\d+\.\d+$/.test(part)) ?? null;
  const tailscaleIp = cliAddress ?? tailscaleIpFromInterfaces();

  return {
    tailscaleInstalled: tailscaleInstalled || Boolean(tailscaleIp),
    tailscaleIp,
    cloudflaredInstalled,
    configuredRemoteUrl,
  };
}
