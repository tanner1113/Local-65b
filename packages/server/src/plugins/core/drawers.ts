import type { FastifyInstance } from 'fastify';
import { nameBodySchema } from '@gfs/shared';
import type { AppContext } from '../../context.js';
import { decodeParam, parseBody } from '../../http.js';

export async function registerDrawerRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.get('/api/cabinets/:cabinet/drawers', async (request) => {
    const { cabinet } = request.params as { cabinet: string };
    return ctx.storage.listDrawers(decodeParam(cabinet));
  });

  app.post('/api/cabinets/:cabinet/drawers', async (request, reply) => {
    const { cabinet } = request.params as { cabinet: string };
    const body = parseBody<{ name: string }>(nameBodySchema, request.body);
    const drawer = ctx.storage.createDrawer(decodeParam(cabinet), body.name);
    return reply.status(201).send(drawer);
  });

  app.get('/api/cabinets/:cabinet/drawers/:drawer', async (request) => {
    const { cabinet, drawer } = request.params as { cabinet: string; drawer: string };
    return ctx.storage.getDrawer(decodeParam(cabinet), decodeParam(drawer));
  });

  app.patch('/api/cabinets/:cabinet/drawers/:drawer', async (request) => {
    const { cabinet, drawer } = request.params as { cabinet: string; drawer: string };
    const body = parseBody<{ name: string }>(nameBodySchema, request.body);
    return ctx.storage.renameDrawer(decodeParam(cabinet), decodeParam(drawer), body.name);
  });

  app.delete('/api/cabinets/:cabinet/drawers/:drawer', async (request) => {
    const { cabinet, drawer } = request.params as { cabinet: string; drawer: string };
    return ctx.storage.trashDrawer(decodeParam(cabinet), decodeParam(drawer));
  });
}
