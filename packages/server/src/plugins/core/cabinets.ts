import type { FastifyInstance } from 'fastify';
import { nameBodySchema } from '@gfs/shared';
import type { AppContext } from '../../context.js';
import { decodeParam, parseBody } from '../../http.js';

export async function registerCabinetRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.get('/api/cabinets', async () => ctx.storage.listCabinets());

  app.post('/api/cabinets', async (request, reply) => {
    const body = parseBody<{ name: string }>(nameBodySchema, request.body);
    const cabinet = ctx.storage.createCabinet(body.name);
    return reply.status(201).send(cabinet);
  });

  app.get('/api/cabinets/:cabinet', async (request) => {
    const { cabinet } = request.params as { cabinet: string };
    return ctx.storage.getCabinet(decodeParam(cabinet));
  });

  app.patch('/api/cabinets/:cabinet', async (request) => {
    const { cabinet } = request.params as { cabinet: string };
    const body = parseBody<{ name: string }>(nameBodySchema, request.body);
    return ctx.storage.renameCabinet(decodeParam(cabinet), body.name);
  });

  app.delete('/api/cabinets/:cabinet', async (request) => {
    const { cabinet } = request.params as { cabinet: string };
    return ctx.storage.trashCabinet(decodeParam(cabinet));
  });
}
