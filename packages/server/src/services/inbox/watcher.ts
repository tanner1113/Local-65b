import fs from 'node:fs';
import path from 'node:path';
import { watch, type FSWatcher } from 'chokidar';
import { ensureDir } from '../paths.js';
import { isInboxFilename } from '../pdf/images.js';

export class InboxWatcher {
  private watcher: FSWatcher | null = null;
  private currentPath: string | null = null;
  private watching = false;

  get isWatching(): boolean {
    return this.watching;
  }

  get watchedPath(): string | null {
    return this.currentPath;
  }

  async bind(inboxPath: string | null): Promise<void> {
    if (inboxPath && this.currentPath === inboxPath && this.watcher) {
      return;
    }
    await this.close();
    if (!inboxPath) {
      return;
    }
    ensureDir(inboxPath);
    this.currentPath = inboxPath;
    this.watcher = watch(inboxPath, {
      ignoreInitial: false,
      depth: 0,
      awaitWriteFinish: {
        stabilityThreshold: 250,
        pollInterval: 50,
      },
      ignored: (watchedPath, stats) => {
        if (!stats?.isFile()) {
          return false;
        }
        const name = path.basename(watchedPath);
        return name.startsWith('.') || name.endsWith('.tmp') || name.endsWith('.part') || !isInboxFilename(name);
      },
    });
    this.watcher.on('ready', () => {
      this.watching = true;
    });
    this.watcher.on('error', () => {
      this.watching = false;
    });
    if (fs.existsSync(inboxPath)) {
      this.watching = true;
    }
  }

  async close(): Promise<void> {
    this.watching = false;
    this.currentPath = null;
    if (this.watcher) {
      const current = this.watcher;
      this.watcher = null;
      await current.close();
    }
  }
}
