import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { registerBackupEngine } from './features/backup-engine.js';
import { registerRemotePhoneAuth } from './features/remote-phone-auth.js';
import { registerScanPdfOcr } from './features/scan-pdf-ocr.js';
import { registerCabinetRoutes } from './core/cabinets.js';
import { registerDocumentRoutes } from './core/documents.js';
import { registerDrawerRoutes } from './core/drawers.js';
import { registerFileRoutes } from './core/files.js';
import { registerHealthRoutes } from './core/health.js';
import { registerIndexRoutes } from './core/index-admin.js';
import { registerMetadataRoutes } from './core/metadata.js';
import { registerSearchRoutes } from './core/search.js';
import { registerSettingsRoutes } from './core/settings.js';
import { registerTrashRoutes } from './core/trash.js';

export type FeaturePlugin = (app: FastifyInstance, ctx: AppContext) => Promise<void> | void;

/**
 * Core REST modules. Feature workers should not edit this list.
 */
export async function registerCorePlugins(app: FastifyInstance, ctx: AppContext): Promise<void> {
  await registerHealthRoutes(app, ctx);
  await registerSettingsRoutes(app, ctx);
  await registerCabinetRoutes(app, ctx);
  await registerDrawerRoutes(app, ctx);
  await registerFileRoutes(app, ctx);
  await registerDocumentRoutes(app, ctx);
  await registerMetadataRoutes(app, ctx);
  await registerSearchRoutes(app, ctx);
  await registerTrashRoutes(app, ctx);
  await registerIndexRoutes(app, ctx);
}

/**
 * Feature mount points. Each parallel worker owns exactly one file:
 * - scan-pdf-ocr     -> src/plugins/features/scan-pdf-ocr.ts
 * - backup-engine    -> src/plugins/features/backup-engine.ts
 * - remote-phone-auth -> src/plugins/features/remote-phone-auth.ts
 *
 * Do not add feature routes in app.ts. Implement them in the owned plugin file.
 */
export const FEATURE_PLUGINS: Record<string, FeaturePlugin> = {
  'scan-pdf-ocr': registerScanPdfOcr,
  'backup-engine': registerBackupEngine,
  'remote-phone-auth': registerRemotePhoneAuth,
};

export async function registerFeaturePlugins(app: FastifyInstance, ctx: AppContext): Promise<void> {
  for (const register of Object.values(FEATURE_PLUGINS)) {
    await register(app, ctx);
  }
}
