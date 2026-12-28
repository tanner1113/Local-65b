import type { FastifyInstance } from 'fastify';
import { appSettingsUpdateSchema, type AppSettingsUpdate } from '@gfs/shared';
import type { AppContext } from '../../context.js';
import { parseBody } from '../../http.js';

export async function registerSettingsRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.get('/api/settings', async () => ctx.settings);

  app.put('/api/settings', async (request) => {
    const update = parseBody<AppSettingsUpdate>(appSettingsUpdateSchema, request.body);
    return ctx.updateSettings(update);
  });
}
