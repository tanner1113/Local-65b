import type { FastifyInstance } from 'fastify';
import { grievanceMetadataSchema, type GrievanceMetadata } from '@gfs/shared';
import type { AppContext } from '../../context.js';
import { decodeParam, parseBody } from '../../http.js';

export async function registerMetadataRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.get('/api/cabinets/:cabinet/drawers/:drawer/files/:file/metadata', async (request) => {
    const params = request.params as { cabinet: string; drawer: string; file: string };
    return ctx.storage.getMetadata(
      decodeParam(params.cabinet),
      decodeParam(params.drawer),
      decodeParam(params.file),
    );
  });

  app.put('/api/cabinets/:cabinet/drawers/:drawer/files/:file/metadata', async (request) => {
    const params = request.params as { cabinet: string; drawer: string; file: string };
    const metadata = parseBody<GrievanceMetadata>(grievanceMetadataSchema, request.body ?? {});
    return ctx.storage.saveMetadata(
      decodeParam(params.cabinet),
      decodeParam(params.drawer),
      decodeParam(params.file),
      metadata,
    );
  });
}
