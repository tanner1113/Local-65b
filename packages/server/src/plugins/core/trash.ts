import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context.js';
import { decodeParam } from '../../http.js';

export async function registerTrashRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.get('/api/trash', async () => ctx.storage.listTrash());

  app.post('/api/trash/:id/restore', async (request) => {
    const { id } = request.params as { id: string };
    return ctx.storage.restoreTrash(decodeParam(id));
  });

  app.delete('/api/trash/:id', async (request) => {
    const { id } = request.params as { id: string };
    return ctx.storage.permanentlyDeleteTrash(decodeParam(id));
  });
}
