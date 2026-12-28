import '@fastify/multipart';
import fs from 'node:fs';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { AppError } from '../../errors.js';
import { decodeParam, parseBody } from '../../http.js';
import { assemblePdf } from '../../services/pdf/assemble.js';
import { buildGrievancePacket } from '../../services/pdf/packet.js';
import { InboxService } from '../../services/inbox/service.js';
import { InboxWatcher } from '../../services/inbox/watcher.js';
import { OcrQueue } from '../../services/ocr/queue.js';
import { ScannerService } from '../../services/scanner/service.js';
import { fileBytesIntoStorage } from '../../services/filing.js';

const inboxFileSchema = z.object({
  cabinet: z.string().trim().min(1),
  drawer: z.string().trim().min(1),
  file: z.string().trim().min(1),
  filename: z.string().trim().min(1).optional(),
  appendToFilename: z.string().trim().min(1).optional(),
  createIfMissing: z.boolean().optional(),
});

const packetSchema = z.object({
  cabinet: z.string().trim().min(1),
  drawer: z.string().trim().min(1),
  file: z.string().trim().min(1),
  filenames: z.array(z.string().trim().min(1)).optional(),
  includeCoverSheet: z.boolean().optional(),
});

const scanSchema = z.object({
  deviceId: z.string().trim().min(1).optional(),
  source: z.enum(['flatbed', 'feeder']).optional(),
  colorMode: z.enum(['color', 'grayscale', 'bw']).optional(),
  dpi: z.number().int().min(75).max(600).optional(),
});

const scannerSaveSchema = z.object({
  cabinet: z.string().trim().min(1),
  drawer: z.string().trim().min(1),
  file: z.string().trim().min(1),
  filename: z.string().trim().min(1),
  pages: z
    .array(
      z.object({
        pageId: z.string().trim().min(1),
        rotation: z.number().optional(),
      }),
    )
    .min(1),
  appendToFilename: z.string().trim().min(1).optional(),
  createIfMissing: z.boolean().optional(),
});

const MULTIPART_LIMITS = {
  limits: {
    files: 50,
    fileSize: 100 * 1024 * 1024,
  },
};

export async function registerScanPdfOcr(app: FastifyInstance, ctx: AppContext): Promise<void> {
  const inbox = new InboxService(ctx);
  const watcher = new InboxWatcher();
  const scanner = new ScannerService(ctx);
  const ocr = new OcrQueue(ctx);

  await watcher.bind(ctx.settings.copierInboxPath);
  ocr.start();

  const unsubscribe = ctx.events.onStorageMutation((event) => {
    if (event.type === 'settings.updated') {
      void watcher.bind(ctx.settings.copierInboxPath);
    }
  });

  app.addHook('onClose', async () => {
    unsubscribe();
    await watcher.close();
    await ocr.close();
    await scanner.close();
  });

  app.get('/api/inbox', async () => ({
    items: inbox.list(),
    inboxPath: inbox.inboxPath,
    watching: watcher.isWatching,
  }));

  app.get('/api/inbox/:id/preview', async (request, reply) => {
    const { id } = request.params as { id: string };
    const preview = inbox.preview(decodeParam(id));
    const stat = fs.statSync(preview.item.absolutePath);
    reply.header('Content-Type', preview.item.mimeType);
    reply.header('Content-Length', stat.size);
    reply.header('Content-Disposition', `inline; filename="${preview.item.filename.replace(/"/g, '')}"`);
    return reply.send(preview.stream);
  });

  app.post('/api/inbox/:id/file', async (request) => {
    const { id } = request.params as { id: string };
    const body = parseBody<z.infer<typeof inboxFileSchema>>(inboxFileSchema, request.body);
    const document = await inbox.fileIntoCabinet(decodeParam(id), body);
    return { document };
  });

  app.delete('/api/inbox/:id', async (request) => {
    const { id } = request.params as { id: string };
    return inbox.delete(decodeParam(id));
  });

  app.post('/api/pdf/from-images', async (request) => {
    const parsed = await readFromImages(request);
    const pdfBytes = await assemblePdf({
      sources: parsed.files,
      rotations: parsed.rotations,
      enhance: parsed.enhance,
    });

    if (parsed.sendToInbox) {
      const inboxItem = await inbox.saveAssembledPdf(pdfBytes, parsed.filename || 'phone-scan.pdf');
      return { inboxItem };
    }

    if (!parsed.cabinet || !parsed.drawer || !parsed.file) {
      throw new AppError(400, 'VALIDATION_ERROR', 'cabinet, drawer, and file are required unless sendToInbox is true');
    }

    const document = await fileBytesIntoStorage(
      ctx.storage,
      {
        cabinet: parsed.cabinet,
        drawer: parsed.drawer,
        file: parsed.file,
        filename: parsed.appendToFilename || parsed.filename || 'scan.pdf',
        appendToFilename: parsed.appendToFilename,
        createIfMissing: parsed.createIfMissing,
      },
      pdfBytes,
      parsed.filename || 'scan.pdf',
    );
    return { document };
  });

  app.post('/api/pdf/packet', async (request, reply) => {
    const body = parseBody<z.infer<typeof packetSchema>>(packetSchema, request.body);
    const packet = await buildGrievancePacket(ctx.storage, body);
    const safeName = packet.downloadName.replace(/"/g, '');
    reply.header('Content-Type', 'application/pdf');
    reply.header('Content-Disposition', `attachment; filename="${safeName}"`);
    return reply.send(packet.bytes);
  });

  app.get('/api/scanner/devices', async () => scanner.listDevices());

  app.post('/api/scanner/scan', async (request) => {
    const body = parseBody<z.infer<typeof scanSchema>>(scanSchema, request.body ?? {});
    return scanner.scan(body);
  });

  app.get('/api/scanner/pages/:pageId', async (request, reply) => {
    const { pageId } = request.params as { pageId: string };
    const page = scanner.getPage(decodeParam(pageId));
    const stat = fs.statSync(page.filePath);
    reply.header('Content-Type', page.mimeType);
    reply.header('Content-Length', stat.size);
    return reply.send(fs.createReadStream(page.filePath));
  });

  app.post('/api/scanner/jobs/:jobId/save', async (request) => {
    const { jobId } = request.params as { jobId: string };
    const body = parseBody<z.infer<typeof scannerSaveSchema>>(scannerSaveSchema, request.body);
    const document = await scanner.saveJob(decodeParam(jobId), body);
    return { document };
  });

  app.get('/api/ocr/status', async () => ocr.status());

  app.post('/api/ocr/run', async () => ocr.runNow());
}

async function readFromImages(request: FastifyRequest): Promise<{
  files: Array<{ bytes: Buffer; filename: string }>;
  cabinet?: string;
  drawer?: string;
  file?: string;
  filename?: string;
  rotations?: number[];
  enhance: boolean;
  appendToFilename?: string;
  createIfMissing: boolean;
  sendToInbox: boolean;
}> {
  if (!request.isMultipart()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Upload images or PDFs as multipart form data');
  }

  const files: Array<{ bytes: Buffer; filename: string }> = [];
  const fields: Record<string, string> = {};

  for await (const part of request.parts(MULTIPART_LIMITS)) {
    if (part.type === 'file') {
      files.push({
        bytes: await part.toBuffer(),
        filename: part.filename || 'upload.bin',
      });
    } else {
      fields[part.fieldname] = String(part.value ?? '');
    }
  }

  if (files.length === 0) {
    throw new AppError(400, 'MISSING_FILE', 'Attach one or more image or PDF files');
  }

  let rotations: number[] | undefined;
  if (fields.rotations) {
    try {
      const parsed = JSON.parse(fields.rotations) as unknown;
      if (!Array.isArray(parsed)) {
        throw new Error('not an array');
      }
      rotations = parsed.map((value) => Number(value));
    } catch {
      throw new AppError(400, 'VALIDATION_ERROR', 'rotations must be a JSON array of numbers');
    }
  }

  return {
    files,
    cabinet: fields.cabinet,
    drawer: fields.drawer,
    file: fields.file,
    filename: fields.filename,
    rotations,
    enhance: parseBool(fields.enhance),
    appendToFilename: fields.appendToFilename || undefined,
    createIfMissing: parseBool(fields.createIfMissing),
    sendToInbox: parseBool(fields.sendToInbox),
  };
}

function parseBool(value: string | undefined): boolean {
  return value === 'true' || value === '1';
}
