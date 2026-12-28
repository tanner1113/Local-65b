import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import Fastify, { type FastifyInstance } from 'fastify';
import { DEFAULT_SERVER_HOST, DEFAULT_SERVER_PORT } from '@gfs/shared';
import { AppContext, type AppContextOptions } from './context.js';
import { sendError } from './http.js';
import { registerCorePlugins, registerFeaturePlugins } from './plugins/registry.js';
import { defaultConfigPath } from './services/settings-store.js';
import { registerStaticUi } from './static-ui.js';

export interface BuildAppOptions extends Partial<AppContextOptions> {
  logger?: boolean;
  serveUi?: boolean;
  clientDist?: string | null;
}

export interface BuiltApp {
  app: FastifyInstance;
  ctx: AppContext;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<BuiltApp> {
  const ctx = new AppContext({
    configPath: options.configPath ?? defaultConfigPath(),
    rootPath: options.rootPath,
  });

  const app = Fastify({
    logger: options.logger ?? false,
  });

  app.decorate('ctx', ctx);

  await app.register(cors, { origin: true });
  await app.register(multipart, {
    limits: {
      fileSize: 100 * 1024 * 1024,
      files: 1,
    },
  });

  app.setErrorHandler((error, _request, reply) => sendError(reply, error));

  await registerCorePlugins(app, ctx);
  await registerFeaturePlugins(app, ctx);
  await registerStaticUi(app, { serveUi: options.serveUi, clientDist: options.clientDist });

  app.addHook('onClose', async () => {
    ctx.close();
  });

  return { app, ctx };
}

export async function startServer(
  options: BuildAppOptions & { host?: string; port?: number } = {},
): Promise<BuiltApp> {
  const serveUi =
    options.serveUi ??
    (process.env.GFS_SERVE_UI === '0' || process.env.VITEST === 'true' ? false : true);
  const built = await buildApp({ ...options, logger: options.logger ?? true, serveUi });
  const host =
    options.host ?? process.env.GFS_HOST ?? (serveUi || process.env.GFS_ELECTRON === '1' ? '0.0.0.0' : DEFAULT_SERVER_HOST);
  const port = options.port ?? Number(process.env.GFS_PORT ?? DEFAULT_SERVER_PORT);
  await built.app.listen({ host, port });
  return built;
}

declare module 'fastify' {
  interface FastifyInstance {
    ctx: AppContext;
  }
}
