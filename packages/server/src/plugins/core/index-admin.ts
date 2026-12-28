import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context.js';
import { AppError } from '../../errors.js';

export async function registerIndexRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.post('/api/index/rebuild', async () => ctx.rebuildIndexFromDisk());

  app.get('/api/ocr/pending', async () => ({
    documents: ctx.storage.listDocumentsNeedingOcr(),
  }));

  app.put('/api/ocr/text', async (request) => {
    const body = request.body as { relativePath?: string; text?: string };
    if (!body?.relativePath || typeof body.text !== 'string') {
      throw new AppError(400, 'VALIDATION_ERROR', 'relativePath and text are required');
    }
    ctx.updateDocumentOcrText(body.relativePath, body.text);
    return { ok: true, relativePath: body.relativePath };
  });
}
