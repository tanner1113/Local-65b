import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { CopierInboxItem, PdfDocument } from '@gfs/shared';
import { AppError, NotFoundError } from '../../errors.js';
import type { AppContext } from '../../context.js';
import { fileBytesIntoStorage } from '../filing.js';
import { isInboxFilename, mimeFromFilename } from '../pdf/images.js';
import { ensureDir, trashDir, trashItemDir } from '../paths.js';
import { sanitizeWindowsName } from '../sanitize.js';
import { filenameFromInboxId, inboxIdFromFilename, uniqueInboxFilename } from './ids.js';

export interface InboxFileRequest {
  cabinet: string;
  drawer: string;
  file: string;
  filename?: string;
  appendToFilename?: string;
  createIfMissing?: boolean;
}

export class InboxService {
  constructor(private readonly ctx: AppContext) {}

  get inboxPath(): string | null {
    return this.ctx.settings.copierInboxPath;
  }

  list(): CopierInboxItem[] {
    const dir = this.requireInboxPath(false);
    if (!dir || !fs.existsSync(dir)) {
      return [];
    }
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && isInboxFilename(entry.name) && !entry.name.startsWith('.'))
      .map((entry) => this.toItem(dir, entry.name))
      .sort((a, b) => a.detectedAt.localeCompare(b.detectedAt) || a.filename.localeCompare(b.filename));
  }

  get(id: string): CopierInboxItem {
    const dir = this.requireInboxPath(true);
    const filename = filenameFromInboxId(id);
    const abs = this.resolveInboxFile(dir, filename);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      throw new NotFoundError(`Inbox item "${filename}" was not found`);
    }
    return this.toItem(dir, filename);
  }

  preview(id: string): { item: CopierInboxItem; stream: fs.ReadStream } {
    const item = this.get(id);
    return { item, stream: fs.createReadStream(item.absolutePath) };
  }

  async saveAssembledPdf(bytes: Buffer, filename: string): Promise<CopierInboxItem> {
    const dir = this.requireInboxPath(true);
    ensureDir(dir);
    const safe = sanitizeWindowsName(filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`, {
      allowPdfExtension: true,
    });
    const unique = uniqueInboxFilename(dir, safe, (abs) => fs.existsSync(abs));
    const abs = path.join(dir, unique);
    fs.writeFileSync(abs, bytes);
    return this.toItem(dir, unique);
  }

  async fileIntoCabinet(id: string, request: InboxFileRequest): Promise<PdfDocument> {
    const item = this.get(id);
    const bytes = fs.readFileSync(item.absolutePath);
    const filename =
      request.filename ??
      (item.filename.toLowerCase().endsWith('.pdf')
        ? item.filename
        : `${path.parse(item.filename).name}.pdf`);
    const document = await fileBytesIntoStorage(
      this.ctx.storage,
      {
        cabinet: request.cabinet,
        drawer: request.drawer,
        file: request.file,
        filename,
        appendToFilename: request.appendToFilename,
        createIfMissing: request.createIfMissing,
      },
      bytes,
      item.filename,
    );
    fs.unlinkSync(item.absolutePath);
    return document;
  }

  delete(id: string): { ok: true } {
    const item = this.get(id);
    if (this.ctx.maybeStorage) {
      this.moveToSafeTrash(item);
    }
    if (fs.existsSync(item.absolutePath)) {
      fs.unlinkSync(item.absolutePath);
    }
    return { ok: true };
  }

  private moveToSafeTrash(item: CopierInboxItem): void {
    const root = this.ctx.maybeStorage?.rootPath;
    if (!root) {
      return;
    }
    const id = randomUUID();
    const itemDir = trashItemDir(root, id);
    const contentDir = path.join(itemDir, 'content');
    ensureDir(contentDir);
    ensureDir(trashDir(root));
    const storedName = sanitizeWindowsName(item.filename);
    fs.copyFileSync(item.absolutePath, path.join(contentDir, storedName));
    const meta = {
      id,
      itemType: 'document' as const,
      name: item.filename,
      originalRelativePath: `Inbox/${item.filename}`,
      deletedAt: new Date().toISOString(),
      storedName,
    };
    fs.writeFileSync(path.join(itemDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
  }

  private toItem(dir: string, filename: string): CopierInboxItem {
    const abs = path.join(dir, filename);
    const stat = fs.statSync(abs);
    const detected = stat.birthtimeMs > 0 ? stat.birthtime : stat.mtime;
    return {
      id: inboxIdFromFilename(filename),
      filename,
      absolutePath: abs,
      sizeBytes: stat.size,
      detectedAt: detected.toISOString(),
      mimeType: mimeFromFilename(filename),
    };
  }

  private requireInboxPath(required: true): string;
  private requireInboxPath(required: false): string | null;
  private requireInboxPath(required: boolean): string | null {
    const dir = this.inboxPath;
    if (!dir) {
      if (required) {
        throw new AppError(409, 'INBOX_NOT_CONFIGURED', 'Choose a Copier Inbox folder in Settings first.');
      }
      return null;
    }
    return dir;
  }

  private resolveInboxFile(dir: string, filename: string): string {
    const abs = path.resolve(dir, filename);
    const relative = path.relative(path.resolve(dir), abs);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new NotFoundError('Inbox item was not found');
    }
    return abs;
  }
}
