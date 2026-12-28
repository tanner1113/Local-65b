import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context.js';

/**
 * Mount point for the scan-pdf-ocr worker.
 *
 * Register here:
 * - Copier Inbox list/preview/file routes
 * - PDF create / append / rotate / packet export
 * - Windows WIA scanner jobs
 * - Background OCR queue consumer using:
 *     ctx.events.onDocumentNeedsOcr(...)
 *     ctx.updateDocumentOcrText(relativePath, text)
 *     ctx.storage.listDocumentsNeedingOcr()
 *
 * Suggested route prefixes:
 * - /api/inbox
 * - /api/pdf
 * - /api/scanner
 * - /api/ocr
 */
export async function registerScanPdfOcr(app: FastifyInstance, ctx: AppContext): Promise<void> {
  void app;
  void ctx;
}
