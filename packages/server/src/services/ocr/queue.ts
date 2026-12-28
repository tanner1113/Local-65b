import fs from 'node:fs';
import type { OcrQueueItem } from '@gfs/shared';
import type { AppContext } from '../../context.js';
import { OcrEngine } from './engine.js';
import { extractPdfContent, isMockOcr } from './extract.js';

export interface OcrStatus {
  running: boolean;
  pendingCount: number;
  processedCount: number;
  failedCount: number;
  currentDocument: string | null;
}

export class OcrQueue {
  private readonly pending: OcrQueueItem[] = [];
  private readonly seen = new Set<string>();
  private running = false;
  private stopped = false;
  private processedCount = 0;
  private failedCount = 0;
  private currentDocument: string | null = null;
  private pumpPromise: Promise<void> | null = null;
  private unsubscribe: (() => void) | null = null;
  private readonly engine = new OcrEngine();

  constructor(private readonly ctx: AppContext) {}

  start(): void {
    this.unsubscribe = this.ctx.events.onDocumentNeedsOcr((item) => {
      this.enqueue(item);
    });
    this.enqueueExisting();
  }

  status(): OcrStatus {
    return {
      running: this.running,
      pendingCount: this.pendingCount(),
      processedCount: this.processedCount,
      failedCount: this.failedCount,
      currentDocument: this.currentDocument,
    };
  }

  runNow(): { started: boolean; pendingCount: number } {
    this.enqueueExisting();
    const pendingCount = this.pendingCount();
    void this.pump();
    return { started: true, pendingCount };
  }

  async idle(): Promise<void> {
    while (this.running || this.pending.length > 0) {
      await this.pump();
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }

  async close(): Promise<void> {
    this.stopped = true;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.pending.length = 0;
    this.seen.clear();
    if (this.pumpPromise) {
      await this.pumpPromise.catch(() => undefined);
    }
    await this.engine.close();
  }

  private enqueue(item: OcrQueueItem): void {
    if (this.stopped) return;
    if (this.seen.has(item.relativePath) && this.pending.some((entry) => entry.relativePath === item.relativePath)) {
      return;
    }
    this.seen.add(item.relativePath);
    this.pending.push(item);
    void this.pump();
  }

  private enqueueExisting(): void {
    const storage = this.ctx.maybeStorage;
    if (!storage) return;
    for (const relativePath of storage.listDocumentsNeedingOcr()) {
      this.enqueue({
        relativePath,
        absolutePath: `${storage.rootPath}/${relativePath}`,
        queuedAt: new Date().toISOString(),
      });
    }
  }

  private pendingCount(): number {
    const listed = this.ctx.maybeStorage?.listDocumentsNeedingOcr().length ?? 0;
    return Math.max(listed, this.pending.length + (this.running ? 1 : 0));
  }

  private async pump(): Promise<void> {
    if (this.stopped) return;
    if (this.pumpPromise) {
      await this.pumpPromise;
      if (!this.stopped && this.pending.length > 0) {
        await this.pump();
      }
      return;
    }
    this.pumpPromise = this.drain();
    try {
      await this.pumpPromise;
    } finally {
      this.pumpPromise = null;
    }
    if (!this.stopped && this.pending.length > 0) {
      await this.pump();
    }
  }

  private async drain(): Promise<void> {
    if (this.running || this.stopped) return;
    this.running = true;
    try {
      while (!this.stopped && this.pending.length > 0) {
        const item = this.pending.shift();
        if (!item) break;
        this.currentDocument = item.relativePath;
        try {
          await this.process(item);
          this.processedCount += 1;
        } catch {
          this.failedCount += 1;
        } finally {
          this.seen.delete(item.relativePath);
          this.currentDocument = null;
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async process(item: OcrQueueItem): Promise<void> {
    const storage = this.ctx.maybeStorage;
    if (!storage) return;
    if (storage.index.documentHasOcr(item.relativePath)) {
      return;
    }
    if (!fs.existsSync(item.absolutePath)) {
      throw new Error('Document is missing');
    }

    const bytes = fs.readFileSync(item.absolutePath);
    let text = '';
    try {
      const extracted = await extractPdfContent(bytes);
      if (extracted.usedEmbeddedText) {
        text = extracted.text;
      } else if (extracted.pageImages.length > 0) {
        text = await this.engine.recognize(extracted.pageImages);
      } else if (isMockOcr()) {
        text = await this.engine.recognize([bytes]);
      } else {
        text = extracted.text;
      }
    } catch {
      if (isMockOcr()) {
        text = await this.engine.recognize([bytes]);
      } else {
        throw new Error('OCR failed');
      }
    }

    if (storage.index.documentHasOcr(item.relativePath)) {
      return;
    }
    this.ctx.updateDocumentOcrText(item.relativePath, text || '');
  }
}
