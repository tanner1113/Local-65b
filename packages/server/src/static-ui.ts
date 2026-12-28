import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';

export interface StaticUiOptions {
  serveUi?: boolean;
  clientDist?: string | null;
}

export function shouldServeUi(explicit?: boolean): boolean {
  if (explicit !== undefined) {
    return explicit;
  }
  if (process.env.GFS_SERVE_UI === '0') {
    return false;
  }
  if (process.env.GFS_SERVE_UI === '1' || process.env.GFS_ELECTRON === '1') {
    return true;
  }
  if (process.env.NODE_ENV === 'production') {
    return true;
  }
  return false;
}

export function resolveClientDist(explicit?: string | null): string | null {
  const candidates = [
    explicit,
    process.env.GFS_CLIENT_DIST,
    process.env.GFS_RESOURCES_PATH ? path.join(process.env.GFS_RESOURCES_PATH, 'client') : null,
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist'),
    path.resolve(process.cwd(), 'packages/client/dist'),
    path.resolve(process.cwd(), '../client/dist'),
  ];

  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }
    const resolved = path.resolve(candidate);
    if (fs.existsSync(path.join(resolved, 'index.html'))) {
      return resolved;
    }
  }
  return null;
}

export async function registerStaticUi(app: FastifyInstance, options: StaticUiOptions = {}): Promise<boolean> {
  if (!shouldServeUi(options.serveUi)) {
    return false;
  }

  const clientDist = resolveClientDist(options.clientDist);
  if (!clientDist) {
    app.log.warn('Built UI was not found, so only the API is being served.');
    return false;
  }

  await app.register(fastifyStatic, {
    root: clientDist,
    prefix: '/',
    wildcard: true,
    index: ['index.html'],
  });

  app.setNotFoundHandler((request, reply) => {
    const pathOnly = request.url.split('?')[0] ?? request.url;
    if (pathOnly.startsWith('/api/') || pathOnly === '/api') {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'That API route was not found.',
      });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return reply.status(404).send({
        error: 'NOT_FOUND',
        message: 'That page was not found.',
      });
    }
    return reply.sendFile('index.html');
  });

  return true;
}
