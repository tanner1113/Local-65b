import fs from 'node:fs';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context.js';
import { decodeParam, readUpload } from '../../http.js';

export async function registerDocumentRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.get('/api/cabinets/:cabinet/drawers/:drawer/files/:file/documents', async (request) => {
    const params = request.params as { cabinet: string; drawer: string; file: string };
    return ctx.storage.listDocuments(
      decodeParam(params.cabinet),
      decodeParam(params.drawer),
      decodeParam(params.file),
    );
  });

  app.post('/api/cabinets/:cabinet/drawers/:drawer/files/:file/documents', async (request, reply) => {
    const params = request.params as { cabinet: string; drawer: string; file: string };
    const upload = await readUpload(request);
    const doc = ctx.storage.saveDocument(
      decodeParam(params.cabinet),
      decodeParam(params.drawer),
      decodeParam(params.file),
      upload.filename,
      upload.bytes,
    );
    return reply.status(201).send(doc);
  });

  app.get('/api/cabinets/:cabinet/drawers/:drawer/files/:file/documents/:filename/stream', async (request, reply) => {
    const params = request.params as { cabinet: string; drawer: string; file: string; filename: string };
    const abs = ctx.storage.documentAbsolutePath(
      decodeParam(params.cabinet),
      decodeParam(params.drawer),
      decodeParam(params.file),
      decodeParam(params.filename),
    );
    const stat = fs.statSync(abs);
    reply.header('Content-Type', 'application/pdf');
    reply.header('Content-Length', stat.size);
    reply.header('Content-Disposition', `inline; filename="${pathSafe(params.filename)}"`);
    return reply.send(fs.createReadStream(abs));
  });

  app.get('/api/cabinets/:cabinet/drawers/:drawer/files/:file/documents/:filename/download', async (request, reply) => {
    const params = request.params as { cabinet: string; drawer: string; file: string; filename: string };
    const doc = ctx.storage.getDocument(
      decodeParam(params.cabinet),
      decodeParam(params.drawer),
      decodeParam(params.file),
      decodeParam(params.filename),
    );
    const abs = ctx.storage.documentAbsolutePath(doc.cabinet, doc.drawer, doc.file, doc.filename);
    reply.header('Content-Type', 'application/pdf');
    reply.header('Content-Disposition', `attachment; filename="${doc.filename}"`);
    return reply.send(fs.createReadStream(abs));
  });

  app.delete('/api/cabinets/:cabinet/drawers/:drawer/files/:file/documents/:filename', async (request) => {
    const params = request.params as { cabinet: string; drawer: string; file: string; filename: string };
    return ctx.storage.trashDocument(
      decodeParam(params.cabinet),
      decodeParam(params.drawer),
      decodeParam(params.file),
      decodeParam(params.filename),
    );
  });
}

function pathSafe(filename: string): string {
  return decodeParam(filename).replace(/"/g, '');
}
