import type { FastifyInstance } from 'fastify';
import { searchQuerySchema, type SearchQuery } from '@gfs/shared';
import type { AppContext } from '../../context.js';
import { parseQuery } from '../../http.js';

export async function registerSearchRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  app.get('/api/search', async (request) => {
    const query = parseQuery<SearchQuery>(searchQuerySchema, request.query);
    return {
      query,
      hits: ctx.storage.search(query),
    };
  });
}
