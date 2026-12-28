import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ensureDir } from '../paths.js';

export interface RemoteAuthSidecar {
  sessionSecret: string;
  localhostBypass: boolean;
}

const DEFAULT_SIDECAR: Omit<RemoteAuthSidecar, 'sessionSecret'> = {
  localhostBypass: true,
};

export function remoteAuthSidecarPath(configPath: string): string {
  return path.join(path.dirname(configPath), 'remote-auth.json');
}

export class RemoteAuthStore {
  constructor(private readonly filePath: string) {}

  get path(): string {
    return this.filePath;
  }

  load(): RemoteAuthSidecar {
    if (!fs.existsSync(this.filePath)) {
      const created = this.createFresh();
      this.write(created);
      return created;
    }
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<RemoteAuthSidecar>;
      if (typeof raw.sessionSecret === 'string' && raw.sessionSecret.length >= 32) {
        return {
          sessionSecret: raw.sessionSecret,
          localhostBypass: raw.localhostBypass !== false,
        };
      }
    } catch {
      // Fall through and mint a new secret if the sidecar is unreadable.
    }
    const created = this.createFresh();
    this.write(created);
    return created;
  }

  setLocalhostBypass(enabled: boolean): RemoteAuthSidecar {
    const current = this.load();
    const next = { ...current, localhostBypass: enabled };
    this.write(next);
    return next;
  }

  private createFresh(): RemoteAuthSidecar {
    return {
      sessionSecret: randomBytes(32).toString('hex'),
      ...DEFAULT_SIDECAR,
    };
  }

  private write(value: RemoteAuthSidecar): void {
    ensureDir(path.dirname(this.filePath));
    fs.writeFileSync(this.filePath, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  }
}
