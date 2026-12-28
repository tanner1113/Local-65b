import Tesseract from 'tesseract.js';
import { isMockOcr } from './extract.js';

export const MOCK_OCR_TEXT = 'LOCAL65B MOCK OCR overtime equalization scan text';

export class OcrEngine {
  private worker: Tesseract.Worker | null = null;
  private starting: Promise<Tesseract.Worker> | null = null;

  async recognize(images: Buffer[]): Promise<string> {
    if (images.length === 0) {
      return '';
    }
    if (isMockOcr()) {
      return MOCK_OCR_TEXT;
    }
    const worker = await this.getWorker();
    const parts: string[] = [];
    for (const image of images) {
      const result = await worker.recognize(image);
      const text = result.data.text?.trim();
      if (text) parts.push(text);
    }
    return parts.join('\n\n').trim();
  }

  async close(): Promise<void> {
    this.starting = null;
    if (this.worker) {
      const worker = this.worker;
      this.worker = null;
      try {
        await worker.terminate();
      } catch {
        // Worker may already be gone during shutdown.
      }
    }
  }

  private async getWorker(): Promise<Tesseract.Worker> {
    if (this.worker) return this.worker;
    if (!this.starting) {
      this.starting = Tesseract.createWorker('eng', 1, {
        logger: () => undefined,
        errorHandler: () => undefined,
      })
        .then((worker) => {
          this.worker = worker;
          return worker;
        })
        .finally(() => {
          this.starting = null;
        });
    }
    return this.starting;
  }
}
