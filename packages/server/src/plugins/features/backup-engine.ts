import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context.js';

/**
 * Mount point for the backup-engine worker.
 *
 * Subscribe to storage changes with:
 *   ctx.events.onStorageMutation(handler)
 *
 * Settings live at ctx.settings.backup and ctx.updateSettings({ backup }).
 *
 * Suggested route prefixes:
 * - /api/backup
 * - /api/backup/status
 */
export async function registerBackupEngine(app: FastifyInstance, ctx: AppContext): Promise<void> {
  void app;
  void ctx;
}
