import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context.js';

export async function registerHealthRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.get('/api/health', async () => ({
    ok: true as const,
    rootConfigured: Boolean(ctx.settings.rootPath),
  }));
}
