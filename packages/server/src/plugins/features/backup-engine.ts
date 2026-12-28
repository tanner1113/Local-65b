import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { parseBody } from '../../http.js';
import { BackupService } from '../../services/backup/backup-service.js';

const pairUsbSchema = z.object({
  drivePath: z.string().trim().min(1).max(1000),
  label: z.string().trim().min(1).max(120).optional(),
});

const mirrorSchema = z.object({
  enabled: z.boolean(),
  mirrorPath: z.string().trim().max(1000).nullable(),
});

/**
 * USB pairing, removable-drive catch-up sync, optional second-drive mirror,
 * and live backup status for Local 65B.
 */
export async function registerBackupEngine(app: FastifyInstance, ctx: AppContext): Promise<void> {
  const backup = new BackupService(ctx);
  backup.start();

  app.addHook('onClose', async () => {
    await backup.stop();
  });

  app.get('/api/backup/status', async () => backup.getStatus());

  app.get('/api/backup/drives', async () => ({
    drives: await backup.listDrives(),
  }));

  app.post('/api/backup/pair-usb', async (request) => {
    const body = parseBody<{ drivePath: string; label?: string }>(pairUsbSchema, request.body);
    return backup.pairUsb(body.drivePath, body.label);
  });

  app.delete('/api/backup/pair-usb', async () => backup.unpairUsb());

  app.put('/api/backup/mirror', async (request) => {
    const body = parseBody<{ enabled: boolean; mirrorPath: string | null }>(mirrorSchema, request.body);
    return backup.setMirror(body.enabled, body.mirrorPath);
  });

  app.post('/api/backup/sync', async () => backup.syncNow());
}
