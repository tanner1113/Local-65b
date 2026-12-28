import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { PdfDocument, ScannerJob } from '@gfs/shared';
import { AppError, NotFoundError } from '../../errors.js';
import type { AppContext } from '../../context.js';
import { fileBytesIntoStorage } from '../filing.js';
import { assemblePdf } from '../pdf/assemble.js';
import { ensureDir } from '../paths.js';
import { renderMockScanPage } from './mock-page.js';
import { isMockScanner, listWiaDevices, scanWia, type WiaDevice } from './wia.js';

export interface ScanRequest {
  deviceId?: string;
  source?: 'flatbed' | 'feeder';
  colorMode?: 'color' | 'grayscale' | 'bw';
  dpi?: number;
}

export interface ScanPageRef {
  pageId: string;
  previewUrl: string;
}

interface StoredPage {
  pageId: string;
  jobId: string;
  filePath: string;
  mimeType: string;
}

interface StoredJob {
  job: ScannerJob;
  pages: StoredPage[];
  dir: string;
}

export class ScannerService {
  private readonly jobs = new Map<string, StoredJob>();
  private readonly pages = new Map<string, StoredPage>();
  private readonly rootDir: string;

  constructor(private readonly ctx: AppContext) {
    this.rootDir = path.join(os.tmpdir(), `gfs-scanner-${process.pid}-${randomUUID()}`);
    ensureDir(this.rootDir);
  }

  mockMode(): boolean {
    return isMockScanner();
  }

  async listDevices(): Promise<{
    available: boolean;
    platform: string;
    mockMode: boolean;
    devices: WiaDevice[];
  }> {
    const mockMode = this.mockMode();
    if (mockMode) {
      return {
        available: true,
        platform: process.platform,
        mockMode: true,
        devices: [
          { id: 'mock-flatbed', name: 'Local 65B Mock Flatbed', type: 'flatbed' },
          { id: 'mock-feeder', name: 'Local 65B Mock Document Feeder', type: 'feeder' },
        ],
      };
    }
    try {
      const devices = await listWiaDevices();
      return {
        available: devices.length > 0,
        platform: process.platform,
        mockMode: false,
        devices,
      };
    } catch {
      return {
        available: false,
        platform: process.platform,
        mockMode: false,
        devices: [],
      };
    }
  }

  async scan(request: ScanRequest): Promise<{ job: ScannerJob; pages: ScanPageRef[] }> {
    const source = request.source ?? 'flatbed';
    const colorMode = request.colorMode ?? 'color';
    const dpi = request.dpi ?? 200;
    const now = new Date().toISOString();
    const jobId = randomUUID();
    const dir = path.join(this.rootDir, jobId);
    ensureDir(dir);

    const job: ScannerJob = {
      id: jobId,
      status: 'scanning',
      source: 'wia',
      pageCount: 0,
      targetRelativePath: null,
      createdAt: now,
      updatedAt: now,
      error: null,
    };
    const stored: StoredJob = { job, pages: [], dir };
    this.jobs.set(jobId, stored);

    try {
      const files = this.mockMode()
        ? await this.scanMock(dir, source, colorMode)
        : await scanWia({
            deviceId: request.deviceId,
            source,
            colorMode,
            dpi,
            outDir: dir,
          });
      if (files.length === 0) {
        throw new AppError(500, 'SCANNER_ERROR', 'The scanner did not return any pages');
      }
      for (const file of files) {
        const pageId = randomUUID();
        const page: StoredPage = {
          pageId,
          jobId,
          filePath: file,
          mimeType: file.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg',
        };
        stored.pages.push(page);
        this.pages.set(pageId, page);
      }
      job.status = 'completed';
      job.pageCount = stored.pages.length;
      job.updatedAt = new Date().toISOString();
      return {
        job,
        pages: stored.pages.map((page) => ({
          pageId: page.pageId,
          previewUrl: `/api/scanner/pages/${page.pageId}`,
        })),
      };
    } catch (error) {
      job.status = 'failed';
      job.error = error instanceof Error ? error.message : 'Scan failed';
      job.updatedAt = new Date().toISOString();
      throw error;
    }
  }

  getPage(pageId: string): StoredPage {
    const page = this.pages.get(pageId);
    if (!page || !fs.existsSync(page.filePath)) {
      throw new NotFoundError('Scanned page preview was not found');
    }
    return page;
  }

  async saveJob(
    jobId: string,
    request: {
      cabinet: string;
      drawer: string;
      file: string;
      filename: string;
      pages: Array<{ pageId: string; rotation?: number }>;
      appendToFilename?: string;
      createIfMissing?: boolean;
    },
  ): Promise<PdfDocument> {
    const stored = this.jobs.get(jobId);
    if (!stored) {
      throw new NotFoundError(`Scanner job "${jobId}" was not found`);
    }
    if (!request.pages.length) {
      throw new AppError(400, 'MISSING_PAGES', 'Choose at least one scanned page to save');
    }

    stored.job.status = 'processing';
    stored.job.updatedAt = new Date().toISOString();

    const sources = request.pages.map((entry) => {
      const page = stored.pages.find((item) => item.pageId === entry.pageId);
      if (!page) {
        throw new NotFoundError(`Scanned page "${entry.pageId}" was not found on this job`);
      }
      return {
        bytes: fs.readFileSync(page.filePath),
        filename: path.basename(page.filePath),
        rotation: entry.rotation ?? 0,
      };
    });

    const pdfBytes = await assemblePdf({ sources });
    const document = await fileBytesIntoStorage(
      this.ctx.storage,
      {
        cabinet: request.cabinet,
        drawer: request.drawer,
        file: request.file,
        filename: request.filename,
        appendToFilename: request.appendToFilename,
        createIfMissing: request.createIfMissing,
      },
      pdfBytes,
      request.filename,
    );

    stored.job.status = 'completed';
    stored.job.targetRelativePath = document.relativePath;
    stored.job.updatedAt = new Date().toISOString();
    this.cleanupJob(jobId);
    return document;
  }

  async close(): Promise<void> {
    for (const jobId of [...this.jobs.keys()]) {
      this.cleanupJob(jobId);
    }
    fs.rmSync(this.rootDir, { recursive: true, force: true });
  }

  private async scanMock(
    dir: string,
    source: 'flatbed' | 'feeder',
    colorMode: 'color' | 'grayscale' | 'bw',
  ): Promise<string[]> {
    const pageCount = source === 'feeder' ? 3 : 1;
    const files: string[] = [];
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const bytes = await renderMockScanPage({ pageNumber, pageCount, source, colorMode });
      const file = path.join(dir, `page-${String(pageNumber).padStart(3, '0')}.png`);
      fs.writeFileSync(file, bytes);
      files.push(file);
    }
    return files;
  }

  private cleanupJob(jobId: string): void {
    const stored = this.jobs.get(jobId);
    if (!stored) return;
    for (const page of stored.pages) {
      this.pages.delete(page.pageId);
    }
    fs.rmSync(stored.dir, { recursive: true, force: true });
    this.jobs.delete(jobId);
  }
}
