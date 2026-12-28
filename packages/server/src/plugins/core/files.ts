import type { FastifyInstance } from 'fastify';
import { nameBodySchema } from '@gfs/shared';
import type { AppContext } from '../../context.js';
import { decodeParam, parseBody } from '../../http.js';

export async function registerFileRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.get('/api/cabinets/:cabinet/drawers/:drawer/files', async (request) => {
    const { cabinet, drawer } = request.params as { cabinet: string; drawer: string };
    return ctx.storage.listFiles(decodeParam(cabinet), decodeParam(drawer));
  });

  app.post('/api/cabinets/:cabinet/drawers/:drawer/files', async (request, reply) => {
    const { cabinet, drawer } = request.params as { cabinet: string; drawer: string };
    const body = parseBody<{ name: string }>(nameBodySchema, request.body);
    const file = ctx.storage.createFile(decodeParam(cabinet), decodeParam(drawer), body.name);
    return reply.status(201).send(file);
  });

  app.get('/api/cabinets/:cabinet/drawers/:drawer/files/:file', async (request) => {
    const params = request.params as { cabinet: string; drawer: string; file: string };
    return ctx.storage.getFile(decodeParam(params.cabinet), decodeParam(params.drawer), decodeParam(params.file));
  });

  app.patch('/api/cabinets/:cabinet/drawers/:drawer/files/:file', async (request) => {
    const params = request.params as { cabinet: string; drawer: string; file: string };
    const body = parseBody<{ name: string }>(nameBodySchema, request.body);
    return ctx.storage.renameFile(
      decodeParam(params.cabinet),
      decodeParam(params.drawer),
      decodeParam(params.file),
      body.name,
    );
  });

  app.delete('/api/cabinets/:cabinet/drawers/:drawer/files/:file', async (request) => {
    const params = request.params as { cabinet: string; drawer: string; file: string };
    return ctx.storage.trashFile(
      decodeParam(params.cabinet),
      decodeParam(params.drawer),
      decodeParam(params.file),
    );
  });
}
